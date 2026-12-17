import { 
  MediaItem, 
  MediaListResponse, 
  FolderItem, 
  Album, 
  StorageStats, 
  ScanStatus, 
  BackupLog, 
  User,
  Person,
  Face,
  PreviewFace,
  FaceScanStatus
} from '../types';

const API_BASE = '';

function getHeaders(isJson = true): HeadersInit {
  const headers: Record<string, string> = {};
  if (isJson) {
    headers['Content-Type'] = 'application/json';
  }
  const token = localStorage.getItem('nirva_token');
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export const api = {
  // Auth
  async login(username: string, password: string): Promise<{ access_token: string; user: User }> {
    const res = await fetch(`${API_BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Login failed');
    }
    return res.json();
  },

  async register(username: string, password: string): Promise<{ access_token: string; user: User }> {
    const res = await fetch(`${API_BASE}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Registration failed');
    }
    return res.json();
  },

  async getMe(): Promise<User> {
    const res = await fetch(`${API_BASE}/api/auth/me`, {
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Not authenticated');
    return res.json();
  },

  async getSetupStatus(): Promise<{ needs_setup: boolean; allow_registration: boolean }> {
    const res = await fetch(`${API_BASE}/api/auth/setup-status`);
    return res.json();
  },

  // Media
  async listMedia(params: {
    page?: number;
    limit?: number;
    folder?: string;
    file_type?: string;
    favorites_only?: boolean;
    deleted?: boolean;
    sort?: string;
    album_id?: number;
    search?: string;
  }): Promise<MediaListResponse> {
    const query = new URLSearchParams();
    if (params.page) query.set('page', params.page.toString());
    if (params.limit) query.set('limit', params.limit.toString());
    if (params.folder) query.set('folder', params.folder);
    if (params.file_type) query.set('file_type', params.file_type);
    if (params.favorites_only) query.set('favorites_only', 'true');
    if (params.deleted) query.set('deleted', 'true');
    if (params.sort) query.set('sort', params.sort);
    if (params.album_id) query.set('album_id', params.album_id.toString());
    if (params.search) query.set('search', params.search);

    const res = await fetch(`${API_BASE}/api/media?${query.toString()}`, {
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to load media');
    return res.json();
  },

  async getMediaItem(id: number): Promise<MediaItem> {
    const res = await fetch(`${API_BASE}/api/media/${id}`, {
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to fetch media');
    return res.json();
  },

  async toggleFavorite(id: number): Promise<{ id: number; is_favorite: boolean }> {
    const res = await fetch(`${API_BASE}/api/media/${id}/favorite`, {
      method: 'POST',
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to update favorite');
    return res.json();
  },

  async deleteMedia(id: number, permanent = false): Promise<void> {
    const res = await fetch(`${API_BASE}/api/media/${id}?permanent=${permanent}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to delete media');
  },

  async restoreMedia(id: number): Promise<void> {
    const res = await fetch(`${API_BASE}/api/media/${id}/restore`, {
      method: 'POST',
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to restore media');
  },

  async batchUpdate(batch: {
    ids: number[];
    is_favorite?: boolean;
    is_deleted?: boolean;
  }): Promise<void> {
    const res = await fetch(`${API_BASE}/api/media/batch`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(batch)
    });
    if (!res.ok) throw new Error('Failed to batch update');
  },

  async emptyTrash(permanent = true): Promise<void> {
    const res = await fetch(`${API_BASE}/api/media/empty-trash?permanent=${permanent}`, {
      method: 'POST',
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to empty trash');
  },

  // Folders
  async listFolders(): Promise<FolderItem[]> {
    const res = await fetch(`${API_BASE}/api/folders`, {
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to list folders');
    return res.json();
  },

  async createFolder(folder_name: string, parent_path = ''): Promise<{ path: string; name: string }> {
    const res = await fetch(`${API_BASE}/api/folders`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ folder_name, parent_path })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Failed to create folder');
    }
    return res.json();
  },

  async makeFolderAlbum(folder_path: string, title?: string, description?: string, recursive = false): Promise<Album> {
    const res = await fetch(`${API_BASE}/api/folders/make-album`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ folder_path, title, description, recursive })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Failed to make album from folder');
    }
    return res.json();
  },

  async makeAllFoldersAlbums(): Promise<{ created_count: number; albums: string[] }> {
    const res = await fetch(`${API_BASE}/api/folders/make-all-albums`, {
      method: 'POST',
      headers: getHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Failed to convert folders to albums');
    }
    return res.json();
  },

  // Upload
  async uploadFiles(
    files: File[],
    destination_folder: string,
    onProgress?: (percent: number) => void
  ): Promise<any> {
    const formData = new FormData();
    formData.append('destination_folder', destination_folder);
    files.forEach(f => formData.append('files', f));

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}/api/upload`);
      const token = localStorage.getItem('nirva_token');
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) {
          const percent = Math.round((e.loaded / e.total) * 100);
          onProgress(percent);
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText));
          } catch {
            resolve({});
          }
        } else {
          reject(new Error(`Upload failed with status ${xhr.status}`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error during upload'));
      xhr.send(formData);
    });
  },

  // Backup
  async checkDuplicates(file_hashes: string[]): Promise<string[]> {
    const res = await fetch(`${API_BASE}/api/backup/check-duplicates`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ file_hashes })
    });
    if (!res.ok) throw new Error('Failed to check duplicates');
    const data = await res.json();
    return data.existing_hashes;
  },

  async backupFiles(
    files: File[],
    deviceName: string,
    destinationFolder: string,
    sessionId: string,
    onProgress?: (percent: number) => void
  ): Promise<any> {
    const formData = new FormData();
    formData.append('device_name', deviceName);
    formData.append('destination_folder', destinationFolder);
    formData.append('session_id', sessionId);
    files.forEach(f => formData.append('files', f));

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}/api/backup`);
      const token = localStorage.getItem('nirva_token');
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) {
          const percent = Math.round((e.loaded / e.total) * 100);
          onProgress(percent);
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText));
          } catch {
            resolve({});
          }
        } else {
          reject(new Error(`Backup upload failed with status ${xhr.status}`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error during backup'));
      xhr.send(formData);
    });
  },

  async getBackupHistory(): Promise<BackupLog[]> {
    const res = await fetch(`${API_BASE}/api/backup/history`, {
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to get backup history');
    return res.json();
  },

  async getBackupStats(): Promise<any> {
    const res = await fetch(`${API_BASE}/api/backup/stats`, {
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to get backup stats');
    return res.json();
  },

  // Albums
  async listAlbums(): Promise<Album[]> {
    const res = await fetch(`${API_BASE}/api/albums`, {
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to fetch albums');
    return res.json();
  },

  async createAlbum(title: string, description?: string): Promise<Album> {
    const res = await fetch(`${API_BASE}/api/albums`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ title, description })
    });
    if (!res.ok) throw new Error('Failed to create album');
    return res.json();
  },

  async updateAlbum(id: number, data: { title?: string; description?: string; cover_media_id?: number }): Promise<Album> {
    const res = await fetch(`${API_BASE}/api/albums/${id}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Failed to update album');
    return res.json();
  },

  async deleteAlbum(id: number): Promise<void> {
    const res = await fetch(`${API_BASE}/api/albums/${id}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to delete album');
  },

  async addItemsToAlbum(albumId: number, mediaIds: number[]): Promise<void> {
    const res = await fetch(`${API_BASE}/api/albums/${albumId}/items`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ media_ids: mediaIds })
    });
    if (!res.ok) throw new Error('Failed to add items to album');
  },

  async removeItemsFromAlbum(albumId: number, mediaIds: number[]): Promise<void> {
    const res = await fetch(`${API_BASE}/api/albums/${albumId}/items`, {
      method: 'DELETE',
      headers: getHeaders(),
      body: JSON.stringify({ media_ids: mediaIds })
    });
    if (!res.ok) throw new Error('Failed to remove items from album');
  },

  // Storage
  async getStorageStats(): Promise<StorageStats> {
    const res = await fetch(`${API_BASE}/api/storage`, {
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to load storage stats');
    return res.json();
  },

  // Scanner
  async triggerScan(force_rehash = false): Promise<any> {
    const res = await fetch(`${API_BASE}/api/scan?force_rehash=${force_rehash}`, {
      method: 'POST',
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to trigger scan');
    return res.json();
  },

  async getScanStatus(): Promise<ScanStatus> {
    const res = await fetch(`${API_BASE}/api/scan/status`, {
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to get scan status');
    return res.json();
  },

  // Settings
  async getSettings(): Promise<any> {
    const res = await fetch(`${API_BASE}/api/settings`, {
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to get settings');
    return res.json();
  },

  async updateSettings(data: any): Promise<any> {
    const res = await fetch(`${API_BASE}/api/settings`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Failed to update settings');
    return res.json();
  },

  // People & Faces
  async listPeople(params?: {
    scope?: 'library' | 'candidates' | 'ignored' | 'all';
    search?: string;
    sort?: string;
    include_hidden?: boolean;
    min_photos?: number;
  }): Promise<Person[]> {
    const query = new URLSearchParams();
    if (params?.scope) query.set('scope', params.scope);
    if (params?.search) query.set('search', params.search);
    if (params?.sort) query.set('sort', params.sort);
    if (params?.include_hidden) query.set('include_hidden', 'true');
    if (params?.min_photos) query.set('min_photos', params.min_photos.toString());

    const res = await fetch(`${API_BASE}/api/people?${query.toString()}`, {
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to list people');
    return res.json();
  },

  async getPerson(id: number): Promise<Person> {
    const res = await fetch(`${API_BASE}/api/people/${id}`, {
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to get person');
    return res.json();
  },

  async updatePerson(
    id: number,
    data: { name?: string; is_hidden?: boolean; cover_face_id?: number; in_library?: boolean; is_ignored?: boolean }
  ): Promise<Person> {
    const res = await fetch(`${API_BASE}/api/people/${id}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Failed to update person');
    return res.json();
  },

  async batchUpdatePeople(data: { person_ids: number[]; in_library?: boolean; is_ignored?: boolean }): Promise<{ updated_count: number }> {
    const res = await fetch(`${API_BASE}/api/people/batch`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Failed to batch update people');
    return res.json();
  },

  async ignorePerson(id: number): Promise<Person> {
    const res = await fetch(`${API_BASE}/api/people/${id}/ignore`, {
      method: 'POST',
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to ignore person');
    return res.json();
  },

  async unignorePerson(id: number): Promise<Person> {
    const res = await fetch(`${API_BASE}/api/people/${id}/unignore`, {
      method: 'POST',
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to unignore person');
    return res.json();
  },

  async deletePerson(id: number): Promise<void> {
    const res = await fetch(`${API_BASE}/api/people/${id}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to delete person');
  },

  async mergePeople(personId: number, mergeWithPersonId: number): Promise<Person> {
    const res = await fetch(`${API_BASE}/api/people/${personId}/merge`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ merge_with_person_id: mergeWithPersonId })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Failed to merge people');
    }
    return res.json();
  },

  async makePersonAlbum(personId: number, title?: string, description?: string): Promise<Album> {
    const res = await fetch(`${API_BASE}/api/people/${personId}/make-album`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ title, description })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Failed to create album from person');
    }
    return res.json();
  },

  async getPersonMedia(personId: number, params?: { page?: number; limit?: number; sort?: string }): Promise<MediaListResponse> {
    const query = new URLSearchParams();
    if (params?.page) query.set('page', params.page.toString());
    if (params?.limit) query.set('limit', params.limit.toString());
    if (params?.sort) query.set('sort', params.sort);

    const res = await fetch(`${API_BASE}/api/people/${personId}/media?${query.toString()}`, {
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to load person media');
    return res.json();
  },

  async getFaceScanStatus(): Promise<FaceScanStatus> {
    const res = await fetch(`${API_BASE}/api/faces/status`, {
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to get face scan status');
    return res.json();
  },

  async detectPreviewFaces(params: { file?: File; media_id?: number }): Promise<PreviewFace[]> {
    const formData = new FormData();
    if (params.file) formData.append('file', params.file);
    if (params.media_id !== undefined) formData.append('media_id', params.media_id.toString());
    const headers = getHeaders(false);
    const res = await fetch(`${API_BASE}/api/faces/detect-preview`, {
      method: 'POST',
      headers,
      body: formData
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Failed to detect faces');
    }
    return res.json();
  },

  async startTargetedFaceScan(params: {
    person_ids?: number[];
    preview_token?: string;
    name?: string;
    batch_limit?: number;
    threshold?: number;
  }): Promise<any> {
    const res = await fetch(`${API_BASE}/api/faces/scan-target`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(params)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Failed to start face scan');
    }
    return res.json();
  },

  async triggerFaceScan(
    forceRescan = false,
    batchLimit?: number,
    mode: 'discover' | 'target' = 'discover',
    personIds?: number[]
  ): Promise<any> {
    const res = await fetch(`${API_BASE}/api/faces/scan`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        force_rescan: forceRescan,
        batch_limit: batchLimit,
        mode,
        person_ids: personIds
      })
    });
    if (!res.ok) throw new Error('Failed to trigger face scan');
    return res.json();
  },

  async stopFaceScan(): Promise<any> {
    const res = await fetch(`${API_BASE}/api/faces/scan/stop`, {
      method: 'POST',
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to stop face scan');
    return res.json();
  },

  async clusterFaces(): Promise<any> {
    const res = await fetch(`${API_BASE}/api/faces/cluster`, {
      method: 'POST',
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to cluster faces');
    return res.json();
  },

  async getMediaFaces(mediaId: number): Promise<Face[]> {
    const res = await fetch(`${API_BASE}/api/media/${mediaId}/faces`, {
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to load media faces');
    return res.json();
  },

  async scanMediaFaces(mediaId: number): Promise<Face[]> {
    const res = await fetch(`${API_BASE}/api/faces/media/${mediaId}/scan`, {
      method: 'POST',
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to scan photo for faces');
    return res.json();
  },

  async ignoreFace(faceId: number): Promise<Face> {
    const res = await fetch(`${API_BASE}/api/faces/${faceId}/ignore`, {
      method: 'POST',
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to ignore face');
    return res.json();
  },

  async unignoreFace(faceId: number): Promise<Face> {
    const res = await fetch(`${API_BASE}/api/faces/${faceId}/unignore`, {
      method: 'POST',
      headers: getHeaders()
    });
    if (!res.ok) throw new Error('Failed to unignore face');
    return res.json();
  },

  async addFaceToLibrary(faceId: number, name?: string): Promise<Face> {
    const res = await fetch(`${API_BASE}/api/faces/${faceId}/add-to-library`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ name })
    });
    if (!res.ok) throw new Error('Failed to add face to library');
    return res.json();
  },

  async reassignFace(faceId: number, data: { person_id?: number; new_person_name?: string }): Promise<Face> {
    const res = await fetch(`${API_BASE}/api/faces/${faceId}/reassign`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Failed to reassign face');
    return res.json();
  }
};
