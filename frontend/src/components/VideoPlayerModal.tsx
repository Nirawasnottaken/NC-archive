import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
  X, 
  Play, 
  Pause, 
  Volume2, 
  VolumeX, 
  Maximize, 
  RotateCcw, 
  Download, 
  Heart, 
  Trash2, 
  Info, 
  ChevronLeft, 
  ChevronRight,
  Folder,
  Calendar,
  HardDrive
} from 'lucide-react';
import { MediaItem } from '../types';
import { formatBytes } from './PhotoViewerModal';
import { formatDuration } from './MediaCard';

interface VideoPlayerModalProps {
  item: MediaItem;
  itemsList: MediaItem[];
  onClose: () => void;
  onNavigate: (item: MediaItem) => void;
  onToggleFavorite: (id: number) => void;
  onDelete: (id: number) => void;
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  item,
  itemsList,
  onClose,
  onNavigate,
  onToggleFavorite,
  onDelete,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(item.duration || 0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [showInfo, setShowInfo] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);

  const controlsTimeoutRef = useRef<number | null>(null);

  // Navigation indices
  const currentIndex = itemsList.findIndex((i) => i.id === item.id);
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex !== -1 && currentIndex < itemsList.length - 1;

  const handlePrev = useCallback(() => {
    if (hasPrev) onNavigate(itemsList[currentIndex - 1]);
  }, [hasPrev, currentIndex, itemsList, onNavigate]);

  const handleNext = useCallback(() => {
    if (hasNext) onNavigate(itemsList[currentIndex + 1]);
  }, [hasNext, currentIndex, itemsList, onNavigate]);

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (isPlaying) {
      videoRef.current.pause();
    } else {
      videoRef.current.play();
    }
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
    }
  };

  const handleLoadedMetadata = () => {
    if (videoRef.current) {
      setDuration(videoRef.current.duration);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    setCurrentTime(time);
    if (videoRef.current) {
      videoRef.current.currentTime = time;
    }
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    videoRef.current.muted = !isMuted;
    setIsMuted(!isMuted);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    if (videoRef.current) {
      videoRef.current.volume = val;
      videoRef.current.muted = val === 0;
      setIsMuted(val === 0);
    }
  };

  const changeSpeed = (speed: number) => {
    setPlaybackSpeed(speed);
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  // Auto-hide controls
  const handleMouseMove = () => {
    setControlsVisible(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = window.setTimeout(() => {
      if (isPlaying) setControlsVisible(false);
    }, 3000);
  };

  // Keyboard controls
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === ' ' || e.key === 'k') { e.preventDefault(); togglePlay(); }
      else if (e.key === 'ArrowLeft') handlePrev();
      else if (e.key === 'ArrowRight') handleNext();
      else if (e.key === 'm') toggleMute();
      else if (e.key === 'f') toggleFullscreen();
      else if (e.key === 'i') setShowInfo(prev => !prev);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPlaying, onClose, handlePrev, handleNext]);

  return (
    <div 
      ref={containerRef}
      onMouseMove={handleMouseMove}
      className="fixed inset-0 z-50 bg-black flex select-none overflow-hidden animate-in fade-in duration-200"
    >
      <div className="relative flex-1 flex items-center justify-center h-full overflow-hidden">
        {/* Top Header Bar */}
        <div className={`absolute top-0 left-0 right-0 h-16 bg-gradient-to-b from-black/80 via-black/40 to-transparent flex items-center justify-between px-4 z-20 transition-opacity duration-300 ${
          controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}>
          <button
            onClick={onClose}
            className="p-2 rounded-full text-white/80 hover:text-white hover:bg-white/10 transition-colors"
            title="Close video (Esc)"
          >
            <X className="w-6 h-6" />
          </button>

          <div className="text-white/90 text-sm font-medium truncate max-w-md drop-shadow">
            {item.filename}
          </div>

          <div className="flex items-center gap-1 sm:gap-2">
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
              title="Download video"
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
              title="Video Info (I)"
            >
              <Info className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Previous and Next Navigation */}
        {hasPrev && (
          <button
            onClick={handlePrev}
            className={`absolute left-4 top-1/2 -translate-y-1/2 p-3 rounded-full bg-black/40 hover:bg-black/70 text-white/90 hover:text-white transition-all z-20 ${
              controlsVisible ? 'opacity-100' : 'opacity-0'
            }`}
            title="Previous (Left Arrow)"
          >
            <ChevronLeft className="w-7 h-7" />
          </button>
        )}

        {hasNext && (
          <button
            onClick={handleNext}
            className={`absolute right-4 top-1/2 -translate-y-1/2 p-3 rounded-full bg-black/40 hover:bg-black/70 text-white/90 hover:text-white transition-all z-20 ${
              controlsVisible ? 'opacity-100' : 'opacity-0'
            }`}
            title="Next (Right Arrow)"
          >
            <ChevronRight className="w-7 h-7" />
          </button>
        )}

        {/* Video Element */}
        <video
          ref={videoRef}
          src={item.original_url}
          onClick={togglePlay}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          className="max-h-[90vh] max-w-[92vw] object-contain shadow-2xl cursor-pointer"
          playsInline
        />

        {/* Center Play Icon when paused */}
        {!isPlaying && (
          <button
            onClick={togglePlay}
            className="absolute p-6 rounded-full bg-black/50 hover:bg-black/70 text-white transition-transform hover:scale-110 drop-shadow-lg z-10"
          >
            <Play className="w-12 h-12 fill-white" />
          </button>
        )}

        {/* Bottom Video Controls Overlay */}
        <div className={`absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent p-4 z-20 transition-opacity duration-300 ${
          controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}>
          {/* Progress Timeline Scrubber */}
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xs font-mono text-white/80 w-12 text-right">
              {formatDuration(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration || 100}
              step={0.1}
              value={currentTime}
              onChange={handleSeek}
              className="flex-1 h-1.5 bg-white/30 rounded-lg appearance-none cursor-pointer accent-blue-500 hover:h-2 transition-all"
            />
            <span className="text-xs font-mono text-white/80 w-12">
              {formatDuration(duration)}
            </span>
          </div>

          {/* Control Bar Buttons */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button
                onClick={togglePlay}
                className="p-2 rounded-full text-white hover:bg-white/10"
                title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              >
                {isPlaying ? <Pause className="w-6 h-6 fill-white" /> : <Play className="w-6 h-6 fill-white" />}
              </button>

              {/* Volume */}
              <div className="flex items-center gap-1.5 group">
                <button
                  onClick={toggleMute}
                  className="p-2 rounded-full text-white hover:bg-white/10"
                  title="Mute / Unmute"
                >
                  {isMuted || volume === 0 ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={handleVolumeChange}
                  className="w-16 sm:w-20 h-1 bg-white/30 rounded appearance-none cursor-pointer accent-blue-500"
                />
              </div>

              {/* Resolution badge */}
              {item.width && item.height && (
                <span className="hidden sm:inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-white/10 text-white">
                  {item.width} × {item.height}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {/* Playback speed selector */}
              <div className="flex items-center gap-1 bg-white/10 rounded-lg p-0.5 text-xs text-white">
                {[0.5, 1, 1.5, 2].map(speed => (
                  <button
                    key={speed}
                    onClick={() => changeSpeed(speed)}
                    className={`px-2 py-0.5 rounded ${
                      playbackSpeed === speed ? 'bg-blue-600 font-bold' : 'hover:bg-white/10'
                    }`}
                  >
                    {speed}x
                  </button>
                ))}
              </div>

              <button
                onClick={toggleFullscreen}
                className="p-2 rounded-full text-white hover:bg-white/10"
                title="Fullscreen (F)"
              >
                <Maximize className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Info Sidebar Panel */}
      {showInfo && (
        <aside className="w-80 md:w-96 bg-[#1e1e1e] border-l border-gray-800 text-gray-200 p-6 flex flex-col h-full overflow-y-auto z-30 animate-in slide-in-from-right duration-200">
          <div className="flex items-center justify-between pb-4 border-b border-gray-800 mb-6">
            <h3 className="text-base font-semibold text-white">Video Details</h3>
            <button
              onClick={() => setShowInfo(false)}
              className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="space-y-6">
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">File Name</p>
              <p className="text-sm font-medium text-white break-all">{item.filename}</p>
            </div>

            <div className="flex items-start gap-3">
              <Calendar className="w-5 h-5 text-blue-400 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Date</p>
                <p className="text-sm font-medium text-white">
                  {new Date(item.date_modified).toLocaleString()}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <HardDrive className="w-5 h-5 text-emerald-400 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Resolution & Duration</p>
                <p className="text-sm font-medium text-white">
                  {item.width && item.height ? `${item.width} × ${item.height}` : 'HD'} • {formatDuration(duration)}
                </p>
                <p className="text-xs text-gray-400 mt-0.5">
                  {formatBytes(item.file_size)} • {item.fps ? `${item.fps} FPS • ` : ''}{item.mime_type}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Folder className="w-5 h-5 text-purple-400 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Server Folder</p>
                <p className="text-sm font-medium text-white break-all">{item.folder_path}</p>
                <p className="text-xs text-gray-400 break-all mt-0.5">{item.relative_path}</p>
              </div>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
};
