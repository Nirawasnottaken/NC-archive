from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import desc

from app.database import get_db
from app.models import Album, MediaItem, User, album_media
from app.schemas import AlbumOut, AlbumCreate, AlbumUpdate, AlbumItemsAction
from app.auth import get_optional_user

router = APIRouter(prefix="/api/albums", tags=["Albums"])

def album_to_out(album: Album) -> dict:
    cover_thumb = None
    if album.cover_media_id and album.cover:
        cover_thumb = f"/api/media/{album.cover_media_id}/thumbnail"
    elif album.items:
        first_item = album.items[0]
        cover_thumb = f"/api/media/{first_item.id}/thumbnail"

    return {
        "id": album.id,
        "title": album.title,
        "description": album.description,
        "cover_media_id": album.cover_media_id,
        "cover_thumbnail_url": cover_thumb,
        "items_count": len(album.items),
        "created_at": album.created_at,
        "updated_at": album.updated_at
    }

@router.get("", response_model=List[AlbumOut])
def list_albums(db: Session = Depends(get_db)):
    albums = db.query(Album).order_by(desc(Album.updated_at)).all()
    return [album_to_out(a) for a in albums]

@router.post("", response_model=AlbumOut)
def create_album(
    album_in: AlbumCreate,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    album = Album(
        title=album_in.title,
        description=album_in.description,
        cover_media_id=album_in.cover_media_id
    )
    db.add(album)
    db.commit()
    db.refresh(album)
    return album_to_out(album)

@router.get("/{album_id}", response_model=AlbumOut)
def get_album(album_id: int, db: Session = Depends(get_db)):
    album = db.query(Album).filter(Album.id == album_id).first()
    if not album:
        raise HTTPException(status_code=404, detail="Album not found")
    return album_to_out(album)

@router.put("/{album_id}", response_model=AlbumOut)
def update_album(
    album_id: int,
    album_in: AlbumUpdate,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    album = db.query(Album).filter(Album.id == album_id).first()
    if not album:
        raise HTTPException(status_code=404, detail="Album not found")

    if album_in.title is not None:
        album.title = album_in.title
    if album_in.description is not None:
        album.description = album_in.description
    if album_in.cover_media_id is not None:
        album.cover_media_id = album_in.cover_media_id

    db.commit()
    db.refresh(album)
    return album_to_out(album)

@router.delete("/{album_id}")
def delete_album(
    album_id: int,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    album = db.query(Album).filter(Album.id == album_id).first()
    if not album:
        raise HTTPException(status_code=404, detail="Album not found")

    db.delete(album)
    db.commit()
    return {"id": album_id, "action": "deleted"}

@router.post("/{album_id}/items")
def add_items_to_album(
    album_id: int,
    action: AlbumItemsAction,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    album = db.query(Album).filter(Album.id == album_id).first()
    if not album:
        raise HTTPException(status_code=404, detail="Album not found")

    media_items = db.query(MediaItem).filter(MediaItem.id.in_(action.media_ids)).all()
    added_count = 0
    for item in media_items:
        if item not in album.items:
            album.items.append(item)
            added_count += 1

    if not album.cover_media_id and album.items:
        album.cover_media_id = album.items[0].id

    db.commit()
    return {"added_count": added_count, "total_items": len(album.items)}

@router.delete("/{album_id}/items")
def remove_items_from_album(
    album_id: int,
    action: AlbumItemsAction,
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_optional_user)
):
    album = db.query(Album).filter(Album.id == album_id).first()
    if not album:
        raise HTTPException(status_code=404, detail="Album not found")

    album.items = [item for item in album.items if item.id not in action.media_ids]
    if album.cover_media_id in action.media_ids:
        album.cover_media_id = album.items[0].id if album.items else None

    db.commit()
    return {"remaining_items": len(album.items)}
