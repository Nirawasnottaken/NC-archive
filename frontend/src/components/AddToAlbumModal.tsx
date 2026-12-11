import React, { useState } from 'react';
import { X, BookPlus, Plus } from 'lucide-react';
import { Album } from '../types';

interface AddToAlbumModalProps {
  isOpen: boolean;
  onClose: () => void;
  albums: Album[];
  selectedCount: number;
  onAddToAlbum: (albumId: number) => void;
  onCreateAndAdd: (title: string) => void;
}

export const AddToAlbumModal: React.FC<AddToAlbumModalProps> = ({
  isOpen,
  onClose,
  albums,
  selectedCount,
  onAddToAlbum,
  onCreateAndAdd,
}) => {
  const [newTitle, setNewTitle] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
      <div className="bg-white dark:bg-[#252629] rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-gray-200 dark:border-gray-800">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-gray-800 mb-4">
          <div className="flex items-center gap-2">
            <BookPlus className="w-5 h-5 text-blue-500" />
            <h3 className="text-base font-bold text-gray-900 dark:text-white">
              Add to Album ({selectedCount})
            </h3>
          </div>
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Create new album inline */}
        {!showCreate ? (
          <button
            onClick={() => setShowCreate(true)}
            className="w-full py-2.5 px-3 rounded-xl border border-dashed border-blue-400 dark:border-blue-700 text-blue-600 dark:text-blue-400 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-blue-50 dark:hover:bg-blue-900/20 mb-4 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Album</span>
          </button>
        ) : (
          <div className="flex items-center gap-2 mb-4 animate-in slide-in-from-top-1">
            <input
              type="text"
              autoFocus
              placeholder="Album title..."
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="flex-1 px-3 py-1.5 text-xs rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              onClick={() => {
                if (newTitle.trim()) {
                  onCreateAndAdd(newTitle.trim());
                  onClose();
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold"
            >
              Add
            </button>
          </div>
        )}

        {/* Existing Albums List */}
        <div className="space-y-1.5 max-h-60 overflow-y-auto">
          {albums.map((album) => (
            <button
              key={album.id}
              onClick={() => {
                onAddToAlbum(album.id);
                onClose();
              }}
              className="w-full p-2.5 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800/60 text-left flex items-center justify-between transition-colors group"
            >
              <div className="flex items-center gap-2.5 truncate">
                <div className="w-8 h-8 rounded-lg overflow-hidden bg-gray-200 dark:bg-gray-700 flex-shrink-0">
                  {album.cover_thumbnail_url ? (
                    <img src={album.cover_thumbnail_url} alt="" className="w-full h-full object-cover" />
                  ) : null}
                </div>
                <div className="truncate">
                  <p className="text-xs font-semibold text-gray-800 dark:text-gray-200 truncate group-hover:text-blue-500">
                    {album.title}
                  </p>
                  <p className="text-[10px] text-gray-400">
                    {album.items_count} items
                  </p>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
