from fastapi import APIRouter, Depends, BackgroundTasks
from sqlalchemy.orm import Session

from app.database import get_db, SessionLocal
from app.scanner import scan_media_directory, scanner_state
from app.schemas import ScanStatusResponse
from app.models import User
from app.auth import get_optional_user

router = APIRouter(prefix="/api/scan", tags=["Scanning"])

def run_background_scan(force_rehash: bool = False):
    db = SessionLocal()
    try:
        scan_media_directory(db, force_rehash=force_rehash)
    finally:
        db.close()

@router.post("")
def trigger_scan(
    background_tasks: BackgroundTasks,
    force_rehash: bool = False,
    user: Optional[User] = Depends(get_optional_user)
):
    if scanner_state["is_scanning"]:
        return {"status": "already_running", "state": scanner_state}

    background_tasks.add_task(run_background_scan, force_rehash)
    return {"status": "scan_started", "state": scanner_state}

@router.get("/status", response_model=ScanStatusResponse)
def get_scan_status():
    return scanner_state
