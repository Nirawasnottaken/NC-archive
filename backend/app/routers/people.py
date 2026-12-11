import os
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from sqlalchemy import desc, asc, func

from app.config import settings
from app.database import get_db
from app.models import Person, Face, MediaItem, Album
from app.schemas import (
    PersonOut,
    PersonUpdate,
    PersonMergeRequest,
    PersonMakeAlbumRequest,
    MediaListResponse,
    AlbumOut
)
from app.routers.media import media_to_out
from app.routers.albums import album_to_out
import app.face_engine as face_engine

router = APIRouter(prefix="/api/people", tags=["People Collections"])

def person_to_out(person: Person, db: Session) -> dict:
    cover_thumb = None
    if person.cover_face_id:
        cover_thumb = f"/api/faces/{person.cover_face_id}/thumbnail"

    # Distinct media count
    media_count = (
        db.query(func.count(func.distinct(Face.media_id)))
        .join(MediaItem, MediaItem.id == Face.media_id)
        .filter(Face.person_id == person.id, MediaItem.is_deleted == False)
        .scalar() or 0
    )

    face_count = db.query(func.count(Face.id)).filter(Face.person_id == person.id).scalar() or 0
    display_name = person.name.strip() if person.name and person.name.strip() else f"Person {person.id}"

    return {
        "id": person.id,
        "name": person.name,
        "display_name": display_name,
        "cover_face_id": person.cover_face_id,
        "cover_thumbnail_url": cover_thumb,
        "media_count": media_count,
        "face_count": face_count,
        "is_hidden": person.is_hidden,
        "created_at": person.created_at,
        "updated_at": person.updated_at
    }

@router.get("", response_model=List[PersonOut])
def list_people(
    include_hidden: bool = Query(False),
    search: Optional[str] = Query(None),
    sort: str = Query("count"), # count, name, recent
    db: Session = Depends(get_db)
):
    query = db.query(Person)

    if not include_hidden:
        query = query.filter(Person.is_hidden == False)

    if search:
        s = f"%{search}%"
        query = query.filter(Person.name.like(s))

    people = query.all()
    if not people:
        return []

    # Batch aggregation for media counts and face counts across all people in 2 fast queries
    media_counts = dict(
        db.query(Face.person_id, func.count(func.distinct(Face.media_id)))
        .join(MediaItem, MediaItem.id == Face.media_id)
        .filter(Face.person_id != None, MediaItem.is_deleted == False)
        .group_by(Face.person_id)
        .all()
    )

    face_counts = dict(
        db.query(Face.person_id, func.count(Face.id))
        .filter(Face.person_id != None)
        .group_by(Face.person_id)
        .all()
    )

    outs = []
    for p in people:
        m_count = media_counts.get(p.id, 0)
        if m_count == 0:
            continue
        f_count = face_counts.get(p.id, 0)
        display_name = p.name.strip() if p.name and p.name.strip() else f"Person {p.id}"
        
        cover_thumb = None
        if p.cover_face_id:
            cover_thumb = f"/api/faces/{p.cover_face_id}/thumbnail"

        outs.append({
            "id": p.id,
            "name": p.name,
            "display_name": display_name,
            "cover_face_id": p.cover_face_id,
            "cover_thumbnail_url": cover_thumb,
            "media_count": m_count,
            "face_count": f_count,
            "is_hidden": p.is_hidden,
            "created_at": p.created_at,
            "updated_at": p.updated_at
        })

    # Sort
    if sort == "name":
        outs.sort(key=lambda x: (x["name"] is None, (x["name"] or "").lower()))
    elif sort == "recent":
        outs.sort(key=lambda x: x["updated_at"], reverse=True)
    else: # count (default)
        outs.sort(key=lambda x: (x["media_count"], x["face_count"]), reverse=True)

    return outs

@router.get("/{person_id}", response_model=PersonOut)
def get_person(person_id: int, db: Session = Depends(get_db)):
    person = db.query(Person).filter(Person.id == person_id).first()
    if not person:
        raise HTTPException(status_code=404, detail="Person not found")
    return person_to_out(person, db)

@router.put("/{person_id}", response_model=PersonOut)
def update_person(person_id: int, update_data: PersonUpdate, db: Session = Depends(get_db)):
    person = db.query(Person).filter(Person.id == person_id).first()
    if not person:
        raise HTTPException(status_code=404, detail="Person not found")

    if update_data.name is not None:
        person.name = update_data.name.strip() if update_data.name.strip() else None

    if update_data.cover_face_id is not None:
        # Validate face exists
        face = db.query(Face).filter(Face.id == update_data.cover_face_id).first()
        if face:
            person.cover_face_id = face.id

    if update_data.is_hidden is not None:
        person.is_hidden = update_data.is_hidden

    db.commit()
    db.refresh(person)
    return person_to_out(person, db)

@router.delete("/{person_id}")
def delete_person(person_id: int, db: Session = Depends(get_db)):
    person = db.query(Person).filter(Person.id == person_id).first()
    if not person:
        raise HTTPException(status_code=404, detail="Person not found")

    # Unassign faces
    for face in person.faces:
        face.person_id = None

    db.delete(person)
    db.commit()
    return {"id": person_id, "action": "deleted"}

@router.post("/{person_id}/merge", response_model=PersonOut)
def merge_person(
    person_id: int, 
    merge_req: PersonMergeRequest, 
    db: Session = Depends(get_db)
):
    target = db.query(Person).filter(Person.id == person_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Target person not found")

    success = face_engine.merge_people(db, source_person_id=merge_req.merge_with_person_id, target_person_id=person_id)
    if not success:
        raise HTTPException(status_code=400, detail="Failed to merge people (person not found or invalid)")

    db.refresh(target)
    return person_to_out(target, db)

@router.post("/{person_id}/make-album", response_model=AlbumOut)
def make_album_from_person_collection(
    person_id: int,
    req: PersonMakeAlbumRequest,
    db: Session = Depends(get_db)
):
    album = face_engine.create_album_from_person(
        db, 
        person_id=person_id, 
        title=req.title, 
        description=req.description
    )
    if not album:
        raise HTTPException(status_code=400, detail="Cannot create album (person not found or has no media)")

    return album_to_out(album)

@router.get("/{person_id}/media", response_model=MediaListResponse)
def get_person_media(
    person_id: int,
    page: int = Query(1, ge=1),
    limit: int = Query(60, ge=1, le=500),
    sort: str = Query("newest"), # newest, oldest, largest, recently_added
    db: Session = Depends(get_db)
):
    person = db.query(Person).filter(Person.id == person_id).first()
    if not person:
        raise HTTPException(status_code=404, detail="Person not found")

    query = (
        db.query(MediaItem)
        .join(Face, Face.media_id == MediaItem.id)
        .filter(Face.person_id == person_id, MediaItem.is_deleted == False)
        .distinct()
    )

    if sort == "newest":
        query = query.order_by(desc(MediaItem.date_taken), desc(MediaItem.id))
    elif sort == "oldest":
        query = query.order_by(asc(MediaItem.date_taken), asc(MediaItem.id))
    elif sort == "largest":
        query = query.order_by(desc(MediaItem.file_size))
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

@router.get("/{person_id}/thumbnail")
def get_person_thumbnail(person_id: int, db: Session = Depends(get_db)):
    person = db.query(Person).filter(Person.id == person_id).first()
    if not person:
        raise HTTPException(status_code=404, detail="Person not found")

    face_id = person.cover_face_id
    if not face_id and person.faces:
        face_id = person.faces[0].id

    if not face_id:
        raise HTTPException(status_code=404, detail="No face thumbnail available")

    face = db.query(Face).filter(Face.id == face_id).first()
    if not face or not face.thumbnail_path:
        raise HTTPException(status_code=404, detail="Face thumbnail not found")

    full_path = face_engine.get_face_thumbnail_fullpath(face.thumbnail_path)
    if not os.path.exists(full_path):
        raise HTTPException(status_code=404, detail="Thumbnail file missing")

    return FileResponse(
        full_path,
        media_type="image/webp",
        headers={"Cache-Control": "public, max-age=86400"}
    )
