import os
import re
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, status, Query, Request, Response
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import desc, asc

from app.config import settings, get_media_root
from app.database import get_db
from app.models import MediaItem, User
from app.schemas import MediaItemOut, MediaListResponse, MediaBatchUpdate
from app.auth import get_optional_user, get_current_user
from app.thumbnails import (
    generate_image_thumbnail,
    generate_video_thumbnail,
    get_thumbnail_relpath
)

router = APIRouter(prefix="/api/media", tags=["Media"])

def media_to_out(item: MediaItem) -> dict:
    return {
        "id": item.id,
        "filename": item.filename,
        "relative_path": item.relative_path,
        "folder_path": item.folder_path,
        "file_type": item.file_type,
        "mime_type": item.mime_type,
        "file_size": item.file_size,
        "file_hash": item.file_hash,
        "width": item.width,
        "height": item.height,
        "duration": item.duration,
        "fps": item.fps,
        "date_taken": item.date_taken,
        "date_modified": item.date_modified,
        "camera_make": item.camera_make,
        "camera_model": item.camera_model,
        "lens_model": item.lens_model,
        "iso": item.iso,
        "exposure_time": item.exposure_time,
        "focal_length": item.focal_length,
        "is_favorite": item.is_favorite,
        "is_deleted": item.is_deleted,
        "thumbnail_url": f"/api/media/{item.id}/thumbnail",
        "original_url": f"/api/media/{item.id}/original"
    }

@router.get("", response_model=MediaListResponse)
def list_media(
    page: int = Query(1, ge=1),
    limit: int = Query(60, ge=1, le=500),
    folder: Optional[str] = Query(None),
    file_type: Optional[str] = Query(None),
    favorites_only: bool = Query(False),
    deleted: bool = Query(False),
    sort: str = Query("newest"), # newest, oldest, largest, name, recently_added
    album_id: Optional[int] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    query = db.query(MediaItem).filter(MediaItem.is_deleted == deleted)

    if folder:
        # Match folder or subfolders
        if folder == "Root":
            query = query.filter(MediaItem.folder_path == "Root")
        else:
            query = query.filter(
                (MediaItem.folder_path == folder) | 
                (MediaItem.folder_path.like(f"{folder}/%"))
            )

    if file_type:
        query = query.filter(MediaItem.file_type == file_type)

    if favorites_only:
        query = query.filter(MediaItem.is_favorite == True)

    if album_id:
        from app.models import Album
        album = db.query(Album).filter(Album.id == album_id).first()
        if not album:
            raise HTTPException(status_code=404, detail="Album not found")
        query = query.filter(MediaItem.albums.any(id=album_id))

    if search:
        s = f"%{search}%"
        query = query.filter(
            (MediaItem.filename.like(s)) |
            (MediaItem.folder_path.like(s)) |
            (MediaItem.camera_make.like(s)) |
            (MediaItem.camera_model.like(s))
        )

    # Sorting
    if sort == "newest":
        # Group primarily by date_taken or date_modified
        query = query.order_by(desc(MediaItem.date_taken), desc(MediaItem.id))
    elif sort == "oldest":
        query = query.order_by(asc(MediaItem.date_taken), asc(MediaItem.id))
    elif sort == "largest":
        query = query.order_by(desc(MediaItem.file_size))
    elif sort == "name":
        query = query.order_by(asc(MediaItem.filename))
    elif sort == "recently_added":
        query = query.order_by(desc(MediaItem.created_at))
    else:
        query = query.order_by(desc(MediaItem.date_taken), desc(MediaItem.id))

    total = query.count()
    offset = (page - 1) * limit
    items = query.offset(offset).limit(limit).all()

    return {
        "items": [media_to_out(item) for item in items],
        "total": total,
        "page": page,
        "limit": limit,
        "has_more": (offset + len(items)) < total
    }

@router.get("/{media_id}", response_model=MediaItemOut)
def get_media_item(
    media_id: int,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    item = db.query(MediaItem).filter(MediaItem.id == media_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Media item not found")
    return media_to_out(item)

@router.get("/{media_id}/thumbnail")
def get_thumbnail(
    media_id: int,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    item = db.query(MediaItem).filter(MediaItem.id == media_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Media item not found")

    thumb_full = None
    if item.thumbnail_path:
        thumb_full = os.path.join(settings.THUMBNAILS_DIR, item.thumbnail_path)

    # Check if thumbnail exists on disk; if not, generate it on the fly
    if not thumb_full or not os.path.exists(thumb_full) or os.path.getsize(thumb_full) == 0:
        if not os.path.exists(item.file_path):
            raise HTTPException(status_code=404, detail="Original media file not found")
        
        rel_thumb = get_thumbnail_relpath(item.file_hash or str(item.id))
        thumb_full = os.path.join(settings.THUMBNAILS_DIR, rel_thumb)
        
        success = False
        if item.file_type == "image":
            success = generate_image_thumbnail(item.file_path, thumb_full, settings.THUMBNAIL_SIZE, settings.THUMBNAIL_QUALITY)
        else:
            success = generate_video_thumbnail(item.file_path, thumb_full, 1.0, settings.THUMBNAIL_SIZE)

        if success:
            item.thumbnail_path = rel_thumb
            db.commit()
        else:
            # Fallback: if thumbnail generation failed and it's an image, return original
            if item.file_type == "image":
                return FileResponse(item.file_path, media_type=item.mime_type)
            raise HTTPException(status_code=500, detail="Thumbnail generation failed")

    return FileResponse(
        thumb_full,
        media_type="image/webp",
        headers={"Cache-Control": "public, max-age=31536000, immutable"}
    )

def send_file_range(file_path: str, range_header: str, mime_type: str):
    file_size = os.path.getsize(file_path)
    
    # Parse range header: e.g. bytes=0-1048576 or bytes=500000-
    range_match = re.match(r"bytes=(\d+)-(\d*)", range_header)
    if not range_match:
        return FileResponse(file_path, media_type=mime_type)
        
    start = int(range_match.group(1))
    end_str = range_match.group(2)
    end = int(end_str) if end_str else file_size - 1
    
    if start >= file_size or end >= file_size or start > end:
        return Response(
            status_code=status.HTTP_416_REQUESTED_RANGE_NOT_SATISFIABLE,
            headers={"Content-Range": f"bytes */{file_size}"}
        )
        
    chunk_length = end - start + 1
    
    def file_stream():
        with open(file_path, "rb") as f:
            f.seek(start)
            remaining = chunk_length
            while remaining > 0:
                chunk_size = min(65536, remaining)
                data = f.read(chunk_size)
                if not data:
                    break
                remaining -= len(data)
                yield data

    headers = {
        "Content-Range": f"bytes {start}-{end}/{file_size}",
        "Accept-Ranges": "bytes",
        "Content-Length": str(chunk_length),
        "Content-Type": mime_type,
    }
    return StreamingResponse(
        file_stream(),
        status_code=status.HTTP_206_PARTIAL_CONTENT,
        headers=headers
    )

@router.get("/{media_id}/original")
def get_original(
    media_id: int,
    request: Request,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    item = db.query(MediaItem).filter(MediaItem.id == media_id).first()
    if not item or not os.path.exists(item.file_path):
        raise HTTPException(status_code=404, detail="File not found")

    # Range request support for videos and audio
    range_header = request.headers.get("Range")
    if range_header and item.file_type == "video":
        return send_file_range(item.file_path, range_header, item.mime_type)

    return FileResponse(
        item.file_path,
        media_type=item.mime_type,
        headers={"Accept-Ranges": "bytes"}
    )

@router.get("/{media_id}/download")
def download_media(
    media_id: int,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    item = db.query(MediaItem).filter(MediaItem.id == media_id).first()
    if not item or not os.path.exists(item.file_path):
        raise HTTPException(status_code=404, detail="File not found")

    return FileResponse(
        item.file_path,
        media_type="application/octet-stream",
        filename=item.filename
    )

@router.post("/{media_id}/favorite")
def toggle_favorite(
    media_id: int,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    item = db.query(MediaItem).filter(MediaItem.id == media_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Media item not found")

    item.is_favorite = not item.is_favorite
    db.commit()
    db.refresh(item)
    return {"id": item.id, "is_favorite": item.is_favorite}

@router.delete("/{media_id}")
def delete_media(
    media_id: int,
    permanent: bool = Query(False),
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    item = db.query(MediaItem).filter(MediaItem.id == media_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Media item not found")

    if permanent:
        # Protect user's backup folders: NEVER delete original files from disk if in E:\Backup
        is_protected = "E:\\Backup" in item.file_path or "E:/Backup" in item.file_path
        if not is_protected and os.path.exists(item.file_path):
            try:
                os.remove(item.file_path)
            except Exception as e:
                print(f"Failed to delete {item.file_path}: {e}")
        db.delete(item)
        db.commit()
        return {"id": media_id, "action": "removed_from_library"}
    else:
        # Soft delete: move to trash
        item.is_deleted = True
        import datetime
        item.deleted_at = datetime.datetime.utcnow()
        db.commit()
        return {"id": media_id, "action": "moved_to_trash"}

@router.post("/{media_id}/restore")
def restore_media(
    media_id: int,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    item = db.query(MediaItem).filter(MediaItem.id == media_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Media item not found")

    item.is_deleted = False
    item.deleted_at = None
    db.commit()
    return {"id": media_id, "action": "restored"}

@router.post("/batch")
def batch_update_media(
    batch: MediaBatchUpdate,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    items = db.query(MediaItem).filter(MediaItem.id.in_(batch.ids)).all()
    for item in items:
        if batch.is_favorite is not None:
            item.is_favorite = batch.is_favorite
        if batch.is_deleted is not None:
            item.is_deleted = batch.is_deleted
            import datetime
            item.deleted_at = datetime.datetime.utcnow() if batch.is_deleted else None
    db.commit()
    return {"updated_count": len(items)}

@router.post("/empty-trash")
def empty_trash(
    permanent: bool = Query(True),
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    items = db.query(MediaItem).filter(MediaItem.is_deleted == True).all()
    count = len(items)
    for item in items:
        is_protected = "E:\\Backup" in item.file_path or "E:/Backup" in item.file_path
        if permanent and not is_protected and os.path.exists(item.file_path):
            try:
                os.remove(item.file_path)
            except Exception:
                pass
        db.delete(item)
    db.commit()
    return {"deleted_count": count}

@router.get("/{media_id}/faces")
def get_media_faces(media_id: int, db: Session = Depends(get_db)):
    from app.models import Face
    faces = db.query(Face).filter(Face.media_id == media_id).all()
    out = []
    for f in faces:
        person_name = None
        if f.person:
            person_name = f.person.name or f"Person {f.person.id}"
        out.append({
            "id": f.id,
            "media_id": f.media_id,
            "person_id": f.person_id,
            "person_name": person_name,
            "box_x": f.box_x,
            "box_y": f.box_y,
            "box_w": f.box_w,
            "box_h": f.box_h,
            "score": f.score,
            "thumbnail_url": f"/api/faces/{f.id}/thumbnail"
        })
    return out
