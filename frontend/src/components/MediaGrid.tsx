import React, { useMemo } from 'react';
import { Check, Heart, Download, Trash2, FolderPlus, X } from 'lucide-react';
import { MediaItem } from '../types';
import { MediaCard } from './MediaCard';

interface MediaGridProps {
  items: MediaItem[];
  selectedIds: Set<number>;
  onToggleSelect: (item: MediaItem, e?: React.MouseEvent) => void;
  onSelectAllDate: (dateKey: string, dateItems: MediaItem[]) => void;
  onClearSelection: () => void;
  onItemClick: (item: MediaItem) => void;
  onToggleFavorite: (id: number) => void;
  onBatchFavorite: (favorite: boolean) => void;
  onBatchDelete: () => void;
  onOpenAddToAlbum: () => void;
  onBatchDownload: () => void;
  hasMore: boolean;
  onLoadMore: () => void;
  isLoadingMore?: boolean;
}

export function formatDateHeader(dateStr?: string): { key: string; label: string; subLabel: string } {
  if (!dateStr) return { key: 'unknown', label: 'Undated', subLabel: '' };
  
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return { key: 'unknown', label: 'Undated', subLabel: '' };

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const itemDate = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((today.getTime() - itemDate.getTime()) / (1000 * 60 * 60 * 24));

  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  if (diffDays === 0) {
    return {
      key,
      label: 'Today',
      subLabel: d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
    };
  } else if (diffDays === 1) {
    return {
      key,
      label: 'Yesterday',
      subLabel: d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
    };
  } else if (d.getFullYear() === now.getFullYear()) {
    return {
      key,
      label: d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }),
      subLabel: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    };
  } else {
    return {
      key,
      label: d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
      subLabel: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    };
  }
}

export const MediaGrid: React.FC<MediaGridProps> = ({
  items,
  selectedIds,
  onToggleSelect,
  onSelectAllDate,
  onClearSelection,
  onItemClick,
  onToggleFavorite,
  onBatchFavorite,
  onBatchDelete,
  onOpenAddToAlbum,
  onBatchDownload,
  hasMore,
  onLoadMore,
  isLoadingMore = false
}) => {
  // Group items by dateKey
  const grouped = useMemo(() => {
    const groups: { [key: string]: { header: { label: string; subLabel: string }; items: MediaItem[] } } = {};
    items.forEach((item) => {
      const { key, label, subLabel } = formatDateHeader(item.date_taken || item.date_modified);
      if (!groups[key]) {
        groups[key] = { header: { label, subLabel }, items: [] };
      }
      groups[key].items.push(item);
    });
    return groups;
  }, [items]);

  const groupKeys = Object.keys(grouped);
  const selectedCount = selectedIds.size;

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center px-4">
        <div className="w-20 h-20 rounded-full bg-blue-50 dark:bg-blue-900/20 text-blue-500 flex items-center justify-center mb-4">
          <svg className="w-10 h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        </div>
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-1">
          No photos or videos found
        </h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 max-w-sm mb-6">
          Photos and videos placed into your server's media folder will appear here automatically.
        </p>
      </div>
    );
  }

  return (
    <div className="pb-28">
      {groupKeys.map((dateKey) => {
        const group = grouped[dateKey];
        const allSelected = group.items.every(i => selectedIds.has(i.id));

        return (
          <section key={dateKey} className="mb-8">
            {/* Sticky Date Header */}
            <div className="sticky top-16 z-[5] bg-white/90 dark:bg-[#1f1f1f]/90 backdrop-blur-md py-3 px-2 flex items-center justify-between border-b border-gray-100 dark:border-gray-800/60 mb-3">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => onSelectAllDate(dateKey, group.items)}
                  className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                    allSelected
                      ? 'bg-blue-600 text-white'
                      : 'border-2 border-gray-300 dark:border-gray-600 hover:border-blue-500 text-transparent'
                  }`}
                  title={allSelected ? 'Deselect day' : 'Select all photos for this day'}
                >
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </button>
                <div className="flex items-baseline gap-2">
                  <h2 className="text-base font-bold text-gray-900 dark:text-gray-100">
                    {group.header.label}
                  </h2>
                  {group.header.subLabel && (
                    <span className="text-xs text-gray-500 dark:text-gray-400 font-medium">
                      {group.header.subLabel}
                    </span>
                  )}
                </div>
              </div>

              <span className="text-xs text-gray-400 font-medium">
                {group.items.length} {group.items.length === 1 ? 'item' : 'items'}
              </span>
            </div>

            {/* Grid of media cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 gap-2.5 px-1">
              {group.items.map((item) => (
                <MediaCard
                  key={item.id}
                  item={item}
                  isSelected={selectedIds.has(item.id)}
                  onSelect={onToggleSelect}
                  onClick={onItemClick}
                  onToggleFavorite={onToggleFavorite}
                />
              ))}
            </div>
          </section>
        );
      })}

      {/* Load More Button / Indicator */}
      {hasMore && (
        <div className="flex justify-center pt-4 pb-12">
          <button
            onClick={onLoadMore}
            disabled={isLoadingMore}
            className="px-6 py-2.5 rounded-full bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-200 transition-colors"
          >
            {isLoadingMore ? 'Loading more media...' : 'Load more'}
          </button>
        </div>
      )}

      {/* Floating Multi-Selection Action Bar (Google Photos style) */}
      {selectedCount > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-gray-900/95 dark:bg-white/95 text-white dark:text-gray-900 px-5 py-3 rounded-2xl shadow-2xl backdrop-blur-md flex items-center gap-4 z-40 border border-white/10 dark:border-black/10 animate-in fade-in slide-in-from-bottom-4">
          <div className="flex items-center gap-2 border-r border-gray-700 dark:border-gray-300 pr-3">
            <button
              onClick={onClearSelection}
              className="p-1 rounded-full hover:bg-white/10 dark:hover:bg-black/10 transition-colors"
              title="Clear selection"
            >
              <X className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold whitespace-nowrap">
              {selectedCount} selected
            </span>
          </div>

          <div className="flex items-center gap-1 sm:gap-2">
            <button
              onClick={() => onBatchFavorite(true)}
              className="p-2 rounded-xl hover:bg-white/10 dark:hover:bg-black/10 transition-colors"
              title="Add to Favorites"
            >
              <Heart className="w-5 h-5" />
            </button>

            <button
              onClick={onOpenAddToAlbum}
              className="p-2 rounded-xl hover:bg-white/10 dark:hover:bg-black/10 transition-colors"
              title="Add to Album"
            >
              <FolderPlus className="w-5 h-5" />
            </button>

            <button
              onClick={onBatchDownload}
              className="p-2 rounded-xl hover:bg-white/10 dark:hover:bg-black/10 transition-colors"
              title="Download Selected"
            >
              <Download className="w-5 h-5" />
            </button>

            <button
              onClick={onBatchDelete}
              className="p-2 rounded-xl hover:bg-rose-500/20 text-rose-400 dark:text-rose-600 transition-colors"
              title="Move to Trash"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
