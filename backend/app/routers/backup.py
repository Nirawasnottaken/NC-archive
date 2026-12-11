import os
import shutil
import uuid
import datetime
import mimetypes
from pathlib import Path
from typing import List, Optional
from fastapi import APIRouter, Depends, UploadFile, File, Form, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import desc, func

from app.config import settings, get_media_root
from app.database import get_db
from app.models import MediaItem, BackupLog, User
from app.schemas import (
    DuplicateCheckRequest,
    DuplicateCheckResponse,
    BackupLogOut
)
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

router = APIRouter(prefix="/api/backup", tags=["Backup"])

@router.post("/check-duplicates", response_model=DuplicateCheckResponse)
def check_duplicates(req: DuplicateCheckRequest, db: Session = Depends(get_db)):
    """Check list of client file SHA-256 hashes to skip already backed-up media."""
    if not req.file_hashes:
        return {"existing_hashes": []}

    # Query existing active media items with these hashes
    existing = (
        db.query(MediaItem.file_hash)
        .filter(MediaItem.file_hash.in_(req.file_hashes), MediaItem.is_deleted == False)
        .all()
    )
    existing_set = {h[0] for h in existing if h[0]}
    return {"existing_hashes": list(existing_set)}

@router.post("")
async def execute_backup(
    files: List[UploadFile] = File(...),
    device_name: str = Form("My Device"),
    destination_folder: str = Form("Backup"),
    session_id: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    media_root = get_media_root()
    sid = session_id or str(uuid.uuid4())

    # Build target directory: e.g. Backup/Pixel_8/2026-11
    now = datetime.datetime.utcnow()
    clean_dev = "".join(c for c in device_name if c.isalnum() or c in ("-", "_", " ")).strip() or "Device"
    clean_dest = destination_folder.strip().replace("..", "").lstrip("/\\") or "Backup"
    
    folder_rel = f"{clean_dest}/{clean_dev}/{now.strftime('%Y-%m')}"
    target_dir = (media_root / folder_rel).resolve()
    target_dir.mkdir(parents=True, exist_ok=True)

    backed_up_count = 0
    total_bytes = 0
    duplicates_skipped = 0

    for file in files:
        filename = Path(file.filename).name
        ext = Path(filename).suffix.lower()
        is_image = ext in settings.SUPPORTED_IMAGE_EXTS
        is_video = ext in settings.SUPPORTED_VIDEO_EXTS

        if not (is_image or is_video):
            continue

        # Save to Windows temp path to compute hash
        os.makedirs(settings.TEMP_DIR, exist_ok=True)
        temp_path = Path(settings.TEMP_DIR) / f".tmp_{filename}_{uuid.uuid4().hex[:8]}"
        try:
            with open(temp_path, "wb") as buffer:
                while chunk := await file.read(65536):
                    buffer.write(chunk)
        except Exception:
            if temp_path.exists():
                temp_path.unlink()
            continue

        file_hash = calculate_sha256(str(temp_path))

        # Check if already exists in DB
        existing_item = db.query(MediaItem).filter(
            MediaItem.file_hash == file_hash,
            MediaItem.is_deleted == False
        ).first()

        if existing_item:
            duplicates_skipped += 1
            if temp_path.exists():
                temp_path.unlink()
            continue

        # Move temp file to permanent destination
        target_path = target_dir / filename
        if target_path.exists():
            stem = target_path.stem
            target_path = target_dir / f"{stem}_{uuid.uuid4().hex[:6]}{ext}"
        
        shutil.move(str(temp_path), str(target_path))
        stat = os.stat(target_path)
        mtime = datetime.datetime.fromtimestamp(stat.st_mtime)
        file_size = stat.st_size
        file_path_str = str(target_path)
        rel_path = os.path.relpath(file_path_str, str(media_root)).replace("\\", "/")

        mime_type, _ = mimetypes.guess_type(file_path_str)
        if not mime_type:
            mime_type = "image/jpeg" if is_image else "video/mp4"

        thumb_rel = get_thumbnail_relpath(file_hash)
        thumb_full = os.path.join(settings.THUMBNAILS_DIR, thumb_rel)

        meta = extract_image_metadata(file_path_str) if is_image else extract_video_metadata(file_path_str)
        date_taken = meta.get("date_taken") or mtime

        if is_image:
            generate_image_thumbnail(file_path_str, thumb_full, settings.THUMBNAIL_SIZE, settings.THUMBNAIL_QUALITY)
        else:
            generate_video_thumbnail(file_path_str, thumb_full, 1.0, settings.THUMBNAIL_SIZE)

        item = MediaItem(
            file_path=file_path_str,
            relative_path=rel_path,
            filename=target_path.name,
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
        backed_up_count += 1
        total_bytes += file_size

    db.commit()

    # Log backup event
    log = BackupLog(
        session_id=sid,
        device_name=device_name,
        files_count=backed_up_count,
        total_bytes=total_bytes,
        duplicates_skipped=duplicates_skipped,
        status="completed",
        target_folder=folder_rel
    )
    db.add(log)
    db.commit()
    db.refresh(log)

    return {
        "status": "success",
        "session_id": sid,
        "files_count": backed_up_count,
        "total_bytes": total_bytes,
        "duplicates_skipped": duplicates_skipped,
        "target_folder": folder_rel
    }

@router.get("/history", response_model=List[BackupLogOut])
def get_backup_history(
    limit: int = 50,
    db: Session = Depends(get_db)
):
    logs = db.query(BackupLog).order_by(desc(BackupLog.created_at)).limit(limit).all()
    return logs

@router.get("/stats")
def get_backup_stats(db: Session = Depends(get_db)):
    total_backed = db.query(func.sum(BackupLog.files_count)).scalar() or 0
    total_bytes = db.query(func.sum(BackupLog.total_bytes)).scalar() or 0
    total_sessions = db.query(BackupLog).count()
    last_log = db.query(BackupLog).order_by(desc(BackupLog.created_at)).first()

    return {
        "total_files_backed_up": total_backed,
        "total_bytes_backed_up": total_bytes,
        "total_sessions": total_sessions,
        "last_backup_time": last_log.created_at if last_log else None,
        "last_device": last_log.device_name if last_log else None
    }
