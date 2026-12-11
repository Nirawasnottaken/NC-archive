import datetime
from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import desc, asc, extract

from app.database import get_db
from app.models import MediaItem
from app.schemas import MediaListResponse
from app.routers.media import media_to_out

router = APIRouter(prefix="/api/search", tags=["Search"])

@router.get("", response_model=MediaListResponse)
def search_media(
    q: Optional[str] = Query(None),
    folder: Optional[str] = Query(None),
    file_type: Optional[str] = Query(None), # image, video
    favorites_only: bool = Query(False),
    year: Optional[int] = Query(None),
    month: Optional[int] = Query(None),
    sort: str = Query("newest"), # newest, oldest, largest, name, recently_added
    page: int = Query(1, ge=1),
    limit: int = Query(60, ge=1, le=500),
    db: Session = Depends(get_db)
):
    query = db.query(MediaItem).filter(MediaItem.is_deleted == False)

    if q:
        query_pattern = f"%{q}%"
        from app.models import Face, Person
        query = query.filter(
            (MediaItem.filename.like(query_pattern)) |
            (MediaItem.folder_path.like(query_pattern)) |
            (MediaItem.camera_make.like(query_pattern)) |
            (MediaItem.camera_model.like(query_pattern)) |
            (MediaItem.faces.any(Face.person.has(Person.name.like(query_pattern))))
        )

    if folder:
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

    if year:
        query = query.filter(extract('year', MediaItem.date_taken) == year)

    if month:
        query = query.filter(extract('month', MediaItem.date_taken) == month)

    # Sorting
    if sort == "newest":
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
        query = query.order_by(desc(MediaItem.date_taken))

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
