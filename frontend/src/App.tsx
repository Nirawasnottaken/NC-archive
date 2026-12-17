import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  MediaItem, 
  FolderItem, 
  Album, 
  StorageStats, 
  ScanStatus, 
  ViewTab 
} from './types';
import { api } from './services/api';
import { Sidebar } from './components/Sidebar';
import { TopNav } from './components/TopNav';
import { MediaGrid } from './components/MediaGrid';
import { PhotoViewerModal } from './components/PhotoViewerModal';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { UploadModal } from './components/UploadModal';
import { BackupView } from './components/BackupView';
import { FolderBrowser } from './components/FolderBrowser';
import { AlbumsView } from './components/AlbumsView';
import { PeopleView } from './components/PeopleView';
import { StorageView } from './components/StorageView';
import { SettingsView } from './components/SettingsView';
import { AuthModal } from './components/AuthModal';
import { AddToAlbumModal } from './components/AddToAlbumModal';
import { Trash2, RotateCcw, ArrowLeft, Sparkles, Folder, Check } from 'lucide-react';

export const App: React.FC = () => {
  // Navigation & View state
  const [currentTab, setCurrentTab] = useState<ViewTab>('photos');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [activeFolderFilter, setActiveFolderFilter] = useState<string | null>(null);
  const [activeAlbumFilter, setActiveAlbumFilter] = useState<Album | null>(null);
  const [targetPersonId, setTargetPersonId] = useState<number | null>(null);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [fileTypeFilter, setFileTypeFilter] = useState('');
  const [sortOrder, setSortOrder] = useState('newest');

  // Media data
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  // Multi-selection
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  // Modals & Viewers
  const [activeViewerItem, setActiveViewerItem] = useState<MediaItem | null>(null);
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isAddToAlbumOpen, setIsAddToAlbumOpen] = useState(false);

  // Metadata & Stats
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [scanStatus, setScanStatus] = useState<ScanStatus | null>(null);

  const scanIntervalRef = useRef<number | null>(null);

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Load Folders, Albums & Storage
  const loadSidebarMetadata = useCallback(async () => {
    try {
      const [f, a, s] = await Promise.all([
        api.listFolders(),
        api.listAlbums(),
        api.getStorageStats(),
      ]);
      setFolders(f);
      setAlbums(a);
      setStorageStats(s);
    } catch (e) {
      console.error('Error loading metadata:', e);
    }
  }, []);

  useEffect(() => {
    loadSidebarMetadata();
  }, [loadSidebarMetadata]);

  // Main Media Fetcher
  const fetchMedia = useCallback(async (pageNum = 1, append = false) => {
    try {
      setIsLoadingMore(true);

      const isTrash = currentTab === 'trash';
      const isFav = currentTab === 'favorites';
      const isVideos = currentTab === 'videos';
      const isRecent = currentTab === 'recent';

      const res = await api.listMedia({
        page: pageNum,
        limit: 60,
        folder: activeFolderFilter || undefined,
        album_id: activeAlbumFilter?.id || undefined,
        file_type: isVideos ? 'video' : fileTypeFilter || undefined,
        favorites_only: isFav,
        deleted: isTrash,
        sort: isRecent ? 'recently_added' : sortOrder,
        search: debouncedSearch || undefined,
      });

      if (append) {
        setMediaItems(prev => [...prev, ...res.items]);
      } else {
        setMediaItems(res.items);
      }

      setHasMore(res.has_more);
      setPage(pageNum);
    } catch (e) {
      console.error('Error loading media:', e);
    } finally {
      setIsLoadingMore(false);
    }
  }, [
    currentTab, 
    activeFolderFilter, 
    activeAlbumFilter, 
    fileTypeFilter, 
    sortOrder, 
    debouncedSearch
  ]);

  // Refetch when filters or tab change
  useEffect(() => {
    setSelectedIds(new Set());
    setPage(1);
    fetchMedia(1, false);
  }, [fetchMedia]);

  // Scanner status polling
  const checkScannerStatus = useCallback(async () => {
    try {
      const status = await api.getScanStatus();
      setScanStatus(status);
      if (status.is_scanning) {
        if (!scanIntervalRef.current) {
          scanIntervalRef.current = window.setInterval(checkScannerStatus, 1000);
        }
      } else {
        if (scanIntervalRef.current) {
          clearInterval(scanIntervalRef.current);
          scanIntervalRef.current = null;
          fetchMedia(1, false);
          loadSidebarMetadata();
        }
      }
    } catch {
      if (scanIntervalRef.current) {
        clearInterval(scanIntervalRef.current);
        scanIntervalRef.current = null;
      }
    }
  }, [fetchMedia, loadSidebarMetadata]);

  const handleTriggerScan = async (forceRehash = false) => {
    try {
      await api.triggerScan(forceRehash);
      checkScannerStatus();
    } catch (e) {
      console.error(e);
    }
  };

  // Item selections
  const handleToggleSelect = (item: MediaItem) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(item.id)) {
        next.delete(item.id);
      } else {
        next.add(item.id);
      }
      return next;
    });
  };

  const handleSelectAllDate = (_dateKey: string, dateItems: MediaItem[]) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      const allSelected = dateItems.every(i => next.has(i.id));
      if (allSelected) {
        dateItems.forEach(i => next.delete(i.id));
      } else {
        dateItems.forEach(i => next.add(i.id));
      }
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  // Single Item Actions
  const handleToggleFavorite = async (id: number) => {
    try {
      const res = await api.toggleFavorite(id);
      setMediaItems(prev => prev.map(i => i.id === id ? { ...i, is_favorite: res.is_favorite } : i));
      if (activeViewerItem?.id === id) {
        setActiveViewerItem(prev => prev ? { ...prev, is_favorite: res.is_favorite } : null);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleDeleteMedia = async (id: number) => {
    try {
      await api.deleteMedia(id, currentTab === 'trash');
      setMediaItems(prev => prev.filter(i => i.id !== id));
      loadSidebarMetadata();
    } catch (e) {
      console.error(e);
    }
  };

  // Batch actions
  const handleBatchFavorite = async (fav: boolean) => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    await api.batchUpdate({ ids, is_favorite: fav });
    setMediaItems(prev => prev.map(i => ids.includes(i.id) ? { ...i, is_favorite: fav } : i));
    handleClearSelection();
  };

  const handleBatchDelete = async () => {
    if (selectedIds.size === 0) return;
    const isTrash = currentTab === 'trash';
    const msg = isTrash 
      ? `Permanently delete ${selectedIds.size} files from disk?` 
      : `Move ${selectedIds.size} items to trash?`;
    if (!confirm(msg)) return;

    const ids = Array.from(selectedIds);
    await api.batchUpdate({ ids, is_deleted: !isTrash });
    setMediaItems(prev => prev.filter(i => !ids.includes(i.id)));
    handleClearSelection();
    loadSidebarMetadata();
  };

  const handleBatchDownload = () => {
    selectedIds.forEach(id => {
      window.open(`/api/media/${id}/download`, '_blank');
    });
  };

  const handleAddToAlbum = async (albumId: number) => {
    const ids = Array.from(selectedIds);
    await api.addItemsToAlbum(albumId, ids);
    handleClearSelection();
    loadSidebarMetadata();
  };

  const handleCreateAlbumAndAdd = async (title: string) => {
    const album = await api.createAlbum(title);
    await handleAddToAlbum(album.id);
  };

  const handleMakeFolderAlbum = async (folder: FolderItem): Promise<void> => {
    try {
      await api.makeFolderAlbum(folder.path);
      await loadSidebarMetadata();
    } catch (e: any) {
      console.error('Failed to make album from folder:', e);
      alert(e.message || 'Failed to make album from folder');
      throw e;
    }
  };

  const handleMakeAllFoldersAlbums = async () => {
    try {
      const res = await api.makeAllFoldersAlbums();
      await loadSidebarMetadata();
      alert(`Successfully created/updated ${res.created_count} albums from folders!`);
    } catch (e: any) {
      console.error('Failed to batch convert folders:', e);
      alert(e.message || 'Failed to batch convert folders');
      throw e;
    }
  };

  const handleNavigateToAlbum = (albumId: number) => {
    const targetAlbum = albums.find(a => a.id === albumId);
    if (targetAlbum) {
      setCurrentTab('albums');
      setActiveAlbumFilter(targetAlbum);
      setActiveFolderFilter(null);
    }
  };

  const handleSelectTab = (tab: ViewTab) => {
    setCurrentTab(tab);
    setActiveFolderFilter(null);
    setActiveAlbumFilter(null);
  };

  // Title calculation
  const getTabTitle = () => {
    if (activeFolderFilter) return `Folder: ${activeFolderFilter}`;
    if (activeAlbumFilter) return `Album: ${activeAlbumFilter.title}`;
    if (currentTab === 'photos') return 'Photos';
    if (currentTab === 'people') return 'People & Collections';
    if (currentTab === 'albums') return 'Albums';
    if (currentTab === 'videos') return 'Videos';
    if (currentTab === 'folders') return 'Folder Wise';
    if (currentTab === 'favorites') return 'Favorites';
    if (currentTab === 'recent') return 'Recently Added';
    if (currentTab === 'trash') return 'Trash';
    if (currentTab === 'backup') return 'Device Backup';
    if (currentTab === 'storage') return 'Storage';
    if (currentTab === 'settings') return 'Settings';
    return 'Photos';
  };

  return (
    <div className="flex h-screen w-screen bg-[#fafafa] dark:bg-[#1a1a1a] text-gray-900 dark:text-gray-100 overflow-hidden font-sans">
      {/* Sidebar */}
      <Sidebar
        currentTab={currentTab}
        onSelectTab={handleSelectTab}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
        storageUsedPercent={storageStats?.disk_percent}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Top Navbar */}
        <TopNav
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onOpenUpload={() => setIsUploadOpen(true)}
          onTriggerScan={() => handleTriggerScan(false)}
          scanStatus={scanStatus}
          onOpenAuth={() => setIsAuthOpen(true)}
          fileTypeFilter={fileTypeFilter}
          onFileTypeChange={setFileTypeFilter}
          sortOrder={sortOrder}
          onSortChange={setSortOrder}
          activeTabTitle={getTabTitle()}
        />

        {/* Dynamic Main Body */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-4">
          {/* Active Folder Header */}
          {activeFolderFilter && (
            <div className="mb-6 p-4 rounded-2xl bg-white dark:bg-gray-800/80 border border-gray-200 dark:border-gray-700/60 shadow-sm flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setActiveFolderFilter(null)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-xs font-semibold text-gray-700 dark:text-gray-200 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>All Folders</span>
                </button>
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                    <Folder className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-gray-900 dark:text-white">
                      {activeFolderFilter}
                    </h2>
                    {(() => {
                      const fItem = folders.find(f => f.path === activeFolderFilter);
                      return fItem ? (
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                          {fItem.media_count} items {fItem.date_range ? `• ${fItem.date_range}` : ''}
                        </p>
                      ) : null;
                    })()}
                  </div>
                </div>
              </div>

              {(() => {
                const fItem = folders.find(f => f.path === activeFolderFilter);
                if (!fItem) return null;
                if (fItem.is_album && fItem.album_id) {
                  return (
                    <button
                      onClick={() => handleNavigateToAlbum(fItem.album_id!)}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold hover:bg-emerald-100 transition-colors"
                    >
                      <Check className="w-4 h-4" />
                      <span>View as Album</span>
                    </button>
                  );
                }
                return (
                  <button
                    onClick={async () => {
                      await handleMakeFolderAlbum(fItem);
                    }}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-colors"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Make this Folder an Album</span>
                  </button>
                );
              })()}
            </div>
          )}

          {/* Active Album Header */}
          {activeAlbumFilter && (
            <div className="mb-4 flex items-center justify-between">
              <button
                onClick={() => setActiveAlbumFilter(null)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to All Albums</span>
              </button>
            </div>
          )}

          {/* Trash Header notice */}
          {currentTab === 'trash' && (
            <div className="mb-6 p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-rose-800 dark:text-rose-300">Trash Bin</h3>
                <p className="text-xs text-rose-600 dark:text-rose-400 mt-0.5">
                  Items in trash can be restored or permanently emptied from disk.
                </p>
              </div>
              <button
                onClick={async () => {
                  if (confirm('Permanently delete all items in trash?')) {
                    await api.emptyTrash(true);
                    fetchMedia(1, false);
                    loadSidebarMetadata();
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>Empty Trash</span>
              </button>
            </div>
          )}

          {/* Tab Views */}
          {currentTab === 'people' ? (
            <PeopleView
              initialPersonId={targetPersonId}
              onClearInitialPerson={() => setTargetPersonId(null)}
              onNavigateToAlbum={handleNavigateToAlbum}
              onItemClick={(item) => setActiveViewerItem(item)}
              onToggleFavorite={handleToggleFavorite}
            />
          ) : currentTab === 'folders' && !activeFolderFilter ? (
            <FolderBrowser
              folders={folders}
              onSelectFolder={(path) => setActiveFolderFilter(path)}
              onCreateFolder={async (name) => {
                await api.createFolder(name);
                loadSidebarMetadata();
              }}
              onMakeAlbum={handleMakeFolderAlbum}
              onMakeAllAlbums={handleMakeAllFoldersAlbums}
              onNavigateToAlbum={handleNavigateToAlbum}
            />
          ) : currentTab === 'albums' && !activeAlbumFilter ? (
            <AlbumsView
              albums={albums}
              onSelectAlbum={(alb) => setActiveAlbumFilter(alb)}
              onCreateAlbum={async (title, desc) => {
                await api.createAlbum(title, desc);
                loadSidebarMetadata();
              }}
              onDeleteAlbum={async (id) => {
                await api.deleteAlbum(id);
                loadSidebarMetadata();
              }}
              onRenameAlbum={async (id, title) => {
                await api.updateAlbum(id, { title });
                loadSidebarMetadata();
              }}
            />
          ) : currentTab === 'backup' ? (
            <BackupView />
          ) : currentTab === 'storage' ? (
            <StorageView
              stats={storageStats}
              onItemClick={(item) => setActiveViewerItem(item)}
            />
          ) : currentTab === 'settings' ? (
            <SettingsView
              scanStatus={scanStatus}
              onTriggerScan={handleTriggerScan}
            />
          ) : (
            /* Gallery Grid */
            <MediaGrid
              items={mediaItems}
              selectedIds={selectedIds}
              onToggleSelect={handleToggleSelect}
              onSelectAllDate={handleSelectAllDate}
              onClearSelection={handleClearSelection}
              onItemClick={(item) => setActiveViewerItem(item)}
              onToggleFavorite={handleToggleFavorite}
              onBatchFavorite={handleBatchFavorite}
              onBatchDelete={handleBatchDelete}
              onOpenAddToAlbum={() => setIsAddToAlbumOpen(true)}
              onBatchDownload={handleBatchDownload}
              hasMore={hasMore}
              onLoadMore={() => fetchMedia(page + 1, true)}
              isLoadingMore={isLoadingMore}
            />
          )}
        </main>
      </div>

      {/* Lightbox Photo Viewer Modal */}
      {activeViewerItem && activeViewerItem.file_type === 'image' && (
        <PhotoViewerModal
          item={activeViewerItem}
          itemsList={mediaItems.filter(i => i.file_type === 'image')}
          onClose={() => setActiveViewerItem(null)}
          onNavigate={(item) => setActiveViewerItem(item)}
          onToggleFavorite={handleToggleFavorite}
          onDelete={handleDeleteMedia}
          onNavigateToPerson={(personId) => {
            setTargetPersonId(personId);
            setCurrentTab('people');
          }}
        />
      )}

      {/* Video Player Modal */}
      {activeViewerItem && activeViewerItem.file_type === 'video' && (
        <VideoPlayerModal
          item={activeViewerItem}
          itemsList={mediaItems.filter(i => i.file_type === 'video')}
          onClose={() => setActiveViewerItem(null)}
          onNavigate={(item) => setActiveViewerItem(item)}
          onToggleFavorite={handleToggleFavorite}
          onDelete={handleDeleteMedia}
        />
      )}

      {/* Upload Modal */}
      <UploadModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        folders={folders}
        onUploadComplete={() => {
          fetchMedia(1, false);
          loadSidebarMetadata();
        }}
      />

      {/* Add To Album Modal */}
      <AddToAlbumModal
        isOpen={isAddToAlbumOpen}
        onClose={() => setIsAddToAlbumOpen(false)}
        albums={albums}
        selectedCount={selectedIds.size}
        onAddToAlbum={handleAddToAlbum}
        onCreateAndAdd={handleCreateAlbumAndAdd}
      />

      {/* Auth Modal */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
      />
    </div>
  );
};

export default App;
