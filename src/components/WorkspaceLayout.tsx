import { useState, type ReactNode } from 'react';
import {
  BarChart3,
  FileText,
  History,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Mic,
  ShieldCheck,
  User as UserIcon,
  Video,
  X,
} from 'lucide-react';
import type { PublicAppSettings, User } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

export type WorkspaceTab =
  | 'dashboard'
  | 'resume'
  | 'interview'
  | 'face_coach'
  | 'coach'
  | 'history'
  | 'profile'
  | 'admin';

interface WorkspaceLayoutProps {
  user: User;
  publicSettings?: PublicAppSettings | null;
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onStartNewInterview: () => void;
  onLogout: () => void;
  children: ReactNode;
}

const BASE_NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; icon: typeof BarChart3 }> = [
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'resume', label: 'Resume Studio', icon: FileText },
  { id: 'interview', label: 'Mock Interview', icon: Mic },
  { id: 'face_coach', label: 'Face Communication', icon: Video },
  { id: 'coach', label: 'AI Coach Chat', icon: MessageSquare },
  { id: 'history', label: 'Interview History', icon: History },
  { id: 'profile', label: 'Profile', icon: UserIcon },
];

const TAB_TITLES: Record<WorkspaceTab, string> = {
  dashboard: 'Performance Dashboard',
  resume: 'Resume Upload & AI Analysis',
  interview: 'AI Mock Interview Room',
  face_coach: 'Face-to-Face Communication Studio',
  coach: 'AI Career & Interview Coach',
  history: 'Interview History & Comparison',
  profile: 'Candidate Profile',
  admin: 'Platform Admin Console',
};

export function WorkspaceLayout({
  user,
  publicSettings,
  activeTab,
  onSelectTab,
  onStartNewInterview,
  onLogout,
  children,
}: WorkspaceLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const navItems =
    user.role === 'admin'
      ? [...BASE_NAV_ITEMS, { id: 'admin' as WorkspaceTab, label: 'Admin Console', icon: ShieldCheck }]
      : BASE_NAV_ITEMS;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64">
      <div className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-200">
        <img
          src="/src/assets/images/intervueprep_logo_mark_1795446039038.jpg"
          alt="IntervuePrep logo"
          referrerPolicy="no-referrer"
          className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
        />
        <span className="font-display text-lg font-bold tracking-tight text-slate-950 whitespace-nowrap">
          IntervuePrep
        </span>
      </div>

      <nav className="flex-1 p-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-blue-50 text-blue-800 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-3">
        <div className="flex items-center gap-3 px-2">
          <div className="w-9 h-9 rounded-lg overflow-hidden bg-slate-200 shrink-0 border border-slate-200">
            {!avatarFailed ? (
              <img
                src="/src/assets/images/avatar_candidate_default_1795100849906.jpg"
                alt={user.name}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-xs font-bold text-slate-600">
                {user.name.slice(0, 2).toUpperCase()}
              </div>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 truncate">{user.name}</p>
            <p className="text-xs text-slate-500 truncate">
              {user.role === 'admin' ? 'Administrator' : user.targetRole}
            </p>
          </div>
        </div>

        {user.role !== 'admin' && publicSettings?.adminSetupAvailable && (
          <button
            type="button"
            onClick={() => {
              onSelectTab('profile');
              setMobileOpen(false);
            }}
            className="w-full flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Claim Admin Setup</span>
          </button>
        )}

        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex print:bg-white">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen print:hidden">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex print:hidden">
          <div
            className="fixed inset-0 bg-slate-950/30"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
            className="relative z-10 m-3 h-9 w-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-6 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">Workspace</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {TAB_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton compact />
            {activeTab !== 'coach' && (
              <button
                type="button"
                onClick={() => onSelectTab('coach')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:border-slate-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5 text-blue-700" />
                AI Coach
              </button>
            )}
            <button
              type="button"
              onClick={onStartNewInterview}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              New Mock Interview
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-6xl w-full mx-auto print:p-0 print:max-w-none space-y-6">
          {publicSettings?.systemAnnouncement && (
            <div className="flex items-start gap-2.5 px-4 py-3 rounded-lg bg-blue-50 border border-blue-200 text-xs font-medium text-blue-900 print:hidden">
              <Megaphone className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              <span>{publicSettings.systemAnnouncement}</span>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
