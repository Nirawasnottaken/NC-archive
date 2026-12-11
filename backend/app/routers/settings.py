import os
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from sqlalchemy.orm import Session
from app.config import settings, get_media_root
from app.database import get_db, SessionLocal
from app.models import AppSetting, User
from app.schemas import SettingsUpdate
from app.auth import get_optional_user
from app.scanner import scan_media_directory

router = APIRouter(prefix="/api/settings", tags=["Settings"])

def get_setting_val(db: Session, key: str, default: str) -> str:
    s = db.query(AppSetting).filter(AppSetting.key == key).first()
    return s.value if s else default

def set_setting_val(db: Session, key: str, value: str):
    s = db.query(AppSetting).filter(AppSetting.key == key).first()
    if s:
        s.value = value
    else:
        s = AppSetting(key=key, value=value)
        db.add(s)
    db.commit()

@router.get("")
def get_settings(db: Session = Depends(get_db)):
    media_root = get_setting_val(db, "media_root", settings.MEDIA_ROOT)
    thumb_dir = settings.THUMBNAILS_DIR
    auto_scan = int(get_setting_val(db, "auto_scan_minutes", str(settings.AUTO_SCAN_MINUTES)))
    allow_reg = get_setting_val(db, "allow_registration", "true").lower() == "true"
    thumb_size = int(get_setting_val(db, "thumbnail_size", str(settings.THUMBNAIL_SIZE)))

    return {
        "media_root": media_root,
        "thumbnail_cache_dir": thumb_dir,
        "auto_scan_minutes": auto_scan,
        "allow_registration": allow_reg,
        "thumbnail_size": thumb_size,
        "ffmpeg_available": bool(settings.FFMPEG_PATH),
        "ffmpeg_path": settings.FFMPEG_PATH,
        "version": settings.VERSION
    }

def bg_rescan():
    db = SessionLocal()
    try:
        scan_media_directory(db, force_rehash=False)
    finally:
        db.close()

@router.put("")
def update_settings(
    update: SettingsUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    media_root_changed = False
    if update.media_root is not None:
        new_root = update.media_root.strip()
        if not os.path.exists(new_root):
            try:
                os.makedirs(new_root, exist_ok=True)
            except Exception as e:
                raise HTTPException(status_code=400, detail=f"Cannot create or access directory: {e}")
        
        old_root = get_setting_val(db, "media_root", settings.MEDIA_ROOT)
        if new_root != old_root:
            media_root_changed = True
            settings.MEDIA_ROOT = new_root
            set_setting_val(db, "media_root", new_root)

    if update.auto_scan_minutes is not None:
        set_setting_val(db, "auto_scan_minutes", str(update.auto_scan_minutes))
        settings.AUTO_SCAN_MINUTES = update.auto_scan_minutes

    if update.allow_registration is not None:
        set_setting_val(db, "allow_registration", "true" if update.allow_registration else "false")
        settings.ALLOW_REGISTRATION = update.allow_registration

    if update.thumbnail_size is not None:
        set_setting_val(db, "thumbnail_size", str(update.thumbnail_size))
        settings.THUMBNAIL_SIZE = update.thumbnail_size

    if media_root_changed:
        background_tasks.add_task(bg_rescan)

    return {
        "status": "settings_updated",
        "rescan_triggered": media_root_changed
    }
