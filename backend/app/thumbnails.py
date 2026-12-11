import os
import subprocess
from pathlib import Path
from PIL import Image, ImageOps
Image.MAX_IMAGE_PIXELS = None
import cv2
from app.config import settings

def ensure_thumb_dir():
    os.makedirs(settings.THUMBNAILS_DIR, exist_ok=True)

def generate_image_thumbnail(
    source_path: str,
    dest_path: str,
    size: int = 480,
    quality: int = 85
) -> bool:
    """Generate high-quality thumbnail for an image, respecting EXIF orientation."""
    try:
        os.makedirs(os.path.dirname(dest_path), exist_ok=True)
        with Image.open(source_path) as img:
            # Transpose according to EXIF orientation
            img = ImageOps.exif_transpose(img)
            
            # Convert color space if necessary
            if img.mode in ("RGBA", "LA", "P"):
                # Handle alpha channel
                bg = Image.new("RGB", img.size, (255, 255, 255))
                if img.mode == "P":
                    img = img.convert("RGBA")
                if img.mode in ("RGBA", "LA"):
                    bg.paste(img, mask=img.split()[-1])
                img = bg
            elif img.mode != "RGB":
                img = img.convert("RGB")
            
            # Thumbnail keeps aspect ratio
            img.thumbnail((size, size), Image.Resampling.LANCZOS)
            
            # Save as WebP for optimal speed and size
            img.save(dest_path, "WEBP", quality=quality, method=4)
            return True
    except Exception as e:
        print(f"Error generating image thumbnail for {source_path}: {e}")
        return False

def generate_video_thumbnail(
    source_path: str,
    dest_path: str,
    time_offset: float = 1.0,
    size: int = 480
) -> bool:
    """Generate thumbnail frame for video using FFmpeg or OpenCV fallback."""
    os.makedirs(os.path.dirname(dest_path), exist_ok=True)
    
    # Try with FFmpeg first
    if settings.FFMPEG_PATH:
        try:
            cmd = [
                settings.FFMPEG_PATH,
                "-y",
                "-ss", str(time_offset),
                "-i", source_path,
                "-vframes", "1",
                "-vf", f"scale='min({size},iw)':-2",
                "-q:v", "3",
                dest_path
            ]
            result = subprocess.run(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=10,
                check=False
            )
            if result.returncode == 0 and os.path.exists(dest_path) and os.path.getsize(dest_path) > 0:
                return True
        except Exception as e:
            print(f"FFmpeg thumbnail error for {source_path}: {e}")

    # Fallback to OpenCV
    try:
        cap = cv2.VideoCapture(source_path)
        if not cap.isOpened():
            return False
            
        # Try seeking to time_offset seconds
        fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(fps * time_offset))
        ret, frame = cap.read()
        
        if not ret or frame is None:
            # Fallback to first frame
            cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
            ret, frame = cap.read()
            
        cap.release()
        
        if ret and frame is not None:
            rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            img = Image.fromarray(rgb_frame)
            img.thumbnail((size, size), Image.Resampling.LANCZOS)
            img.save(dest_path, "WEBP", quality=85)
            return True
    except Exception as e:
        print(f"OpenCV thumbnail error for {source_path}: {e}")
        
    return False

def get_thumbnail_relpath(file_hash: str) -> str:
    """Deterministic relative thumbnail path using hash prefixing."""
    prefix = file_hash[:2] if len(file_hash) >= 2 else "00"
    return f"{prefix}/{file_hash}.webp"
