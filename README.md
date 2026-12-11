# Nirva Photos - Self-Hosted Personal Photo & Video Cloud

**Nirva Photos** is a modern, self-hosted photo and video cloud inspired by Google Photos. It runs on your local Windows server PC, recursively monitors your media hard drives, and provides a gallery interface accessible from any phone, tablet, or laptop on your home Wi-Fi or remotely over the internet.

---

## 🌟 Key Features

### 1. Google Photos-Inspired Interface
- **Chronological Date Grouping**: Photos and videos are grouped under sticky date headers (*"Today"*, *"Yesterday"*, *"November 2026"*).
- **Date Checkmark Selection**: Select all media items taken on a specific day with a single click.
- **Fluid Masonry / Aspect Grid**: Responsive grid with hover preview, duration badges for videos, and multi-selection checkmarks.
- **Multi-Selection Floating Action Bar**: Batch favorite, batch download, batch add to custom albums, or move to trash.
- **Dark & Light Mode**: Clean aesthetic with automatic theme persistence.

### 2. High-Performance Media Processing
- **Automatic Recursive Scanner**: Traverses nested directory hierarchies without modifying or moving existing files.
- **Optimized Thumbnail Engine**: Generates compressed WebP thumbnails using Pillow (PIL) for instantaneous loading across 50,000+ files.
- **Video Previews**: Video frame extraction and metadata inspection using FFmpeg and OpenCV.
- **HTTP Range Requests (RFC 7233)**: Supports smooth video streaming, instant seeking, and scrubbing without downloading full video files.

### 3. Integrated Full-Screen Photo Viewer & Video Player
- **Photo Lightbox**: High-resolution zoom in/out, 90° rotation, prev/next keyboard navigation (`←`/`→`), download, and favorite toggle.
- **EXIF Metadata Inspector**: Slide-out panel showing camera make & model, lens, aperture, shutter speed, ISO, dimensions, file size, and exact folder path on server disk.
- **People in Photo Tags**: Slide-out panel reveals recognized faces with direct click-through to their person collections.
- **Custom HTML5 Video Player**: Play/pause, scrubbing bar, volume control, playback speed (0.5x, 1x, 1.5x, 2x), resolution badge, and fullscreen toggle.

### 4. Face Recognition & People Collections
- **Deep Learning Face Detection**: OpenCV YuNet CNN detector detects faces with 5-point facial landmarks and automatic EXIF orientation normalization.
- **Deep Feature Extraction**: OpenCV SFace DNN neural network extracts 128-dimensional normalized facial feature vectors.
- **Automatic Face Clustering**: Unsupervised cosine-similarity Agglomerative clustering automatically identifies distinct people and groups photos.
- **Google Photos-Style People Hub**: Circular avatar galleries, inline collection renaming, face merging, and instant 1-click conversion from face collection to virtual album.
- **Background Async Face Scanner**: Multi-threaded non-blocking processing with live progress, pause/resume, and zero impact on photo browsing.
- **Face Search Integration**: Search for a person's name in the top search bar to instantaneously find all photos of that person.

### 5. Automatic Device Backup Station
- **Device Backup Flow**: Select photos and videos from your phone or device to back up to the server.
- **Client SHA-256 Duplicate Skipping**: Hashes are checked against the database before upload—identical photos are skipped without wasting network bandwidth.
- **Backup History Log**: Tracks session history, files added, duplicates skipped, bytes transferred, and target backup folders.
- **Safe Archival**: Original files on your device are **never** deleted or altered.

### 5. Disk Folder Explorer & Virtual Albums
- **Disk Folders View**: Real-time mirror of server directories (`Photos/Family`, `Trips`, `Recordings`, etc.) with media counts.
- **Virtual Albums**: Organize photos into custom albums using database references—zero disk duplication.
- **Search & Filter**: Search by filename, camera make/model, folder path, or date. Filter by photos only, videos only, or sort by size/date.

### 6. Storage & Server Management
- **Disk Usage Gauge**: Live partition disk space usage (used vs available GB) via `psutil`.
- **Media Breakdown**: File count and size metrics for photos vs videos.
- **Top Largest Files**: Instant overview of the largest 4K videos or raw files taking up server disk space.
- **Configurable Settings**: Change Media Root folder, thumbnail size, and auto-scan frequency with instant rescanning.

---

## 📂 Project Structure

```
NC-Archive/
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── config.py           # Config, paths, ffmpeg detection, environment loader
│   │   ├── database.py         # SQLite engine with WAL mode and session management
│   │   ├── models.py           # SQLAlchemy models: MediaItem, Album, BackupLog, User
│   │   ├── schemas.py          # Pydantic schemas for REST APIs
│   │   ├── auth.py             # Password hashing (bcrypt) & JWT tokens
│   │   ├── scanner.py          # Recursive folder scanner & EXIF/video parser
│   │   ├── thumbnails.py       # WebP thumbnail caching with EXIF orientation fix
│   │   ├── main.py             # FastAPI entrypoint & SPA static file server
│   │   └── routers/
│   │       ├── auth.py         # Login, registration, token validation
│   │       ├── media.py        # Gallery listing, thumbnail & original streaming
│   │       ├── folders.py      # Folder list and creation
│   │       ├── scan.py         # Manual & background scanning status
│   │       ├── upload.py       # Drag-and-drop file upload with deduplication
│   │       ├── backup.py       # Device backup station & duplicate check
│   │       ├── albums.py       # Virtual albums management
│   │       ├── storage.py      # Storage statistics & largest files
│   │       ├── settings.py     # Server configuration & rescan trigger
│   │       ├── search.py       # Fast multi-field media search
│   │       ├── people.py       # People collections & album conversion
│   │       └── faces.py        # Face scanner & cropped avatar serving
│   ├── requirements.txt        # Python backend dependencies
│   └── run.py                  # Uvicorn production server runner
│
│   # Runtime cache, database, thumbnails, faces & models are stored outside the repo in:
│   # %TEMP%\nirva-photos\ (nirva.db, thumbnails/, faces/, models/, tmp/)
├── frontend/
│   ├── src/
│   │   ├── components/         # React components (MediaGrid, TopNav, Sidebar, Viewers, etc.)
│   │   ├── context/            # ThemeContext & AuthContext
│   │   ├── services/api.ts     # REST client
│   │   ├── types/index.ts      # TypeScript interfaces
│   │   ├── App.tsx             # Master dashboard layout
│   │   └── main.tsx            # React application entry
│   ├── package.json
│   ├── tailwind.config.js
│   └── vite.config.ts
├── .env.example                # Example configuration template
├── setup.bat                   # Automated one-click installer
├── start.bat                   # One-click launcher with LAN IP display
└── README.md                   # Complete documentation
```

---

## 🚀 Quick Start Guide (Windows Server)

### Prerequisites
1. **Python 3.10+** (Ensure *"Add Python to PATH"* is checked during installation).
2. **Node.js 20+** (Included in `%LOCALAPPDATA%\Programs\nodejs` or installed globally).

### Step 1: Automated Setup
Run the setup script once to install all dependencies and compile frontend assets:
```cmd
setup.bat
```

### Step 2: Launch Server
Double-click `start.bat` or run:
```cmd
start.bat
```
The server will start on port `8000` and display your local and network URLs:
```
========================================================
  ACCESS NIRVA PHOTOS FROM YOUR BROWSER:

  Local PC:    http://localhost:8000
  Home Wi-Fi:  http://192.168.29.145:8000
========================================================
```

---

## 📱 Accessing from Phones & Tablets (Local Wi-Fi)

1. Connect your iPhone, iPad, or Android phone to the **same Wi-Fi network** as the server PC.
2. Open Safari or Chrome on your mobile device and navigate to:
   ```
   http://192.168.29.145:8000
   ```
   *(Replace with your server PC's IP address shown in `start.bat` or `ipconfig`).*
3. **Add to Home Screen (PWA)**:
   - **iOS (Safari)**: Tap the Share button $\rightarrow$ tap **"Add to Home Screen"**.
   - **Android (Chrome)**: Tap the 3-dots menu $\rightarrow$ tap **"Install App"** or **"Add to Home screen"**.
4. Open the Backup tab on your phone to upload and back up your mobile camera roll directly to your server PC.

---

## 🔒 Windows Firewall Configuration

If other devices on your home Wi-Fi cannot connect to port 8000, allow Python through the Windows Firewall. Run this PowerShell command as Administrator:

```powershell
New-NetFirewallRule -DisplayName "Nirva Photos Server" -Direction Inbound -LocalPort 8000 -Protocol TCP -Action Allow
```

---

## 🌐 Remote Access Outside Home (Reverse Proxy)

To access your photo library securely when away from home:

### Option A: Cloudflare Tunnel (Recommended - Free & Secure)
1. Install `cloudflared` on your Windows PC.
2. Run:
   ```cmd
   cloudflared tunnel --url http://localhost:8000
   ```
3. Cloudflare provides a secure `https://your-custom-name.trycloudflare.com` URL with automatic SSL encryption without needing port forwarding on your router!

### Option B: Caddy or Nginx
Example Caddyfile for automatic Let's Encrypt HTTPS:
```caddy
photos.yourdomain.com {
    reverse_proxy localhost:8000
}
```

---

## ⚙️ Automatic Startup on Windows Boot

To make Nirva Photos automatically launch when your Windows Server PC powers on:

### Method 1: Windows Startup Folder (Easiest)
1. Press `Win + R`, type `shell:startup`, and press Enter.
2. Right-click inside the folder $\rightarrow$ **New** $\rightarrow$ **Shortcut**.
3. Set the target to:
   ```cmd
   "C:\Users\NiraServer\Desktop\NC-Archive\start.bat"
   ```
4. Click Next, name it `Nirva Photos`, and click Finish.

### Method 2: Windows Task Scheduler (Runs without logging in)
1. Open **Task Scheduler** from the Start Menu.
2. Click **Create Task...** $\rightarrow$ Name it `NirvaPhotos`.
3. Check **"Run whether user is logged on or not"** and **"Run with highest privileges"**.
4. Under **Triggers**, click **New...** $\rightarrow$ select **At startup**.
5. Under **Actions**, click **New...** $\rightarrow$ Action: **Start a program**:
   - Program/script: `python.exe`
   - Arguments: `backend\run.py`
   - Start in: `C:\Users\NiraServer\Desktop\NC-Archive`
6. Click OK.

---

## 🛠️ Configuration Options (`.env`)

You can customize server settings in `.env`:

| Key | Default | Description |
|---|---|---|
| `MEDIA_ROOT` | `D:/Media` | Main folder scanned recursively for photos & videos |
| `DATA_DIR` | `%TEMP%\nirva-photos` | Database & internal server storage path (outside repo) |
| `THUMBNAILS_DIR` | `%TEMP%\nirva-photos\thumbnails` | Pre-rendered WebP thumbnails directory |
| `FACES_DIR` | `%TEMP%\nirva-photos\faces` | Cropped WebP face avatar directory |
| `MODELS_DIR` | `%TEMP%\nirva-photos\models` | Face detection/recognition ONNX models directory |
| `TEMP_DIR` | `%TEMP%\nirva-photos\tmp` | Temporary staging directory for uploads/backups |
| `PORT` | `8000` | Port the web application listens on |
| `HOST` | `0.0.0.0` | IP interface binding (`0.0.0.0` for LAN access) |
| `JWT_SECRET` | *(Random string)* | Cryptographic key for user sessions |
| `AUTO_SCAN_MINUTES` | `30` | Interval in minutes between incremental folder rescans |
| `ALLOW_REGISTRATION`| `true` | Whether new users can create accounts |

---

## 📡 REST API Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | Web application single-page interface |
| `GET` | `/api/health` | Server health check & media root info |
| `GET` | `/api/media` | Paginated media items with filtering and search |
| `GET` | `/api/media/{id}` | Single media item details & EXIF |
| `GET` | `/api/media/{id}/thumbnail` | Cached WebP thumbnail stream |
| `GET` | `/api/media/{id}/original` | Original photo or HTTP 206 video stream |
| `GET` | `/api/media/{id}/download` | Direct file download with attachment headers |
| `POST`| `/api/media/{id}/favorite` | Toggle favorite heart status |
| `DELETE`| `/api/media/{id}` | Move item to trash (or permanent deletion) |
| `POST`| `/api/media/batch` | Batch favorite, delete, or restore items |
| `GET` | `/api/folders` | Real directory tree & media count |
| `POST`| `/api/folders` | Create new directory inside MEDIA_ROOT |
| `POST`| `/api/scan` | Trigger manual recursive folder rescan |
| `GET` | `/api/scan/status` | Live scanning progress & file counts |
| `POST`| `/api/upload` | Multi-file upload with automatic thumbnailing |
| `POST`| `/api/backup` | Device backup endpoint |
| `POST`| `/api/backup/check-duplicates` | SHA-256 duplicate detection endpoint |
| `GET` | `/api/backup/history` | Log of past backup sessions |
| `GET` | `/api/storage` | Disk partition metrics & largest files |
| `GET` | `/api/albums` | List virtual albums |
| `POST`| `/api/albums` | Create new virtual album |
| `POST`| `/api/albums/{id}/items` | Add media IDs to album |
| `GET` | `/api/people` | List people collections with cover avatars and media counts |
| `GET` | `/api/people/{id}` | Single person collection details |
| `PUT` | `/api/people/{id}` | Rename person, set cover face, or hide person |
| `DELETE`| `/api/people/{id}` | Remove person collection (unassign faces) |
| `POST`| `/api/people/{id}/merge` | Merge another person collection into this one |
| `POST`| `/api/people/{id}/make-album` | Convert face collection into a virtual Album |
| `GET` | `/api/people/{id}/media` | Paginated photos featuring this person |
| `GET` | `/api/people/{id}/thumbnail` | Person cover avatar WebP stream |
| `GET` | `/api/faces/status` | Live face scanner progress & statistics |
| `POST`| `/api/faces/scan` | Start background library face scanner |
| `POST`| `/api/faces/scan/stop` | Stop background library face scanner |
| `POST`| `/api/faces/cluster` | Trigger face clustering into people collections |
| `GET` | `/api/faces/{id}/thumbnail` | Individual cropped face avatar WebP stream |
| `GET` | `/api/media/{id}/faces` | List detected faces in a specific photo |
| `GET` | `/api/settings` | Get system settings & FFmpeg status |
| `PUT` | `/api/settings` | Update settings & change media root |
| `POST`| `/api/auth/login` | User authentication returning JWT token |
| `POST`| `/api/auth/register` | Register new user account |
