import os
import shutil
import mimetypes
import datetime
from pathlib import Path
from typing import List, Optional
from fastapi import APIRouter, Depends, UploadFile, File, Form, HTTPException, status
from sqlalchemy.orm import Session

from app.config import settings, get_media_root
from app.database import get_db
from app.models import MediaItem, User
from app.auth import get_optional_user
from app.scanner import (
    calculate_sha256,
    extract_image_metadata,
    extract_video_metadata
)
from app.thumbnails import (
    generate_image_thumbnail,
    generate_video_thumbnail,
    get_thumbnail_relpath
)

router = APIRouter(prefix="/api/upload", tags=["Upload"])

def get_unique_filename(target_dir: Path, original_filename: str) -> Path:
    p = target_dir / original_filename
    if not p.exists():
        return p
    stem = p.stem
    ext = p.suffix
    counter = 1
    while True:
        candidate = target_dir / f"{stem}_{counter}{ext}"
        if not candidate.exists():
            return candidate
        counter += 1

@router.post("")
async def upload_files(
    files: List[UploadFile] = File(...),
    destination_folder: str = Form("Uploads"),
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    media_root = get_media_root()
    
    # Sanitize destination folder
    dest_clean = destination_folder.strip().replace("..", "").lstrip("/\\")
    if not dest_clean or dest_clean == "Root":
        dest_dir = media_root
        folder_rel = "Root"
    else:
        dest_dir = (media_root / dest_clean).resolve()
        folder_rel = dest_clean.replace("\\", "/")

    # Path traversal protection
    try:
        dest_dir.relative_to(media_root)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid destination folder")

    dest_dir.mkdir(parents=True, exist_ok=True)

    results = []

    for file in files:
        filename = Path(file.filename).name
        ext = Path(filename).suffix.lower()
        is_image = ext in settings.SUPPORTED_IMAGE_EXTS
        is_video = ext in settings.SUPPORTED_VIDEO_EXTS

        if not (is_image or is_video):
            results.append({
                "filename": filename,
                "status": "error",
                "error": f"Unsupported file type: {ext}"
            })
            continue

        target_file_path = get_unique_filename(dest_dir, filename)

        # Stream save file to disk
        try:
            with open(target_file_path, "wb") as buffer:
                while chunk := await file.read(65536):
                    buffer.write(chunk)
        except Exception as e:
            results.append({
                "filename": filename,
                "status": "error",
                "error": f"Failed to save file: {e}"
            })
            continue

        # File stats
        stat = os.stat(target_file_path)
        mtime = datetime.datetime.fromtimestamp(stat.st_mtime)
        file_size = stat.st_size
        file_path_str = str(target_file_path)
        rel_path = os.path.relpath(file_path_str, str(media_root)).replace("\\", "/")

        mime_type, _ = mimetypes.guess_type(file_path_str)
        if not mime_type:
            mime_type = "image/jpeg" if is_image else "video/mp4"

        # SHA-256 hash
        file_hash = calculate_sha256(file_path_str)
        thumb_rel = get_thumbnail_relpath(file_hash)
        thumb_full = os.path.join(settings.THUMBNAILS_DIR, thumb_rel)

        # Extract metadata
        meta = extract_image_metadata(file_path_str) if is_image else extract_video_metadata(file_path_str)
        date_taken = meta.get("date_taken") or mtime

        # Generate thumbnail immediately
        if is_image:
            generate_image_thumbnail(file_path_str, thumb_full, settings.THUMBNAIL_SIZE, settings.THUMBNAIL_QUALITY)
        else:
            generate_video_thumbnail(file_path_str, thumb_full, 1.0, settings.THUMBNAIL_SIZE)

        # Save to database
        item = MediaItem(
            file_path=file_path_str,
            relative_path=rel_path,
            filename=target_file_path.name,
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
        db.commit()
        db.refresh(item)

        if is_image:
            try:
                import app.face_engine as face_engine
                face_engine.process_single_media(db, item)
            except Exception as e:
                print(f"[Upload Face Scan Error]: {e}")

        results.append({
            "id": item.id,
            "filename": item.filename,
            "relative_path": item.relative_path,
            "folder_path": item.folder_path,
            "file_type": item.file_type,
            "status": "success",
            "thumbnail_url": f"/api/media/{item.id}/thumbnail"
        })

    return {"uploaded": results}
