import os
import urllib.request
import threading
import datetime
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

def detect_faces_in_image(image_path: str, max_dim: int = 1280) -> List[Dict[str, Any]]:
    """
    Detect faces in an image file.
    Returns list of dicts with:
      - 'score': float (confidence)
      - 'box': [box_x, box_y, box_w, box_h] (normalized 0.0 - 1.0)
      - 'embedding': bytes (128 float32 vector)
      - 'crop_bgr': cropped avatar image as BGR numpy array
    """
    if not os.path.exists(image_path):
        return []

    try:
        # Load with PIL to automatically correct EXIF orientation (portrait/landscape rotation)
        pil_img = Image.open(image_path)
        pil_img = ImageOps.exif_transpose(pil_img)
        if pil_img.mode != "RGB":
            pil_img = pil_img.convert("RGB")
        rgb_arr = np.array(pil_img)
        bgr_img = cv2.cvtColor(rgb_arr, cv2.COLOR_RGB2BGR)
    except Exception as e:
        print(f"[FaceEngine] Error reading image {image_path}: {e}")
        return []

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

        # Unscale coordinates back to original image
        fx = face[0] / scale
        fy = face[1] / scale
        fw = face[2] / scale
        fh = face[3] / scale

        # Normalized coordinates (clamped 0..1)
        norm_x = max(0.0, min(1.0, float(fx / w)))
        norm_y = max(0.0, min(1.0, float(fy / h)))
        norm_w = max(0.0, min(1.0, float(fw / w)))
        norm_h = max(0.0, min(1.0, float(fh / h)))

        # Extract face embedding with SFace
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

def save_face_thumbnail(face_id: int, crop_bgr: np.ndarray) -> str:
    """Save face crop as WebP in FACES_DIR and return filename."""
    filename = f"face_{face_id}.webp"
    full_path = os.path.join(FACES_DIR, filename)
    os.makedirs(os.path.dirname(full_path), exist_ok=True)
    cv2.imwrite(full_path, crop_bgr, [cv2.IMWRITE_WEBP_QUALITY, 85])
    return filename

def get_face_thumbnail_fullpath(stored_path: str) -> str:
    """Resolve stored face thumbnail path (legacy 'data/faces/face_X.webp' or 'face_X.webp') in FACES_DIR."""
    filename = os.path.basename(stored_path.replace("\\", "/"))
    return os.path.join(FACES_DIR, filename)

def get_known_people_centroids(db: Session) -> List[Tuple[int, np.ndarray]]:
    """Compute centroid embedding for all known people once."""
    centroids: List[Tuple[int, np.ndarray]] = []
    people_with_faces = db.query(Person).all()
    for p in people_with_faces:
        if p.faces:
            embs = [np.frombuffer(f.embedding, dtype=np.float32) for f in p.faces if f.embedding]
            if embs:
                centroid = np.mean(embs, axis=0)
                c_norm = np.linalg.norm(centroid)
                if c_norm > 0:
                    centroid = centroid / c_norm
                centroids.append((p.id, centroid))
    return centroids

def process_single_media(
    db: Session, 
    media_item: MediaItem, 
    known_people_centroids: Optional[List[Tuple[int, np.ndarray]]] = None
) -> List[Face]:
    """Detect and record faces for a single media item."""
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
        known_people_centroids = get_known_people_centroids(db)

    created_faces = []
    for item in detected:
        feat_arr = np.frombuffer(item["embedding"], dtype=np.float32)
        
        # Check matching against known people
        matched_person_id = None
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
            thumbnail_path=None
        )
        db.add(face)
        db.flush() # Populate face.id

        # Save face thumbnail WebP
        thumb_rel = save_face_thumbnail(face.id, item["crop_bgr"])
        face.thumbnail_path = thumb_rel
        created_faces.append(face)

        # If matched to a person and person has no cover face, set it
        if matched_person_id:
            person = db.query(Person).filter(Person.id == matched_person_id).first()
            if person and not person.cover_face_id:
                person.cover_face_id = face.id

    media_item.is_face_processed = True
    db.commit()
    return created_faces

def cluster_unassigned_faces(db: Session, distance_threshold: float = 0.48) -> int:
    """
    Cluster all unassigned faces (person_id is NULL) into People collections.
    Returns number of new Person entities created.
    """
    unassigned_faces = db.query(Face).filter(Face.person_id == None).all()
    if not unassigned_faces:
        return 0

    # Also include unnamed people's faces to allow refined clustering
    unnamed_people = db.query(Person).filter(Person.name == None).all()
    unnamed_person_ids = {p.id for p in unnamed_people}
    
    all_target_faces = list(unassigned_faces)
    if unnamed_person_ids:
        unnamed_faces = db.query(Face).filter(Face.person_id.in_(unnamed_person_ids)).all()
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
        # Precomputed cosine distance
        sim_matrix = cosine_similarity(X)
        dist_matrix = np.clip(1.0 - sim_matrix, 0.0, 2.0)
        clustering = AgglomerativeClustering(
            distance_threshold=distance_threshold,
            n_clusters=None,
            metric="precomputed",
            linkage="average"
        )
        labels = clustering.fit_predict(dist_matrix)

    # Group faces by cluster label
    clusters: Dict[int, List[Face]] = {}
    for idx, label in enumerate(labels):
        clusters.setdefault(int(label), []).append(valid_faces[idx])

    # Check against named people centroids first to absorb any faces into named people
    named_people = db.query(Person).filter(Person.name != None).all()
    named_centroids = []
    for np_person in named_people:
        p_embs = [np.frombuffer(f.embedding, dtype=np.float32) for f in np_person.faces if f.embedding]
        if p_embs:
            c = np.mean(p_embs, axis=0)
            c = c / np.linalg.norm(c)
            named_centroids.append((np_person, c))

    created_people_count = 0

    for label, cluster_faces in clusters.items():
        # Compute cluster centroid
        c_embs = [np.frombuffer(f.embedding, dtype=np.float32) for f in cluster_faces if f.embedding]
        cluster_centroid = np.mean(c_embs, axis=0)
        cluster_centroid = cluster_centroid / np.linalg.norm(cluster_centroid)

        # Check if matches named person
        matched_named_person = None
        best_sim = -1.0
        for np_person, centroid in named_centroids:
            sim = float(np.dot(cluster_centroid, centroid))
            if sim > best_sim and sim >= distance_threshold:
                best_sim = sim
                matched_named_person = np_person

        if matched_named_person:
            # Assign cluster to this named person
            for f in cluster_faces:
                f.person_id = matched_named_person.id
            if not matched_named_person.cover_face_id and cluster_faces:
                best_face = max(cluster_faces, key=lambda x: x.score)
                matched_named_person.cover_face_id = best_face.id
            continue

        # Check if any face in the cluster already belonged to an unnamed person
        existing_person_id = None
        for f in cluster_faces:
            if f.person_id and f.person_id in unnamed_person_ids:
                existing_person_id = f.person_id
                break

        if existing_person_id:
            person = db.query(Person).filter(Person.id == existing_person_id).first()
        else:
            person = None

        if not person:
            person = Person(name=None)
            db.add(person)
            db.flush()
            created_people_count += 1

        # Assign faces to this person
        for f in cluster_faces:
            f.person_id = person.id

        # Pick highest scoring face as cover face
        best_face = max(cluster_faces, key=lambda x: x.score)
        person.cover_face_id = best_face.id
        person.updated_at = datetime.datetime.utcnow()

    # Clean up empty unnamed people
    for p_id in unnamed_person_ids:
        p = db.query(Person).filter(Person.id == p_id).first()
        if p and len(p.faces) == 0:
            db.delete(p)

    db.commit()
    return created_people_count

def merge_people(db: Session, source_person_id: int, target_person_id: int) -> bool:
    """Merge source person into target person and delete source person."""
    if source_person_id == target_person_id:
        return False

    source = db.query(Person).filter(Person.id == source_person_id).first()
    target = db.query(Person).filter(Person.id == target_person_id).first()
    if not source or not target:
        return False

    # Move faces
    for face in source.faces:
        face.person_id = target.id

    # If target has no cover face, use source cover face
    if not target.cover_face_id and source.cover_face_id:
        target.cover_face_id = source.cover_face_id

    # If source had a name and target didn't, adopt source name
    if source.name and not target.name:
        target.name = source.name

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

    # Get distinct media items
    media_query = (
        db.query(MediaItem)
        .join(Face, Face.media_id == MediaItem.id)
        .filter(Face.person_id == person_id, MediaItem.is_deleted == False)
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
    "scanned_images": 0,
    "total_images": 0,
    "faces_found": 0,
    "people_count": 0,
    "current_file": None,
    "error": None,
    "last_scan_time": None
}

scanner_worker_thread: Optional[threading.Thread] = None

def _run_scanner_loop(force_rescan: bool = False, batch_limit: Optional[int] = None):
    from app.database import SessionLocal

    global face_scanner_state
    face_scanner_state["is_scanning"] = True
    face_scanner_state["stop_requested"] = False
    face_scanner_state["error"] = None

    db = SessionLocal()
    try:
        ensure_models()

        if force_rescan:
            print("[FaceScanner] Force rescan requested: Resetting face processed flags...")
            db.query(MediaItem).update({MediaItem.is_face_processed: False})
            db.commit()

        # Count total images and already processed
        total_images = db.query(MediaItem).filter(
            MediaItem.file_type == "image", 
            MediaItem.is_deleted == False
        ).count()

        processed_images = db.query(MediaItem).filter(
            MediaItem.file_type == "image", 
            MediaItem.is_face_processed == True,
            MediaItem.is_deleted == False
        ).count()

        faces_count = db.query(Face).count()
        people_count = db.query(Person).count()

        face_scanner_state["total_images"] = total_images
        face_scanner_state["scanned_images"] = processed_images
        face_scanner_state["faces_found"] = faces_count
        face_scanner_state["people_count"] = people_count

        print(f"[FaceScanner] Starting scan: {processed_images}/{total_images} processed, {faces_count} faces, {people_count} people.")

        batch_size = 50
        processed_in_run = 0

        known_centroids = get_known_people_centroids(db)

        while not face_scanner_state["stop_requested"]:
            # Query next batch of unscanned images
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
                print("[FaceScanner] No more unscanned images found.")
                break

            for item in items:
                if face_scanner_state["stop_requested"]:
                    break

                face_scanner_state["current_file"] = item.filename
                new_faces = process_single_media(db, item, known_people_centroids=known_centroids)
                
                face_scanner_state["scanned_images"] += 1
                face_scanner_state["faces_found"] += len(new_faces)
                processed_in_run += 1

                if batch_limit and processed_in_run >= batch_limit:
                    print(f"[FaceScanner] Reached batch limit of {batch_limit} items.")
                    face_scanner_state["stop_requested"] = True
                    break

            # Run periodic clustering every 100 images
            if processed_in_run % 100 == 0:
                new_people = cluster_unassigned_faces(db)
                known_centroids = get_known_people_centroids(db)
                face_scanner_state["people_count"] = db.query(Person).count()
                print(f"[FaceScanner] Progress: {face_scanner_state['scanned_images']}/{total_images} images. Faces: {face_scanner_state['faces_found']}, People: {face_scanner_state['people_count']}")

        # Final clustering run
        print("[FaceScanner] Running final face clustering...")
        cluster_unassigned_faces(db)
        face_scanner_state["people_count"] = db.query(Person).count()
        face_scanner_state["last_scan_time"] = datetime.datetime.utcnow().isoformat()
        print(f"[FaceScanner] Scan finished: {face_scanner_state['scanned_images']} images scanned, {face_scanner_state['faces_found']} faces, {face_scanner_state['people_count']} people.")

    except Exception as e:
        print(f"[FaceScanner Error]: {e}")
        face_scanner_state["error"] = str(e)
    finally:
        face_scanner_state["is_scanning"] = False
        face_scanner_state["current_file"] = None
        db.close()

def start_face_scanner(force_rescan: bool = False, batch_limit: Optional[int] = None) -> bool:
    """Start face scanner in a background daemon thread."""
    global scanner_worker_thread, face_scanner_state
    if face_scanner_state["is_scanning"]:
        return False

    scanner_worker_thread = threading.Thread(
        target=_run_scanner_loop,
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
        "scanned_images": scanned,
        "total_images": total,
        "progress_percent": pct,
        "faces_found": face_scanner_state["faces_found"],
        "people_count": face_scanner_state["people_count"],
        "current_file": face_scanner_state["current_file"],
        "error": face_scanner_state["error"],
        "last_scan_time": face_scanner_state["last_scan_time"]
    }
