export interface MediaItem {
  id: number;
  filename: string;
  relative_path: string;
  folder_path: string;
  file_type: 'image' | 'video';
  mime_type: string;
  file_size: number;
  file_hash?: string;
  width?: number;
  height?: number;
  duration?: number;
  fps?: number;
  date_taken?: string;
  date_modified: string;
  camera_make?: string;
  camera_model?: string;
  lens_model?: string;
  iso?: number;
  exposure_time?: string;
  focal_length?: number;
  is_favorite: boolean;
  is_deleted: boolean;
  thumbnail_url: string;
  original_url: string;
}

export interface MediaListResponse {
  items: MediaItem[];
  total: number;
  page: number;
  limit: number;
  has_more: boolean;
}

export interface FolderItem {
  name: string;
  path: string;
  media_count: number;
  is_root: boolean;
  cover_media_id?: number;
  cover_thumbnail_url?: string;
  date_range?: string;
  is_album?: boolean;
  album_id?: number;
}

export interface Album {
  id: number;
  title: string;
  description?: string;
  cover_media_id?: number;
  cover_thumbnail_url?: string;
  items_count: number;
  created_at: string;
  updated_at: string;
}

export interface StorageStats {
  total_disk_bytes: number;
  free_disk_bytes: number;
  used_disk_bytes: number;
  disk_percent: number;
  media_bytes: number;
  photos_bytes: number;
  videos_bytes: number;
  photos_count: number;
  videos_count: number;
  total_count: number;
  folders_count: number;
  largest_files: MediaItem[];
}

export interface ScanStatus {
  is_scanning: boolean;
  current_file?: string;
  scanned_count: number;
  new_count: number;
  updated_count: number;
  missing_count: number;
  last_scan_time?: string;
}

export interface BackupLog {
  id: number;
  session_id: string;
  device_name?: string;
  files_count: number;
  total_bytes: number;
  duplicates_skipped: number;
  status: string;
  target_folder: string;
  created_at: string;
}

export interface User {
  id: number;
  username: string;
  is_admin: boolean;
  created_at: string;
}

export interface Person {
  id: number;
  name?: string;
  display_name: string;
  cover_face_id?: number;
  cover_thumbnail_url?: string;
  media_count: number;
  face_count: number;
  is_hidden: boolean;
  in_library: boolean;
  is_ignored: boolean;
  created_at: string;
  updated_at: string;
}

export interface Face {
  id: number;
  media_id: number;
  person_id?: number;
  person_name?: string;
  person_in_library?: boolean;
  box_x: number;
  box_y: number;
  box_w: number;
  box_h: number;
  score: number;
  is_ignored?: boolean;
  thumbnail_url: string;
}

export interface PreviewFace {
  token: string;
  box_x: number;
  box_y: number;
  box_w: number;
  box_h: number;
  score: number;
  thumbnail_data_url: string;
  matched_person_id?: number;
  matched_person_name?: string;
  matched_in_library: boolean;
}

export interface FaceScanStatus {
  is_scanning: boolean;
  stop_requested: boolean;
  scan_mode?: 'target' | 'discover' | string;
  target_names?: string[];
  matches_found?: number;
  scanned_images: number;
  total_images: number;
  progress_percent: number;
  faces_found: number;
  people_count: number;
  candidate_count?: number;
  ignored_count?: number;
  current_file?: string;
  error?: string;
  last_scan_time?: string;
}

export type ViewTab = 
  | 'photos' 
  | 'people'
  | 'albums' 
  | 'videos' 
  | 'folders' 
  | 'favorites' 
  | 'recent' 
  | 'trash' 
  | 'backup' 
  | 'storage' 
  | 'settings';
