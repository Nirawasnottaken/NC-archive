import React, { useState, useRef } from 'react';
import { 
  X, 
  Upload, 
  FolderPlus, 
  FileCheck, 
  AlertCircle, 
  Trash2,
  Folder
} from 'lucide-react';
import { api } from '../services/api';
import { FolderItem } from '../types';
import { formatBytes } from './PhotoViewerModal';

interface UploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  folders: FolderItem[];
  onUploadComplete: () => void;
}

export const UploadModal: React.FC<UploadModalProps> = ({
  isOpen,
  onClose,
  folders,
  onUploadComplete,
}) => {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [destinationFolder, setDestinationFolder] = useState<string>('Uploads');
  const [newFolderName, setNewFolderName] = useState('');
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [isUploading, setIsUploading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const dropped = Array.from(e.dataTransfer.files);
      setSelectedFiles((prev) => [...prev, ...dropped]);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const selected = Array.from(e.target.files);
      setSelectedFiles((prev) => [...prev, ...selected]);
    }
  };

  const removeFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleCreateNewFolder = async () => {
    if (!newFolderName.trim()) return;
    try {
      const res = await api.createFolder(newFolderName.trim());
      setDestinationFolder(res.path);
      setNewFolderName('');
      setShowNewFolderInput(false);
    } catch (err: any) {
      alert(err.message || 'Failed to create folder');
    }
  };

  const handleStartUpload = async () => {
    if (selectedFiles.length === 0) return;
    setIsUploading(true);
    setUploadProgress(0);
    setStatusMessage(null);

    try {
      const res = await api.uploadFiles(selectedFiles, destinationFolder, (pct) => {
        setUploadProgress(pct);
      });

      setStatusMessage({
        type: 'success',
        text: `Successfully uploaded ${res.uploaded?.length || selectedFiles.length} files!`
      });
      setSelectedFiles([]);
      onUploadComplete();
      setTimeout(() => {
        onClose();
        setStatusMessage(null);
      }, 1500);
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err.message || 'An error occurred during upload.'
      });
    } finally {
      setIsUploading(false);
    }
  };

  const totalBytes = selectedFiles.reduce((acc, f) => acc + f.size, 0);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
      <div className="bg-white dark:bg-[#252629] rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-gray-200 dark:border-gray-800 flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-4 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400">
              <Upload className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">
              Upload Media
            </h2>
          </div>
          <button
            onClick={onClose}
            disabled={isUploading}
            className="p-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Destination folder selector */}
        <div className="py-4">
          <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1.5">
            Destination Server Folder
          </label>
          <div className="flex items-center gap-2">
            <select
              value={destinationFolder}
              onChange={(e) => setDestinationFolder(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500 outline-none"
            >
              <option value="Uploads">Uploads (Default)</option>
              {folders.map((f) => (
                <option key={f.path} value={f.path}>
                  {f.path} ({f.media_count} items)
                </option>
              ))}
            </select>
            <button
              onClick={() => setShowNewFolderInput(!showNewFolderInput)}
              type="button"
              className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-700 dark:text-gray-300 text-sm flex items-center gap-1.5"
            >
              <FolderPlus className="w-4 h-4 text-blue-500" />
              <span>New</span>
            </button>
          </div>

          {showNewFolderInput && (
            <div className="mt-2 flex items-center gap-2 animate-in slide-in-from-top-1">
              <input
                type="text"
                placeholder="New folder name..."
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                className="flex-1 px-3 py-1.5 text-sm rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100 outline-none focus:border-blue-500"
              />
              <button
                onClick={handleCreateNewFolder}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                Create
              </button>
            </div>
          )}
        </div>

        {/* Drag and drop zone */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleFileDrop}
          onClick={() => fileInputRef.current?.click()}
          className="border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-2xl p-6 flex flex-col items-center justify-center text-center cursor-pointer hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-900/10 transition-colors"
        >
          <Upload className="w-10 h-10 text-gray-400 mb-2 stroke-[1.5]" />
          <p className="text-sm font-medium text-gray-700 dark:text-gray-200">
            Click to browse or drag and drop photos & videos
          </p>
          <p className="text-xs text-gray-400 mt-1">
            Supports JPG, PNG, GIF, WEBP, MP4, MOV, MKV, AVI, etc.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,video/*"
            onChange={handleFileSelect}
            className="hidden"
          />
        </div>

        {/* Selected files queue */}
        {selectedFiles.length > 0 && (
          <div className="mt-4 flex-1 overflow-y-auto max-h-48 space-y-1.5 pr-1">
            <div className="flex items-center justify-between text-xs text-gray-500 font-medium mb-1">
              <span>{selectedFiles.length} files selected ({formatBytes(totalBytes)})</span>
              <button
                onClick={() => setSelectedFiles([])}
                className="text-rose-500 hover:underline"
              >
                Clear all
              </button>
            </div>
            {selectedFiles.map((file, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between p-2 rounded-xl bg-gray-50 dark:bg-gray-800/60 text-xs"
              >
                <div className="flex items-center gap-2 truncate">
                  <span className="truncate font-medium text-gray-800 dark:text-gray-200">
                    {file.name}
                  </span>
                  <span className="text-gray-400 whitespace-nowrap">
                    ({formatBytes(file.size)})
                  </span>
                </div>
                <button
                  onClick={() => removeFile(idx)}
                  className="p-1 text-gray-400 hover:text-rose-500"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Progress Bar */}
        {isUploading && (
          <div className="mt-4">
            <div className="flex justify-between text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1">
              <span>Uploading to server...</span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="w-full h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-600 rounded-full transition-all duration-300"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Status Toast */}
        {statusMessage && (
          <div className={`mt-4 p-3 rounded-xl flex items-center gap-2 text-xs font-medium ${
            statusMessage.type === 'success' 
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400' 
              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400'
          }`}>
            {statusMessage.type === 'success' ? <FileCheck className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            <span>{statusMessage.text}</span>
          </div>
        )}

        {/* Footer buttons */}
        <div className="mt-6 flex items-center justify-end gap-3 pt-3 border-t border-gray-100 dark:border-gray-800">
          <button
            onClick={onClose}
            disabled={isUploading}
            className="px-4 py-2 rounded-xl text-sm font-medium text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            Cancel
          </button>
          <button
            onClick={handleStartUpload}
            disabled={selectedFiles.length === 0 || isUploading}
            className="px-6 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition-all flex items-center gap-2"
          >
            {isUploading ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Uploading...</span>
              </>
            ) : (
              <span>Start Upload ({selectedFiles.length})</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
