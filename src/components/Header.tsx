import { useAppContext, ViewType } from '@/contexts/AppContext';
import { useLicense } from '@/contexts/LicenseContext';
import { useAiCredits } from '@/hooks/useAiCredits';
import { BookOpen, Image, Images, Presentation, LogOut, Headphones, Sparkles, Users, Menu, Settings, Activity, Orbit, GalleryHorizontalEnd, PenLine, SlidersHorizontal } from 'lucide-react';
import { SettingsSheet } from './SettingsSheet';
import { OfflineIndicator } from './offline/OfflineIndicator';
import { useOffline } from '@/contexts/OfflineContext';

import { AppManual } from './AppManual';
import { cn } from '@/lib/utils';
import { UndoRedoToolbar } from './UndoRedoToolbar';
import { DataTransferManager } from './DataTransferManager';
import { ActivityIndicator } from './ActivityIndicator';
import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useCompactLayout } from '@/hooks/use-mobile';
import { preloadViewModule } from '@/lib/viewPreload';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import { BrandLogo } from '@/components/BrandLogo';

const InKDLogo = () => <BrandLogo className="h-8" />;

interface HeaderProps {
  lastSyncedAt?: Date | null;
  isSyncing?: boolean;
}

type View = { id: ViewType; label: string; icon: React.ReactNode };
type Section = { name: string; icon: React.ReactNode; views: View[] };

function NavKey({ mark, active, icon, label, id, name, small, onPress }: { mark: string; active: boolean; icon: React.ReactNode; label: string; id: ViewType; name?: string; small?: boolean; onPress: () => void }) {
  return (
    <button type="button" data-section={name} data-view={name ? undefined : id} aria-current={active ? 'page' : undefined}
      onMouseEnter={() => preloadViewModule(id)} onFocus={() => preloadViewModule(id)} onClick={onPress}
      className={cn('tap-press relative flex shrink-0 items-center whitespace-nowrap squircle-sm font-medium transition-colors', small ? 'h-8 gap-1.5 px-2.5 text-[13px]' : 'h-9 gap-2 px-4 text-sm', active ? (small ? 'text-primary' : 'text-foreground') : 'text-muted-foreground hover:text-foreground')}>
      {active && <motion.span layoutId={`inkd-nav-${mark}`} transition={{ type: 'spring', stiffness: 420, damping: 34 }} aria-hidden className={cn('absolute inset-0 squircle-sm', small ? 'bg-primary/10' : 'border border-border/50 bg-card shadow-[var(--shadow-card)]')} />}
      <span className={cn('relative z-10 flex items-center', small ? 'gap-1.5' : 'gap-2')}>{icon}{label}</span>
    </button>
  );
}

export function Header({ lastSyncedAt, isSyncing = false }: HeaderProps) {
  const { currentView, setCurrentView } = useAppContext();
  const { license, clearLicense, canEdit, canManageMedia, canPresent, canPodcast, isUploaderOnly, isSuperAdmin } = useLicense();
  const { creditsLimit, remaining } = useAiCredits();
  // Single source of truth for connectivity (probe-based), shared with the
  // offline chip so the header can never show "Offline" and "Synced" at once.
  const { online: isOnline } = useOffline();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const isMobile = useCompactLayout();



  // Four sections. A section with two views gets a small switch beside the bar.
  const icon = 'h-4 w-4';
  const listener = canPodcast && !canEdit && !canManageMedia;
  const sections: Section[] = ([
    { name: 'Create', icon: <PenLine className={icon} />, views: [
      canEdit && !isUploaderOnly && { id: 'editor', label: 'Pages', icon: <BookOpen className={icon} /> },
      (canEdit || canPresent) && !isUploaderOnly && { id: 'space', label: '3D Space', icon: <Orbit className={icon} /> },
    ] },
    { name: 'Library', icon: <Images className={icon} />, views: [
      // Files is for people who look after media; everyone else gets the read-only gallery.
      canManageMedia && { id: 'library', label: 'Files', icon: <Image className={icon} /> },
      (canPresent || canManageMedia || canEdit) && !listener && { id: 'gallery', label: 'Gallery', icon: <GalleryHorizontalEnd className={icon} /> },
    ] },
    { name: 'Present', icon: <Presentation className={icon} />, views: [canPresent && !isUploaderOnly && { id: 'presenter', label: 'Present', icon: <Presentation className={icon} /> }] },
    { name: 'Listen', icon: <Headphones className={icon} />, views: [canPodcast && !isUploaderOnly && { id: 'podcast', label: 'Listen', icon: <Headphones className={icon} /> }] },
  ] as { name: string; icon: React.ReactNode; views: (View | false)[] }[])
    .map((x) => ({ ...x, views: x.views.filter(Boolean) as View[] })).filter((x) => x.views.length);
  // Behind the cog, for the administrator.
  const manage: Section = { name: 'Settings', icon: <Settings className={icon} />, views: isSuperAdmin ? [
    { id: 'users', label: 'Users', icon: <Users className={icon} /> },
    { id: 'admin', label: 'Admin', icon: <Activity className={icon} /> },
  ] : [] };
  const current = [...sections, manage].find((x) => x.views.some((v) => v.id === currentView));
  // Each section opens where it was left.
  const lastIn = useRef<Record<string, ViewType>>({});
  if (current) lastIn.current[current.name] = currentView;
  const open = (x: Section) => setCurrentView(x.views.find((v) => v.id === lastIn.current[x.name])?.id ?? x.views[0].id);

  const handleSignOut = () => {
    clearLicense();
  };

  if (isMobile) {
    return (
      <>
        <header className="glass-panel-elevated border-b border-border/50 sticky top-0 z-40">
          <div className="flex items-center justify-between px-3 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <button
                aria-label="Open navigation"
                onClick={() => setMobileMenuOpen(true)}
                className="p-2 rounded-lg hover:bg-muted transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <Menu className="h-5 w-5" />
              </button>
              <InKDLogo />
              <span className="text-sm font-medium truncate max-w-[120px]">{current?.name || 'Kartik Dholakia'}</span>
            </div>
            <div className="flex items-center gap-1.5">
              {canEdit && <UndoRedoToolbar />}
              <OfflineIndicator />
              <ActivityIndicator isOnline={isOnline} lastSynced={lastSyncedAt || null} isSyncing={isSyncing} />
            </div>
          </div>
        </header>

        <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
          <SheetContent side="left" className="w-[min(340px,90vw)] p-0 flex flex-col h-[100dvh]">
            <SheetHeader className="p-4 border-b border-border/50">
              <SheetTitle className="flex items-center gap-2">
                <InKDLogo />
                <span className="text-gradient text-lg font-semibold">Kartik Dholakia</span>
              </SheetTitle>
            </SheetHeader>

            <div className="flex-1 overflow-y-auto p-2">
              <nav className="space-y-1">
                {[...sections, manage].filter((x) => x.views.length).map((x) => (
                  <div key={x.name}>
                    {x.views.length > 1 && <p className="px-4 pb-1 pt-3 text-xs text-muted-foreground">{x.name}</p>}
                    {x.views.map((v) => (
                      <button key={v.id} data-view={v.id} onFocus={() => preloadViewModule(v.id)}
                        onClick={() => { setCurrentView(v.id); setMobileMenuOpen(false); }}
                        className={cn('flex min-h-[44px] w-full items-center gap-3 px-4 py-3 squircle-sm tap-press text-sm font-medium',
                          currentView === v.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
                        {v.icon}{v.label}
                      </button>
                    ))}
                  </div>
                ))}
              </nav>
            </div>

            <div className="border-t border-border/50 p-3 space-y-2">
              {creditsLimit != null && (
                <div className="flex items-center gap-1.5 px-3 py-2 squircle-sm bg-muted/50 border border-border/50">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  <span className="text-xs font-medium text-muted-foreground tabular-nums">
                    AI: {remaining}/{creditsLimit}
                  </span>
                </div>
              )}
              <div className="px-3 text-sm text-muted-foreground truncate">{license?.username}</div>
              <div className="flex items-center gap-1 px-3">
                <AppManual />
                {canEdit && !isUploaderOnly && <DataTransferManager />}
              </div>
              <button onClick={() => { setSettingsOpen(true); setMobileMenuOpen(false); }} className="w-full flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-muted min-h-[44px]">
                <Settings className="h-5 w-5" /> Settings
              </button>
              <button onClick={handleSignOut} className="w-full flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-muted min-h-[44px]">
                <LogOut className="h-5 w-5" /> Sign Out
              </button>
            </div>
          </SheetContent>
        </Sheet>
        <SettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} />
      </>
    );
  }

  return (
    <header className="glass-panel-elevated border-b border-border/50 sticky top-0 z-40">
      <div className="flex items-center justify-between gap-3 px-5 py-2 min-w-0">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2">
            <InKDLogo />
            <h1 className="text-lg font-semibold tracking-tight">
              <span className="text-gradient">Kartik Dholakia</span>
            </h1>
          </div>
        </div>

        <nav aria-label="Sections" className="ml-2 flex min-w-0 flex-1 items-center gap-3 overflow-x-auto soft-strip xl:ml-8">
          <div className="flex items-center gap-1 squircle border border-border/60 bg-muted/40 p-1">
            {sections.map((x) => (
              <NavKey key={x.name} mark="section" active={current === x} icon={x.icon} label={x.name} id={x.views[0].id} name={x.name} onPress={() => open(x)} />
            ))}
          </div>
          {current && current.views.length > 1 && (
            <div className="flex items-center gap-0.5">
              {current.views.map((v) => <NavKey key={v.id} mark="view" small active={currentView === v.id} icon={v.icon} label={v.label} id={v.id} onPress={() => setCurrentView(v.id)} />)}
            </div>
          )}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          {canEdit && <UndoRedoToolbar />}
          <OfflineIndicator />
          <ActivityIndicator isOnline={isOnline} lastSynced={lastSyncedAt || null} isSyncing={isSyncing} />
          {/* Compact identity cluster: credits + username in one quiet pill */}
          {(creditsLimit != null || license?.username) && (
            <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-muted/50 border border-border/50">
              {creditsLimit != null && (
                <span className="flex items-center gap-1" title="AI credits remaining">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  <span className="text-xs font-medium text-muted-foreground tabular-nums">
                    {remaining}/{creditsLimit}
                  </span>
                </span>
              )}
              {creditsLimit != null && license?.username && (
                <span className="h-3 w-px bg-border" aria-hidden />
              )}
              {license?.username && (
                <span className="text-xs text-muted-foreground max-w-[120px] truncate">{license.username}</span>
              )}
            </div>
          )}
          <AppManual />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button aria-label="Settings and account" title="Settings and account" className={cn('tap-press flex h-11 w-11 items-center justify-center squircle-sm transition-colors', current === manage ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
                <Settings className="h-5 w-5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {manage.views.map((v) => (
                <DropdownMenuItem key={v.id} data-view={v.id} onFocus={() => preloadViewModule(v.id)} onClick={() => setCurrentView(v.id)}>
                  <span className="mr-2">{v.icon}</span>{v.label}
                </DropdownMenuItem>
              ))}
              {manage.views.length > 0 && <DropdownMenuSeparator />}
              {canEdit && !isUploaderOnly && !(!canEdit && canPresent) && !(!canEdit && canPodcast) && <DataTransferManager />}
              <DropdownMenuItem onClick={() => setSettingsOpen(true)}>
                <SlidersHorizontal className="h-4 w-4 mr-2" />
                Preferences
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleSignOut}>
                <LogOut className="h-4 w-4 mr-2" />
                Sign Out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <SettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} />
    </header>
  );
}
