import os
import datetime
from pathlib import Path
from typing import List, Dict, Any, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Body
from sqlalchemy.orm import Session
from sqlalchemy import func, text, desc

from app.config import settings, get_media_root
from app.database import get_db
from app.models import MediaItem, Album, User, album_media
from app.schemas import FolderItemOut, FolderMakeAlbumRequest, AlbumOut
from app.auth import get_optional_user
from app.routers.albums import album_to_out

router = APIRouter(prefix="/api/folders", tags=["Folders"])

def format_date_range(min_date_val, max_date_val) -> Optional[str]:
    if not min_date_val or not max_date_val:
        return None
    try:
        if isinstance(min_date_val, str):
            min_y = min_date_val[:4]
        else:
            min_y = str(min_date_val.year)

        if isinstance(max_date_val, str):
            max_y = max_date_val[:4]
        else:
            max_y = str(max_date_val.year)

        if min_y == max_y:
            return min_y
        return f"{min_y} - {max_y}"
    except Exception:
        return None

@router.get("", response_model=List[FolderItemOut])
def list_folders(db: Session = Depends(get_db)):
    """
    List all folders with media counts, cover thumbnails, and album status.
    Fast single-query execution across 40k+ files.
    """
    # 1. Fetch existing albums to mark folders that already have albums
    albums = db.query(Album.id, Album.title).all()
    album_map = {a.title.strip().lower(): a.id for a in albums}

    # 2. Query distinct folders with counts, latest media id for thumbnail, and date span
    rows = db.execute(text("""
        SELECT 
            folder_path, 
            COUNT(id) as count, 
            MAX(id) as cover_id,
            MIN(date_taken) as min_date,
            MAX(date_taken) as max_date
        FROM media_items 
        WHERE is_deleted = 0 
        GROUP BY folder_path
        ORDER BY count DESC
    """)).fetchall()

    folders_list = []

    for row in rows:
        folder_path = row[0]
        count = row[1]
        cover_id = row[2]
        min_date = row[3]
        max_date = row[4]

        is_root = folder_path == "Root"
        display_name = "All / Root" if is_root else folder_path.split("/")[-1]
        date_span = format_date_range(min_date, max_date)

        # Check if already turned into an album
        matched_album_id = album_map.get(display_name.lower()) or album_map.get(folder_path.lower())

        folders_list.append(FolderItemOut(
            name=display_name,
            path=folder_path,
            media_count=count,
            is_root=is_root,
            cover_media_id=cover_id,
            cover_thumbnail_url=f"/api/media/{cover_id}/thumbnail" if cover_id else None,
            date_range=date_span,
            is_album=matched_album_id is not None,
            album_id=matched_album_id
        ))

    # Also include any empty filesystem folders if desired, sorted by count desc then path
    folders_list.sort(key=lambda x: (not x.is_root, -x.media_count, x.name.lower()))
    return folders_list

@router.post("/make-album", response_model=AlbumOut)
def make_folder_album(
    req: FolderMakeAlbumRequest,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    """
    Make a folder an album!
    Takes a folder path, queries its media items, and creates a virtual album.
    """
    folder_path = req.folder_path.strip()
    if not folder_path:
        raise HTTPException(status_code=400, detail="Folder path is required")

    # Determine default album title
    folder_name = folder_path.split("/")[-1] if folder_path != "Root" else "Root Collection"
    album_title = req.title.strip() if req.title and req.title.strip() else folder_name

    # Query all active media items in this folder
    query = db.query(MediaItem).filter(MediaItem.is_deleted == False)
    if req.recursive:
        if folder_path == "Root":
            pass # All items
        else:
            query = query.filter(
                (MediaItem.folder_path == folder_path) | 
                (MediaItem.folder_path.like(f"{folder_path}/%"))
            )
    else:
        query = query.filter(MediaItem.folder_path == folder_path)

    items = query.order_by(desc(MediaItem.date_taken), desc(MediaItem.id)).all()
    if not items:
        raise HTTPException(status_code=404, detail=f"No media items found in folder '{folder_path}'")

    # Check if album already exists with this title
    existing_album = db.query(Album).filter(Album.title == album_title).first()
    if existing_album:
        album = existing_album
        if req.description:
            album.description = req.description
    else:
        album = Album(
            title=album_title,
            description=req.description or f"Created from folder: {folder_path}",
            cover_media_id=items[0].id if items else None
        )
        db.add(album)
        db.commit()
        db.refresh(album)

    # Add items to album without duplicates
    current_item_ids = {item.id for item in album.items}
    for item in items:
        if item.id not in current_item_ids:
            album.items.append(item)

    if not album.cover_media_id and items:
        album.cover_media_id = items[0].id

    album.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(album)

    return album_to_out(album)

@router.post("/make-all-albums")
def make_all_folders_albums(
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    """
    Batch convert all distinct folders into custom albums.
    """
    folders_query = (
        db.query(MediaItem.folder_path)
        .filter(MediaItem.is_deleted == False)
        .distinct()
        .all()
    )

    created_albums = []
    for f in folders_query:
        folder_path = f[0]
        if folder_path == "Root":
            continue

        folder_name = folder_path.split("/")[-1]
        items = (
            db.query(MediaItem)
            .filter(MediaItem.folder_path == folder_path, MediaItem.is_deleted == False)
            .order_by(desc(MediaItem.date_taken), desc(MediaItem.id))
            .all()
        )
        if not items:
            continue

        existing = db.query(Album).filter(Album.title == folder_name).first()
        if not existing:
            album = Album(
                title=folder_name,
                description=f"Created from folder: {folder_path}",
                cover_media_id=items[0].id
            )
            db.add(album)
            db.commit()
            db.refresh(album)
            for item in items:
                album.items.append(item)
            created_albums.append(album.title)

    db.commit()
    return {"created_count": len(created_albums), "albums": created_albums}

@router.post("")
def create_folder(
    folder_name: str = Body(..., embed=True),
    parent_path: str = Body("", embed=True),
    user: Optional[User] = Depends(get_optional_user)
):
    """Create a new folder within MEDIA_ROOT."""
    clean_name = folder_name.strip().replace("..", "").replace("/", "").replace("\\", "")
    if not clean_name:
        raise HTTPException(status_code=400, detail="Invalid folder name")

    media_root = get_media_root()
    if parent_path and parent_path != "Root":
        clean_parent = parent_path.strip().replace("..", "").lstrip("/\\")
        target_dir = (media_root / clean_parent / clean_name).resolve()
    else:
        target_dir = (media_root / clean_name).resolve()

    try:
        target_dir.relative_to(media_root)
    except ValueError:
        raise HTTPException(status_code=400, detail="Path traversal attempt detected")

    target_dir.mkdir(parents=True, exist_ok=True)
    rel_path = os.path.relpath(str(target_dir), str(media_root)).replace("\\", "/")
    return {"status": "created", "path": rel_path, "name": clean_name}
