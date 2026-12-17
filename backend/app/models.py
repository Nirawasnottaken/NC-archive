import datetime
from sqlalchemy import (
    Column, Integer, String, Float, Boolean, DateTime,
    ForeignKey, Text, Table, Index, LargeBinary
)
from sqlalchemy.orm import relationship
from app.database import Base

album_media = Table(
    "album_media",
    Base.metadata,
    Column("album_id", Integer, ForeignKey("albums.id", ondelete="CASCADE"), primary_key=True),
    Column("media_id", Integer, ForeignKey("media_items.id", ondelete="CASCADE"), primary_key=True),
    Column("added_at", DateTime, default=datetime.datetime.utcnow)
)

media_tags = Table(
    "media_tags",
    Base.metadata,
    Column("media_id", Integer, ForeignKey("media_items.id", ondelete="CASCADE"), primary_key=True),
    Column("tag_id", Integer, ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True)
)

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(100), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    is_admin = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

class MediaItem(Base):
    __tablename__ = "media_items"

    id = Column(Integer, primary_key=True, index=True)
    file_path = Column(String(1024), unique=True, nullable=False, index=True)
    relative_path = Column(String(1024), nullable=False, index=True)
    filename = Column(String(255), nullable=False, index=True)
    folder_path = Column(String(1024), nullable=False, index=True)
    file_type = Column(String(20), nullable=False, index=True) # "image" or "video"
    mime_type = Column(String(100), nullable=False)
    file_size = Column(Integer, nullable=False, default=0) # Bytes
    file_hash = Column(String(64), index=True, nullable=True) # SHA-256
    
    # Dimensions & duration
    width = Column(Integer, nullable=True)
    height = Column(Integer, nullable=True)
    duration = Column(Float, nullable=True) # In seconds for videos
    fps = Column(Float, nullable=True)
    
    # Thumbnail relative path
    thumbnail_path = Column(String(512), nullable=True)
    
    # Date metadata
    date_taken = Column(DateTime, index=True, nullable=True)
    date_modified = Column(DateTime, index=True, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    
    # EXIF data
    camera_make = Column(String(100), nullable=True)
    camera_model = Column(String(100), nullable=True)
    lens_model = Column(String(100), nullable=True)
    iso = Column(Integer, nullable=True)
    exposure_time = Column(String(50), nullable=True)
    focal_length = Column(Float, nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    
    # User actions
    is_favorite = Column(Boolean, default=False, index=True)
    is_deleted = Column(Boolean, default=False, index=True)
    deleted_at = Column(DateTime, nullable=True)
    is_face_processed = Column(Boolean, default=False, index=True)
    
    # Relationships
    albums = relationship("Album", secondary=album_media, back_populates="items")
    tags = relationship("Tag", secondary=media_tags, back_populates="items")
    faces = relationship("Face", back_populates="media_item", cascade="all, delete-orphan")

    __table_args__ = (
        Index("idx_media_folder_date", "folder_path", "date_modified"),
        Index("idx_media_type_fav", "file_type", "is_favorite"),
    )

class Album(Base):
    __tablename__ = "albums"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(255), nullable=False, index=True)
    description = Column(Text, nullable=True)
    cover_media_id = Column(Integer, ForeignKey("media_items.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    cover = relationship("MediaItem", foreign_keys=[cover_media_id])
    items = relationship("MediaItem", secondary=album_media, back_populates="albums")

class Tag(Base):
    __tablename__ = "tags"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False, index=True)

    items = relationship("MediaItem", secondary=media_tags, back_populates="tags")

class BackupLog(Base):
    __tablename__ = "backup_logs"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String(64), index=True, nullable=False)
    device_name = Column(String(100), nullable=True)
    files_count = Column(Integer, default=0)
    total_bytes = Column(Integer, default=0)
    duplicates_skipped = Column(Integer, default=0)
    status = Column(String(50), default="completed") # in_progress, completed, failed
    target_folder = Column(String(512), nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

class AppSetting(Base):
    __tablename__ = "app_settings"

    key = Column(String(100), primary_key=True)
    value = Column(Text, nullable=False)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class Person(Base):
    __tablename__ = "people"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=True, index=True)
    cover_face_id = Column(
        Integer,
        ForeignKey("faces.id", use_alter=True, name="fk_person_cover_face", ondelete="SET NULL"),
        nullable=True
    )
    is_hidden = Column(Boolean, default=False, index=True)
    in_library = Column(Boolean, default=False, index=True)
    is_ignored = Column(Boolean, default=False, index=True)
    reference_embedding = Column(LargeBinary, nullable=True)
    reference_thumbnail_path = Column(String(512), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    faces = relationship("Face", back_populates="person", foreign_keys="Face.person_id")
    cover_face = relationship("Face", foreign_keys=[cover_face_id], post_update=True)


class Face(Base):
    __tablename__ = "faces"

    id = Column(Integer, primary_key=True, index=True)
    media_id = Column(Integer, ForeignKey("media_items.id", ondelete="CASCADE"), nullable=False, index=True)
    person_id = Column(Integer, ForeignKey("people.id", ondelete="SET NULL"), nullable=True, index=True)

    # Normalized bounding box (0.0 to 1.0)
    box_x = Column(Float, nullable=False)
    box_y = Column(Float, nullable=False)
    box_w = Column(Float, nullable=False)
    box_h = Column(Float, nullable=False)

    score = Column(Float, nullable=False)
    embedding = Column(LargeBinary, nullable=False)
    thumbnail_path = Column(String(512), nullable=True)
    is_ignored = Column(Boolean, default=False, index=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    media_item = relationship("MediaItem", back_populates="faces")
    person = relationship("Person", back_populates="faces", foreign_keys=[person_id])
