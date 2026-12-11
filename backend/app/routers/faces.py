import os
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import Face, Person, MediaItem
from app.schemas import (
    FaceOut,
    FaceScanStatusOut,
    FaceScanTriggerRequest,
    FaceReassignRequest
)
import app.face_engine as face_engine

router = APIRouter(prefix="/api/faces", tags=["Faces"])

def face_to_out(face: Face) -> dict:
    person_name = None
    if face.person:
        person_name = face.person.name or f"Person {face.person.id}"

    return {
        "id": face.id,
        "media_id": face.media_id,
        "person_id": face.person_id,
        "person_name": person_name,
        "box_x": face.box_x,
        "box_y": face.box_y,
        "box_w": face.box_w,
        "box_h": face.box_h,
        "score": face.score,
        "thumbnail_url": f"/api/faces/{face.id}/thumbnail"
    }

@router.get("/status", response_model=FaceScanStatusOut)
def get_face_scan_status(db: Session = Depends(get_db)):
    status_data = face_engine.get_face_scanner_status()
    # If not actively scanning, query fresh counts from DB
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
        faces_count = db.query(Face).count()
        people_count = db.query(Person).count()

        status_data["total_images"] = total_images
        status_data["scanned_images"] = processed_images
        status_data["faces_found"] = faces_count
        status_data["people_count"] = people_count
        status_data["progress_percent"] = round((processed_images / total_images * 100.0), 1) if total_images > 0 else 0.0

    return status_data

@router.post("/scan")
def trigger_face_scan(req: FaceScanTriggerRequest = FaceScanTriggerRequest()):
    started = face_engine.start_face_scanner(
        force_rescan=req.force_rescan,
        batch_limit=req.batch_limit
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
        "total_people": db.query(Person).count()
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

    # If user provided a new name, create a new person with this name
    if req.new_person_name and req.new_person_name.strip():
        new_person = Person(name=req.new_person_name.strip(), cover_face_id=face.id)
        db.add(new_person)
        db.flush()
        target_person_id = new_person.id

    face.person_id = target_person_id
    db.commit()
    db.refresh(face)
    return face_to_out(face)

@router.post("/media/{media_id}/scan", response_model=List[FaceOut])
def scan_media_item_faces(media_id: int, db: Session = Depends(get_db)):
    item = db.query(MediaItem).filter(MediaItem.id == media_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Media item not found")

    # Clear existing faces for this media item if re-scanning
    db.query(Face).filter(Face.media_id == media_id).delete()
    db.commit()

    faces = face_engine.process_single_media(db, item)
    return [face_to_out(f) for f in faces]
