import React from 'react';
import { 
  Image, 
  Film, 
  Folder, 
  Heart, 
  Clock, 
  Trash2, 
  CloudUpload, 
  HardDrive, 
  Settings, 
  BookImage,
  Users,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { ViewTab } from '../types';

interface SidebarProps {
  currentTab: ViewTab;
  onSelectTab: (tab: ViewTab) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  storageUsedPercent?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  isCollapsed,
  onToggleCollapse,
  storageUsedPercent = 0
}) => {
  const navItems: { id: ViewTab; label: string; icon: React.ReactNode; badge?: string }[] = [
    { id: 'photos', label: 'Photos', icon: <Image className="w-5 h-5" /> },
    { id: 'people', label: 'People', icon: <Users className="w-5 h-5" /> },
    { id: 'albums', label: 'Albums', icon: <BookImage className="w-5 h-5" /> },
    { id: 'folders', label: 'Folder Wise', icon: <Folder className="w-5 h-5" /> },
    { id: 'videos', label: 'Videos', icon: <Film className="w-5 h-5" /> },
    { id: 'favorites', label: 'Favorites', icon: <Heart className="w-5 h-5" /> },
    { id: 'recent', label: 'Recently Added', icon: <Clock className="w-5 h-5" /> },
    { id: 'backup', label: 'Backup', icon: <CloudUpload className="w-5 h-5" />, badge: 'Sync' },
    { id: 'trash', label: 'Trash', icon: <Trash2 className="w-5 h-5" /> },
    { id: 'storage', label: 'Storage', icon: <HardDrive className="w-5 h-5" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-5 h-5" /> },
  ];

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex flex-col border-r transition-all duration-300 z-20 select-none
          ${isCollapsed ? 'w-20' : 'w-64'} 
          bg-white dark:bg-[#1f1f1f] border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-200`}
      >
        {/* Logo / Header */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-gray-100 dark:border-gray-800">
          {!isCollapsed && (
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-500 via-indigo-500 to-rose-400 flex items-center justify-center shadow-md shadow-blue-500/20">
                <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 2v20m10-10H2m17.07-7.07l-14.14 14.14M4.93 4.93l14.14 14.14" />
                </svg>
              </div>
              <span className="font-semibold text-lg tracking-tight bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 dark:from-blue-400 dark:to-indigo-300 bg-clip-text text-transparent">
                Nirva Photos
              </span>
            </div>
          )}

          {isCollapsed && (
            <div className="mx-auto w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-500 via-indigo-500 to-rose-400 flex items-center justify-center shadow-md">
              <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 2v20m10-10H2" />
              </svg>
            </div>
          )}

          <button
            onClick={onToggleCollapse}
            className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
          >
            {isCollapsed ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
          </button>
        </div>

        {/* Navigation list */}
        <nav className="flex-1 py-4 px-2 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                title={isCollapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors relative
                  ${active 
                    ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 font-semibold' 
                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800/60 hover:text-gray-900 dark:hover:text-gray-200'
                  }
                  ${isCollapsed ? 'justify-center' : 'justify-start'}
                `}
              >
                <span className={active ? 'text-blue-600 dark:text-blue-400' : ''}>
                  {item.icon}
                </span>

                {!isCollapsed && (
                  <span className="flex-1 text-left truncate">{item.label}</span>
                )}

                {!isCollapsed && item.badge && (
                  <span className="px-1.5 py-0.5 text-xs font-semibold rounded-md bg-blue-100 dark:bg-blue-800 text-blue-700 dark:text-blue-200">
                    {item.badge}
                  </span>
                )}

                {/* Subtle indicator bar for active item */}
                {active && !isCollapsed && (
                  <span className="absolute left-0 top-2 bottom-2 w-1 bg-blue-600 dark:bg-blue-400 rounded-r" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer: Storage mini bar */}
        {!isCollapsed && (
          <div className="p-4 m-3 rounded-2xl bg-gray-50 dark:bg-gray-800/50 border border-gray-100 dark:border-gray-800">
            <div className="flex items-center justify-between text-xs font-medium text-gray-500 dark:text-gray-400 mb-1.5">
              <span>Disk Usage</span>
              <span>{Math.round(storageUsedPercent)}%</span>
            </div>
            <div className="w-full h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
              <div 
                className="h-full bg-blue-600 dark:bg-blue-500 rounded-full transition-all duration-500" 
                style={{ width: `${Math.min(100, Math.max(0, storageUsedPercent))}%` }} 
              />
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Bottom Navigation Bar */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 h-16 bg-white dark:bg-[#1f1f1f] border-t border-gray-200 dark:border-gray-800 flex items-center justify-around z-30 px-2 shadow-lg">
        {[
          { id: 'photos' as ViewTab, label: 'Photos', icon: <Image className="w-5 h-5" /> },
          { id: 'people' as ViewTab, label: 'People', icon: <Users className="w-5 h-5" /> },
          { id: 'albums' as ViewTab, label: 'Albums', icon: <BookImage className="w-5 h-5" /> },
          { id: 'folders' as ViewTab, label: 'Folders', icon: <Folder className="w-5 h-5" /> },
          { id: 'backup' as ViewTab, label: 'Backup', icon: <CloudUpload className="w-5 h-5" /> },
        ].map((item) => {
          const active = currentTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center w-14 py-1 rounded-lg transition-colors ${
                active 
                  ? 'text-blue-600 dark:text-blue-400 font-semibold' 
                  : 'text-gray-500 dark:text-gray-400'
              }`}
            >
              {item.icon}
              <span className="text-[10px] mt-1">{item.label}</span>
            </button>
          );
        })}
      </div>
    </>
  );
};
