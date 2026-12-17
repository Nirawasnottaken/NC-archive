import os
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Form, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.config import settings
from app.database import get_db
from app.models import Face, Person, MediaItem
from app.schemas import (
    FaceOut,
    FaceScanStatusOut,
    FaceScanTriggerRequest,
    FaceReassignRequest,
    TargetedFaceScanRequest,
    PreviewFaceOut,
    FaceAddToLibraryRequest
)
import app.face_engine as face_engine

router = APIRouter(prefix="/api/faces", tags=["Faces"])

def face_to_out(face: Face) -> dict:
    person_name = None
    person_in_library = False
    if face.person:
        person_name = face.person.name or f"Person {face.person.id}"
        person_in_library = bool(face.person.in_library and not face.person.is_ignored)

    return {
        "id": face.id,
        "media_id": face.media_id,
        "person_id": face.person_id,
        "person_name": person_name,
        "person_in_library": person_in_library,
        "box_x": face.box_x,
        "box_y": face.box_y,
        "box_w": face.box_w,
        "box_h": face.box_h,
        "score": face.score,
        "is_ignored": bool(face.is_ignored),
        "thumbnail_url": f"/api/faces/{face.id}/thumbnail"
    }

@router.get("/status", response_model=FaceScanStatusOut)
def get_face_scan_status(db: Session = Depends(get_db)):
    status_data = face_engine.get_face_scanner_status()

    candidate_count = (
        db.query(func.count(func.distinct(Person.id)))
        .join(Face, Face.person_id == Person.id)
        .filter(Person.in_library == False, Person.is_ignored == False, Face.is_ignored == False)
        .scalar() or 0
    )
    ignored_count = db.query(Person).filter(Person.is_ignored == True).count()
    library_people_count = db.query(Person).filter(
        Person.in_library == True,
        Person.is_ignored == False
    ).count()

    status_data["candidate_count"] = candidate_count
    status_data["ignored_count"] = ignored_count
    status_data["people_count"] = library_people_count

    if not status_data["is_scanning"]:
        total_images = db.query(MediaItem).filter(
            MediaItem.file_type == "image",
            MediaItem.is_deleted == False
        ).count()
        processed_images = db.query(MediaItem).filter(
            MediaItem.file_type == "image",
            MediaItem.is_face_processed == True,
            MediaItem.is_deleted == False
        ).count()
        faces_count = db.query(Face).filter(Face.is_ignored == False).count()

        status_data["total_images"] = total_images
        status_data["scanned_images"] = processed_images
        status_data["faces_found"] = faces_count
        status_data["progress_percent"] = round((processed_images / total_images * 100.0), 1) if total_images > 0 else 0.0

    return status_data

@router.post("/detect-preview", response_model=List[PreviewFaceOut])
async def detect_preview_faces(
    file: Optional[UploadFile] = File(None),
    media_id: Optional[int] = Form(None),
    db: Session = Depends(get_db)
):
    face_engine.ensure_models()
    if file is not None:
        raw_bytes = await file.read()
        if not raw_bytes:
            raise HTTPException(status_code=400, detail="Empty image upload")
        return face_engine.detect_preview_faces(db, image_bytes=raw_bytes)
    elif media_id is not None:
        item = db.query(MediaItem).filter(MediaItem.id == media_id).first()
        if not item or not os.path.exists(item.file_path):
            raise HTTPException(status_code=404, detail="Media item not found")
        return face_engine.detect_preview_faces(db, image_path=item.file_path, media_id=item.id)
    else:
        raise HTTPException(status_code=400, detail="Provide either an image file or media_id")

@router.post("/scan-target")
def trigger_targeted_face_scan(
    req: TargetedFaceScanRequest,
    db: Session = Depends(get_db)
):
    if face_engine.get_face_scanner_status()["is_scanning"]:
        return {"status": "already_running", "message": "A face scan is already in progress"}

    target_ids: List[int] = list(req.person_ids or [])

    if req.preview_token:
        person = face_engine.create_person_from_preview(
            db,
            token=req.preview_token,
            name=req.name,
            in_library=True
        )
        if not person:
            raise HTTPException(status_code=400, detail="Preview face expired or not found. Please detect faces again.")
        target_ids.append(person.id)

    target_ids = list(dict.fromkeys(target_ids))
    if not target_ids:
        raise HTTPException(status_code=400, detail="Select at least one person or face to scan for")

    started = face_engine.start_face_scanner(
        mode="target",
        person_ids=target_ids,
        batch_limit=req.batch_limit,
        threshold=req.threshold
    )
    if not started:
        return {"status": "already_running", "message": "A face scan is already in progress"}

    return {
        "status": "started",
        "person_ids": target_ids,
        "message": "Targeted face scan started in background"
    }

@router.post("/scan")
def trigger_face_scan(req: FaceScanTriggerRequest = FaceScanTriggerRequest()):
    started = face_engine.start_face_scanner(
        force_rescan=req.force_rescan,
        batch_limit=req.batch_limit,
        mode=req.mode,
        person_ids=req.person_ids,
        threshold=req.threshold
    )
    if not started:
        return {"status": "already_running", "message": "Face scan is already in progress"}
    return {"status": "started", "message": "Face scan started in background"}

@router.post("/scan/stop")
def stop_face_scan():
    stopped = face_engine.stop_face_scanner()
    if not stopped:
        return {"status": "not_running", "message": "No face scan is currently running"}
    return {"status": "stopping", "message": "Face scan stop requested"}

@router.post("/cluster")
def trigger_face_clustering(db: Session = Depends(get_db)):
    created_count = face_engine.cluster_unassigned_faces(db)
    return {
        "status": "success",
        "created_people_count": created_count,
        "total_people": db.query(Person).filter(Person.in_library == True, Person.is_ignored == False).count()
    }

@router.get("/{face_id}/thumbnail")
def get_face_thumbnail(face_id: int, db: Session = Depends(get_db)):
    face = db.query(Face).filter(Face.id == face_id).first()
    if not face or not face.thumbnail_path:
        raise HTTPException(status_code=404, detail="Face thumbnail not found")

    full_path = face_engine.get_face_thumbnail_fullpath(face.thumbnail_path)
    if not os.path.exists(full_path):
        raise HTTPException(status_code=404, detail="Thumbnail file missing on disk")

    return FileResponse(
        full_path,
        media_type="image/webp",
        headers={"Cache-Control": "public, max-age=86400"}
    )

@router.post("/{face_id}/ignore", response_model=FaceOut)
def ignore_face_endpoint(face_id: int, db: Session = Depends(get_db)):
    face = face_engine.ignore_face(db, face_id, ignored=True)
    if not face:
        raise HTTPException(status_code=404, detail="Face not found")
    return face_to_out(face)

@router.post("/{face_id}/unignore", response_model=FaceOut)
def unignore_face_endpoint(face_id: int, db: Session = Depends(get_db)):
    face = face_engine.ignore_face(db, face_id, ignored=False)
    if not face:
        raise HTTPException(status_code=404, detail="Face not found")
    return face_to_out(face)

@router.post("/{face_id}/add-to-library", response_model=FaceOut)
def add_face_to_library(
    face_id: int,
    req: FaceAddToLibraryRequest = FaceAddToLibraryRequest(),
    db: Session = Depends(get_db)
):
    face = db.query(Face).filter(Face.id == face_id).first()
    if not face:
        raise HTTPException(status_code=404, detail="Face not found")

    face.is_ignored = False
    clean_name = req.name.strip() if req.name and req.name.strip() else None

    if face.person_id:
        person = db.query(Person).filter(Person.id == face.person_id).first()
        if person:
            person.in_library = True
            person.is_ignored = False
            if clean_name:
                person.name = clean_name
            if not person.cover_face_id:
                person.cover_face_id = face.id
    else:
        person = Person(
            name=clean_name,
            cover_face_id=face.id,
            in_library=True,
            is_ignored=False
        )
        db.add(person)
        db.flush()
        face.person_id = person.id

    db.commit()
    db.refresh(face)
    return face_to_out(face)

@router.post("/{face_id}/reassign", response_model=FaceOut)
def reassign_face(
    face_id: int, 
    req: FaceReassignRequest, 
    db: Session = Depends(get_db)
):
    face = db.query(Face).filter(Face.id == face_id).first()
    if not face:
        raise HTTPException(status_code=404, detail="Face not found")

    target_person_id = req.person_id

    if req.new_person_name and req.new_person_name.strip():
        new_person = Person(
            name=req.new_person_name.strip(),
            cover_face_id=face.id,
            in_library=True,
            is_ignored=False
        )
        db.add(new_person)
        db.flush()
        target_person_id = new_person.id

    face.person_id = target_person_id
    face.is_ignored = False
    db.commit()
    db.refresh(face)
    return face_to_out(face)

@router.post("/media/{media_id}/scan", response_model=List[FaceOut])
def scan_media_item_faces(media_id: int, db: Session = Depends(get_db)):
    item = db.query(MediaItem).filter(MediaItem.id == media_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Media item not found")

    # Preserve existing ignored faces or re-detect fresh
    db.query(Face).filter(Face.media_id == media_id).delete()
    db.commit()

    faces = face_engine.process_single_media(db, item)
    return [face_to_out(f) for f in faces if not f.is_ignored]
