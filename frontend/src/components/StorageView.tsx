import React from 'react';
import { 
  HardDrive, 
  Image as ImageIcon, 
  Film, 
  Folder, 
  Files, 
  BarChart3, 
  FileText,
  ExternalLink
} from 'lucide-react';
import { StorageStats, MediaItem } from '../types';
import { formatBytes } from './PhotoViewerModal';
import { formatDuration } from './MediaCard';

interface StorageViewProps {
  stats: StorageStats | null;
  onItemClick: (item: MediaItem) => void;
}

export const StorageView: React.FC<StorageViewProps> = ({ stats, onItemClick }) => {
  if (!stats) {
    return (
      <div className="flex justify-center items-center py-24">
        <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const photosPct = stats.media_bytes > 0 ? (stats.photos_bytes / stats.media_bytes) * 100 : 0;
  const videosPct = stats.media_bytes > 0 ? (stats.videos_bytes / stats.media_bytes) * 100 : 0;

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 pb-32">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          Server Storage Management
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Analyze disk usage, media breakdown, and discover large files across your server.
        </p>
      </div>

      {/* Main Disk Space Gauge Card */}
      <div className="bg-white dark:bg-[#252629] rounded-3xl p-6 md:p-8 border border-gray-200 dark:border-gray-800 shadow-sm mb-8">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <HardDrive className="w-5 h-5 text-blue-500" />
              <span>Server Disk Partition Usage</span>
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Partition containing your Media Library
            </p>
          </div>

          <div className="text-left sm:text-right">
            <span className="text-2xl font-extrabold text-blue-600 dark:text-blue-400">
              {formatBytes(stats.used_disk_bytes)}
            </span>
            <span className="text-sm text-gray-400 ml-1">
              / {formatBytes(stats.total_disk_bytes)} ({stats.disk_percent}%)
            </span>
          </div>
        </div>

        {/* Disk bar */}
        <div className="w-full h-3.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden p-0.5 mb-3 flex">
          <div
            className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 rounded-full transition-all duration-700"
            style={{ width: `${Math.min(100, Math.max(0, stats.disk_percent))}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
          <span>Used: {formatBytes(stats.used_disk_bytes)}</span>
          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
            Free Space: {formatBytes(stats.free_disk_bytes)}
          </span>
        </div>
      </div>

      {/* Media Type Breakdown */}
      <div className="bg-white dark:bg-[#252629] rounded-3xl p-6 md:p-8 border border-gray-200 dark:border-gray-800 shadow-sm mb-8">
        <h2 className="text-base font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-purple-500" />
          <span>Nirva Media Library Distribution</span>
        </h2>

        {/* Stacked bar */}
        <div className="w-full h-4 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden flex mb-4">
          <div
            className="h-full bg-blue-500 transition-all duration-500"
            style={{ width: `${photosPct}%` }}
            title={`Photos: ${Math.round(photosPct)}%`}
          />
          <div
            className="h-full bg-amber-500 transition-all duration-500"
            style={{ width: `${videosPct}%` }}
            title={`Videos: ${Math.round(videosPct)}%`}
          />
        </div>

        {/* Stat badges */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl bg-blue-50/60 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800/40">
            <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 mb-1">
              <ImageIcon className="w-4 h-4" />
              <span className="text-xs font-semibold uppercase">Photos</span>
            </div>
            <p className="text-lg font-bold text-gray-900 dark:text-white">
              {stats.photos_count.toLocaleString()}
            </p>
            <p className="text-xs text-gray-500">{formatBytes(stats.photos_bytes)}</p>
          </div>

          <div className="p-4 rounded-2xl bg-amber-50/60 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-800/40">
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 mb-1">
              <Film className="w-4 h-4" />
              <span className="text-xs font-semibold uppercase">Videos</span>
            </div>
            <p className="text-lg font-bold text-gray-900 dark:text-white">
              {stats.videos_count.toLocaleString()}
            </p>
            <p className="text-xs text-gray-500">{formatBytes(stats.videos_bytes)}</p>
          </div>

          <div className="p-4 rounded-2xl bg-purple-50/60 dark:bg-purple-900/20 border border-purple-100 dark:border-purple-800/40">
            <div className="flex items-center gap-2 text-purple-600 dark:text-purple-400 mb-1">
              <Folder className="w-4 h-4" />
              <span className="text-xs font-semibold uppercase">Folders</span>
            </div>
            <p className="text-lg font-bold text-gray-900 dark:text-white">
              {stats.folders_count.toLocaleString()}
            </p>
            <p className="text-xs text-gray-500">Unique Directories</p>
          </div>

          <div className="p-4 rounded-2xl bg-emerald-50/60 dark:bg-emerald-900/20 border border-emerald-100 dark:border-emerald-800/40">
            <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 mb-1">
              <Files className="w-4 h-4" />
              <span className="text-xs font-semibold uppercase">Total Media</span>
            </div>
            <p className="text-lg font-bold text-gray-900 dark:text-white">
              {stats.total_count.toLocaleString()}
            </p>
            <p className="text-xs text-gray-500">{formatBytes(stats.media_bytes)}</p>
          </div>
        </div>
      </div>

      {/* Top Largest Files */}
      <div className="bg-white dark:bg-[#252629] rounded-3xl p-6 border border-gray-200 dark:border-gray-800 shadow-sm">
        <h2 className="text-base font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
          <FileText className="w-5 h-5 text-gray-500" />
          <span>Top Largest Files</span>
        </h2>

        <div className="divide-y divide-gray-100 dark:divide-gray-800">
          {stats.largest_files.map((file) => (
            <div
              key={file.id}
              onClick={() => onItemClick(file)}
              className="py-3 px-2 flex items-center justify-between hover:bg-gray-50 dark:hover:bg-gray-800/40 rounded-xl cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3 truncate">
                <div className="w-10 h-10 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 flex-shrink-0">
                  <img
                    src={file.thumbnail_url}
                    alt={file.filename}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="truncate">
                  <p className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">
                    {file.filename}
                  </p>
                  <p className="text-[11px] text-gray-400 truncate">
                    {file.folder_path} • {file.width && file.height ? `${file.width}×${file.height}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 flex-shrink-0">
                <span className="text-xs font-bold text-gray-800 dark:text-gray-200">
                  {formatBytes(file.file_size)}
                </span>
                <ExternalLink className="w-4 h-4 text-gray-400" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
