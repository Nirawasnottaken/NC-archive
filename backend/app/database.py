import os
from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker
from app.config import settings

DB_FILE = os.path.join(settings.DATA_DIR, "nirva.db")
DATABASE_URL = f"sqlite:///{DB_FILE}"

engine = create_engine(
    DATABASE_URL,
    connect_args={
        "check_same_thread": False,
        "timeout": 60.0
    },
    echo=False
)

# Enable WAL mode, busy timeout, and foreign keys for SQLite
@event.listens_for(engine, "connect")
def set_sqlite_pragma(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.execute("PRAGMA synchronous=NORMAL")
    cursor.execute("PRAGMA busy_timeout=60000")
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def init_db():
    Base.metadata.create_all(bind=engine)
    try:
        with engine.begin() as conn:
            cursor = conn.connection.cursor()
            cursor.execute("PRAGMA table_info(media_items)")
            cols = [r[1] for r in cursor.fetchall()]
            if "is_face_processed" not in cols:
                cursor.execute("ALTER TABLE media_items ADD COLUMN is_face_processed BOOLEAN DEFAULT 0")
                cursor.execute("CREATE INDEX IF NOT EXISTS idx_media_face_processed ON media_items(file_type, is_face_processed, is_deleted)")

            cursor.execute("PRAGMA table_info(people)")
            people_cols = [r[1] for r in cursor.fetchall()]
            if "in_library" not in people_cols:
                cursor.execute("ALTER TABLE people ADD COLUMN in_library BOOLEAN DEFAULT 0")
                cursor.execute("CREATE INDEX IF NOT EXISTS idx_people_in_library ON people(in_library)")
                # Keep previously named people in the library automatically; unnamed clusters remain candidates
                cursor.execute("UPDATE people SET in_library = 1 WHERE name IS NOT NULL AND TRIM(name) != ''")
            if "is_ignored" not in people_cols:
                cursor.execute("ALTER TABLE people ADD COLUMN is_ignored BOOLEAN DEFAULT 0")
                cursor.execute("CREATE INDEX IF NOT EXISTS idx_people_is_ignored ON people(is_ignored)")
            if "reference_embedding" not in people_cols:
                cursor.execute("ALTER TABLE people ADD COLUMN reference_embedding BLOB")
            if "reference_thumbnail_path" not in people_cols:
                cursor.execute("ALTER TABLE people ADD COLUMN reference_thumbnail_path VARCHAR(512)")

            cursor.execute("PRAGMA table_info(faces)")
            face_cols = [r[1] for r in cursor.fetchall()]
            if "is_ignored" not in face_cols:
                cursor.execute("ALTER TABLE faces ADD COLUMN is_ignored BOOLEAN DEFAULT 0")
                cursor.execute("CREATE INDEX IF NOT EXISTS idx_faces_is_ignored ON faces(is_ignored)")
    except Exception as e:
        print(f"[DB Init Migration Error]: {e}")
