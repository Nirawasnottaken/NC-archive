import React, { useState } from 'react';
import { Play, Check, Heart, Folder } from 'lucide-react';
import { MediaItem } from '../types';

interface MediaCardProps {
  item: MediaItem;
  isSelected: boolean;
  onSelect: (item: MediaItem, e: React.MouseEvent) => void;
  onClick: (item: MediaItem) => void;
  onToggleFavorite: (id: number) => void;
}

export function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  item,
  isSelected,
  onSelect,
  onClick,
  onToggleFavorite,
}) => {
  const [imgLoaded, setImgLoaded] = useState(false);
  const isVideo = item.file_type === 'video';

  // Get cleanest folder display name
  const folderDisplayName = item.folder_path && item.folder_path !== 'Root'
    ? item.folder_path.split('/').pop() || item.folder_path
    : '';

  return (
    <div
      onClick={() => onClick(item)}
      className={`group relative rounded-xl overflow-hidden cursor-pointer bg-gray-100 dark:bg-gray-800 transition-all duration-200 aspect-square select-none
        ${isSelected 
          ? 'ring-4 ring-blue-500 scale-[0.98]' 
          : 'hover:shadow-md hover:scale-[1.01]'
        }`}
    >
      {/* Skeleton loader background while loading */}
      {!imgLoaded && (
        <div className="absolute inset-0 bg-gray-200 dark:bg-gray-700 animate-pulse" />
      )}

      {/* Thumbnail image */}
      <img
        src={item.thumbnail_url}
        alt={item.filename}
        loading="lazy"
        onLoad={() => setImgLoaded(true)}
        className={`w-full h-full object-cover transition-opacity duration-300 ${
          imgLoaded ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Hover Gradient Overlay */}
      <div className={`absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/30 transition-opacity duration-200 pointer-events-none ${
        isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
      }`} />

      {/* Top-Left Selection Checkbox */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onSelect(item, e);
        }}
        className={`absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center transition-all duration-200 z-10 ${
          isSelected
            ? 'bg-blue-600 text-white shadow'
            : 'bg-black/40 text-white/80 opacity-0 group-hover:opacity-100 hover:bg-black/60 hover:text-white'
        }`}
        title={isSelected ? 'Deselect' : 'Select'}
      >
        <Check className={`w-3.5 h-3.5 ${isSelected ? 'stroke-[3]' : 'stroke-[2]'}`} />
      </button>

      {/* Top-Right Favorite Heart */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite(item.id);
        }}
        className={`absolute top-2 right-2 p-1.5 rounded-full transition-all duration-200 z-10 ${
          item.is_favorite
            ? 'text-rose-500 opacity-100 drop-shadow'
            : 'text-white/80 opacity-0 group-hover:opacity-100 hover:text-rose-400 bg-black/30 hover:bg-black/50'
        }`}
        title={item.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
      >
        <Heart className={`w-4 h-4 ${item.is_favorite ? 'fill-rose-500' : ''}`} />
      </button>

      {/* Bottom Video Badge (Duration & Play Icon) */}
      {isVideo && (
        <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-sm text-white text-xs font-medium flex items-center gap-1 shadow-sm z-10">
          <Play className="w-3 h-3 fill-current" />
          <span>{formatDuration(item.duration)}</span>
        </div>
      )}

      {/* Bottom Overlay: Folder Name & File Name */}
      <div className="absolute bottom-2 left-2 right-14 text-left pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200">
        {folderDisplayName && (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-black/50 text-blue-200 backdrop-blur-sm mb-0.5 truncate max-w-full drop-shadow">
            <Folder className="w-2.5 h-2.5" />
            <span className="truncate">{folderDisplayName}</span>
          </span>
        )}
        <p className="text-white text-xs font-medium truncate drop-shadow">
          {item.filename}
        </p>
      </div>
    </div>
  );
};
