import os
import shutil
import tempfile
from pathlib import Path
from pydantic_settings import BaseSettings

def get_default_temp_root() -> Path:
    """Return per-user Windows Temp app directory outside the repository."""
    return Path(tempfile.gettempdir()).resolve() / "nirva-photos"

_TEMP_ROOT = get_default_temp_root()

class Settings(BaseSettings):
    APP_NAME: str = "Nirva Photos"
    VERSION: str = "1.0.0"
    
    # Base paths
    BASE_DIR: Path = Path(__file__).resolve().parent.parent
    ROOT_DIR: Path = BASE_DIR.parent
    
    # Configurable paths - default to user's photo backup drive E:/Backup
    MEDIA_ROOT: str = "E:/Backup"
    DATA_DIR: str = str(_TEMP_ROOT)
    THUMBNAILS_DIR: str = str(_TEMP_ROOT / "thumbnails")
    FACES_DIR: str = str(_TEMP_ROOT / "faces")
    MODELS_DIR: str = str(_TEMP_ROOT / "models")
    TEMP_DIR: str = str(_TEMP_ROOT / "tmp")
    
    # Server network
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    
    # Auth & Security
    JWT_SECRET: str = "nirva-photos-super-secret-key-production-2026"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 30  # 30 days
    ALLOW_REGISTRATION: bool = True
    
    # Scanner & Media processing
    AUTO_SCAN_MINUTES: int = 60
    THUMBNAIL_SIZE: int = 480
    THUMBNAIL_QUALITY: int = 85
    
    # Supported extensions
    SUPPORTED_IMAGE_EXTS: set = {
        ".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".tiff", ".tif", ".heic", ".heif", ".dng"
    }
    SUPPORTED_VIDEO_EXTS: set = {
        ".mp4", ".mkv", ".avi", ".mov", ".webm", ".m4v", ".wmv", ".flv", ".3gp", ".ts", ".mts"
    }
    
    # FFmpeg executable path
    FFMPEG_PATH: str = "ffmpeg"
    
    class Config:
        env_file = [
            str(Path(__file__).resolve().parent.parent / ".env"),
            str(Path(__file__).resolve().parent.parent.parent / ".env")
        ]
        extra = "ignore"

settings = Settings()

# Ensure data, cache, and temp directories exist in Windows Temp
os.makedirs(settings.DATA_DIR, exist_ok=True)
os.makedirs(settings.THUMBNAILS_DIR, exist_ok=True)
os.makedirs(settings.FACES_DIR, exist_ok=True)
os.makedirs(settings.MODELS_DIR, exist_ok=True)
os.makedirs(settings.TEMP_DIR, exist_ok=True)

# Detect ffmpeg path
if shutil.which("ffmpeg") is None:
    try:
        import imageio_ffmpeg
        settings.FFMPEG_PATH = imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        settings.FFMPEG_PATH = "ffmpeg"
else:
    settings.FFMPEG_PATH = "ffmpeg"

def get_media_root() -> Path:
    """Return resolved Path to MEDIA_ROOT, checking AppSetting override first."""
    try:
        from app.database import SessionLocal
        from app.models import AppSetting
        db = SessionLocal()
        s = db.query(AppSetting).filter(AppSetting.key == "media_root").first()
        db.close()
        if s and s.value:
            p = Path(s.value).resolve()
            if p.exists():
                return p
    except Exception:
        pass

    p = Path(settings.MEDIA_ROOT).resolve()
    if not p.exists():
        fallback = Path("D:/Media").resolve()
        if fallback.exists():
            return fallback
    return p
