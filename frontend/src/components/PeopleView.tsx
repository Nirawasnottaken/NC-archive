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
  Scan,
  BookImage,
  UserCheck,
  UserPlus,
  Ban,
  Combine,
  Loader2,
  StopCircle,
  Upload,
  Image as ImageIcon,
  RotateCcw,
  CheckSquare,
  Square
} from 'lucide-react';
import { Person, FaceScanStatus, MediaItem, PreviewFace } from '../types';
import { api } from '../services/api';
import { MediaGrid } from './MediaGrid';

interface PeopleViewProps {
  initialPersonId?: number | null;
  onClearInitialPerson?: () => void;
  onNavigateToAlbum?: (albumId: number) => void;
  onItemClick?: (item: MediaItem) => void;
  onToggleFavorite?: (id: number) => void;
}

export const PeopleView: React.FC<PeopleViewProps> = ({
  initialPersonId,
  onClearInitialPerson,
  onNavigateToAlbum,
  onItemClick,
  onToggleFavorite
}) => {
  // Library people list state
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'count' | 'name' | 'recent'>('count');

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

  // Select People modal state
  const [isSelectModalOpen, setIsSelectModalOpen] = useState(false);
  const [selectTab, setSelectTab] = useState<'candidates' | 'library' | 'ignored'>('candidates');
  const [modalPeople, setModalPeople] = useState<Person[]>([]);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalSearch, setModalSearch] = useState('');
  const [minPhotosFilter, setMinPhotosFilter] = useState<number>(0);
  const [checkedPersonIds, setCheckedPersonIds] = useState<Set<number>>(new Set());

  // Scan for a Face modal state
  const [isScanFaceModalOpen, setIsScanFaceModalOpen] = useState(false);
  const [scanFaceTab, setScanFaceTab] = useState<'upload' | 'library' | 'existing'>('upload');
  const [previewFaces, setPreviewFaces] = useState<PreviewFace[]>([]);
  const [selectedPreviewToken, setSelectedPreviewToken] = useState<string | null>(null);
  const [targetFaceName, setTargetFaceName] = useState('');
  const [isDetectingPreview, setIsDetectingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [libraryPickerItems, setLibraryPickerItems] = useState<MediaItem[]>([]);
  const [libraryPickerSearch, setLibraryPickerSearch] = useState('');
  const [libraryPickerLoading, setLibraryPickerLoading] = useState(false);
  const [selectedLibraryMedia, setSelectedLibraryMedia] = useState<MediaItem | null>(null);
  const [existingPeoplePool, setExistingPeoplePool] = useState<Person[]>([]);
  const [selectedTargetIds, setSelectedTargetIds] = useState<Set<number>>(new Set());

  // Toast notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Load Library People List
  const loadPeople = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.listPeople({
        scope: 'library',
        search: searchQuery || undefined,
        sort: sortBy
      });
      setPeople(data);
    } catch (e) {
      console.error('Failed to load people:', e);
    } finally {
      setLoading(false);
    }
  }, [searchQuery, sortBy]);

  useEffect(() => {
    loadPeople();
  }, [loadPeople]);

  // Load people for Select People Modal
  const loadModalPeople = useCallback(async () => {
    if (!isSelectModalOpen) return;
    try {
      setModalLoading(true);
      const data = await api.listPeople({
        scope: selectTab,
        search: modalSearch || undefined,
        sort: 'count',
        min_photos: selectTab === 'candidates' ? minPhotosFilter : 0
      });
      setModalPeople(data);
      setCheckedPersonIds(new Set());
    } catch (e) {
      console.error('Failed to load people candidates:', e);
    } finally {
      setModalLoading(false);
    }
  }, [isSelectModalOpen, selectTab, modalSearch, minPhotosFilter]);

  useEffect(() => {
    loadModalPeople();
  }, [loadModalPeople]);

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
          if (isSelectModalOpen) {
            loadModalPeople();
          }
        }
      }
    } catch {
      if (scanPollRef.current) {
        clearInterval(scanPollRef.current);
        scanPollRef.current = null;
      }
    }
  }, [loadPeople, isSelectModalOpen, loadModalPeople]);

  useEffect(() => {
    checkScannerStatus();
    return () => {
      if (scanPollRef.current) clearInterval(scanPollRef.current);
    };
  }, [checkScannerStatus]);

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

  const handleSelectPerson = useCallback((person: Person) => {
    setSelectedPerson(person);
    setSelectedMediaIds(new Set());
    setMediaPage(1);
    loadPersonMedia(person.id, 1, false);
  }, [loadPersonMedia]);

  // Deep-link into a person if requested from PhotoViewerModal
  useEffect(() => {
    if (initialPersonId) {
      api.getPerson(initialPersonId)
        .then((p) => {
          handleSelectPerson(p);
        })
        .catch(() => {})
        .finally(() => {
          onClearInitialPerson?.();
        });
    }
  }, [initialPersonId, handleSelectPerson, onClearInitialPerson]);

  const handleStopScan = async () => {
    try {
      await api.stopFaceScan();
      showToast('Stopping face scan...');
      checkScannerStatus();
    } catch (e: any) {
      alert(e.message || 'Failed to stop scan');
    }
  };

  const handleScanForPeopleIds = async (personIds: number[], label?: string) => {
    if (personIds.length === 0) return;
    try {
      await api.startTargetedFaceScan({ person_ids: personIds });
      showToast(label ? `Scanning library for ${label}...` : `Scanning library for ${personIds.length} selected ${personIds.length === 1 ? 'person' : 'people'}...`);
      setIsSelectModalOpen(false);
      setIsScanFaceModalOpen(false);
      checkScannerStatus();
      loadPeople();
    } catch (e: any) {
      alert(e.message || 'Failed to start face scan');
    }
  };

  const handleDiscoverCandidates = async (batchLimit = 500) => {
    try {
      await api.triggerFaceScan(false, batchLimit, 'discover');
      showToast(`Discovering faces in next ${batchLimit} photos (not auto-added to library)...`);
      checkScannerStatus();
    } catch (e: any) {
      alert(e.message || 'Failed to start face discovery');
    }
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

  // Library / Ignore actions
  const handleRemoveFromLibrary = async (person: Person, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      await api.updatePerson(person.id, { in_library: false });
      setPeople(prev => prev.filter(p => p.id !== person.id));
      if (selectedPerson?.id === person.id) {
        setSelectedPerson(null);
      }
      showToast(`Removed "${person.display_name}" from library`);
      checkScannerStatus();
    } catch (e: any) {
      alert(e.message || 'Failed to remove from library');
    }
  };

  const handleIgnorePerson = async (person: Person, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      await api.ignorePerson(person.id);
      setPeople(prev => prev.filter(p => p.id !== person.id));
      setModalPeople(prev => prev.filter(p => p.id !== person.id));
      if (selectedPerson?.id === person.id) {
        setSelectedPerson(null);
      }
      showToast(`Ignored "${person.display_name}" — will not be added to library`);
      checkScannerStatus();
    } catch (e: any) {
      alert(e.message || 'Failed to ignore face');
    }
  };

  const handleAddPersonToLibrary = async (person: Person) => {
    try {
      await api.updatePerson(person.id, { in_library: true, is_ignored: false });
      setModalPeople(prev => prev.filter(p => p.id !== person.id));
      showToast(`Added "${person.display_name}" to your library`);
      loadPeople();
      checkScannerStatus();
    } catch (e: any) {
      alert(e.message || 'Failed to add person to library');
    }
  };

  const handleUnignorePerson = async (person: Person) => {
    try {
      await api.unignorePerson(person.id);
      setModalPeople(prev => prev.filter(p => p.id !== person.id));
      showToast(`Restored "${person.display_name}" to candidates`);
      checkScannerStatus();
    } catch (e: any) {
      alert(e.message || 'Failed to restore face');
    }
  };

  const handleBatchAddToLibrary = async (andScan = false) => {
    const ids = Array.from(checkedPersonIds);
    if (ids.length === 0) return;
    try {
      await api.batchUpdatePeople({ person_ids: ids, in_library: true, is_ignored: false });
      if (andScan) {
        await handleScanForPeopleIds(ids);
      } else {
        setModalPeople(prev => prev.filter(p => !checkedPersonIds.has(p.id)));
        setCheckedPersonIds(new Set());
        showToast(`Added ${ids.length} ${ids.length === 1 ? 'person' : 'people'} to your library`);
        loadPeople();
        checkScannerStatus();
      }
    } catch (e: any) {
      alert(e.message || 'Failed to update selection');
    }
  };

  const handleBatchIgnore = async () => {
    const ids = Array.from(checkedPersonIds);
    if (ids.length === 0) return;
    try {
      await api.batchUpdatePeople({ person_ids: ids, is_ignored: true, in_library: false });
      setModalPeople(prev => prev.filter(p => !checkedPersonIds.has(p.id)));
      setCheckedPersonIds(new Set());
      showToast(`Ignored ${ids.length} ${ids.length === 1 ? 'face' : 'faces'} — won't become a library`);
      checkScannerStatus();
    } catch (e: any) {
      alert(e.message || 'Failed to ignore selected faces');
    }
  };

  const handleDeletePerson = async (person: Person, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!confirm(`Remove & ignore "${person.display_name}"? Original photos will NOT be deleted.`)) return;
    try {
      await api.deletePerson(person.id);
      setPeople(prev => prev.filter(p => p.id !== person.id));
      if (selectedPerson?.id === person.id) {
        setSelectedPerson(null);
      }
      showToast('Person removed & faces ignored');
      checkScannerStatus();
    } catch (e: any) {
      alert(e.message || 'Failed to remove collection');
    }
  };

  // -------------------------------------------------------------
  // Scan for a Face modal helpers
  // -------------------------------------------------------------
  const openScanFaceModal = () => {
    setPreviewFaces([]);
    setSelectedPreviewToken(null);
    setTargetFaceName('');
    setPreviewError(null);
    setSelectedLibraryMedia(null);
    setSelectedTargetIds(new Set());
    setIsScanFaceModalOpen(true);
  };

  const loadLibraryPicker = useCallback(async (search: string) => {
    try {
      setLibraryPickerLoading(true);
      const res = await api.listMedia({
        file_type: 'image',
        limit: 24,
        sort: 'newest',
        search: search || undefined
      });
      setLibraryPickerItems(res.items);
    } catch (e) {
      console.error(e);
    } finally {
      setLibraryPickerLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isScanFaceModalOpen && scanFaceTab === 'library') {
      loadLibraryPicker(libraryPickerSearch);
    }
  }, [isScanFaceModalOpen, scanFaceTab, libraryPickerSearch, loadLibraryPicker]);

  useEffect(() => {
    if (isScanFaceModalOpen && scanFaceTab === 'existing') {
      api.listPeople({ scope: 'all', sort: 'count' })
        .then(setExistingPeoplePool)
        .catch(console.error);
    }
  }, [isScanFaceModalOpen, scanFaceTab]);

  const handleUploadReferenceFile = async (file: File) => {
    try {
      setIsDetectingPreview(true);
      setPreviewError(null);
      setPreviewFaces([]);
      setSelectedPreviewToken(null);
      const faces = await api.detectPreviewFaces({ file });
      setPreviewFaces(faces);
      if (faces.length === 1) {
        setSelectedPreviewToken(faces[0].token);
      } else if (faces.length === 0) {
        setPreviewError('No face detected in this photo. Please choose a clearer photo.');
      }
    } catch (e: any) {
      setPreviewError(e.message || 'Failed to detect faces');
    } finally {
      setIsDetectingPreview(false);
    }
  };

  const handleSelectLibraryPhotoForPreview = async (item: MediaItem) => {
    try {
      setSelectedLibraryMedia(item);
      setIsDetectingPreview(true);
      setPreviewError(null);
      setPreviewFaces([]);
      setSelectedPreviewToken(null);
      const faces = await api.detectPreviewFaces({ media_id: item.id });
      setPreviewFaces(faces);
      if (faces.length === 1) {
        setSelectedPreviewToken(faces[0].token);
      } else if (faces.length === 0) {
        setPreviewError('No face detected in this photo. Pick another photo.');
      }
    } catch (e: any) {
      setPreviewError(e.message || 'Failed to detect faces');
    } finally {
      setIsDetectingPreview(false);
    }
  };

  const handleDismissPreviewFace = (token: string) => {
    setPreviewFaces(prev => prev.filter(f => f.token !== token));
    if (selectedPreviewToken === token) {
      setSelectedPreviewToken(null);
    }
  };

  const handleStartTargetedFromPreview = async () => {
    if (!selectedPreviewToken) return;
    const chosen = previewFaces.find(f => f.token === selectedPreviewToken);
    // If this preview matches an existing person and user didn't enter a different new name, offer/scan for them
    if (chosen?.matched_person_id && !targetFaceName.trim()) {
      await handleScanForPeopleIds([chosen.matched_person_id], chosen.matched_person_name || undefined);
      return;
    }

    try {
      await api.startTargetedFaceScan({
        preview_token: selectedPreviewToken,
        name: targetFaceName.trim() || undefined
      });
      showToast(`Added to library and scanning photos for ${targetFaceName.trim() || 'selected face'}...`);
      setIsScanFaceModalOpen(false);
      checkScannerStatus();
      loadPeople();
    } catch (e: any) {
      alert(e.message || 'Failed to start face scan');
    }
  };

  // -------------------------------------------------------------
  // VIEW: Person Collection Detail (Gallery of a specific person)
  // -------------------------------------------------------------
  if (selectedPerson) {
    return (
      <div className="max-w-7xl mx-auto px-2 sm:px-4 py-4 pb-32">
        {toastMessage && (
          <div className="fixed top-20 right-6 z-50 bg-gray-900 text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-3 border border-gray-700 animate-in fade-in slide-in-from-top-4">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-medium">{toastMessage}</span>
          </div>
        )}

        <div className="mb-6 p-6 rounded-3xl bg-white dark:bg-[#202124] border border-gray-200 dark:border-gray-800 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <button
              onClick={() => setSelectedPerson(null)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>All People</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {isScanningActive ? (
                <button
                  onClick={handleStopScan}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-sm animate-pulse"
                >
                  <StopCircle className="w-4 h-4" />
                  <span>Stop Scan</span>
                </button>
              ) : (
                <button
                  onClick={() => handleScanForPeopleIds([selectedPerson.id], selectedPerson.display_name)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition-all"
                  title="Scan entire photo library for more photos of this person"
                >
                  <Scan className="w-4 h-4" />
                  <span>Scan Library for {selectedPerson.name || 'Face'}</span>
                </button>
              )}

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
                title="Merge with another person"
              >
                <Combine className="w-4 h-4" />
                <span className="hidden sm:inline">Merge</span>
              </button>

              <button
                onClick={() => handleIgnorePerson(selectedPerson)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-amber-100 dark:hover:bg-amber-950/40 text-gray-600 dark:text-gray-300 hover:text-amber-700 dark:hover:text-amber-400 text-xs font-semibold transition-colors"
                title="Ignore this face and remove from library"
              >
                <Ban className="w-4 h-4" />
                <span className="hidden sm:inline">Ignore</span>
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
  // VIEW: Main People & Collections Overview (Library Only)
  // -------------------------------------------------------------
  const candidateCount = scanStatus?.candidate_count ?? 0;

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
            <span>People Library</span>
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-1">
            Only the people you choose are shown here. Ignored faces are never turned into a library.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setSelectTab('candidates');
              setIsSelectModalOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100 text-xs font-semibold shadow-sm transition-all border border-gray-200 dark:border-gray-700"
          >
            <UserPlus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Select People</span>
            {candidateCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-[10px] font-bold">
                {candidateCount}
              </span>
            )}
          </button>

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
              onClick={openScanFaceModal}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-all"
            >
              <Scan className="w-4 h-4" />
              <span>Scan for a Face</span>
            </button>
          )}
        </div>
      </div>

      {/* Scanner Status Banner */}
      {scanStatus && (isScanningActive || scanStatus.matches_found || people.length > 0) && (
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
                  {isScanningActive
                    ? scanStatus.scan_mode === 'target' && scanStatus.target_names?.length
                      ? `Scanning for: ${scanStatus.target_names.join(', ')}`
                      : 'Discovering Faces in Photos'
                    : 'People Library Status'}
                </span>
                {isScanningActive && (
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/40 text-blue-600 dark:text-blue-300 font-semibold">
                    {scanStatus.progress_percent}%
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {isScanningActive ? (
                  <>
                    {scanStatus.scanned_images} / {scanStatus.total_images} photos checked • {scanStatus.matches_found ?? 0} matches found
                    {scanStatus.current_file ? ` • ${scanStatus.current_file}` : ''}
                  </>
                ) : (
                  <>
                    {people.length} {people.length === 1 ? 'person' : 'people'} in library
                    {candidateCount > 0 ? ` • ${candidateCount} detected faces waiting to be selected or ignored` : ''}
                  </>
                )}
              </p>
            </div>
          </div>

          {isScanningActive && (
            <div className="w-full sm:w-48 h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-600 rounded-full transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, scanStatus.progress_percent))}%` }}
              />
            </div>
          )}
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
            placeholder="Search people in your library..."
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
          <p className="text-xs text-gray-500">Loading your people library...</p>
        </div>
      ) : people.length === 0 ? (
        <div className="text-center py-16 bg-white dark:bg-[#202124] rounded-3xl border border-gray-200 dark:border-gray-800 p-8 max-w-lg mx-auto shadow-sm">
          <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto mb-4">
            <Users className="w-8 h-8" />
          </div>
          <h3 className="text-base font-bold text-gray-800 dark:text-gray-200 mb-1.5">
            No people selected in your library yet
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-6 leading-relaxed">
            Instead of filling your library with every face, choose who you want to show in your library or pick a specific face to scan your photos for.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => {
                setSelectTab('candidates');
                setIsSelectModalOpen(true);
              }}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-100 text-xs font-semibold transition-all"
            >
              <UserPlus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Select People{candidateCount > 0 ? ` (${candidateCount})` : ''}</span>
            </button>
            <button
              onClick={openScanFaceModal}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition-all"
            >
              <Scan className="w-4 h-4" />
              <span>Scan for a Face</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
          {people.map((person) => (
            <div
              key={person.id}
              onClick={() => handleSelectPerson(person)}
              className="group cursor-pointer select-none flex flex-col items-center text-center p-3 rounded-2xl hover:bg-white dark:hover:bg-[#202124] transition-all hover:shadow-md"
            >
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

                <div className="absolute bottom-1 right-2 px-2 py-0.5 rounded-full bg-black/60 text-white text-[10px] font-bold backdrop-blur-sm">
                  {person.media_count}
                </div>
              </div>

              <div className="w-full px-1">
                {renamingPersonId === person.id ? (
                  <div
                    className="flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="text"
                      value={renameInput}
                      onChange={(e) => setRenameInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveRename(person.id);
                        if (e.key === 'Escape') setRenamingPersonId(null);
                      }}
                      autoFocus
                      className="w-full px-2 py-1 rounded-lg border border-blue-500 bg-white dark:bg-gray-800 text-xs focus:outline-none"
                    />
                    <button
                      onClick={() => handleSaveRename(person.id)}
                      className="p-1 rounded bg-blue-600 text-white"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                    {person.name || <span className="text-gray-400 italic">Add a name</span>}
                  </p>
                )}
                <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                  {person.media_count} {person.media_count === 1 ? 'photo' : 'photos'}
                </p>
              </div>

              <div
                className="mt-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleScanForPeopleIds([person.id], person.display_name);
                  }}
                  className="p-1 rounded-lg text-gray-400 hover:text-emerald-600 hover:bg-gray-100 dark:hover:bg-gray-800"
                  title="Scan library for more photos of this person"
                >
                  <Scan className="w-3.5 h-3.5" />
                </button>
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
                  onClick={(e) => handleIgnorePerson(person, e)}
                  className="p-1 rounded-lg text-gray-400 hover:text-amber-600 hover:bg-gray-100 dark:hover:bg-gray-800"
                  title="Ignore & remove from library"
                >
                  <Ban className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL 1: Select People to Show in Library                    */}
      {/* ============================================================ */}
      {isSelectModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
          <div className="bg-white dark:bg-[#202124] rounded-3xl max-w-5xl w-full max-h-[88vh] flex flex-col border border-gray-200 dark:border-gray-800 shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  <span>Select People for Your Library</span>
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  Choose which detected faces to show in your library, or ignore faces so they never become a library.
                </p>
              </div>
              <button
                onClick={() => setIsSelectModalOpen(false)}
                className="p-2 rounded-xl text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tabs & Filter bar */}
            <div className="px-6 py-3 border-b border-gray-100 dark:border-gray-800 flex flex-wrap items-center justify-between gap-3 bg-gray-50/70 dark:bg-[#1a1a1a]/50">
              <div className="flex items-center gap-1.5">
                {([
                  { id: 'candidates', label: 'Detected Faces' },
                  { id: 'library', label: 'In My Library' },
                  { id: 'ignored', label: 'Ignored' }
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setSelectTab(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                      selectTab === tab.id
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={modalSearch}
                    onChange={(e) => setModalSearch(e.target.value)}
                    placeholder="Filter by name..."
                    className="pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs focus:outline-none w-40"
                  />
                </div>

                {selectTab === 'candidates' && (
                  <select
                    value={minPhotosFilter}
                    onChange={(e) => setMinPhotosFilter(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs focus:outline-none"
                  >
                    <option value={0}>All faces</option>
                    <option value={2}>2+ photos</option>
                    <option value={5}>5+ photos</option>
                  </select>
                )}

                {selectTab === 'candidates' && !isScanningActive && (
                  <button
                    onClick={() => handleDiscoverCandidates(500)}
                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 text-xs font-semibold text-gray-700 dark:text-gray-200"
                    title="Scan next 500 photos for candidate faces without adding them to library"
                  >
                    Discover More Faces
                  </button>
                )}
              </div>
            </div>

            {/* Bulk Selection Action Bar */}
            {modalPeople.length > 0 && (
              <div className="px-6 py-2.5 border-b border-gray-100 dark:border-gray-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      if (checkedPersonIds.size === modalPeople.length) {
                        setCheckedPersonIds(new Set());
                      } else {
                        setCheckedPersonIds(new Set(modalPeople.map(p => p.id)));
                      }
                    }}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 font-medium"
                  >
                    {checkedPersonIds.size === modalPeople.length && modalPeople.length > 0 ? (
                      <CheckSquare className="w-4 h-4 text-blue-600" />
                    ) : (
                      <Square className="w-4 h-4 text-gray-400" />
                    )}
                    <span>
                      {checkedPersonIds.size > 0
                        ? `${checkedPersonIds.size} selected`
                        : `Select all (${modalPeople.length})`}
                    </span>
                  </button>
                </div>

                {checkedPersonIds.size > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {selectTab !== 'library' && (
                      <>
                        <button
                          onClick={() => handleBatchAddToLibrary(false)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Add to Library ({checkedPersonIds.size})</span>
                        </button>
                        <button
                          onClick={() => handleBatchAddToLibrary(true)}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                        >
                          <Scan className="w-3.5 h-3.5" />
                          <span>Add & Scan Library</span>
                        </button>
                      </>
                    )}
                    {selectTab === 'library' && (
                      <button
                        onClick={() => handleScanForPeopleIds(Array.from(checkedPersonIds))}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                      >
                        <Scan className="w-3.5 h-3.5" />
                        <span>Scan Library for Selected ({checkedPersonIds.size})</span>
                      </button>
                    )}
                    {selectTab !== 'ignored' && (
                      <button
                        onClick={handleBatchIgnore}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100 dark:bg-amber-950/50 hover:bg-amber-200 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 font-semibold"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Ignore Selected</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Modal Grid */}
            <div className="flex-1 overflow-y-auto p-6">
              {modalLoading ? (
                <div className="flex flex-col items-center justify-center py-16">
                  <Loader2 className="w-8 h-8 text-blue-600 animate-spin mb-2" />
                  <p className="text-xs text-gray-500">Loading faces...</p>
                </div>
              ) : modalPeople.length === 0 ? (
                <div className="text-center py-16 text-xs text-gray-500 dark:text-gray-400">
                  {selectTab === 'candidates' ? (
                    <div className="space-y-3 max-w-sm mx-auto">
                      <p>No unreviewed candidate faces found.</p>
                      <button
                        onClick={() => {
                          setIsSelectModalOpen(false);
                          openScanFaceModal();
                        }}
                        className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                      >
                        Scan for a Specific Face
                      </button>
                    </div>
                  ) : selectTab === 'ignored' ? (
                    <p>No ignored faces yet.</p>
                  ) : (
                    <p>No people in your library yet. Switch to Detected Faces or use Scan for a Face.</p>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                  {modalPeople.map((person) => {
                    const isChecked = checkedPersonIds.has(person.id);
                    return (
                      <div
                        key={person.id}
                        onClick={() => {
                          setCheckedPersonIds(prev => {
                            const next = new Set(prev);
                            if (next.has(person.id)) next.delete(person.id);
                            else next.add(person.id);
                            return next;
                          });
                        }}
                        className={`relative cursor-pointer rounded-2xl p-3 border transition-all flex flex-col items-center text-center ${
                          isChecked
                            ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30 shadow-sm'
                            : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-[#252629] hover:border-gray-300 dark:hover:border-gray-700'
                        }`}
                      >
                        <div className="absolute top-2.5 left-2.5">
                          {isChecked ? (
                            <CheckSquare className="w-4 h-4 text-blue-600" />
                          ) : (
                            <Square className="w-4 h-4 text-gray-300 dark:text-gray-600" />
                          )}
                        </div>

                        <div className="w-20 h-20 rounded-full overflow-hidden bg-gray-100 dark:bg-gray-800 mb-2.5 mt-1 border border-gray-200 dark:border-gray-700">
                          {person.cover_thumbnail_url ? (
                            <img
                              src={person.cover_thumbnail_url}
                              alt={person.display_name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-gray-400">
                              <Users className="w-8 h-8" />
                            </div>
                          )}
                        </div>

                        <p className="text-xs font-semibold text-gray-900 dark:text-white truncate w-full">
                          {person.display_name}
                        </p>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 mb-2.5">
                          {person.media_count} {person.media_count === 1 ? 'photo' : 'photos'}
                        </p>

                        <div
                          className="flex items-center justify-center gap-1.5 w-full"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {selectTab === 'candidates' && (
                            <>
                              <button
                                onClick={() => handleAddPersonToLibrary(person)}
                                className="flex-1 py-1.5 px-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold"
                                title="Show in my library"
                              >
                                Add
                              </button>
                              <button
                                onClick={() => handleScanForPeopleIds([person.id], person.display_name)}
                                className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100"
                                title="Add & scan entire library for this face"
                              >
                                <Scan className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleIgnorePerson(person)}
                                className="p-1.5 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                                title="Ignore face (never add to library)"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}

                          {selectTab === 'library' && (
                            <>
                              <button
                                onClick={() => handleScanForPeopleIds([person.id], person.display_name)}
                                className="flex-1 py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                              >
                                Scan
                              </button>
                              <button
                                onClick={() => handleRemoveFromLibrary(person)}
                                className="p-1.5 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-500 hover:text-rose-600"
                                title="Remove from library"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}

                          {selectTab === 'ignored' && (
                            <button
                              onClick={() => handleUnignorePerson(person)}
                              className="flex-1 py-1.5 px-2 rounded-lg bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 text-[11px] font-semibold flex items-center justify-center gap-1"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Restore</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL 2: Scan Library for a Specific Face                    */}
      {/* ============================================================ */}
      {isScanFaceModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
          <div className="bg-white dark:bg-[#202124] rounded-3xl max-w-3xl w-full max-h-[88vh] flex flex-col border border-gray-200 dark:border-gray-800 shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Scan className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  <span>Scan Library for a Face</span>
                </h2>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  Pick one face to search your photos for. Other faces in photos are ignored and won't be added to your library.
                </p>
              </div>
              <button
                onClick={() => setIsScanFaceModalOpen(false)}
                className="p-2 rounded-xl text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Source Tabs */}
            <div className="px-6 py-3 border-b border-gray-100 dark:border-gray-800 flex items-center gap-2 bg-gray-50/70 dark:bg-[#1a1a1a]/50">
              <button
                onClick={() => {
                  setScanFaceTab('upload');
                  setPreviewFaces([]);
                  setSelectedPreviewToken(null);
                  setPreviewError(null);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  scanFaceTab === 'upload'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload a Photo</span>
              </button>
              <button
                onClick={() => {
                  setScanFaceTab('library');
                  setPreviewFaces([]);
                  setSelectedPreviewToken(null);
                  setPreviewError(null);
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  scanFaceTab === 'library'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Pick from Library</span>
              </button>
              <button
                onClick={() => setScanFaceTab('existing')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  scanFaceTab === 'existing'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Select Detected People</span>
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {scanFaceTab === 'upload' && (
                <div>
                  <label className="flex flex-col items-center justify-center p-6 rounded-2xl border-2 border-dashed border-gray-300 dark:border-gray-700 hover:border-blue-500 cursor-pointer bg-gray-50 dark:bg-gray-800/40 transition-colors">
                    <Upload className="w-8 h-8 text-blue-500 mb-2" />
                    <span className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                      Choose a photo containing the person's face
                    </span>
                    <span className="text-xs text-gray-500 mt-1">
                      Only the face you select will be scanned for and added to your library
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUploadReferenceFile(file);
                      }}
                    />
                  </label>
                </div>
              )}

              {scanFaceTab === 'library' && (
                <div className="space-y-3">
                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      value={libraryPickerSearch}
                      onChange={(e) => setLibraryPickerSearch(e.target.value)}
                      placeholder="Search photos by filename or folder..."
                      className="w-full pl-9 pr-4 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs focus:outline-none"
                    />
                  </div>
                  {libraryPickerLoading ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-56 overflow-y-auto p-1">
                      {libraryPickerItems.map((item) => (
                        <button
                          key={item.id}
                          onClick={() => handleSelectLibraryPhotoForPreview(item)}
                          className={`aspect-square rounded-xl overflow-hidden border-2 transition-all ${
                            selectedLibraryMedia?.id === item.id
                              ? 'border-blue-600 ring-2 ring-blue-500/30'
                              : 'border-transparent hover:border-gray-400'
                          }`}
                        >
                          <img
                            src={item.thumbnail_url}
                            alt={item.filename}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Preview Detected Faces for Upload & Library tabs */}
              {(scanFaceTab === 'upload' || scanFaceTab === 'library') && (
                <>
                  {isDetectingPreview && (
                    <div className="flex items-center justify-center gap-2 py-6 text-xs text-gray-500">
                      <Loader2 className="w-5 h-5 text-blue-600 animate-spin" />
                      <span>Detecting faces in photo...</span>
                    </div>
                  )}

                  {previewError && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-700 dark:text-amber-300">
                      {previewError}
                    </div>
                  )}

                  {previewFaces.length > 0 && (
                    <div className="space-y-4 pt-2 border-t border-gray-100 dark:border-gray-800">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-gray-800 dark:text-gray-200">
                          Click the face to scan for ({previewFaces.length} detected):
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-4">
                        {previewFaces.map((pf) => {
                          const isSelected = selectedPreviewToken === pf.token;
                          return (
                            <div
                              key={pf.token}
                              className={`relative flex flex-col items-center p-2.5 rounded-2xl border-2 transition-all ${
                                isSelected
                                  ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                                  : 'border-gray-200 dark:border-gray-700 hover:border-gray-400'
                              }`}
                            >
                              <button
                                onClick={() => setSelectedPreviewToken(pf.token)}
                                className="flex flex-col items-center"
                              >
                                <img
                                  src={pf.thumbnail_data_url}
                                  alt="detected face"
                                  className="w-20 h-20 rounded-full object-cover mb-2"
                                />
                                {pf.matched_person_name ? (
                                  <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 max-w-[96px] truncate">
                                    {pf.matched_person_name}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-gray-500">
                                    {isSelected ? 'Selected' : 'Select face'}
                                  </span>
                                )}
                              </button>
                              <button
                                onClick={() => handleDismissPreviewFace(pf.token)}
                                className="mt-1.5 text-[10px] text-gray-400 hover:text-amber-600 flex items-center gap-1"
                                title="Ignore this face"
                              >
                                <Ban className="w-3 h-3" />
                                <span>Ignore</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      {selectedPreviewToken && (
                        <div className="flex flex-wrap items-center gap-3 pt-2">
                          <input
                            type="text"
                            value={targetFaceName}
                            onChange={(e) => setTargetFaceName(e.target.value)}
                            placeholder="Person's name (optional, e.g. Mom)"
                            className="flex-1 min-w-[200px] px-3.5 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                          <button
                            onClick={handleStartTargetedFromPreview}
                            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm"
                          >
                            <Scan className="w-4 h-4" />
                            <span>Add to Library & Scan Photos</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {scanFaceTab === 'existing' && (
                <div className="space-y-4">
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Select one or more detected people to add to your library and scan all remaining photos for them:
                  </p>
                  {existingPeoplePool.length === 0 ? (
                    <p className="text-xs text-gray-400 py-8 text-center">
                      No detected people yet. Use "Upload a Photo" or "Pick from Library" above.
                    </p>
                  ) : (
                    <>
                      <div className="grid grid-cols-3 sm:grid-cols-5 gap-3 max-h-64 overflow-y-auto p-1">
                        {existingPeoplePool.map((p) => {
                          const checked = selectedTargetIds.has(p.id);
                          return (
                            <button
                              key={p.id}
                              onClick={() => {
                                setSelectedTargetIds(prev => {
                                  const next = new Set(prev);
                                  if (next.has(p.id)) next.delete(p.id);
                                  else next.add(p.id);
                                  return next;
                                });
                              }}
                              className={`flex flex-col items-center p-2.5 rounded-2xl border-2 transition-all ${
                                checked
                                  ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                                  : 'border-gray-200 dark:border-gray-800 hover:border-gray-400'
                              }`}
                            >
                              <div className="w-16 h-16 rounded-full overflow-hidden bg-gray-100 dark:bg-gray-800 mb-1.5">
                                {p.cover_thumbnail_url ? (
                                  <img src={p.cover_thumbnail_url} alt={p.display_name} className="w-full h-full object-cover" />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-gray-400">
                                    <Users className="w-6 h-6" />
                                  </div>
                                )}
                              </div>
                              <span className="text-[11px] font-semibold text-gray-800 dark:text-gray-200 truncate w-full">
                                {p.display_name}
                              </span>
                              <span className="text-[10px] text-gray-400">{p.media_count} photos</span>
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex justify-end">
                        <button
                          onClick={() => handleScanForPeopleIds(Array.from(selectedTargetIds))}
                          disabled={selectedTargetIds.size === 0}
                          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold shadow-sm"
                        >
                          <Scan className="w-4 h-4" />
                          <span>Scan Library for Selected ({selectedTargetIds.size})</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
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
