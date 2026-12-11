import os
import asyncio
import threading
import time
from pathlib import Path
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

from app.config import settings, get_media_root
from app.database import init_db, SessionLocal
from app.scanner import scan_media_directory
from app.routers import (
    auth,
    media,
    folders,
    scan,
    upload,
    backup,
    albums,
    storage,
    settings as app_settings,
    search,
    people,
    faces
)

# Background scheduler thread for recurring scans
def scheduled_scanner_loop():
    while True:
        try:
            time.sleep(settings.AUTO_SCAN_MINUTES * 60)
            db = SessionLocal()
            try:
                print("[Auto-Scan] Running scheduled media scan...")
                scan_media_directory(db, force_rehash=False)
                print("[Auto-Scan] Scheduled scan completed.")
            finally:
                db.close()
        except Exception as e:
            print(f"[Auto-Scan Error]: {e}")
            time.sleep(60)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Init database tables
    print(f"[{settings.APP_NAME}] Initializing database...")
    init_db()

    # Ensure media root exists
    media_root = get_media_root()
    print(f"[{settings.APP_NAME}] Media Root: {media_root}")

    # Start initial scan in a separate background thread
    def run_init_scan():
        db = SessionLocal()
        try:
            print(f"[{settings.APP_NAME}] Starting initial folder scan...")
            scan_media_directory(db, force_rehash=False)
            print(f"[{settings.APP_NAME}] Initial scan finished.")
        except Exception as e:
            print(f"[{settings.APP_NAME} Scan Error]: {e}")
        finally:
            db.close()

    scan_thread = threading.Thread(target=run_init_scan, daemon=True)
    scan_thread.start()

    # Start scheduled periodic scanner thread
    cron_thread = threading.Thread(target=scheduled_scanner_loop, daemon=True)
    cron_thread.start()

    yield

    print(f"[{settings.APP_NAME}] Shutting down...")

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.VERSION,
    lifespan=lifespan
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include Routers
app.include_router(auth.router)
app.include_router(media.router)
app.include_router(folders.router)
app.include_router(scan.router)
app.include_router(upload.router)
app.include_router(backup.router)
app.include_router(albums.router)
app.include_router(storage.router)
app.include_router(app_settings.router)
app.include_router(search.router)
app.include_router(people.router)
app.include_router(faces.router)

@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "app": settings.APP_NAME,
        "version": settings.VERSION,
        "media_root": str(get_media_root())
    }

# Serve Frontend static build if present
frontend_dist = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
if frontend_dist.exists() and (frontend_dist / "index.html").exists():
    app.mount("/assets", StaticFiles(directory=str(frontend_dist / "assets")), name="assets")

    @app.get("/")
    async def serve_index():
        return FileResponse(frontend_dist / "index.html")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str, request: Request):
        # Don't intercept API routes
        if full_path.startswith("api/"):
            from fastapi import HTTPException
            raise HTTPException(status_code=404, detail="API route not found")
        candidate = frontend_dist / full_path
        if candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(frontend_dist / "index.html")
