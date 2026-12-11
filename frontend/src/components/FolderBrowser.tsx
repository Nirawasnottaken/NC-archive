import React, { useState, useMemo } from 'react';
import { 
  Folder, 
  FolderPlus, 
  Search, 
  Sparkles, 
  Check, 
  BookImage, 
  ArrowRight, 
  Calendar, 
  Files,
  SlidersHorizontal
} from 'lucide-react';
import { FolderItem } from '../types';

interface FolderBrowserProps {
  folders: FolderItem[];
  onSelectFolder: (folderPath: string) => void;
  onCreateFolder: (name: string) => void;
  onMakeAlbum: (folder: FolderItem) => Promise<void>;
  onMakeAllAlbums: () => Promise<void>;
  onNavigateToAlbum?: (albumId: number) => void;
}

export const FolderBrowser: React.FC<FolderBrowserProps> = ({
  folders,
  onSelectFolder,
  onCreateFolder,
  onMakeAlbum,
  onMakeAllAlbums,
  onNavigateToAlbum,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'count' | 'name' | 'recent'>('count');
  const [showNewModal, setShowNewModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [makingAlbumPath, setMakingAlbumPath] = useState<string | null>(null);
  const [isMakingAll, setIsMakingAll] = useState(false);
  const [albumSuccessMsg, setAlbumSuccessMsg] = useState<string | null>(null);

  const handleCreate = () => {
    if (!newFolderName.trim()) return;
    onCreateFolder(newFolderName.trim());
    setNewFolderName('');
    setShowNewModal(false);
  };

  const handleMakeAlbum = async (folder: FolderItem, e: React.MouseEvent) => {
    e.stopPropagation();
    setMakingAlbumPath(folder.path);
    try {
      await onMakeAlbum(folder);
      setAlbumSuccessMsg(`Folder "${folder.name}" is now an Album!`);
      setTimeout(() => setAlbumSuccessMsg(null), 3500);
    } catch (err: any) {
      alert(err.message || 'Failed to make album');
    } finally {
      setMakingAlbumPath(null);
    }
  };

  const handleMakeAll = async () => {
    if (!confirm('Convert all folders with media into albums? Existing albums will be kept and updated.')) return;
    setIsMakingAll(true);
    try {
      await onMakeAllAlbums();
      setAlbumSuccessMsg('All folders have been converted into albums!');
      setTimeout(() => setAlbumSuccessMsg(null), 4000);
    } catch (err: any) {
      alert(err.message || 'Failed to convert folders');
    } finally {
      setIsMakingAll(false);
    }
  };

  // Filter and sort folders
  const filteredFolders = useMemo(() => {
    let list = folders.filter((f) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return f.name.toLowerCase().includes(q) || f.path.toLowerCase().includes(q);
    });

    if (sortBy === 'count') {
      list.sort((a, b) => b.media_count - a.media_count);
    } else if (sortBy === 'name') {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }

    return list;
  }, [folders, searchQuery, sortBy]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 pb-32">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400">
              <Folder className="w-5 h-5 fill-current/20" />
            </div>
            <h1 className="text-2xl font-extrabold text-gray-900 dark:text-white tracking-tight">
              Folder Wise
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
              {folders.length} Folders
            </span>
          </div>
          <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
            Browse media organized folder by folder, and instantly convert any folder into an album.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <button
            onClick={handleMakeAll}
            disabled={isMakingAll}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold shadow-sm transition-all"
            title="Convert every folder into an Album"
          >
            <Sparkles className={`w-3.5 h-3.5 ${isMakingAll ? 'animate-spin' : ''}`} />
            <span>{isMakingAll ? 'Converting...' : 'Make All Folders Albums'}</span>
          </button>

          <button
            onClick={() => setShowNewModal(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-all"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>New Folder</span>
          </button>
        </div>
      </div>

      {/* Success Notification Banner */}
      {albumSuccessMsg && (
        <div className="mb-6 p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center justify-between shadow-sm animate-in fade-in">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600" />
            <span>{albumSuccessMsg}</span>
          </div>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-6 bg-white dark:bg-[#252629] p-3 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search folders (e.g. 2018, samssssung, Camera, Trips)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 rounded-xl text-xs bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 border border-transparent focus:border-blue-500 outline-none"
          />
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider flex items-center gap-1">
            <SlidersHorizontal className="w-3 h-3" />
            <span>Sort:</span>
          </span>
          <select
            value={sortBy}
            onChange={(e: any) => setSortBy(e.target.value)}
            className="px-3 py-1.5 rounded-xl text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-200 outline-none"
          >
            <option value="count">Most Media First</option>
            <option value="name">Alphabetical (A - Z)</option>
          </select>
        </div>
      </div>

      {/* Folder Cards Grid */}
      {filteredFolders.length === 0 ? (
        <div className="text-center py-20 bg-white dark:bg-[#252629] rounded-3xl border border-gray-200 dark:border-gray-800 p-8">
          <Folder className="w-12 h-12 text-gray-400 mx-auto mb-3" />
          <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
            No folders matching "{searchQuery}"
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-5">
          {filteredFolders.map((folder) => {
            const isWorking = makingAlbumPath === folder.path;

            return (
              <div
                key={folder.path}
                onClick={() => onSelectFolder(folder.path)}
                className="group relative flex flex-col bg-white dark:bg-[#252629] rounded-2xl overflow-hidden border border-gray-200 dark:border-gray-800 hover:border-blue-500 dark:hover:border-blue-500 hover:shadow-lg transition-all duration-200 cursor-pointer select-none"
              >
                {/* Visual Cover Image */}
                <div className="aspect-[4/3] w-full bg-gray-100 dark:bg-gray-800 relative overflow-hidden">
                  {folder.cover_thumbnail_url ? (
                    <img
                      src={folder.cover_thumbnail_url}
                      alt={folder.name}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-gray-400 dark:text-gray-600 bg-gray-50 dark:bg-gray-800/40">
                      <Folder className="w-12 h-12 stroke-[1.5] mb-1" />
                      <span className="text-[11px] font-medium">Empty folder</span>
                    </div>
                  )}

                  {/* Gradient Overlay */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20 opacity-80 group-hover:opacity-90 transition-opacity" />

                  {/* Top Badges */}
                  <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1">
                    {/* Media Count Badge */}
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-black/50 text-white backdrop-blur-md shadow-sm">
                      {folder.media_count} {folder.media_count === 1 ? 'item' : 'items'}
                    </span>

                    {/* Album Badge if already converted */}
                    {folder.is_album && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500 text-white shadow-sm flex items-center gap-1">
                        <Check className="w-3 h-3 stroke-[3]" />
                        <span>Album</span>
                      </span>
                    )}
                  </div>

                  {/* Date range if available */}
                  {folder.date_range && (
                    <div className="absolute bottom-2 left-2.5 text-[11px] font-medium text-gray-200 flex items-center gap-1 drop-shadow">
                      <Calendar className="w-3 h-3 text-blue-300" />
                      <span>{folder.date_range}</span>
                    </div>
                  )}
                </div>

                {/* Card Info & "Make Album" Footer */}
                <div className="p-3.5 flex flex-col justify-between flex-1 gap-2">
                  <div className="truncate">
                    <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      {folder.name}
                    </h3>
                    <p className="text-[11px] text-gray-400 truncate mt-0.5">
                      {folder.path}
                    </p>
                  </div>

                  {/* Make Album Button */}
                  <div className="pt-2 border-t border-gray-100 dark:border-gray-800/80 flex items-center justify-between">
                    {folder.is_album ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (folder.album_id && onNavigateToAlbum) {
                            onNavigateToAlbum(folder.album_id);
                          } else {
                            onSelectFolder(folder.path);
                          }
                        }}
                        className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1"
                      >
                        <BookImage className="w-3.5 h-3.5" />
                        <span>View Album</span>
                      </button>
                    ) : (
                      <button
                        onClick={(e) => handleMakeAlbum(folder, e)}
                        disabled={isWorking}
                        className="w-full py-1.5 px-3 rounded-xl bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/40 text-blue-600 dark:text-blue-400 text-xs font-semibold transition-all flex items-center justify-center gap-1.5 shadow-sm"
                        title="Create a custom Album containing all photos from this folder"
                      >
                        <Sparkles className={`w-3.5 h-3.5 ${isWorking ? 'animate-spin' : ''}`} />
                        <span>{isWorking ? 'Creating Album...' : 'Make Folder an Album'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Folder Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#252629] rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-gray-200 dark:border-gray-800 animate-in fade-in">
            <h3 className="text-base font-bold text-gray-900 dark:text-white mb-3">
              Create New Folder
            </h3>
            <input
              type="text"
              autoFocus
              placeholder="e.g. Trips 2026"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
              className="w-full px-3 py-2 rounded-xl text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 mb-4"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowNewModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                onClick={handleCreate}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                Create Folder
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
