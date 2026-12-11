import React, { useState } from 'react';
import { BookImage, Plus, Trash2, Edit3, Image as ImageIcon } from 'lucide-react';
import { Album } from '../types';

interface AlbumsViewProps {
  albums: Album[];
  onSelectAlbum: (album: Album) => void;
  onCreateAlbum: (title: string, description?: string) => void;
  onDeleteAlbum: (id: number) => void;
  onRenameAlbum: (id: number, newTitle: string) => void;
}

export const AlbumsView: React.FC<AlbumsViewProps> = ({
  albums,
  onSelectAlbum,
  onCreateAlbum,
  onDeleteAlbum,
  onRenameAlbum,
}) => {
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const [editingAlbum, setEditingAlbum] = useState<Album | null>(null);
  const [editTitle, setEditTitle] = useState('');

  const handleCreate = () => {
    if (!newTitle.trim()) return;
    onCreateAlbum(newTitle.trim(), newDesc.trim() || undefined);
    setNewTitle('');
    setNewDesc('');
    setShowCreateModal(false);
  };

  const handleSaveRename = () => {
    if (!editingAlbum || !editTitle.trim()) return;
    onRenameAlbum(editingAlbum.id, editTitle.trim());
    setEditingAlbum(null);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 pb-32">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            Custom Albums
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Create albums by referencing media without duplicating files on disk.
          </p>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>New Album</span>
        </button>
      </div>

      {albums.length === 0 ? (
        <div className="text-center py-20 bg-white dark:bg-[#252629] rounded-3xl border border-gray-200 dark:border-gray-800 p-8">
          <BookImage className="w-12 h-12 text-blue-500 mx-auto mb-3" />
          <h3 className="text-base font-bold text-gray-800 dark:text-gray-200 mb-1">
            No albums created yet
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-4 max-w-sm mx-auto">
            Group your favorite trips, events, or celebrations into custom virtual albums.
          </p>
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold"
          >
            Create your first album
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
          {albums.map((album) => (
            <div
              key={album.id}
              onClick={() => onSelectAlbum(album)}
              className="group cursor-pointer select-none"
            >
              {/* Cover card */}
              <div className="aspect-square rounded-2xl overflow-hidden bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-800 relative mb-2 shadow-sm group-hover:shadow-md group-hover:scale-[1.02] transition-all">
                {album.cover_thumbnail_url ? (
                  <img
                    src={album.cover_thumbnail_url}
                    alt={album.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-gray-400">
                    <ImageIcon className="w-10 h-10 stroke-[1.5] mb-1" />
                    <span className="text-[11px]">Empty Album</span>
                  </div>
                )}

                {/* Hover action overlay */}
                <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingAlbum(album);
                      setEditTitle(album.title);
                    }}
                    className="p-1.5 rounded-full bg-black/60 hover:bg-black/80 text-white"
                    title="Rename album"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (confirm(`Delete album "${album.title}"? Media files will not be deleted.`)) {
                        onDeleteAlbum(album.id);
                      }
                    }}
                    className="p-1.5 rounded-full bg-black/60 hover:bg-rose-600 text-white"
                    title="Delete album"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Title & Item count */}
              <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">
                {album.title}
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {album.items_count} {album.items_count === 1 ? 'item' : 'items'}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* New Album Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#252629] rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-gray-200 dark:border-gray-800 animate-in fade-in">
            <h3 className="text-base font-bold text-gray-900 dark:text-white mb-4">
              Create New Album
            </h3>
            <input
              type="text"
              autoFocus
              placeholder="Album title (e.g. Summer Vacation)"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 mb-3"
            />
            <textarea
              placeholder="Description (optional)"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              rows={2}
              className="w-full px-3 py-2 rounded-xl text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 mb-4 resize-none"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                onClick={handleCreate}
                disabled={!newTitle.trim()}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                Create Album
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename Modal */}
      {editingAlbum && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#252629] rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-gray-200 dark:border-gray-800 animate-in fade-in">
            <h3 className="text-base font-bold text-gray-900 dark:text-white mb-3">
              Rename Album
            </h3>
            <input
              type="text"
              autoFocus
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 mb-4"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setEditingAlbum(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveRename}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
