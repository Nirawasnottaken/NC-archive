import os
import re
import hashlib
import datetime
import mimetypes
from pathlib import Path
from typing import Optional, Dict, Any, Tuple
from PIL import Image, ExifTags
Image.MAX_IMAGE_PIXELS = None
import cv2
from sqlalchemy.orm import Session

from app.config import settings, get_media_root
from app.models import MediaItem
from app.thumbnails import (
    generate_image_thumbnail,
    generate_video_thumbnail,
    get_thumbnail_relpath
)

# Global scanner state
scanner_state = {
    "is_scanning": False,
    "current_file": "",
    "scanned_count": 0,
    "new_count": 0,
    "updated_count": 0,
    "missing_count": 0,
    "last_scan_time": None
}

def extract_date_from_text(text: str) -> Optional[datetime.datetime]:
    """Extract dates from filenames or folder names like 20140905_184930, 2025 02 25, Narzo 50i 7-6-2025, or 2018."""
    if not text:
        return None

    # 1. YYYYMMDD_HHMMSS or YYYYMMDD (e.g. 20140905_184930, IMG_20180103_155058, IMG-20200512-WA0001)
    m1 = re.search(r'(20\d\d|19[89]\d)(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:_([01]\d|2[0-3])([0-5]\d)([0-5]\d))?', text)
    if m1:
        y, m, d = int(m1.group(1)), int(m1.group(2)), int(m1.group(3))
        hh = int(m1.group(4)) if m1.group(4) else 12
        mm = int(m1.group(5)) if m1.group(5) else 0
        ss = int(m1.group(6)) if m1.group(6) else 0
        try:
            return datetime.datetime(y, m, d, hh, mm, ss)
        except Exception:
            pass

    # 2. YYYY-MM-DD or YYYY_MM_DD or YYYY.MM.DD or YYYY MM DD (e.g. redmi 12 5g 2025 02 25)
    m2 = re.search(r'(20\d\d|19[89]\d)[-_/.\s](0[1-9]|1[0-2])[-_/.\s](0[1-9]|[12]\d|3[01])', text)
    if m2:
        y, m, d = int(m2.group(1)), int(m2.group(2)), int(m2.group(3))
        try:
            return datetime.datetime(y, m, d, 12, 0, 0)
        except Exception:
            pass

    # 3. D-M-YYYY or DD-MM-YYYY (e.g. Narzo 50i 7-6-2025)
    m3 = re.search(r'(0?[1-9]|[12]\d|3[01])[-_/](0?[1-9]|1[0-2])[-_/](20\d\d|19[89]\d)', text)
    if m3:
        d, m, y = int(m3.group(1)), int(m3.group(2)), int(m3.group(3))
        try:
            return datetime.datetime(y, m, d, 12, 0, 0)
        except Exception:
            pass

    # 4. Standalone Year (e.g. folder '2014', '2015', 'WhatsApp Video 2021', 'school 2020')
    m4 = re.search(r'\b(20[0-2]\d|19[89]\d)\b', text)
    if m4:
        y = int(m4.group(1))
        return datetime.datetime(y, 1, 1, 12, 0, 0)

    return None

def resolve_best_date(
    filename: str,
    folder_rel: str,
    exif_date: Optional[datetime.datetime],
    mtime: datetime.datetime
) -> datetime.datetime:
    """Intelligently determine capture date using EXIF, filename patterns, and folder names."""
    # 1. Trust valid EXIF date (between 1990 and 2030)
    if exif_date and 1990 <= exif_date.year <= 2030:
        return exif_date

    # 2. Check filename for exact date pattern
    file_date = extract_date_from_text(filename)
    if file_date and 1990 <= file_date.year <= 2030:
        return file_date

    # 3. Check folder path for date or year pattern (e.g. 2017, Narzo 50i 7-6-2025)
    folder_date = extract_date_from_text(folder_rel)
    if folder_date and 1990 <= folder_date.year <= 2030:
        return folder_date

    # 4. Fallback to file system mtime
    return mtime

def calculate_sha256(file_path: str, chunk_size: int = 65536) -> str:
    """Standard streaming SHA-256."""
    sha256 = hashlib.sha256()
    with open(file_path, "rb") as f:
        while chunk := f.read(chunk_size):
            sha256.update(chunk)
    return sha256.hexdigest()

def calculate_fast_hash(file_path: str, file_size: int) -> str:
    """Fast composite SHA-256 hash suitable for 50,000+ files without disk saturation."""
    sha256 = hashlib.sha256()
    sha256.update(str(file_size).encode())

    # For files <= 2MB, hash entire file
    if file_size <= 2 * 1024 * 1024:
        with open(file_path, "rb") as f:
            while chunk := f.read(65536):
                sha256.update(chunk)
    else:
        # Sample first 64KB, middle 64KB, and last 64KB
        with open(file_path, "rb") as f:
            sha256.update(f.read(65536))
            f.seek(file_size // 2)
            sha256.update(f.read(65536))
            f.seek(max(0, file_size - 65536))
            sha256.update(f.read(65536))
            
    return sha256.hexdigest()

def parse_exif_date(date_str: str) -> Optional[datetime.datetime]:
    if not date_str:
        return None
    try:
        return datetime.datetime.strptime(date_str[:19], "%Y:%m:%d %H:%M:%S")
    except Exception:
        try:
            return datetime.datetime.fromisoformat(date_str)
        except Exception:
            return None

def extract_image_metadata(file_path: str) -> Dict[str, Any]:
    meta: Dict[str, Any] = {
        "width": None,
        "height": None,
        "date_taken": None,
        "camera_make": None,
        "camera_model": None,
        "lens_model": None,
        "iso": None,
        "exposure_time": None,
        "focal_length": None,
    }
    try:
        with Image.open(file_path) as img:
            meta["width"], meta["height"] = img.size
            exif_raw = img._getexif() if hasattr(img, "_getexif") and callable(img._getexif) else None
            if exif_raw:
                exif = {ExifTags.TAGS.get(k, k): v for k, v in exif_raw.items()}
                raw_date = exif.get("DateTimeOriginal") or exif.get("DateTimeDigitized") or exif.get("DateTime")
                if raw_date and isinstance(raw_date, str):
                    meta["date_taken"] = parse_exif_date(raw_date)
                    
                meta["camera_make"] = str(exif.get("Make")).strip() if exif.get("Make") else None
                meta["camera_model"] = str(exif.get("Model")).strip() if exif.get("Model") else None
                meta["lens_model"] = str(exif.get("LensModel")).strip() if exif.get("LensModel") else None
                
                iso = exif.get("ISOSpeedRatings") or exif.get("PhotographicSensitivity")
                if iso:
                    meta["iso"] = int(iso) if isinstance(iso, (int, float)) else None
                    
                exp = exif.get("ExposureTime")
                if exp:
                    meta["exposure_time"] = f"1/{round(1/exp)}" if (isinstance(exp, float) and 0 < exp < 1) else str(exp)
                    
                fl = exif.get("FocalLength")
                if fl:
                    meta["focal_length"] = float(fl)
    except Exception:
        pass
        
    return meta

def extract_video_metadata(file_path: str) -> Dict[str, Any]:
    meta: Dict[str, Any] = {
        "width": None,
        "height": None,
        "duration": None,
        "fps": None,
        "date_taken": None
    }
    try:
        cap = cv2.VideoCapture(file_path)
        if cap.isOpened():
            meta["width"] = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
            meta["height"] = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
            fps = cap.get(cv2.CAP_PROP_FPS) or 0.0
            meta["fps"] = round(fps, 2) if fps > 0 else None
            frame_count = cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0.0
            if fps > 0 and frame_count > 0:
                meta["duration"] = round(frame_count / fps, 2)
            cap.release()
    except Exception:
        pass
    return meta

def scan_media_directory(db: Session, force_rehash: bool = False):
    """
    Recursively scans MEDIA_ROOT without modifying or moving original files.
    Extracts dates using EXIF, filenames, and folder names.
    """
    global scanner_state
    if scanner_state["is_scanning"]:
        return scanner_state

    scanner_state["is_scanning"] = True
    scanner_state["scanned_count"] = 0
    scanner_state["new_count"] = 0
    scanner_state["updated_count"] = 0
    scanner_state["missing_count"] = 0

    media_root = get_media_root()
    media_root_str = str(media_root)

    try:
        seen_paths = set()
        
        # Load existing paths into memory for fast O(1) checks across 40k+ items
        existing_map = {}
        for row in db.query(MediaItem.file_path, MediaItem.date_modified, MediaItem.file_size, MediaItem.id).all():
            existing_map[row[0]] = (row[1], row[2], row[3])

        batch_count = 0

        for root, dirs, files in os.walk(media_root_str):
            # Skip hidden folders
            dirs[:] = [d for d in dirs if not d.startswith(".") and not d.startswith("$")]
            
            folder_rel = os.path.relpath(root, media_root_str).replace("\\", "/")
            if folder_rel == ".":
                folder_rel = "Root"

            for file in files:
                if file.startswith("."):
                    continue
                    
                full_path = os.path.abspath(os.path.join(root, file))
                ext = Path(file).suffix.lower()
                
                is_image = ext in settings.SUPPORTED_IMAGE_EXTS
                is_video = ext in settings.SUPPORTED_VIDEO_EXTS
                
                if not (is_image or is_video):
                    continue
                    
                seen_paths.add(full_path)
                scanner_state["current_file"] = file
                scanner_state["scanned_count"] += 1

                try:
                    stat = os.stat(full_path)
                    mtime = datetime.datetime.fromtimestamp(stat.st_mtime)
                    file_size = stat.st_size
                except Exception:
                    continue

                rel_path = os.path.relpath(full_path, media_root_str).replace("\\", "/")

                # Check if already indexed and unchanged
                if full_path in existing_map and not force_rehash:
                    db_mtime, db_size, item_id = existing_map[full_path]
                    if db_mtime == mtime and db_size == file_size:
                        continue

                mime_type, _ = mimetypes.guess_type(full_path)
                if not mime_type:
                    mime_type = "image/jpeg" if is_image else "video/mp4"

                # Calculate fast hash
                file_hash = calculate_fast_hash(full_path, file_size)
                thumb_rel = get_thumbnail_relpath(file_hash)

                # Extract metadata & smart date resolution
                meta = extract_image_metadata(full_path) if is_image else extract_video_metadata(full_path)
                date_taken = resolve_best_date(
                    filename=file,
                    folder_rel=folder_rel,
                    exif_date=meta.get("date_taken"),
                    mtime=mtime
                )

                if full_path in existing_map:
                    # Update existing record
                    item = db.query(MediaItem).filter(MediaItem.file_path == full_path).first()
                    if item:
                        item.file_size = file_size
                        item.file_hash = file_hash
                        item.date_modified = mtime
                        item.date_taken = date_taken
                        item.width = meta.get("width")
                        item.height = meta.get("height")
                        item.duration = meta.get("duration")
                        item.fps = meta.get("fps")
                        item.thumbnail_path = thumb_rel
                        scanner_state["updated_count"] += 1
                else:
                    # Insert new media item
                    item = MediaItem(
                        file_path=full_path,
                        relative_path=rel_path,
                        filename=file,
                        folder_path=folder_rel,
                        file_type="image" if is_image else "video",
                        mime_type=mime_type,
                        file_size=file_size,
                        file_hash=file_hash,
                        width=meta.get("width"),
                        height=meta.get("height"),
                        duration=meta.get("duration"),
                        fps=meta.get("fps"),
                        thumbnail_path=thumb_rel,
                        date_taken=date_taken,
                        date_modified=mtime,
                        camera_make=meta.get("camera_make") if is_image else None,
                        camera_model=meta.get("camera_model") if is_image else None,
                        lens_model=meta.get("lens_model") if is_image else None,
                        iso=meta.get("iso") if is_image else None,
                        exposure_time=meta.get("exposure_time") if is_image else None,
                        focal_length=meta.get("focal_length") if is_image else None,
                        is_favorite=False,
                        is_deleted=False
                    )
                    db.add(item)
                    existing_map[full_path] = True
                    scanner_state["new_count"] += 1

                batch_count += 1
                if batch_count % 100 == 0:
                    try:
                        db.commit()
                    except Exception as commit_err:
                        db.rollback()
                        print(f"Batch commit notice: {commit_err}")

        try:
            db.commit()
        except Exception:
            db.rollback()
    except Exception as e:
        print(f"Error during scan: {e}")
        db.rollback()
    finally:
        scanner_state["is_scanning"] = False
        scanner_state["current_file"] = ""
        scanner_state["last_scan_time"] = datetime.datetime.utcnow()

    return scanner_state
