import os
import psutil
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func, desc

from app.config import settings, get_media_root
from app.database import get_db
from app.models import MediaItem
from app.schemas import StorageStats
from app.routers.media import media_to_out

router = APIRouter(prefix="/api/storage", tags=["Storage"])

@router.get("", response_model=StorageStats)
def get_storage_stats(db: Session = Depends(get_db)):
    media_root = get_media_root()
    media_root_str = str(media_root)

    # Disk usage for the drive holding MEDIA_ROOT
    try:
        usage = psutil.disk_usage(media_root_str)
        total_disk = usage.total
        free_disk = usage.free
        used_disk = usage.used
        disk_percent = usage.percent
    except Exception:
        # Fallback
        total_disk = 100 * (1024**3)
        free_disk = 50 * (1024**3)
        used_disk = 50 * (1024**3)
        disk_percent = 50.0

    # Non-deleted media stats from database
    active_query = db.query(MediaItem).filter(MediaItem.is_deleted == False)

    total_count = active_query.count()
    media_bytes = active_query.with_entities(func.sum(MediaItem.file_size)).scalar() or 0

    photos_query = active_query.filter(MediaItem.file_type == "image")
    photos_count = photos_query.count()
    photos_bytes = photos_query.with_entities(func.sum(MediaItem.file_size)).scalar() or 0

    videos_query = active_query.filter(MediaItem.file_type == "video")
    videos_count = videos_query.count()
    videos_bytes = videos_query.with_entities(func.sum(MediaItem.file_size)).scalar() or 0

    folders_count = (
        db.query(func.count(func.distinct(MediaItem.folder_path)))
        .filter(MediaItem.is_deleted == False)
        .scalar() or 0
    )

    # Top 10 largest files
    largest_items = (
        active_query.order_by(desc(MediaItem.file_size))
        .limit(10)
        .all()
    )

    return {
        "total_disk_bytes": total_disk,
        "free_disk_bytes": free_disk,
        "used_disk_bytes": used_disk,
        "disk_percent": disk_percent,
        "media_bytes": media_bytes,
        "photos_bytes": photos_bytes,
        "videos_bytes": videos_bytes,
        "photos_count": photos_count,
        "videos_count": videos_count,
        "total_count": total_count,
        "folders_count": folders_count,
        "largest_files": [media_to_out(item) for item in largest_items]
    }
