import datetime
from typing import List, Optional
from pydantic import BaseModel, Field

# User schemas
class UserBase(BaseModel):
    username: str

class UserCreate(UserBase):
    password: str

class UserLogin(UserBase):
    password: str

class UserOut(UserBase):
    id: int
    is_admin: bool
    created_at: datetime.datetime

    class Config:
        from_attributes = True

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut

# Media schemas
class MediaItemOut(BaseModel):
    id: int
    filename: str
    relative_path: str
    folder_path: str
    file_type: str
    mime_type: str
    file_size: int
    file_hash: Optional[str] = None
    width: Optional[int] = None
    height: Optional[int] = None
    duration: Optional[float] = None
    fps: Optional[float] = None
    date_taken: Optional[datetime.datetime] = None
    date_modified: datetime.datetime
    camera_make: Optional[str] = None
    camera_model: Optional[str] = None
    lens_model: Optional[str] = None
    iso: Optional[int] = None
    exposure_time: Optional[str] = None
    focal_length: Optional[float] = None
    is_favorite: bool
    is_deleted: bool
    thumbnail_url: str
    original_url: str

    class Config:
        from_attributes = True

class MediaListResponse(BaseModel):
    items: List[MediaItemOut]
    total: int
    page: int
    limit: int
    has_more: bool

class MediaBatchUpdate(BaseModel):
    ids: List[int]
    is_favorite: Optional[bool] = None
    is_deleted: Optional[bool] = None
    move_to_folder: Optional[str] = None

# Folder schemas
class FolderItemOut(BaseModel):
    name: str
    path: str
    media_count: int
    is_root: bool = False
    cover_media_id: Optional[int] = None
    cover_thumbnail_url: Optional[str] = None
    date_range: Optional[str] = None
    is_album: bool = False
    album_id: Optional[int] = None

class FolderMakeAlbumRequest(BaseModel):
    folder_path: str
    title: Optional[str] = None
    description: Optional[str] = None
    recursive: bool = False

class FolderNode(BaseModel):
    name: str
    path: str
    media_count: int
    subfolders: List["FolderNode"] = []

FolderNode.model_rebuild()

# Album schemas
class AlbumBase(BaseModel):
    title: str
    description: Optional[str] = None

class AlbumCreate(AlbumBase):
    cover_media_id: Optional[int] = None

class AlbumUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    cover_media_id: Optional[int] = None

class AlbumOut(AlbumBase):
    id: int
    cover_media_id: Optional[int] = None
    cover_thumbnail_url: Optional[str] = None
    items_count: int = 0
    created_at: datetime.datetime
    updated_at: datetime.datetime

    class Config:
        from_attributes = True

class AlbumItemsAction(BaseModel):
    media_ids: List[int]

# Backup schemas
class DuplicateCheckRequest(BaseModel):
    file_hashes: List[str]

class DuplicateCheckResponse(BaseModel):
    existing_hashes: List[str]

class BackupLogOut(BaseModel):
    id: int
    session_id: str
    device_name: Optional[str] = None
    files_count: int
    total_bytes: int
    duplicates_skipped: int
    status: str
    target_folder: str
    created_at: datetime.datetime

    class Config:
        from_attributes = True

# Storage & stats schemas
class StorageStats(BaseModel):
    total_disk_bytes: int
    free_disk_bytes: int
    used_disk_bytes: int
    disk_percent: float
    media_bytes: int
    photos_bytes: int
    videos_bytes: int
    photos_count: int
    videos_count: int
    total_count: int
    folders_count: int
    largest_files: List[MediaItemOut]

# Scanner schemas
class ScanStatusResponse(BaseModel):
    is_scanning: bool
    current_file: Optional[str] = None
    scanned_count: int
    new_count: int
    updated_count: int
    missing_count: int
    last_scan_time: Optional[datetime.datetime] = None

# Settings schema
class SettingsUpdate(BaseModel):
    media_root: Optional[str] = None
    thumbnail_size: Optional[int] = None
    auto_scan_minutes: Optional[int] = None
    allow_registration: Optional[bool] = None

# Face & People schemas
class FaceOut(BaseModel):
    id: int
    media_id: int
    person_id: Optional[int] = None
    person_name: Optional[str] = None
    person_in_library: bool = False
    box_x: float
    box_y: float
    box_w: float
    box_h: float
    score: float
    is_ignored: bool = False
    thumbnail_url: str

    class Config:
        from_attributes = True

class PersonOut(BaseModel):
    id: int
    name: Optional[str] = None
    display_name: str
    cover_face_id: Optional[int] = None
    cover_thumbnail_url: Optional[str] = None
    media_count: int = 0
    face_count: int = 0
    is_hidden: bool = False
    in_library: bool = False
    is_ignored: bool = False
    created_at: datetime.datetime
    updated_at: datetime.datetime

    class Config:
        from_attributes = True

class PersonUpdate(BaseModel):
    name: Optional[str] = None
    cover_face_id: Optional[int] = None
    is_hidden: Optional[bool] = None
    in_library: Optional[bool] = None
    is_ignored: Optional[bool] = None

class PeopleBatchActionRequest(BaseModel):
    person_ids: List[int]
    in_library: Optional[bool] = None
    is_ignored: Optional[bool] = None

class PersonMergeRequest(BaseModel):
    merge_with_person_id: int

class PersonMakeAlbumRequest(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None

class FaceScanStatusOut(BaseModel):
    is_scanning: bool
    stop_requested: bool = False
    scan_mode: str = "target"
    target_names: List[str] = []
    matches_found: int = 0
    scanned_images: int
    total_images: int
    progress_percent: float
    faces_found: int
    people_count: int
    candidate_count: int = 0
    ignored_count: int = 0
    current_file: Optional[str] = None
    error: Optional[str] = None
    last_scan_time: Optional[str] = None

class FaceScanTriggerRequest(BaseModel):
    force_rescan: bool = False
    batch_limit: Optional[int] = None
    mode: str = "discover"
    person_ids: Optional[List[int]] = None
    threshold: float = 0.48

class TargetedFaceScanRequest(BaseModel):
    person_ids: Optional[List[int]] = None
    preview_token: Optional[str] = None
    name: Optional[str] = None
    batch_limit: Optional[int] = None
    threshold: float = 0.48

class PreviewFaceOut(BaseModel):
    token: str
    box_x: float
    box_y: float
    box_w: float
    box_h: float
    score: float
    thumbnail_data_url: str
    matched_person_id: Optional[int] = None
    matched_person_name: Optional[str] = None
    matched_in_library: bool = False

class FaceAddToLibraryRequest(BaseModel):
    name: Optional[str] = None

class FaceReassignRequest(BaseModel):
    person_id: Optional[int] = None
    new_person_name: Optional[str] = None

