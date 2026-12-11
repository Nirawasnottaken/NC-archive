import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  Users, 
  Search, 
  Sparkles, 
  Edit3, 
  Trash2, 
  Check, 
  X, 
  ArrowLeft, 
  RotateCw, 
  Scan, 
  BookImage, 
  UserCheck, 
  MoreVertical,
  EyeOff,
  Combine,
  Loader2,
  StopCircle
} from 'lucide-react';
import { Person, FaceScanStatus, MediaItem } from '../types';
import { api } from '../services/api';
import { MediaGrid } from './MediaGrid';

interface PeopleViewProps {
  onNavigateToAlbum?: (albumId: number) => void;
  onItemClick?: (item: MediaItem) => void;
  onToggleFavorite?: (id: number) => void;
}

export const PeopleView: React.FC<PeopleViewProps> = ({
  onNavigateToAlbum,
  onItemClick,
  onToggleFavorite
}) => {
  // People list state
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'count' | 'name' | 'recent'>('count');
  const [includeHidden, setIncludeHidden] = useState(false);

  // Scanner status
  const [scanStatus, setScanStatus] = useState<FaceScanStatus | null>(null);
  const [isScanningActive, setIsScanningActive] = useState(false);
  const scanPollRef = useRef<number | null>(null);

  // Active Person Collection detail view
  const [selectedPerson, setSelectedPerson] = useState<Person | null>(null);
  const [personMedia, setPersonMedia] = useState<MediaItem[]>([]);
  const [mediaPage, setMediaPage] = useState(1);
  const [mediaHasMore, setMediaHasMore] = useState(false);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [selectedMediaIds, setSelectedMediaIds] = useState<Set<number>>(new Set());

  // Inline rename state
  const [renamingPersonId, setRenamingPersonId] = useState<number | null>(null);
  const [renameInput, setRenameInput] = useState('');

  // Merge modal state
  const [mergeSourcePerson, setMergeSourcePerson] = useState<Person | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState<number | ''>('');
  const [isMerging, setIsMerging] = useState(false);

  // Notification / Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Load People List
  const loadPeople = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.listPeople({
        search: searchQuery || undefined,
        sort: sortBy,
        include_hidden: includeHidden
      });
      setPeople(data);
    } catch (e) {
      console.error('Failed to load people:', e);
    } finally {
      setLoading(false);
    }
  }, [searchQuery, sortBy, includeHidden]);

  useEffect(() => {
    loadPeople();
  }, [loadPeople]);

  // Scanner polling
  const checkScannerStatus = useCallback(async () => {
    try {
      const status = await api.getFaceScanStatus();
      setScanStatus(status);
      setIsScanningActive(status.is_scanning);

      if (status.is_scanning) {
        if (!scanPollRef.current) {
          scanPollRef.current = window.setInterval(checkScannerStatus, 1500);
        }
      } else {
        if (scanPollRef.current) {
          clearInterval(scanPollRef.current);
          scanPollRef.current = null;
          loadPeople();
        }
      }
    } catch (e) {
      if (scanPollRef.current) {
        clearInterval(scanPollRef.current);
        scanPollRef.current = null;
      }
    }
  }, [loadPeople]);

  useEffect(() => {
    checkScannerStatus();
    return () => {
      if (scanPollRef.current) clearInterval(scanPollRef.current);
    };
  }, [checkScannerStatus]);

  const handleStartScan = async (forceRescan = false) => {
    try {
      await api.triggerFaceScan(forceRescan);
      showToast(forceRescan ? 'Re-scanning entire library for faces...' : 'Scanning new photos for faces...');
      checkScannerStatus();
    } catch (e: any) {
      alert(e.message || 'Failed to start face scan');
    }
  };

  const handleStopScan = async () => {
    try {
      await api.stopFaceScan();
      showToast('Stopping face scan...');
      checkScannerStatus();
    } catch (e: any) {
      alert(e.message || 'Failed to stop scan');
    }
  };

  const handleTriggerCluster = async () => {
    try {
      const res = await api.clusterFaces();
      showToast(`Grouped faces into ${res.created_people_count} new collections!`);
      loadPeople();
    } catch (e: any) {
      alert(e.message || 'Failed to cluster faces');
    }
  };

  // Load photos for selected Person Collection
  const loadPersonMedia = useCallback(async (personId: number, pageNum = 1, append = false) => {
    try {
      setMediaLoading(true);
      const res = await api.getPersonMedia(personId, { page: pageNum, limit: 60 });
      if (append) {
        setPersonMedia(prev => [...prev, ...res.items]);
      } else {
        setPersonMedia(res.items);
      }
      setMediaHasMore(res.has_more);
      setMediaPage(pageNum);
    } catch (e) {
      console.error('Failed to load person photos:', e);
    } finally {
      setMediaLoading(false);
    }
  }, []);

  const handleSelectPerson = (person: Person) => {
    setSelectedPerson(person);
    setSelectedMediaIds(new Set());
    setMediaPage(1);
    loadPersonMedia(person.id, 1, false);
  };

  // Rename person
  const handleStartRename = (person: Person, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setRenamingPersonId(person.id);
    setRenameInput(person.name || '');
  };

  const handleSaveRename = async (personId: number) => {
    try {
      const updated = await api.updatePerson(personId, { name: renameInput.trim() || undefined });
      setPeople(prev => prev.map(p => p.id === personId ? updated : p));
      if (selectedPerson?.id === personId) {
        setSelectedPerson(updated);
      }
      setRenamingPersonId(null);
      showToast(`Named collection "${updated.display_name}"`);
    } catch (e: any) {
      alert(e.message || 'Failed to rename person');
    }
  };

  // Convert Face Collection to Virtual Album
  const handleMakeAlbum = async (person: Person, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      const album = await api.makePersonAlbum(person.id);
      showToast(`Created album "${album.title}" with ${album.items_count} photos!`);
      if (onNavigateToAlbum) {
        onNavigateToAlbum(album.id);
      }
    } catch (e: any) {
      alert(e.message || 'Failed to create album from person');
    }
  };

  // Merge person
  const handleConfirmMerge = async () => {
    if (!mergeSourcePerson || !mergeTargetId) return;
    try {
      setIsMerging(true);
      const updated = await api.mergePeople(Number(mergeTargetId), mergeSourcePerson.id);
      showToast(`Successfully merged into "${updated.display_name}"!`);
      setMergeSourcePerson(null);
      setMergeTargetId('');
      if (selectedPerson?.id === mergeSourcePerson.id) {
        setSelectedPerson(updated);
        loadPersonMedia(updated.id, 1, false);
      }
      loadPeople();
    } catch (e: any) {
      alert(e.message || 'Failed to merge collections');
    } finally {
      setIsMerging(false);
    }
  };

  // Hide or Delete person
  const handleToggleHide = async (person: Person, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      const updated = await api.updatePerson(person.id, { is_hidden: !person.is_hidden });
      setPeople(prev => prev.filter(p => p.id !== person.id));
      showToast(updated.is_hidden ? 'Person hidden from collections' : 'Person unhidden');
    } catch (e: any) {
      alert(e.message || 'Failed to update visibility');
    }
  };

  const handleDeletePerson = async (person: Person, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!confirm(`Remove "${person.display_name}" from collections? The original photos will NOT be deleted.`)) return;
    try {
      await api.deletePerson(person.id);
      setPeople(prev => prev.filter(p => p.id !== person.id));
      if (selectedPerson?.id === person.id) {
        setSelectedPerson(null);
      }
      showToast('Collection removed');
    } catch (e: any) {
      alert(e.message || 'Failed to remove collection');
    }
  };

  // -------------------------------------------------------------
  // VIEW: Person Collection Detail (Gallery of a specific person)
  // -------------------------------------------------------------
  if (selectedPerson) {
    return (
      <div className="max-w-7xl mx-auto px-2 sm:px-4 py-4 pb-32">
        {/* Toast */}
        {toastMessage && (
          <div className="fixed top-20 right-6 z-50 bg-gray-900 text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-3 border border-gray-700 animate-in fade-in slide-in-from-top-4">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-medium">{toastMessage}</span>
          </div>
        )}

        {/* Back and Header banner */}
        <div className="mb-6 p-6 rounded-3xl bg-white dark:bg-[#202124] border border-gray-200 dark:border-gray-800 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <button
              onClick={() => setSelectedPerson(null)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>All People</span>
            </button>

            {/* Action buttons */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleMakeAlbum(selectedPerson)}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-all"
                title="Create a virtual album from this collection"
              >
                <BookImage className="w-4 h-4" />
                <span>Create Album</span>
              </button>

              <button
                onClick={() => setMergeSourcePerson(selectedPerson)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 text-xs font-semibold transition-colors"
                title="Merge with another recognized person"
              >
                <Combine className="w-4 h-4" />
                <span className="hidden sm:inline">Merge</span>
              </button>

              <button
                onClick={() => handleDeletePerson(selectedPerson)}
                className="p-2 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-rose-100 dark:hover:bg-rose-950/40 text-gray-500 hover:text-rose-600 dark:hover:text-rose-400 text-xs transition-colors"
                title="Delete this person collection"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Person Avatar & Editable Name */}
          <div className="flex items-center gap-5">
            <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden bg-gradient-to-tr from-blue-500 to-indigo-600 p-0.5 shadow-md flex-shrink-0">
              <div className="w-full h-full rounded-full overflow-hidden bg-gray-100 dark:bg-gray-800">
                {selectedPerson.cover_thumbnail_url ? (
                  <img
                    src={selectedPerson.cover_thumbnail_url}
                    alt={selectedPerson.display_name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-400">
                    <Users className="w-10 h-10" />
                  </div>
                )}
              </div>
            </div>

            <div className="flex-1 min-w-0">
              {renamingPersonId === selectedPerson.id ? (
                <div className="flex items-center gap-2 max-w-sm">
                  <input
                    type="text"
                    value={renameInput}
                    onChange={(e) => setRenameInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveRename(selectedPerson.id);
                      if (e.key === 'Escape') setRenamingPersonId(null);
                    }}
                    placeholder="Enter person's name..."
                    autoFocus
                    className="flex-1 px-3 py-1.5 rounded-xl border border-blue-500 bg-white dark:bg-gray-800 text-sm font-semibold focus:outline-none"
                  />
                  <button
                    onClick={() => handleSaveRename(selectedPerson.id)}
                    className="p-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setRenamingPersonId(null)}
                    className="p-1.5 rounded-lg bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 group">
                  <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white truncate">
                    {selectedPerson.display_name}
                  </h1>
                  <button
                    onClick={(e) => handleStartRename(selectedPerson, e)}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors"
                    title="Edit Name"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                </div>
              )}

              <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-1 flex items-center gap-2">
                <span>{selectedPerson.media_count} photos</span>
                <span>•</span>
                <span>{selectedPerson.face_count} recognized faces</span>
              </p>
            </div>
          </div>
        </div>

        {/* Media Grid of Person Photos */}
        <MediaGrid
          items={personMedia}
          selectedIds={selectedMediaIds}
          onToggleSelect={(item) => {
            setSelectedMediaIds(prev => {
              const next = new Set(prev);
              if (next.has(item.id)) next.delete(item.id);
              else next.add(item.id);
              return next;
            });
          }}
          onSelectAllDate={(_dateKey, dateItems) => {
            setSelectedMediaIds(prev => {
              const next = new Set(prev);
              const allSelected = dateItems.every(i => next.has(i.id));
              if (allSelected) {
                dateItems.forEach(i => next.delete(i.id));
              } else {
                dateItems.forEach(i => next.add(i.id));
              }
              return next;
            });
          }}
          onClearSelection={() => setSelectedMediaIds(new Set())}
          onItemClick={(item) => onItemClick && onItemClick(item)}
          onToggleFavorite={(id) => onToggleFavorite && onToggleFavorite(id)}
          onBatchFavorite={() => {}}
          onBatchDelete={() => {}}
          onOpenAddToAlbum={() => {}}
          onBatchDownload={() => {
            selectedMediaIds.forEach(id => window.open(`/api/media/${id}/download`, '_blank'));
          }}
          hasMore={mediaHasMore}
          onLoadMore={() => loadPersonMedia(selectedPerson.id, mediaPage + 1, true)}
          isLoadingMore={mediaLoading}
        />

        {/* Merge Modal */}
        {mergeSourcePerson && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-[#202124] rounded-3xl p-6 max-w-md w-full border border-gray-200 dark:border-gray-800 shadow-2xl">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">
                Merge Collection
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
                Merge <strong>{mergeSourcePerson.display_name}</strong> into another person. All {mergeSourcePerson.face_count} faces and photos will be combined.
              </p>

              <div className="mb-4">
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                  Select target person:
                </label>
                <select
                  value={mergeTargetId}
                  onChange={(e) => setMergeTargetId(e.target.value ? Number(e.target.value) : '')}
                  className="w-full px-3 py-2.5 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-sm focus:outline-none"
                >
                  <option value="">-- Choose a person --</option>
                  {people
                    .filter(p => p.id !== mergeSourcePerson.id)
                    .map(p => (
                      <option key={p.id} value={p.id}>
                        {p.display_name} ({p.media_count} photos)
                      </option>
                    ))
                  }
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => setMergeSourcePerson(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  Cancel
                </button>
                <button
                  onClick={handleConfirmMerge}
                  disabled={!mergeTargetId || isMerging}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
                >
                  {isMerging ? 'Merging...' : 'Confirm Merge'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------
  // VIEW: Main People & Collections Overview
  // -------------------------------------------------------------
  return (
    <div className="max-w-7xl mx-auto px-4 py-6 pb-32">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-20 right-6 z-50 bg-gray-900 text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-3 border border-gray-700 animate-in fade-in slide-in-from-top-4">
          <Sparkles className="w-4 h-4 text-amber-400" />
          <span className="text-sm font-medium">{toastMessage}</span>
        </div>
      )}

      {/* Header section */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2.5">
            <Users className="w-7 h-7 text-blue-600 dark:text-blue-400" />
            <span>People & Collections</span>
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-1">
            Browse your photos organized automatically by face recognition.
          </p>
        </div>

        {/* Scan Actions */}
        <div className="flex items-center gap-2">
          {isScanningActive ? (
            <button
              onClick={handleStopScan}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm transition-all animate-pulse"
            >
              <StopCircle className="w-4 h-4" />
              <span>Stop Scan</span>
            </button>
          ) : (
            <button
              onClick={() => handleStartScan(false)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-all"
            >
              <Scan className="w-4 h-4" />
              <span>Scan Library for Faces</span>
            </button>
          )}

          <button
            onClick={handleTriggerCluster}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 text-xs font-semibold transition-colors"
            title="Re-run clustering to group similar unassigned faces"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Group Faces</span>
          </button>
        </div>
      </div>

      {/* Scanner Status Banner (if scanning or stats available) */}
      {scanStatus && (
        <div className="mb-8 p-4 rounded-2xl bg-white dark:bg-[#202124] border border-gray-200 dark:border-gray-800 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${
              isScanningActive 
                ? 'bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400' 
                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
            }`}>
              {isScanningActive ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <UserCheck className="w-5 h-5" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-gray-800 dark:text-gray-200">
                  {isScanningActive ? 'Scanning Faces in Progress' : 'Face Recognition Status'}
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400">
                  {scanStatus.progress_percent}%
                </span>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {scanStatus.scanned_images} / {scanStatus.total_images} photos scanned • {scanStatus.faces_found} faces detected • {scanStatus.people_count} collections
              </p>
            </div>
          </div>

          {/* Mini progress bar */}
          <div className="w-full sm:w-48 h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
            <div 
              className="h-full bg-blue-600 rounded-full transition-all duration-300" 
              style={{ width: `${Math.min(100, Math.max(0, scanStatus.progress_percent))}%` }}
            />
          </div>
        </div>
      )}

      {/* Search and Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search people by name..."
            className="w-full pl-9 pr-4 py-2 rounded-xl bg-white dark:bg-[#202124] border border-gray-200 dark:border-gray-800 text-xs text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-gray-500">Sort by:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#202124] border border-gray-200 dark:border-gray-800 text-xs text-gray-700 dark:text-gray-300 focus:outline-none"
          >
            <option value="count">Most Photos</option>
            <option value="name">Name</option>
            <option value="recent">Recently Added</option>
          </select>
        </div>
      </div>

      {/* People Grid */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20">
          <Loader2 className="w-8 h-8 text-blue-600 animate-spin mb-2" />
          <p className="text-xs text-gray-500">Loading people collections...</p>
        </div>
      ) : people.length === 0 ? (
        <div className="text-center py-20 bg-white dark:bg-[#202124] rounded-3xl border border-gray-200 dark:border-gray-800 p-8 max-w-md mx-auto">
          <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto mb-4">
            <Users className="w-8 h-8" />
          </div>
          <h3 className="text-base font-bold text-gray-800 dark:text-gray-200 mb-1">
            No people recognized yet
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-5">
            Run a face scan to automatically detect faces and organize your library into people collections.
          </p>
          <button
            onClick={() => handleStartScan(false)}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-all"
          >
            Start Face Scan
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
          {people.map((person) => (
            <div
              key={person.id}
              onClick={() => handleSelectPerson(person)}
              className="group cursor-pointer select-none flex flex-col items-center text-center p-3 rounded-2xl hover:bg-white dark:hover:bg-[#202124] transition-all hover:shadow-md"
            >
              {/* Circular Avatar */}
              <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden bg-gray-100 dark:bg-gray-800 border-2 border-transparent group-hover:border-blue-500 group-hover:scale-105 transition-all mb-3 shadow-sm">
                {person.cover_thumbnail_url ? (
                  <img
                    src={person.cover_thumbnail_url}
                    alt={person.display_name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-400">
                    <Users className="w-10 h-10" />
                  </div>
                )}

                {/* Badge count overlay */}
                <div className="absolute bottom-1 right-2 px-2 py-0.5 rounded-full bg-black/60 text-white text-[10px] font-bold backdrop-blur-sm">
                  {person.media_count}
                </div>
              </div>

              {/* Name & Subtitle */}
              <div className="w-full px-1">
                <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                  {person.name || (
                    <span className="text-gray-400 italic">Add a name</span>
                  )}
                </p>
                <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                  {person.media_count} {person.media_count === 1 ? 'photo' : 'photos'}
                </p>
              </div>

              {/* Quick Action Pills on hover */}
              <div 
                className="mt-2 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  onClick={(e) => handleStartRename(person, e)}
                  className="p-1 rounded-lg text-gray-400 hover:text-blue-600 hover:bg-gray-100 dark:hover:bg-gray-800"
                  title="Rename"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={(e) => handleMakeAlbum(person, e)}
                  className="p-1 rounded-lg text-gray-400 hover:text-blue-600 hover:bg-gray-100 dark:hover:bg-gray-800"
                  title="Create Album from collection"
                >
                  <BookImage className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setMergeSourcePerson(person);
                  }}
                  className="p-1 rounded-lg text-gray-400 hover:text-indigo-600 hover:bg-gray-100 dark:hover:bg-gray-800"
                  title="Merge"
                >
                  <Combine className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Merge Modal */}
      {mergeSourcePerson && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#202124] rounded-3xl p-6 max-w-md w-full border border-gray-200 dark:border-gray-800 shadow-2xl">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">
              Merge Collection
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
              Merge <strong>{mergeSourcePerson.display_name}</strong> into another person. All {mergeSourcePerson.face_count} faces and photos will be combined.
            </p>

            <div className="mb-4">
              <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                Select target person:
              </label>
              <select
                value={mergeTargetId}
                onChange={(e) => setMergeTargetId(e.target.value ? Number(e.target.value) : '')}
                className="w-full px-3 py-2.5 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-sm focus:outline-none"
              >
                <option value="">-- Choose a person --</option>
                {people
                  .filter(p => p.id !== mergeSourcePerson.id)
                  .map(p => (
                    <option key={p.id} value={p.id}>
                      {p.display_name} ({p.media_count} photos)
                    </option>
                  ))
                }
              </select>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setMergeSourcePerson(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmMerge}
                disabled={!mergeTargetId || isMerging}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
              >
                {isMerging ? 'Merging...' : 'Confirm Merge'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
