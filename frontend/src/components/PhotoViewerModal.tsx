import React, { useState, useEffect, useCallback } from 'react';
import { 
  X, 
  ChevronLeft, 
  ChevronRight, 
  ZoomIn, 
  ZoomOut, 
  RotateCw, 
  Heart, 
  Download, 
  Trash2, 
  Info,
  Camera,
  Calendar,
  HardDrive,
  Folder,
  Maximize2,
  Users,
  Scan,
  UserPlus,
  Ban,
  Loader2
} from 'lucide-react';
import { MediaItem, Face } from '../types';
import { api } from '../services/api';

interface PhotoViewerModalProps {
  item: MediaItem;
  itemsList: MediaItem[];
  onClose: () => void;
  onNavigate: (item: MediaItem) => void;
  onToggleFavorite: (id: number) => void;
  onDelete: (id: number) => void;
  onNavigateToPerson?: (personId: number) => void;
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

export const PhotoViewerModal: React.FC<PhotoViewerModalProps> = ({
  item,
  itemsList,
  onClose,
  onNavigate,
  onToggleFavorite,
  onDelete,
  onNavigateToPerson,
}) => {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [showInfo, setShowInfo] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [faces, setFaces] = useState<Face[]>([]);
  const [isScanningFaces, setIsScanningFaces] = useState(false);
  const [faceActionNotice, setFaceActionNotice] = useState<string | null>(null);

  // Load faces for current photo
  useEffect(() => {
    let active = true;
    api.getMediaFaces(item.id)
      .then((f) => {
        if (active) setFaces(f);
      })
      .catch(() => {
        if (active) setFaces([]);
      });
    return () => { active = false; };
  }, [item.id]);

  // Find index in itemsList
  const currentIndex = itemsList.findIndex((i) => i.id === item.id);
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex !== -1 && currentIndex < itemsList.length - 1;

  const handlePrev = useCallback(() => {
    if (hasPrev) {
      setZoom(1);
      setRotation(0);
      setIsLoaded(false);
      onNavigate(itemsList[currentIndex - 1]);
    }
  }, [hasPrev, currentIndex, itemsList, onNavigate]);

  const handleNext = useCallback(() => {
    if (hasNext) {
      setZoom(1);
      setRotation(0);
      setIsLoaded(false);
      onNavigate(itemsList[currentIndex + 1]);
    }
  }, [hasNext, currentIndex, itemsList, onNavigate]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') handlePrev();
      else if (e.key === 'ArrowRight') handleNext();
      else if (e.key === 'i' || e.key === 'I') setShowInfo(prev => !prev);
      else if (e.key === '+') setZoom(z => Math.min(4, z + 0.25));
      else if (e.key === '-') setZoom(z => Math.max(0.5, z - 0.25));
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handlePrev, handleNext, onClose]);

  const handleZoomIn = () => setZoom(z => Math.min(4, z + 0.25));
  const handleZoomOut = () => setZoom(z => Math.max(0.5, z - 0.25));
  const handleRotate = () => setRotation(r => (r + 90) % 360);
  const handleResetZoom = () => { setZoom(1); setRotation(0); };

  const handleDetectFacesInPhoto = async () => {
    try {
      setIsScanningFaces(true);
      setFaceActionNotice(null);
      const detected = await api.scanMediaFaces(item.id);
      setFaces(detected);
      if (detected.length === 0) {
        setFaceActionNotice('No faces detected in this photo.');
      }
    } catch (e: any) {
      setFaceActionNotice(e.message || 'Failed to detect faces');
    } finally {
      setIsScanningFaces(false);
    }
  };

  const handleAddFaceToLibrary = async (face: Face, andScan = false) => {
    try {
      const updated = await api.addFaceToLibrary(face.id);
      setFaces(prev => prev.map(f => f.id === face.id ? updated : f));
      if (andScan && updated.person_id) {
        await api.startTargetedFaceScan({ person_ids: [updated.person_id] });
        setFaceActionNotice('Added to library & scanning photos for this face...');
      } else {
        setFaceActionNotice('Added person to your library');
      }
    } catch (e: any) {
      setFaceActionNotice(e.message || 'Failed to add to library');
    }
  };

  const handleIgnoreFace = async (faceId: number) => {
    try {
      await api.ignoreFace(faceId);
      setFaces(prev => prev.filter(f => f.id !== faceId));
      setFaceActionNotice('Face ignored — will not be made into a library');
    } catch (e: any) {
      setFaceActionNotice(e.message || 'Failed to ignore face');
    }
  };

  const formattedDate = item.date_taken 
    ? new Date(item.date_taken).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })
    : new Date(item.date_modified).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' });

  return (
    <div className="fixed inset-0 z-50 bg-black flex select-none overflow-hidden animate-in fade-in duration-200">
      {/* Main Image Area */}
      <div className="relative flex-1 flex items-center justify-center h-full overflow-hidden">
        {/* Top Controls Toolbar */}
        <div className="absolute top-0 left-0 right-0 h-16 bg-gradient-to-b from-black/80 via-black/40 to-transparent flex items-center justify-between px-4 z-20">
          {/* Back/Close Button */}
          <button
            onClick={onClose}
            className="p-2 rounded-full text-white/80 hover:text-white hover:bg-white/10 transition-colors"
            title="Close viewer (Esc)"
          >
            <X className="w-6 h-6" />
          </button>

          {/* Center Info Title */}
          <div className="hidden sm:block text-white/90 text-sm font-medium truncate max-w-md drop-shadow">
            {item.filename}
          </div>

          {/* Right Action Icons */}
          <div className="flex items-center gap-1 sm:gap-2">
            <button
              onClick={handleZoomOut}
              className="p-2 rounded-full text-white/80 hover:text-white hover:bg-white/10 transition-colors"
              title="Zoom out (-)"
            >
              <ZoomOut className="w-5 h-5" />
            </button>
            <button
              onClick={handleZoomIn}
              className="p-2 rounded-full text-white/80 hover:text-white hover:bg-white/10 transition-colors"
              title="Zoom in (+)"
            >
              <ZoomIn className="w-5 h-5" />
            </button>
            <button
              onClick={handleRotate}
              className="p-2 rounded-full text-white/80 hover:text-white hover:bg-white/10 transition-colors"
              title="Rotate 90°"
            >
              <RotateCw className="w-5 h-5" />
            </button>
            <button
              onClick={() => onToggleFavorite(item.id)}
              className="p-2 rounded-full text-white/80 hover:text-white hover:bg-white/10 transition-colors"
              title={item.is_favorite ? 'Remove Favorite' : 'Add to Favorites'}
            >
              <Heart className={`w-5 h-5 ${item.is_favorite ? 'text-rose-500 fill-rose-500' : ''}`} />
            </button>
            <a
              href={`/api/media/${item.id}/download`}
              download={item.filename}
              className="p-2 rounded-full text-white/80 hover:text-white hover:bg-white/10 transition-colors"
              title="Download original file"
            >
              <Download className="w-5 h-5" />
            </a>
            <button
              onClick={() => {
                if (confirm(`Move "${item.filename}" to trash?`)) {
                  onDelete(item.id);
                  onClose();
                }
              }}
              className="p-2 rounded-full text-white/80 hover:text-rose-400 hover:bg-rose-500/20 transition-colors"
              title="Delete to Trash"
            >
              <Trash2 className="w-5 h-5" />
            </button>
            <button
              onClick={() => setShowInfo(!showInfo)}
              className={`p-2 rounded-full transition-colors ${
                showInfo ? 'bg-white/20 text-white' : 'text-white/80 hover:text-white hover:bg-white/10'
              }`}
              title="Photo Info (I)"
            >
              <Info className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Previous Button */}
        {hasPrev && (
          <button
            onClick={handlePrev}
            className="absolute left-4 top-1/2 -translate-y-1/2 p-3 rounded-full bg-black/40 hover:bg-black/70 text-white/90 hover:text-white transition-all z-20"
            title="Previous (Left Arrow)"
          >
            <ChevronLeft className="w-7 h-7" />
          </button>
        )}

        {/* Next Button */}
        {hasNext && (
          <button
            onClick={handleNext}
            className="absolute right-4 top-1/2 -translate-y-1/2 p-3 rounded-full bg-black/40 hover:bg-black/70 text-white/90 hover:text-white transition-all z-20"
            title="Next (Right Arrow)"
          >
            <ChevronRight className="w-7 h-7" />
          </button>
        )}

        {/* Photo Canvas */}
        <div 
          className="w-full h-full flex items-center justify-center p-4 transition-transform duration-200"
          onDoubleClick={handleResetZoom}
        >
          <img
            src={item.original_url}
            alt={item.filename}
            onLoad={() => setIsLoaded(true)}
            style={{
              transform: `scale(${zoom}) rotate(${rotation}deg)`,
              transformOrigin: 'center center',
              maxHeight: '92vh',
              maxWidth: '92vw',
            }}
            className={`object-contain transition-transform duration-200 shadow-2xl ${
              isLoaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
          {!isLoaded && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
            </div>
          )}
        </div>
      </div>

      {/* Info Sidebar Panel */}
      {showInfo && (
        <aside className="w-80 md:w-96 bg-[#1e1e1e] border-l border-gray-800 text-gray-200 p-6 flex flex-col h-full overflow-y-auto animate-in slide-in-from-right duration-200 z-30">
          <div className="flex items-center justify-between pb-4 border-b border-gray-800 mb-6">
            <h3 className="text-base font-semibold text-white">Photo Details</h3>
            <button
              onClick={() => setShowInfo(false)}
              className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="space-y-6">
            {/* Filename & size */}
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">File Name</p>
              <p className="text-sm font-medium text-white break-all">{item.filename}</p>
            </div>

            {/* Date taken */}
            <div className="flex items-start gap-3">
              <Calendar className="w-5 h-5 text-blue-400 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Date & Time</p>
                <p className="text-sm font-medium text-white">{formattedDate}</p>
              </div>
            </div>

            {/* Dimensions & file size */}
            <div className="flex items-start gap-3">
              <HardDrive className="w-5 h-5 text-emerald-400 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Dimensions & Size</p>
                <p className="text-sm font-medium text-white">
                  {item.width && item.height ? `${item.width} × ${item.height} (${Math.round((item.width * item.height) / 1000000)} MP)` : 'Unknown resolution'}
                </p>
                <p className="text-xs text-gray-400 mt-0.5">{formatBytes(item.file_size)} • {item.mime_type}</p>
              </div>
            </div>

            {/* People In This Photo */}
            <div className="pt-2 border-t border-gray-800">
              <div className="flex items-center justify-between mb-2.5">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-blue-400" />
                  <span>Faces ({faces.length})</span>
                </p>
                <button
                  onClick={handleDetectFacesInPhoto}
                  disabled={isScanningFaces}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg bg-gray-800 hover:bg-gray-700 text-[11px] font-medium text-blue-400 disabled:opacity-50"
                  title="Detect faces in this photo"
                >
                  {isScanningFaces ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Scan className="w-3 h-3" />
                  )}
                  <span>{faces.length > 0 ? 'Re-detect' : 'Detect Faces'}</span>
                </button>
              </div>

              {faceActionNotice && (
                <p className="text-[11px] text-amber-300 bg-amber-950/40 border border-amber-800/60 rounded-lg px-2.5 py-1.5 mb-2">
                  {faceActionNotice}
                </p>
              )}

              {faces.length > 0 && (
                <div className="space-y-2">
                  {faces.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between gap-2 p-1.5 rounded-xl bg-gray-800/70"
                    >
                      <button
                        onClick={() => {
                          if (f.person_id && f.person_in_library && onNavigateToPerson) {
                            onClose();
                            onNavigateToPerson(f.person_id);
                          }
                        }}
                        disabled={!f.person_id || !f.person_in_library}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left disabled:cursor-default"
                        title={f.person_in_library ? "View person's library" : 'Not in library yet'}
                      >
                        <img
                          src={f.thumbnail_url}
                          alt="face"
                          className="w-7 h-7 rounded-full object-cover border border-gray-600 flex-shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-gray-100 truncate">
                            {f.person_name || 'Unknown face'}
                          </p>
                          <p className="text-[10px] text-gray-400">
                            {f.person_in_library ? 'In Library' : 'Not in Library'}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 flex-shrink-0">
                        {!f.person_in_library && (
                          <button
                            onClick={() => handleAddFaceToLibrary(f, false)}
                            className="p-1.5 rounded-lg text-gray-300 hover:text-blue-400 hover:bg-gray-700"
                            title="Add to People Library"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          onClick={() => handleAddFaceToLibrary(f, true)}
                          className="p-1.5 rounded-lg text-gray-300 hover:text-emerald-400 hover:bg-gray-700"
                          title="Scan library for this face"
                        >
                          <Scan className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleIgnoreFace(f.id)}
                          className="p-1.5 rounded-lg text-gray-300 hover:text-amber-400 hover:bg-gray-700"
                          title="Ignore this face (don't add to library)"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Camera and EXIF Details */}
            {(item.camera_make || item.camera_model) && (
              <div className="flex items-start gap-3">
                <Camera className="w-5 h-5 text-amber-400 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Camera</p>
                  <p className="text-sm font-medium text-white">
                    {item.camera_make} {item.camera_model}
                  </p>
                  {item.lens_model && (
                    <p className="text-xs text-gray-400">{item.lens_model}</p>
                  )}
                  <div className="flex flex-wrap gap-2 text-xs text-gray-300 pt-1">
                    {item.focal_length && <span>{item.focal_length}mm</span>}
                    {item.exposure_time && <span>{item.exposure_time}s</span>}
                    {item.iso && <span>ISO {item.iso}</span>}
                  </div>
                </div>
              </div>
            )}

            {/* Folder Location on Server */}
            <div className="flex items-start gap-3">
              <Folder className="w-5 h-5 text-purple-400 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Server Folder</p>
                <p className="text-sm font-medium text-white break-all">{item.folder_path}</p>
                <p className="text-xs text-gray-400 break-all mt-0.5">{item.relative_path}</p>
              </div>
            </div>

            {/* SHA-256 Hash */}
            {item.file_hash && (
              <div className="pt-2 border-t border-gray-800">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">SHA-256 Hash</p>
                <p className="text-[11px] font-mono text-gray-400 break-all bg-black/40 p-2 rounded-lg">
                  {item.file_hash}
                </p>
              </div>
            )}
          </div>
        </aside>
      )}
    </div>
  );
};
