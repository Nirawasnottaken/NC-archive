import React, { useState, useEffect } from 'react';
import { 
  Settings, 
  Folder, 
  RefreshCw, 
  CheckCircle2, 
  Clock, 
  Sliders, 
  Layers, 
  Cpu, 
  Save
} from 'lucide-react';
import { api } from '../services/api';
import { ScanStatus } from '../types';

interface SettingsViewProps {
  scanStatus: ScanStatus | null;
  onTriggerScan: (rehash?: boolean) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ scanStatus, onTriggerScan }) => {
  const [mediaRoot, setMediaRoot] = useState('');
  const [thumbDir, setThumbDir] = useState('');
  const [autoScanMinutes, setAutoScanMinutes] = useState(30);
  const [thumbnailSize, setThumbnailSize] = useState(480);
  const [ffmpegInfo, setFfmpegInfo] = useState<{ available: boolean; path: string }>({ available: false, path: '' });
  const [version, setVersion] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    api.getSettings().then((data) => {
      setMediaRoot(data.media_root || '');
      setThumbDir(data.thumbnail_cache_dir || '');
      setAutoScanMinutes(data.auto_scan_minutes || 30);
      setThumbnailSize(data.thumbnail_size || 480);
      setFfmpegInfo({
        available: data.ffmpeg_available,
        path: data.ffmpeg_path || 'ffmpeg'
      });
      setVersion(data.version || '1.0.0');
    }).catch(console.error);
  }, []);

  const handleSave = async () => {
    setIsSaving(true);
    setSaveSuccess(false);
    try {
      await api.updateSettings({
        media_root: mediaRoot,
        auto_scan_minutes: Number(autoScanMinutes),
        thumbnail_size: Number(thumbnailSize)
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      alert(err.message || 'Failed to save settings');
    } finally {
      setIsSaving(false);
    }
  };

  const isScanning = scanStatus?.is_scanning ?? false;

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 pb-32">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
          <Settings className="w-6 h-6 text-blue-500" />
          <span>Application Settings</span>
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Configure server media library paths, scanning intervals, and thumbnail generation.
        </p>
      </div>

      <div className="space-y-6">
        {/* Media Root Directory Section */}
        <div className="bg-white dark:bg-[#252629] rounded-3xl p-6 md:p-8 border border-gray-200 dark:border-gray-800 shadow-sm">
          <h2 className="text-base font-bold text-gray-900 dark:text-white mb-2 flex items-center gap-2">
            <Folder className="w-5 h-5 text-blue-500" />
            <span>Server Media Directory</span>
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
            The root folder scanned recursively for all photos and videos. Changing this triggers an automatic rescan.
          </p>

          <div className="flex flex-col sm:flex-row items-center gap-3">
            <input
              type="text"
              value={mediaRoot}
              onChange={(e) => setMediaRoot(e.target.value)}
              placeholder="D:/Media"
              className="w-full sm:flex-1 px-4 py-2.5 rounded-xl text-sm font-mono bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Thumbnail & Media Scanning Options */}
        <div className="bg-white dark:bg-[#252629] rounded-3xl p-6 md:p-8 border border-gray-200 dark:border-gray-800 shadow-sm">
          <h2 className="text-base font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
            <Sliders className="w-5 h-5 text-indigo-500" />
            <span>Performance & Processing</span>
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                Auto-Scan Interval (Minutes)
              </label>
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                <Clock className="w-4 h-4 text-gray-400" />
                <input
                  type="number"
                  min={5}
                  max={1440}
                  value={autoScanMinutes}
                  onChange={(e) => setAutoScanMinutes(parseInt(e.target.value) || 30)}
                  className="bg-transparent text-sm font-medium text-gray-900 dark:text-white outline-none w-full"
                />
              </div>
              <p className="text-[11px] text-gray-400 mt-1">Default: 30 minutes</p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                Thumbnail Cache Max Resolution
              </label>
              <select
                value={thumbnailSize}
                onChange={(e) => setThumbnailSize(parseInt(e.target.value))}
                className="w-full px-3 py-2 rounded-xl text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value={320}>320px (Fastest / Mobile-friendly)</option>
                <option value={480}>480px (Standard / Recommended)</option>
                <option value={640}>640px (High Quality Retina)</option>
              </select>
              <p className="text-[11px] text-gray-400 mt-1">Saved to: {thumbDir}</p>
            </div>
          </div>
        </div>

        {/* Manual Library Scan Station */}
        <div className="bg-white dark:bg-[#252629] rounded-3xl p-6 md:p-8 border border-gray-200 dark:border-gray-800 shadow-sm">
          <h2 className="text-base font-bold text-gray-900 dark:text-white mb-2 flex items-center gap-2">
            <RefreshCw className="w-5 h-5 text-emerald-500" />
            <span>Manual Media Scan</span>
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-6">
            Force an immediate scan of all folders. Detects newly added photos/videos, removes deleted ones, and computes SHA-256 hashes.
          </p>

          {/* Live Scanner Status Box */}
          <div className="p-4 rounded-2xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800 mb-6">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-semibold text-gray-700 dark:text-gray-300">
                Scanner State: {isScanning ? 'Scanning in progress...' : 'Idle'}
              </span>
              <span className="text-gray-400">
                Last scan: {scanStatus?.last_scan_time ? new Date(scanStatus.last_scan_time).toLocaleTimeString() : 'Never'}
              </span>
            </div>

            {isScanning && (
              <div className="flex items-center gap-2 text-xs text-blue-600 dark:text-blue-400 font-mono truncate mb-2">
                <RefreshCw className="w-3.5 h-3.5 animate-spin flex-shrink-0" />
                <span className="truncate">Processing: {scanStatus?.current_file || 'Discovering files...'}</span>
              </div>
            )}

            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              <div className="p-2 rounded-xl bg-white dark:bg-gray-800 shadow-sm">
                <p className="text-gray-400 text-[10px]">Scanned</p>
                <p className="font-bold text-gray-900 dark:text-white">{scanStatus?.scanned_count || 0}</p>
              </div>
              <div className="p-2 rounded-xl bg-white dark:bg-gray-800 shadow-sm">
                <p className="text-emerald-500 text-[10px]">New Added</p>
                <p className="font-bold text-emerald-600">{scanStatus?.new_count || 0}</p>
              </div>
              <div className="p-2 rounded-xl bg-white dark:bg-gray-800 shadow-sm">
                <p className="text-blue-500 text-[10px]">Updated</p>
                <p className="font-bold text-blue-600">{scanStatus?.updated_count || 0}</p>
              </div>
              <div className="p-2 rounded-xl bg-white dark:bg-gray-800 shadow-sm">
                <p className="text-rose-500 text-[10px]">Missing/Deleted</p>
                <p className="font-bold text-rose-600">{scanStatus?.missing_count || 0}</p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => onTriggerScan(false)}
              disabled={isScanning}
              className="px-5 py-2.5 rounded-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold shadow-sm transition-all flex items-center gap-2"
            >
              <RefreshCw className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} />
              <span>{isScanning ? 'Scanning...' : 'Scan Library Now'}</span>
            </button>
            <button
              onClick={() => onTriggerScan(true)}
              disabled={isScanning}
              className="px-5 py-2.5 rounded-full border border-gray-300 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 text-xs font-semibold transition-all"
            >
              Force Re-Hash All Media
            </button>
          </div>
        </div>

        {/* System & Hardware Info */}
        <div className="bg-white dark:bg-[#252629] rounded-3xl p-6 border border-gray-200 dark:border-gray-800 shadow-sm">
          <h2 className="text-base font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
            <Cpu className="w-5 h-5 text-gray-500" />
            <span>Server Environment</span>
          </h2>
          <div className="space-y-2 text-xs text-gray-600 dark:text-gray-300 font-mono">
            <div className="flex justify-between py-1 border-b border-gray-100 dark:border-gray-800">
              <span className="text-gray-400 font-sans">Nirva Photos Version:</span>
              <span className="font-semibold">{version}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-gray-100 dark:border-gray-800">
              <span className="text-gray-400 font-sans">FFmpeg Integration:</span>
              <span className={ffmpegInfo.available ? 'text-emerald-500 font-semibold' : 'text-amber-500'}>
                {ffmpegInfo.available ? 'Active (Ready for 4K video previews)' : 'Missing'}
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-gray-400 font-sans">Database Driver:</span>
              <span>SQLite 3 (WAL mode enabled)</span>
            </div>
          </div>
        </div>

        {/* Save Changes Floating Bar */}
        <div className="flex items-center justify-between pt-4">
          {saveSuccess && (
            <div className="flex items-center gap-2 text-xs text-emerald-600 font-semibold animate-in fade-in">
              <CheckCircle2 className="w-4 h-4" />
              <span>Settings saved successfully!</span>
            </div>
          )}
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="ml-auto px-6 py-2.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-md transition-all flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
