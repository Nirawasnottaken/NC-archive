import React, { useState } from 'react';
import { 
  Search, 
  X, 
  Upload, 
  RefreshCw, 
  Sun, 
  Moon, 
  User as UserIcon,
  Filter,
  SlidersHorizontal
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { ScanStatus } from '../types';

interface TopNavProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenUpload: () => void;
  onTriggerScan: () => void;
  scanStatus: ScanStatus | null;
  onOpenAuth: () => void;
  fileTypeFilter: string;
  onFileTypeChange: (ft: string) => void;
  sortOrder: string;
  onSortChange: (sort: string) => void;
  activeTabTitle: string;
}

export const TopNav: React.FC<TopNavProps> = ({
  searchQuery,
  onSearchChange,
  onOpenUpload,
  onTriggerScan,
  scanStatus,
  onOpenAuth,
  fileTypeFilter,
  onFileTypeChange,
  sortOrder,
  onSortChange,
  activeTabTitle
}) => {
  const { theme, toggleTheme } = useTheme();
  const { user } = useAuth();
  const [showFilters, setShowFilters] = useState(false);

  const isScanning = scanStatus?.is_scanning ?? false;

  return (
    <header className="h-16 px-4 md:px-8 border-b border-gray-200 dark:border-gray-800 bg-white/80 dark:bg-[#1f1f1f]/80 backdrop-blur-md sticky top-0 z-10 flex items-center justify-between gap-4">
      {/* Tab Title (Mobile or Left Indicator) */}
      <div className="flex items-center gap-3">
        <h1 className="text-lg md:text-xl font-bold text-gray-900 dark:text-white capitalize truncate">
          {activeTabTitle}
        </h1>
      </div>

      {/* Search Bar (Google Photos pill style) */}
      <div className="flex-1 max-w-xl mx-2 md:mx-4">
        <div className="relative flex items-center">
          <div className="absolute left-3.5 text-gray-400 pointer-events-none">
            <Search className="w-4 h-4" />
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search your photos, folders, cameras, or dates..."
            className="w-full pl-10 pr-9 py-2 rounded-full text-sm 
              bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-gray-100 
              border border-transparent focus:border-blue-500 focus:bg-white dark:focus:bg-[#292a2d]
              focus:ring-2 focus:ring-blue-500/20 outline-none transition-all duration-200 shadow-inner"
          />
          {searchQuery && (
            <button
              onClick={() => onSearchChange('')}
              className="absolute right-3 p-0.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Right Action Buttons */}
      <div className="flex items-center gap-2">
        {/* Filter Toggle */}
        <button
          onClick={() => setShowFilters(!showFilters)}
          className={`p-2 rounded-xl transition-colors ${
            showFilters || fileTypeFilter || sortOrder !== 'newest'
              ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400'
              : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
          }`}
          title="Filters & Sorting"
        >
          <SlidersHorizontal className="w-5 h-5" />
        </button>

        {/* Rescan Button */}
        <button
          onClick={onTriggerScan}
          disabled={isScanning}
          className={`p-2 rounded-xl text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors ${
            isScanning ? 'animate-spin text-blue-600 dark:text-blue-400' : ''
          }`}
          title={isScanning ? `Scanning files... (${scanStatus?.scanned_count || 0})` : 'Scan Media Library'}
        >
          <RefreshCw className="w-5 h-5" />
        </button>

        {/* Upload Button */}
        <button
          onClick={onOpenUpload}
          className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-sm hover:shadow transition-all"
        >
          <Upload className="w-4 h-4" />
          <span className="hidden sm:inline">Upload</span>
        </button>

        {/* Dark / Light Toggle */}
        <button
          onClick={toggleTheme}
          className="p-2 rounded-xl text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`}
        >
          {theme === 'dark' ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5" />}
        </button>

        {/* User Profile Avatar */}
        <button
          onClick={onOpenAuth}
          className="w-9 h-9 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 text-white font-semibold text-sm flex items-center justify-center ring-2 ring-transparent hover:ring-blue-400 transition-all shadow-sm"
          title={user ? `Signed in as ${user.username}` : 'Sign In / Account'}
        >
          {user ? user.username.charAt(0).toUpperCase() : <UserIcon className="w-4 h-4" />}
        </button>
      </div>

      {/* Secondary Filter Bar Dropdown */}
      {showFilters && (
        <div className="absolute top-16 left-0 right-0 bg-white dark:bg-[#252629] border-b border-gray-200 dark:border-gray-800 px-6 py-2.5 flex flex-wrap items-center justify-between gap-4 shadow-md z-10 animate-in slide-in-from-top-2">
          {/* File type filters */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Type:</span>
            {[
              { id: '', label: 'All Media' },
              { id: 'image', label: 'Photos Only' },
              { id: 'video', label: 'Videos Only' },
            ].map(f => (
              <button
                key={f.id}
                onClick={() => onFileTypeChange(f.id)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                  fileTypeFilter === f.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Sort order */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Sort:</span>
            {[
              { id: 'newest', label: 'Newest First' },
              { id: 'oldest', label: 'Oldest First' },
              { id: 'largest', label: 'Largest Size' },
              { id: 'name', label: 'Filename' },
              { id: 'recently_added', label: 'Recently Added' },
            ].map(s => (
              <button
                key={s.id}
                onClick={() => onSortChange(s.id)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                  sortOrder === s.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </header>
  );
};
