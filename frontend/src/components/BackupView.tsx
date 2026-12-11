import React, { useState, useEffect, useRef } from 'react';
import { 
  CloudUpload, 
  Smartphone, 
  Laptop, 
  CheckCircle2, 
  AlertCircle, 
  History, 
  HardDrive, 
  RefreshCw, 
  ShieldCheck, 
  Layers,
  Sparkles
} from 'lucide-react';
import { api } from '../services/api';
import { BackupLog } from '../types';
import { formatBytes } from './PhotoViewerModal';

async function computeSHA256(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

export const BackupView: React.FC = () => {
  const [deviceName, setDeviceName] = useState('My Device');
  const [targetFolder, setTargetFolder] = useState('Backup');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressPercent, setProgressPercent] = useState(0);
  const [stage, setStage] = useState<'idle' | 'hashing' | 'uploading' | 'complete'>('idle');
  const [stats, setStats] = useState<any>(null);
  const [history, setHistory] = useState<BackupLog[]>([]);
  const [resultSummary, setResultSummary] = useState<any>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Auto detect device name from user-agent
  useEffect(() => {
    const ua = navigator.userAgent;
    if (/iPhone/i.test(ua)) setDeviceName('iPhone');
    else if (/iPad/i.test(ua)) setDeviceName('iPad');
    else if (/Android/i.test(ua)) setDeviceName('Android Device');
    else if (/Macintosh/i.test(ua)) setDeviceName('MacBook');
    else if (/Windows/i.test(ua)) setDeviceName('Windows PC');
  }, []);

  const loadData = async () => {
    try {
      const [s, h] = await Promise.all([
        api.getBackupStats(),
        api.getBackupHistory()
      ]);
      setStats(s);
      setHistory(h);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSelectFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setSelectedFiles(Array.from(e.target.files));
      setResultSummary(null);
      setStage('idle');
    }
  };

  const handleStartBackup = async () => {
    if (selectedFiles.length === 0) return;
    setIsProcessing(true);
    setStage('hashing');
    setProgressPercent(10);

    try {
      // 1. Calculate hashes on client
      const fileHashMap = new Map<string, File>();
      const hashes: string[] = [];

      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        const hash = await computeSHA256(file);
        fileHashMap.set(hash, file);
        hashes.push(hash);
      }

      // 2. Check duplicates with server
      setProgressPercent(30);
      const existingHashes = await api.checkDuplicates(hashes);
      const existingSet = new Set(existingHashes);

      // Filter out files that already exist
      const filesToUpload: File[] = [];
      let skippedCount = 0;

      for (const [hash, file] of fileHashMap.entries()) {
        if (existingSet.has(hash)) {
          skippedCount++;
        } else {
          filesToUpload.push(file);
        }
      }

      setStage('uploading');
      setProgressPercent(40);

      const sessionId = 'bak_' + Date.now();

      if (filesToUpload.length > 0) {
        await api.backupFiles(
          filesToUpload,
          deviceName,
          targetFolder,
          sessionId,
          (pct) => {
            setProgressPercent(40 + Math.round(pct * 0.55));
          }
        );
      }

      setProgressPercent(100);
      setStage('complete');
      setResultSummary({
        total: selectedFiles.length,
        uploaded: filesToUpload.length,
        skipped: skippedCount,
        folder: `${targetFolder}/${deviceName}`
      });

      setSelectedFiles([]);
      loadData();
    } catch (err: any) {
      alert(err.message || 'Backup failed');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 pb-32">
      {/* Hero Title */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-2">
          <div className="p-2.5 rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-500/20">
            <CloudUpload className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
              Device Cloud Backup
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Back up your camera roll, photos, and videos to this server with automatic SHA-256 duplicate skipping.
            </p>
          </div>
        </div>
      </div>

      {/* Top Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        <div className="p-5 rounded-2xl bg-white dark:bg-[#252629] border border-gray-200 dark:border-gray-800 shadow-sm flex items-center gap-4">
          <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400">
            <Layers className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Total Backed Up</p>
            <p className="text-xl font-bold text-gray-900 dark:text-white">
              {stats?.total_files_backed_up?.toLocaleString() || 0} files
            </p>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#252629] border border-gray-200 dark:border-gray-800 shadow-sm flex items-center gap-4">
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
            <HardDrive className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Backup Size</p>
            <p className="text-xl font-bold text-gray-900 dark:text-white">
              {formatBytes(stats?.total_bytes_backed_up || 0)}
            </p>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#252629] border border-gray-200 dark:border-gray-800 shadow-sm flex items-center gap-4">
          <div className="p-3 rounded-xl bg-purple-50 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400">
            <History className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Sessions</p>
            <p className="text-xl font-bold text-gray-900 dark:text-white">
              {stats?.total_sessions || 0} completed
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-12">
        {/* Backup Action Panel */}
        <div className="lg:col-span-2 bg-white dark:bg-[#252629] rounded-3xl p-6 md:p-8 border border-gray-200 dark:border-gray-800 shadow-sm">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-6 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-blue-500" />
            <span>Start New Backup</span>
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                Device Name / Identifier
              </label>
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                <Smartphone className="w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  placeholder="e.g. Pixel 8, iPhone 15"
                  className="bg-transparent text-sm font-medium text-gray-900 dark:text-white outline-none flex-1"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                Target Folder Name
              </label>
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                <HardDrive className="w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  value={targetFolder}
                  onChange={(e) => setTargetFolder(e.target.value)}
                  placeholder="Backup"
                  className="bg-transparent text-sm font-medium text-gray-900 dark:text-white outline-none flex-1"
                />
              </div>
            </div>
          </div>

          {/* Select files button / box */}
          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-gray-300 dark:border-gray-700 hover:border-blue-500 dark:hover:border-blue-400 rounded-2xl p-8 text-center cursor-pointer bg-gray-50/50 dark:bg-gray-800/30 transition-all hover:bg-blue-50/30 mb-6"
          >
            <CloudUpload className="w-12 h-12 text-blue-500 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-gray-800 dark:text-gray-200">
              {selectedFiles.length > 0 
                ? `${selectedFiles.length} files selected` 
                : 'Select photos & videos from your device'}
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Never deletes files from your source device. Skips duplicates with SHA-256 matching.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,video/*"
              onChange={handleSelectFiles}
              className="hidden"
            />
          </div>

          {/* Progress / Status display */}
          {isProcessing && (
            <div className="mb-6 p-4 rounded-2xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800">
              <div className="flex justify-between items-center text-xs font-semibold text-blue-700 dark:text-blue-300 mb-2">
                <span className="flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  {stage === 'hashing' && 'Calculating file SHA-256 signatures & checking server for duplicates...'}
                  {stage === 'uploading' && 'Uploading non-duplicate media to server...'}
                </span>
                <span>{progressPercent}%</span>
              </div>
              <div className="w-full h-2 bg-blue-200 dark:bg-blue-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 rounded-full transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}

          {/* Result summary banner */}
          {resultSummary && (
            <div className="mb-6 p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-sm">
              <div className="flex items-center gap-2 font-bold mb-1">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <span>Backup Finished Successfully!</span>
              </div>
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                Uploaded <b>{resultSummary.uploaded}</b> new items • Skipped <b>{resultSummary.skipped}</b> identical duplicates • Saved to <b>{resultSummary.folder}</b>
              </p>
            </div>
          )}

          {/* Action button */}
          <div className="flex justify-end">
            <button
              onClick={handleStartBackup}
              disabled={selectedFiles.length === 0 || isProcessing}
              className="px-6 py-3 rounded-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold text-sm shadow-md hover:shadow-lg transition-all flex items-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Back Up Now ({selectedFiles.length} files)</span>
            </button>
          </div>
        </div>

        {/* Info / PWA Card */}
        <div className="bg-gradient-to-br from-indigo-500/10 via-purple-500/10 to-blue-500/10 dark:from-indigo-950/40 dark:to-blue-950/40 rounded-3xl p-6 border border-indigo-100 dark:border-indigo-900/50 flex flex-col justify-between">
          <div>
            <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center mb-4 shadow-md">
              <Smartphone className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-gray-900 dark:text-white mb-2">
              Mobile & PWA Ready
            </h3>
            <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed mb-4">
              Access Nirva Photos from your iPhone, Android, or laptop browser over your local Wi-Fi. Add it to your home screen as a Web App to back up your camera roll whenever you're on your home network!
            </p>
            <ul className="text-xs text-gray-600 dark:text-gray-300 space-y-2">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>Zero data sent to third-party clouds</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>Client-side SHA-256 duplicate protection</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>Original photos preserved unmodified</span>
              </li>
            </ul>
          </div>

          <div className="mt-6 pt-4 border-t border-indigo-200/50 dark:border-indigo-800/50 text-xs text-gray-500 dark:text-gray-400">
            Local Server IP: <b>{window.location.hostname}:8000</b>
          </div>
        </div>
      </div>

      {/* Backup History Table */}
      <div className="bg-white dark:bg-[#252629] rounded-3xl p-6 border border-gray-200 dark:border-gray-800 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <History className="w-5 h-5 text-gray-500" />
            <span>Backup History</span>
          </h2>
          <button
            onClick={loadData}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
            title="Refresh history"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        {history.length === 0 ? (
          <p className="text-xs text-gray-500 dark:text-gray-400 py-6 text-center">
            No backup sessions logged yet. Select files above to perform your first backup!
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-gray-600 dark:text-gray-300">
              <thead className="border-b border-gray-200 dark:border-gray-700 text-gray-400 uppercase tracking-wider font-semibold">
                <tr>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Device</th>
                  <th className="py-2.5 px-3">Files Added</th>
                  <th className="py-2.5 px-3">Duplicates Skipped</th>
                  <th className="py-2.5 px-3">Total Size</th>
                  <th className="py-2.5 px-3">Target Folder</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {history.map((log) => (
                  <tr key={log.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors">
                    <td className="py-2.5 px-3 whitespace-nowrap font-medium text-gray-800 dark:text-gray-200">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3">{log.device_name || 'Device'}</td>
                    <td className="py-2.5 px-3 font-semibold text-blue-600 dark:text-blue-400">
                      {log.files_count}
                    </td>
                    <td className="py-2.5 px-3 text-amber-600 dark:text-amber-400">
                      {log.duplicates_skipped}
                    </td>
                    <td className="py-2.5 px-3">{formatBytes(log.total_bytes)}</td>
                    <td className="py-2.5 px-3 text-gray-500 truncate max-w-xs">{log.target_folder}</td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                        {log.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
