import os
import io
import uuid
import base64
import urllib.request
import threading
import datetime
from collections import OrderedDict
from pathlib import Path
from typing import Optional, List, Dict, Any, Tuple
import numpy as np
import cv2
from PIL import Image, ImageOps
from sqlalchemy.orm import Session
from sqlalchemy import desc, func
from sklearn.cluster import AgglomerativeClustering
from sklearn.metrics.pairwise import cosine_similarity

from app.config import settings
from app.models import MediaItem, Face, Person, Album, album_media

# Directories (stored in Windows Temp outside the repository)
MODELS_DIR = settings.MODELS_DIR
FACES_DIR = settings.FACES_DIR
os.makedirs(MODELS_DIR, exist_ok=True)
os.makedirs(FACES_DIR, exist_ok=True)

YUNET_MODEL_FILE = os.path.join(MODELS_DIR, "face_detection_yunet_2023mar.onnx")
SFACE_MODEL_FILE = os.path.join(MODELS_DIR, "face_recognition_sface_2021dec.onnx")

YUNET_DOWNLOAD_URL = "https://github.com/opencv/opencv_zoo/blob/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx?raw=true"
SFACE_DOWNLOAD_URL = "https://github.com/opencv/opencv_zoo/blob/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx?raw=true"

# Thread lock for OpenCV DNN inference
dnn_lock = threading.Lock()

# Global detector & recognizer singletons
_detector = None
_recognizer = None

def download_model(url: str, dest_path: str, min_expected_size: int = 10000):
    """Download model file if not already present or invalid."""
    if os.path.exists(dest_path) and os.path.getsize(dest_path) >= min_expected_size:
        return
    print(f"[FaceEngine] Downloading model to {dest_path}...")
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=120) as response, open(dest_path, "wb") as f:
        f.write(response.read())
    print(f"[FaceEngine] Downloaded {os.path.basename(dest_path)} ({os.path.getsize(dest_path)} bytes)")

def ensure_models():
    """Ensure ONNX face models exist on disk."""
    download_model(YUNET_DOWNLOAD_URL, YUNET_MODEL_FILE, min_expected_size=100000)
    download_model(SFACE_DOWNLOAD_URL, SFACE_MODEL_FILE, min_expected_size=10000000)

def get_detector():
    global _detector
    if _detector is None:
        ensure_models()
        _detector = cv2.FaceDetectorYN.create(
            model=YUNET_MODEL_FILE,
            config="",
            input_size=(320, 320),
            score_threshold=0.6,
            nms_threshold=0.3,
            top_k=50
        )
    return _detector

def get_recognizer():
    global _recognizer
    if _recognizer is None:
        ensure_models()
        _recognizer = cv2.FaceRecognizerSF.create(
            model=SFACE_MODEL_FILE,
            config=""
        )
    return _recognizer

def _pil_to_bgr(pil_img: Image.Image) -> np.ndarray:
    """Apply EXIF orientation and convert PIL image to OpenCV BGR array."""
    pil_img = ImageOps.exif_transpose(pil_img)
    if pil_img.mode != "RGB":
        pil_img = pil_img.convert("RGB")
    rgb_arr = np.array(pil_img)
    return cv2.cvtColor(rgb_arr, cv2.COLOR_RGB2BGR)


def _detect_faces_from_bgr(bgr_img: np.ndarray, max_dim: int = 1280) -> List[Dict[str, Any]]:
    """Run YuNet face detection and SFace embedding extraction on a BGR image."""
    h, w, _ = bgr_img.shape
    if h == 0 or w == 0:
        return []

    # Downscale for fast inference while keeping aspect ratio
    scale = 1.0
    if max(h, w) > max_dim:
        scale = max_dim / float(max(h, w))
        resized_w = int(w * scale)
        resized_h = int(h * scale)
        resized_bgr = cv2.resize(bgr_img, (resized_w, resized_h), interpolation=cv2.INTER_AREA)
    else:
        resized_bgr = bgr_img
        resized_w = w
        resized_h = h

    detector = get_detector()
    recognizer = get_recognizer()

    with dnn_lock:
        detector.setInputSize((resized_w, resized_h))
        _, faces = detector.detect(resized_bgr)

    if faces is None or len(faces) == 0:
        return []

    results = []
    for face in faces:
        score = float(face[14])
        if score < 0.6:
            continue

        fx = face[0] / scale
        fy = face[1] / scale
        fw = face[2] / scale
        fh = face[3] / scale

        norm_x = max(0.0, min(1.0, float(fx / w)))
        norm_y = max(0.0, min(1.0, float(fy / h)))
        norm_w = max(0.0, min(1.0, float(fw / w)))
        norm_h = max(0.0, min(1.0, float(fh / h)))

        try:
            with dnn_lock:
                aligned_face = recognizer.alignCrop(resized_bgr, face)
                feature = recognizer.feature(aligned_face)
        except Exception:
            continue

        if feature is None or feature.size == 0:
            continue

        feat_vec = feature.flatten().astype(np.float32)
        norm = np.linalg.norm(feat_vec)
        if norm > 0:
            feat_vec = feat_vec / norm

        # Crop square avatar with generous padding (1.4x)
        cx = fx + fw / 2.0
        cy = fy + fh / 2.0
        crop_size = max(fw, fh) * 1.4
        x1 = max(0, int(cx - crop_size / 2.0))
        y1 = max(0, int(cy - crop_size / 2.0))
        x2 = min(w, int(cx + crop_size / 2.0))
        y2 = min(h, int(cy + crop_size / 2.0))

        crop = bgr_img[y1:y2, x1:x2]
        if crop.shape[0] < 10 or crop.shape[1] < 10:
            continue
        crop_resized = cv2.resize(crop, (256, 256), interpolation=cv2.INTER_AREA)

        results.append({
            "score": score,
            "box": [norm_x, norm_y, norm_w, norm_h],
            "embedding": feat_vec.tobytes(),
            "crop_bgr": crop_resized
        })

    return results


def detect_faces_in_image(image_path: str, max_dim: int = 1280) -> List[Dict[str, Any]]:
    """
    Detect faces in an image file.
    Returns list of dicts with score, box, embedding, crop_bgr.
    """
    if not os.path.exists(image_path):
        return []

    try:
        with Image.open(image_path) as pil_img:
            bgr_img = _pil_to_bgr(pil_img)
    except Exception as e:
        print(f"[FaceEngine] Error reading image {image_path}: {e}")
        return []

    return _detect_faces_from_bgr(bgr_img, max_dim=max_dim)


def detect_faces_from_bytes(image_bytes: bytes, max_dim: int = 1280) -> List[Dict[str, Any]]:
    """Detect faces from raw uploaded image bytes without persisting to disk."""
    try:
        with Image.open(io.BytesIO(image_bytes)) as pil_img:
            bgr_img = _pil_to_bgr(pil_img)
    except Exception as e:
        print(f"[FaceEngine] Error decoding uploaded image: {e}")
        return []

    return _detect_faces_from_bgr(bgr_img, max_dim=max_dim)


def save_face_thumbnail(face_id: int, crop_bgr: np.ndarray) -> str:
    """Save face crop as WebP in FACES_DIR and return filename."""
    filename = f"face_{face_id}.webp"
    full_path = os.path.join(FACES_DIR, filename)
    os.makedirs(os.path.dirname(full_path), exist_ok=True)
    cv2.imwrite(full_path, crop_bgr, [cv2.IMWRITE_WEBP_QUALITY, 85])
    return filename


def save_person_reference_thumbnail(person_id: int, crop_bgr: np.ndarray) -> str:
    """Save reference face crop for an uploaded target person as WebP in FACES_DIR."""
    filename = f"person_ref_{person_id}.webp"
    full_path = os.path.join(FACES_DIR, filename)
    os.makedirs(os.path.dirname(full_path), exist_ok=True)
    cv2.imwrite(full_path, crop_bgr, [cv2.IMWRITE_WEBP_QUALITY, 85])
    return filename


def get_face_thumbnail_fullpath(stored_path: str) -> str:
    """Resolve stored face thumbnail path (legacy 'data/faces/face_X.webp' or 'face_X.webp') in FACES_DIR."""
    filename = os.path.basename(stored_path.replace("\\", "/"))
    return os.path.join(FACES_DIR, filename)


def _compute_person_centroid(person: Person) -> Optional[np.ndarray]:
    """Compute normalized centroid embedding from a person's non-ignored faces and reference embedding."""
    embs = [
        np.frombuffer(f.embedding, dtype=np.float32)
        for f in (person.faces or [])
        if f.embedding and not f.is_ignored
    ]
    if person.reference_embedding:
        embs.append(np.frombuffer(person.reference_embedding, dtype=np.float32))
    if not embs:
        return None
    centroid = np.mean(embs, axis=0)
    c_norm = np.linalg.norm(centroid)
    if c_norm > 0:
        centroid = centroid / c_norm
    return centroid


def get_known_people_centroids(
    db: Session,
    include_ignored: bool = False,
    only_in_library: bool = False,
    person_ids: Optional[List[int]] = None
) -> List[Tuple[int, np.ndarray]]:
    """Compute centroid embeddings for matching people."""
    query = db.query(Person)
    if not include_ignored:
        query = query.filter(Person.is_ignored == False)
    if only_in_library:
        query = query.filter(Person.in_library == True)
    if person_ids is not None:
        if not person_ids:
            return []
        query = query.filter(Person.id.in_(person_ids))

    centroids: List[Tuple[int, np.ndarray]] = []
    for p in query.all():
        c = _compute_person_centroid(p)
        if c is not None:
            centroids.append((p.id, c))
    return centroids


def get_ignored_centroids(db: Session) -> List[np.ndarray]:
    """Collect normalized embeddings/centroids of ignored people and ignored unassigned faces."""
    ignored_vecs: List[np.ndarray] = []
    ignored_people = db.query(Person).filter(Person.is_ignored == True).all()
    for p in ignored_people:
        embs = [np.frombuffer(f.embedding, dtype=np.float32) for f in (p.faces or []) if f.embedding]
        if p.reference_embedding:
            embs.append(np.frombuffer(p.reference_embedding, dtype=np.float32))
        if embs:
            c = np.mean(embs, axis=0)
            norm = np.linalg.norm(c)
            if norm > 0:
                ignored_vecs.append(c / norm)

    ignored_orphan_faces = db.query(Face).filter(Face.is_ignored == True, Face.person_id == None).all()
    for f in ignored_orphan_faces:
        if f.embedding:
            arr = np.frombuffer(f.embedding, dtype=np.float32)
            norm = np.linalg.norm(arr)
            if norm > 0:
                ignored_vecs.append(arr / norm)
    return ignored_vecs


# Short-lived cache for preview detections before user picks a face to scan/add
_preview_lock = threading.Lock()
_preview_face_cache: "OrderedDict[str, Dict[str, Any]]" = OrderedDict()
_PREVIEW_CACHE_MAX = 300


def detect_preview_faces(
    db: Session,
    image_bytes: Optional[bytes] = None,
    image_path: Optional[str] = None,
    media_id: Optional[int] = None
) -> List[Dict[str, Any]]:
    """Detect faces for preview selection without saving any Person or Face to the database."""
    if image_bytes is not None:
        detected = detect_faces_from_bytes(image_bytes)
    elif image_path is not None:
        detected = detect_faces_in_image(image_path)
    else:
        return []

    if not detected:
        return []

    # Match against existing non-ignored people so UI can display if already recognized
    people = db.query(Person).filter(Person.is_ignored == False).all()
    people_map = {p.id: p for p in people}
    centroids: List[Tuple[int, np.ndarray]] = []
    for p in people:
        c = _compute_person_centroid(p)
        if c is not None:
            centroids.append((p.id, c))

    previews: List[Dict[str, Any]] = []
    for item in detected:
        feat_arr = np.frombuffer(item["embedding"], dtype=np.float32)
        matched_person_id = None
        best_sim = -1.0
        for p_id, centroid in centroids:
            sim = float(np.dot(feat_arr, centroid))
            if sim > best_sim and sim >= 0.48:
                best_sim = sim
                matched_person_id = p_id

        matched_person = people_map.get(matched_person_id) if matched_person_id else None
        matched_name = None
        if matched_person:
            matched_name = matched_person.name.strip() if matched_person.name and matched_person.name.strip() else f"Person {matched_person.id}"

        ok, enc = cv2.imencode(".webp", item["crop_bgr"], [cv2.IMWRITE_WEBP_QUALITY, 85])
        if not ok:
            continue
        data_url = "data:image/webp;base64," + base64.b64encode(enc.tobytes()).decode("ascii")

        token = uuid.uuid4().hex
        with _preview_lock:
            _preview_face_cache[token] = {
                "embedding": item["embedding"],
                "crop_bgr": item["crop_bgr"],
                "box": item["box"],
                "score": item["score"],
                "media_id": media_id
            }
            while len(_preview_face_cache) > _PREVIEW_CACHE_MAX:
                _preview_face_cache.popitem(last=False)

        previews.append({
            "token": token,
            "box_x": item["box"][0],
            "box_y": item["box"][1],
            "box_w": item["box"][2],
            "box_h": item["box"][3],
            "score": item["score"],
            "thumbnail_data_url": data_url,
            "matched_person_id": matched_person_id,
            "matched_person_name": matched_name,
            "matched_in_library": bool(matched_person and matched_person.in_library)
        })

    return previews


def create_person_from_preview(
    db: Session,
    token: str,
    name: Optional[str] = None,
    in_library: bool = True
) -> Optional[Person]:
    """Create a Person in the library from a cached preview face token."""
    with _preview_lock:
        entry = _preview_face_cache.get(token)

    if not entry:
        return None

    clean_name = name.strip() if name and name.strip() else None
    media_id = entry.get("media_id")
    box = entry["box"]

    person = Person(
        name=clean_name,
        in_library=in_library,
        is_ignored=False
    )
    db.add(person)
    db.flush()

    if media_id is not None:
        # Reuse existing face at the same bounding box if already present on this media item
        existing_faces = db.query(Face).filter(Face.media_id == media_id).all()
        matched_existing = None
        for ef in existing_faces:
            if (
                abs(ef.box_x - box[0]) < 0.05
                and abs(ef.box_y - box[1]) < 0.05
                and abs(ef.box_w - box[2]) < 0.05
            ):
                matched_existing = ef
                break

        if matched_existing:
            matched_existing.person_id = person.id
            matched_existing.is_ignored = False
            person.cover_face_id = matched_existing.id
        else:
            face = Face(
                media_id=media_id,
                person_id=person.id,
                box_x=box[0],
                box_y=box[1],
                box_w=box[2],
                box_h=box[3],
                score=entry["score"],
                embedding=entry["embedding"],
                is_ignored=False
            )
            db.add(face)
            db.flush()
            face.thumbnail_path = save_face_thumbnail(face.id, entry["crop_bgr"])
            person.cover_face_id = face.id
    else:
        person.reference_embedding = entry["embedding"]
        person.reference_thumbnail_path = save_person_reference_thumbnail(person.id, entry["crop_bgr"])

    db.commit()
    db.refresh(person)
    return person


def process_single_media(
    db: Session,
    media_item: MediaItem,
    known_people_centroids: Optional[List[Tuple[int, np.ndarray]]] = None,
    ignored_centroids: Optional[List[np.ndarray]] = None
) -> List[Face]:
    """Detect and record faces for a single media item (used in discovery or single-photo scan)."""
    if media_item.file_type != "image" or not os.path.exists(media_item.file_path):
        media_item.is_face_processed = True
        db.commit()
        return []

    try:
        detected = detect_faces_in_image(media_item.file_path)
    except Exception as e:
        print(f"[FaceEngine] Error processing {media_item.filename}: {e}")
        media_item.is_face_processed = True
        db.commit()
        return []

    if known_people_centroids is None:
        known_people_centroids = get_known_people_centroids(db, include_ignored=False)
    if ignored_centroids is None:
        ignored_centroids = get_ignored_centroids(db)

    created_faces = []
    for item in detected:
        feat_arr = np.frombuffer(item["embedding"], dtype=np.float32)

        # Check if this face matches an ignored person/face
        is_ignored_face = False
        for ig_vec in ignored_centroids:
            if float(np.dot(feat_arr, ig_vec)) >= 0.50:
                is_ignored_face = True
                break

        matched_person_id = None
        if not is_ignored_face:
            best_sim = -1.0
            for p_id, centroid in known_people_centroids:
                sim = float(np.dot(feat_arr, centroid))
                if sim > best_sim and sim >= 0.48:
                    best_sim = sim
                    matched_person_id = p_id

        face = Face(
            media_id=media_item.id,
            person_id=matched_person_id,
            box_x=item["box"][0],
            box_y=item["box"][1],
            box_w=item["box"][2],
            box_h=item["box"][3],
            score=item["score"],
            embedding=item["embedding"],
            thumbnail_path=None,
            is_ignored=is_ignored_face
        )
        db.add(face)
        db.flush()

        thumb_rel = save_face_thumbnail(face.id, item["crop_bgr"])
        face.thumbnail_path = thumb_rel
        created_faces.append(face)

        if matched_person_id and not is_ignored_face:
            person = db.query(Person).filter(Person.id == matched_person_id).first()
            if person and not person.cover_face_id:
                person.cover_face_id = face.id

    media_item.is_face_processed = True
    db.commit()
    return created_faces

def cluster_unassigned_faces(db: Session, distance_threshold: float = 0.48) -> int:
    """
    Cluster unassigned non-ignored faces into candidate People collections (in_library=False).
    Never turns ignored faces into a library collection and never auto-adds people to library.
    Returns number of new candidate Person entities created.
    """
    unassigned_faces = db.query(Face).filter(
        Face.person_id == None,
        Face.is_ignored == False
    ).all()

    # Also include non-ignored unnamed candidate people's faces to allow refined clustering
    unnamed_candidates = db.query(Person).filter(
        Person.name == None,
        Person.in_library == False,
        Person.is_ignored == False
    ).all()
    unnamed_person_ids = {p.id for p in unnamed_candidates}

    all_target_faces = list(unassigned_faces)
    if unnamed_person_ids:
        unnamed_faces = db.query(Face).filter(
            Face.person_id.in_(unnamed_person_ids),
            Face.is_ignored == False
        ).all()
        all_target_faces.extend(unnamed_faces)

    if not all_target_faces:
        return 0

    # Collect embeddings
    embeddings = []
    valid_faces = []
    for f in all_target_faces:
        if f.embedding:
            arr = np.frombuffer(f.embedding, dtype=np.float32)
            norm = np.linalg.norm(arr)
            if norm > 0:
                arr = arr / norm
            embeddings.append(arr)
            valid_faces.append(f)

    if not valid_faces:
        return 0

    X = np.stack(embeddings)

    if len(valid_faces) == 1:
        labels = np.array([0])
    else:
        sim_matrix = cosine_similarity(X)
        dist_matrix = np.clip(1.0 - sim_matrix, 0.0, 2.0)
        clustering = AgglomerativeClustering(
            distance_threshold=distance_threshold,
            n_clusters=None,
            metric="precomputed",
            linkage="average"
        )
        labels = clustering.fit_predict(dist_matrix)

    clusters: Dict[int, List[Face]] = {}
    for idx, label in enumerate(labels):
        clusters.setdefault(int(label), []).append(valid_faces[idx])

    # Ignored centroids: never turn clusters matching ignored people/faces into a Person
    ignored_centroids = get_ignored_centroids(db)

    # Absorb matching clusters into library/named people first
    library_people = db.query(Person).filter(
        Person.is_ignored == False,
        (Person.in_library == True) | (Person.name != None)
    ).all()
    library_centroids = []
    for lp in library_people:
        c = _compute_person_centroid(lp)
        if c is not None:
            library_centroids.append((lp, c))

    created_people_count = 0

    for _label, cluster_faces in clusters.items():
        c_embs = [np.frombuffer(f.embedding, dtype=np.float32) for f in cluster_faces if f.embedding]
        cluster_centroid = np.mean(c_embs, axis=0)
        c_norm = np.linalg.norm(cluster_centroid)
        if c_norm > 0:
            cluster_centroid = cluster_centroid / c_norm

        # Skip and mark ignored if cluster matches an ignored face/person
        if any(float(np.dot(cluster_centroid, ig)) >= 0.50 for ig in ignored_centroids):
            for f in cluster_faces:
                f.is_ignored = True
                f.person_id = None
            continue

        # Check if matches library/named person
        matched_library_person = None
        best_sim = -1.0
        for lp, centroid in library_centroids:
            sim = float(np.dot(cluster_centroid, centroid))
            if sim > best_sim and sim >= distance_threshold:
                best_sim = sim
                matched_library_person = lp

        if matched_library_person:
            for f in cluster_faces:
                f.person_id = matched_library_person.id
            if not matched_library_person.cover_face_id and cluster_faces:
                best_face = max(cluster_faces, key=lambda x: x.score)
                matched_library_person.cover_face_id = best_face.id
            continue

        # Reuse existing candidate person if any face belonged to one
        existing_person_id = None
        for f in cluster_faces:
            if f.person_id and f.person_id in unnamed_person_ids:
                existing_person_id = f.person_id
                break

        person = db.query(Person).filter(Person.id == existing_person_id).first() if existing_person_id else None
        if not person:
            person = Person(name=None, in_library=False, is_ignored=False)
            db.add(person)
            db.flush()
            created_people_count += 1

        for f in cluster_faces:
            f.person_id = person.id

        best_face = max(cluster_faces, key=lambda x: x.score)
        person.cover_face_id = best_face.id
        person.updated_at = datetime.datetime.utcnow()

    # Clean up empty unnamed candidate people
    for p_id in unnamed_person_ids:
        p = db.query(Person).filter(Person.id == p_id).first()
        if p and len(p.faces) == 0:
            db.delete(p)

    db.commit()
    return created_people_count


def ignore_person(db: Session, person_id: int, ignored: bool = True) -> Optional[Person]:
    """Mark a person and all their faces as ignored (or un-ignored)."""
    person = db.query(Person).filter(Person.id == person_id).first()
    if not person:
        return None
    person.is_ignored = ignored
    if ignored:
        person.in_library = False
    for face in person.faces:
        face.is_ignored = ignored
    person.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(person)
    return person


def ignore_face(db: Session, face_id: int, ignored: bool = True) -> Optional[Face]:
    """Mark a single face as ignored (or un-ignored), preventing it from becoming a library."""
    face = db.query(Face).filter(Face.id == face_id).first()
    if not face:
        return None

    face.is_ignored = ignored
    if ignored and face.person_id:
        person = db.query(Person).filter(Person.id == face.person_id).first()
        face.person_id = None
        if person:
            remaining = [f for f in person.faces if f.id != face.id and not f.is_ignored]
            if person.cover_face_id == face.id:
                person.cover_face_id = remaining[0].id if remaining else None
            if not person.in_library and not remaining:
                person.is_ignored = True
            person.updated_at = datetime.datetime.utcnow()

    db.commit()
    db.refresh(face)
    return face


def merge_people(db: Session, source_person_id: int, target_person_id: int) -> bool:
    """Merge source person into target person and delete source person."""
    if source_person_id == target_person_id:
        return False

    source = db.query(Person).filter(Person.id == source_person_id).first()
    target = db.query(Person).filter(Person.id == target_person_id).first()
    if not source or not target:
        return False

    for face in source.faces:
        face.person_id = target.id

    if not target.cover_face_id and source.cover_face_id:
        target.cover_face_id = source.cover_face_id

    if source.name and not target.name:
        target.name = source.name

    if source.in_library:
        target.in_library = True
    target.is_ignored = False

    target.updated_at = datetime.datetime.utcnow()
    db.delete(source)
    db.commit()
    return True


def create_album_from_person(
    db: Session,
    person_id: int,
    title: Optional[str] = None,
    description: Optional[str] = None
) -> Optional[Album]:
    """Create a virtual album from all media items featuring this person."""
    person = db.query(Person).filter(Person.id == person_id).first()
    if not person:
        return None

    media_query = (
        db.query(MediaItem)
        .join(Face, Face.media_id == MediaItem.id)
        .filter(
            Face.person_id == person_id,
            Face.is_ignored == False,
            MediaItem.is_deleted == False
        )
        .distinct()
    )
    items = media_query.all()
    if not items:
        return None

    album_title = title.strip() if title and title.strip() else (person.name or f"Person {person.id}")
    album_desc = description if description is not None else f"Collection of {len(items)} photos featuring {album_title}."

    cover_media_id = None
    if person.cover_face and person.cover_face.media_id:
        cover_media_id = person.cover_face.media_id
    elif items:
        cover_media_id = items[0].id

    album = Album(
        title=album_title,
        description=album_desc,
        cover_media_id=cover_media_id
    )
    db.add(album)
    db.flush()

    for item in items:
        db.execute(
            album_media.insert().values(
                album_id=album.id,
                media_id=item.id,
                added_at=datetime.datetime.utcnow()
            )
        )

    db.commit()
    db.refresh(album)
    return album


# ==========================================
# Background Face Scanner State & Worker
# ==========================================
face_scanner_state = {
    "is_scanning": False,
    "stop_requested": False,
    "scan_mode": "target",
    "target_names": [],
    "matches_found": 0,
    "scanned_images": 0,
    "total_images": 0,
    "faces_found": 0,
    "people_count": 0,
    "current_file": None,
    "error": None,
    "last_scan_time": None
}

scanner_worker_thread: Optional[threading.Thread] = None


def _run_targeted_scanner_loop(
    target_person_ids: List[int],
    threshold: float = 0.48,
    batch_limit: Optional[int] = None
):
    from app.database import SessionLocal

    global face_scanner_state
    face_scanner_state["is_scanning"] = True
    face_scanner_state["stop_requested"] = False
    face_scanner_state["scan_mode"] = "target"
    face_scanner_state["matches_found"] = 0
    face_scanner_state["error"] = None

    db = SessionLocal()
    try:
        ensure_models()

        targets = db.query(Person).filter(Person.id.in_(target_person_ids)).all()
        if not targets:
            raise ValueError("No valid target people selected for face scan")

        for t in targets:
            t.in_library = True
            t.is_ignored = False
        db.commit()

        target_names = [
            (t.name.strip() if t.name and t.name.strip() else f"Person {t.id}")
            for t in targets
        ]
        face_scanner_state["target_names"] = target_names

        target_centroids = get_known_people_centroids(db, include_ignored=False, person_ids=target_person_ids)
        if not target_centroids:
            raise ValueError("Selected people have no reference face embeddings to scan for")

        target_centroid_map = dict(target_centroids)

        # Step 1: Fast pre-match against already extracted non-ignored faces in DB
        target_id_set = set(target_person_ids)
        existing_faces = (
            db.query(Face)
            .outerjoin(Person, Person.id == Face.person_id)
            .filter(
                Face.is_ignored == False,
                (Face.person_id == None) | ((Face.person_id.notin_(target_person_ids)) & (Person.in_library == False))
            )
            .all()
        )
        pre_matched = 0
        for ef in existing_faces:
            if not ef.embedding:
                continue
            arr = np.frombuffer(ef.embedding, dtype=np.float32)
            best_pid = None
            best_sim = -1.0
            for p_id, centroid in target_centroids:
                sim = float(np.dot(arr, centroid))
                if sim > best_sim and sim >= threshold:
                    best_sim = sim
                    best_pid = p_id
            if best_pid is not None:
                ef.person_id = best_pid
                pre_matched += 1
                p_obj = db.query(Person).filter(Person.id == best_pid).first()
                if p_obj and not p_obj.cover_face_id:
                    p_obj.cover_face_id = ef.id
        if pre_matched > 0:
            db.commit()
            face_scanner_state["matches_found"] += pre_matched

        # Preload which media_ids already have matches for each target person
        already_matched: Dict[int, set] = {}
        for m_id, p_id in (
            db.query(Face.media_id, Face.person_id)
            .filter(Face.person_id.in_(target_person_ids), Face.is_ignored == False)
            .all()
        ):
            already_matched.setdefault(m_id, set()).add(p_id)

        total_images = db.query(MediaItem).filter(
            MediaItem.file_type == "image",
            MediaItem.is_deleted == False
        ).count()
        library_people_count = db.query(Person).filter(
            Person.in_library == True,
            Person.is_ignored == False
        ).count()

        face_scanner_state["total_images"] = total_images
        face_scanner_state["scanned_images"] = 0
        face_scanner_state["faces_found"] = db.query(Face).filter(Face.is_ignored == False).count()
        face_scanner_state["people_count"] = library_people_count

        print(f"[TargetFaceScanner] Scanning {total_images} images for {', '.join(target_names)}...")

        batch_size = 50
        last_id = None
        processed_in_run = 0

        while not face_scanner_state["stop_requested"]:
            q = db.query(MediaItem).filter(
                MediaItem.file_type == "image",
                MediaItem.is_deleted == False
            )
            if last_id is not None:
                q = q.filter(MediaItem.id < last_id)
            items = q.order_by(desc(MediaItem.id)).limit(batch_size).all()

            if not items:
                break

            last_id = items[-1].id

            for item in items:
                if face_scanner_state["stop_requested"]:
                    break

                face_scanner_state["scanned_images"] += 1
                matched_here = already_matched.get(item.id, set())
                if len(matched_here) >= len(target_id_set):
                    continue

                if not os.path.exists(item.file_path):
                    continue

                face_scanner_state["current_file"] = item.filename
                try:
                    detected = detect_faces_in_image(item.file_path)
                except Exception as e:
                    print(f"[TargetFaceScanner] Error scanning {item.filename}: {e}")
                    continue

                if detected:
                    existing_on_media = db.query(Face).filter(Face.media_id == item.id).all()
                    for det in detected:
                        feat_arr = np.frombuffer(det["embedding"], dtype=np.float32)
                        best_pid = None
                        best_sim = -1.0
                        for p_id, centroid in target_centroid_map.items():
                            sim = float(np.dot(feat_arr, centroid))
                            if sim > best_sim and sim >= threshold:
                                best_sim = sim
                                best_pid = p_id

                        # Only save faces that match the selected target person(s)
                        if best_pid is None:
                            continue

                        # Avoid duplicating an existing face box on the same photo
                        box = det["box"]
                        reused = None
                        for ef in existing_on_media:
                            if (
                                abs(ef.box_x - box[0]) < 0.05
                                and abs(ef.box_y - box[1]) < 0.05
                                and abs(ef.box_w - box[2]) < 0.05
                            ):
                                reused = ef
                                break

                        if reused:
                            if not reused.is_ignored and reused.person_id != best_pid:
                                reused.person_id = best_pid
                                face_scanner_state["matches_found"] += 1
                        else:
                            new_face = Face(
                                media_id=item.id,
                                person_id=best_pid,
                                box_x=box[0],
                                box_y=box[1],
                                box_w=box[2],
                                box_h=box[3],
                                score=det["score"],
                                embedding=det["embedding"],
                                is_ignored=False
                            )
                            db.add(new_face)
                            db.flush()
                            new_face.thumbnail_path = save_face_thumbnail(new_face.id, det["crop_bgr"])
                            existing_on_media.append(new_face)
                            face_scanner_state["matches_found"] += 1
                            face_scanner_state["faces_found"] += 1

                            person = db.query(Person).filter(Person.id == best_pid).first()
                            if person and not person.cover_face_id:
                                person.cover_face_id = new_face.id

                    db.commit()

                processed_in_run += 1
                if batch_limit and processed_in_run >= batch_limit:
                    face_scanner_state["stop_requested"] = True
                    break

        face_scanner_state["last_scan_time"] = datetime.datetime.utcnow().isoformat()
        print(f"[TargetFaceScanner] Finished. Matches found: {face_scanner_state['matches_found']}")
    except Exception as e:
        print(f"[TargetFaceScanner Error]: {e}")
        face_scanner_state["error"] = str(e)
    finally:
        face_scanner_state["is_scanning"] = False
        face_scanner_state["current_file"] = None
        db.close()


def _run_discover_scanner_loop(force_rescan: bool = False, batch_limit: Optional[int] = None):
    from app.database import SessionLocal

    global face_scanner_state
    face_scanner_state["is_scanning"] = True
    face_scanner_state["stop_requested"] = False
    face_scanner_state["scan_mode"] = "discover"
    face_scanner_state["target_names"] = []
    face_scanner_state["matches_found"] = 0
    face_scanner_state["error"] = None

    db = SessionLocal()
    try:
        ensure_models()

        if force_rescan:
            db.query(MediaItem).update({MediaItem.is_face_processed: False})
            db.commit()

        total_images = db.query(MediaItem).filter(
            MediaItem.file_type == "image",
            MediaItem.is_deleted == False
        ).count()
        processed_images = db.query(MediaItem).filter(
            MediaItem.file_type == "image",
            MediaItem.is_face_processed == True,
            MediaItem.is_deleted == False
        ).count()
        faces_count = db.query(Face).filter(Face.is_ignored == False).count()
        people_count = db.query(Person).filter(Person.in_library == True, Person.is_ignored == False).count()

        face_scanner_state["total_images"] = total_images
        face_scanner_state["scanned_images"] = processed_images
        face_scanner_state["faces_found"] = faces_count
        face_scanner_state["people_count"] = people_count

        batch_size = 50
        processed_in_run = 0
        known_centroids = get_known_people_centroids(db, include_ignored=False)
        ignored_centroids = get_ignored_centroids(db)

        while not face_scanner_state["stop_requested"]:
            items = (
                db.query(MediaItem)
                .filter(
                    MediaItem.file_type == "image",
                    MediaItem.is_face_processed == False,
                    MediaItem.is_deleted == False
                )
                .order_by(desc(MediaItem.id))
                .limit(batch_size)
                .all()
            )
            if not items:
                break

            for item in items:
                if face_scanner_state["stop_requested"]:
                    break

                face_scanner_state["current_file"] = item.filename
                new_faces = process_single_media(
                    db,
                    item,
                    known_people_centroids=known_centroids,
                    ignored_centroids=ignored_centroids
                )
                non_ignored_new = [f for f in new_faces if not f.is_ignored]
                face_scanner_state["scanned_images"] += 1
                face_scanner_state["faces_found"] += len(non_ignored_new)
                face_scanner_state["matches_found"] += len(non_ignored_new)
                processed_in_run += 1

                if batch_limit and processed_in_run >= batch_limit:
                    face_scanner_state["stop_requested"] = True
                    break

            if processed_in_run > 0 and processed_in_run % 100 == 0:
                cluster_unassigned_faces(db)
                known_centroids = get_known_people_centroids(db, include_ignored=False)
                ignored_centroids = get_ignored_centroids(db)

        cluster_unassigned_faces(db)
        face_scanner_state["people_count"] = db.query(Person).filter(
            Person.in_library == True,
            Person.is_ignored == False
        ).count()
        face_scanner_state["last_scan_time"] = datetime.datetime.utcnow().isoformat()

    except Exception as e:
        print(f"[DiscoverFaceScanner Error]: {e}")
        face_scanner_state["error"] = str(e)
    finally:
        face_scanner_state["is_scanning"] = False
        face_scanner_state["current_file"] = None
        db.close()


def start_face_scanner(
    force_rescan: bool = False,
    batch_limit: Optional[int] = None,
    mode: str = "discover",
    person_ids: Optional[List[int]] = None,
    threshold: float = 0.48
) -> bool:
    """Start targeted or discovery face scanner in a background daemon thread."""
    global scanner_worker_thread, face_scanner_state
    if face_scanner_state["is_scanning"]:
        return False

    if mode == "target" or (person_ids is not None and len(person_ids) > 0):
        scanner_worker_thread = threading.Thread(
            target=_run_targeted_scanner_loop,
            args=(person_ids or [], threshold, batch_limit),
            daemon=True
        )
    else:
        scanner_worker_thread = threading.Thread(
            target=_run_discover_scanner_loop,
            args=(force_rescan, batch_limit),
            daemon=True
        )
    scanner_worker_thread.start()
    return True


def stop_face_scanner() -> bool:
    """Request face scanner to stop gracefully."""
    global face_scanner_state
    if not face_scanner_state["is_scanning"]:
        return False
    face_scanner_state["stop_requested"] = True
    return True


def get_face_scanner_status() -> Dict[str, Any]:
    """Get current scanner status and statistics."""
    global face_scanner_state
    total = face_scanner_state["total_images"]
    scanned = face_scanner_state["scanned_images"]
    pct = round((scanned / total * 100.0), 1) if total > 0 else 0.0

    return {
        "is_scanning": face_scanner_state["is_scanning"],
        "stop_requested": face_scanner_state["stop_requested"],
        "scan_mode": face_scanner_state["scan_mode"],
        "target_names": face_scanner_state["target_names"],
        "matches_found": face_scanner_state["matches_found"],
        "scanned_images": scanned,
        "total_images": total,
        "progress_percent": pct,
        "faces_found": face_scanner_state["faces_found"],
        "people_count": face_scanner_state["people_count"],
        "candidate_count": 0,
        "ignored_count": 0,
        "current_file": face_scanner_state["current_file"],
        "error": face_scanner_state["error"],
        "last_scan_time": face_scanner_state["last_scan_time"]
    }
