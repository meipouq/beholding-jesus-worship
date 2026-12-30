import { AvatarFrame, Verified } from '../common/RoleIdentity';
import React, { useState, useEffect, useRef } from 'react';
import {
  Home,
  Music2,
  Calendar,
  MoreHorizontal,
  AudioLines,
  Radio,
  MonitorPlay,
  Users,
  X,
  ListMusic,
  UserCheck,
  ShieldCheck,
  Plus,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import { useWorship, AppModule } from '../../context/WorshipContext';

export const MobileBottomNav: React.FC = () => {
  const { activeModule, setActiveModule, openCreateLineup, currentUser, isAdmin, setIsAuthModalOpen } =
    useWorship();

  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const lastScrollY = useRef(0);

  useEffect(() => {
    setIsVisible(true);
    setIsQuickAddOpen(false);
    lastScrollY.current = typeof window !== 'undefined' ? window.scrollY : 0;
  }, [activeModule]);

  useEffect(() => {
    const handleScroll = () => {
      if (isMoreMenuOpen || isQuickAddOpen) {
        setIsVisible(true);
        return;
      }

      const currentScrollY = Math.max(0, window.scrollY);
      const diff = currentScrollY - lastScrollY.current;

      if (currentScrollY <= 20) {
        setIsVisible(true);
      } else if (diff > 6) {
        setIsVisible(false);
      } else if (diff < -6) {
        setIsVisible(true);
      }

      lastScrollY.current = currentScrollY;
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isMoreMenuOpen, isQuickAddOpen]);

  const leftTabs: Array<{ id: AppModule; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Home', icon: Home },
    { id: 'lineups', label: 'Lineups', icon: ListMusic },
  ];

  const rightTabs: Array<{ id: AppModule; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'songs', label: 'Songs', icon: Music2 },
  ];

  const moreItems: Array<{ id: AppModule; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'vocalists', label: 'Members', icon: Users },
    { id: 'practice', label: 'Practice Studio', icon: AudioLines },
    { id: 'live', label: 'Live Worship', icon: Radio },
    { id: 'presentation', label: 'Presentation', icon: MonitorPlay },
    { id: 'rehearsals', label: 'Calendar', icon: Calendar },
    ...(isAdmin ? [{ id: 'admin' as AppModule, label: 'Admin Center', icon: ShieldCheck }] : []),
  ];

  const renderTab = ({ id, icon: Icon, label }: (typeof leftTabs)[number]) => (
    <button
      key={id}
      type="button"
      aria-current={activeModule === id ? 'page' : undefined}
      onClick={() => {
        setActiveModule(id);
        setIsMoreMenuOpen(false);
        setIsQuickAddOpen(false);
      }}
    >
      <Icon className="w-5 h-5" />
      {label}
    </button>
  );

  const isMoreActive = moreItems.some((item) => item.id === activeModule);

  return (
    <>
      {/* Quick action */}
      {isQuickAddOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-[2px] z-40 md:hidden animate-fade-in"
          onClick={() => setIsQuickAddOpen(false)}
        >
          <div
            style={{ bottom: 'calc(max(0.85rem, env(safe-area-inset-bottom)) + 4.4rem)' }}
            className="fixed inset-x-0 px-5 flex justify-center pointer-events-none z-50"
          >
            <div
              className="w-full max-w-xs bg-theme-card border border-theme-gold/50 rounded-3xl p-2 shadow-[0_14px_40px_rgba(0,0,0,0.85)] animate-slide-up pointer-events-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => {
                  setIsQuickAddOpen(false);
                  setIsMoreMenuOpen(false);
                  openCreateLineup();
                }}
                className="w-full p-3.5 rounded-2xl bg-gradient-to-r from-theme-gold to-[#D69F35] hover:from-theme-gold-light hover:to-theme-gold text-theme-bg flex items-center justify-between gap-3 transition-all active:scale-[0.98] cursor-pointer shadow-sm"
              >
                <div className="flex items-center gap-3 min-w-0 text-left">
                  <div className="w-9 h-9 rounded-xl bg-theme-bg text-theme-gold flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-black leading-tight">Create a Lineup</p>
                    <p className="text-[10.5px] font-semibold text-theme-bg/80 truncate mt-0.5">
                      Build Sunday worship setlist & team
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 shrink-0 stroke-[2.5]" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* "More" Drawer for Mobile */}
      {isMoreMenuOpen && (
        <div
          className="fixed inset-0 bg-black/75 z-40 md:hidden flex flex-col justify-end animate-fade-in"
          onClick={() => setIsMoreMenuOpen(false)}
        >
          <div
            className="bg-theme-card rounded-t-3xl p-4 pb-[calc(6rem+env(safe-area-inset-bottom))] max-h-[92dvh] overflow-y-auto shadow-modal border-t border-theme-border text-theme-ivory animate-slide-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-theme-border">
              <span className="text-xs font-bold text-theme-ivory tracking-wider uppercase">
                More Worship Modules
              </span>
              <button
                onClick={() => setIsMoreMenuOpen(false)}
                className="p-1 rounded-full text-theme-muted hover:text-theme-ivory hover:bg-theme-surface"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Active User Account Strip inside Mobile Drawer */}
            <div className="my-3 p-3 rounded-2xl bg-theme-bg-secondary border border-theme-border flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <AvatarFrame id={currentUser.id}>
                  <div className="w-9 h-9 rounded-full bg-theme-card border border-theme-border text-theme-ivory flex items-center justify-center font-bold text-xs shrink-0 overflow-hidden shadow-2xs ring-1 ring-theme-gold/40">
                    <img
                      src={
                        currentUser.avatar && currentUser.avatar.includes('/')
                          ? currentUser.avatar
                          : '/images/worship_team_profile.png'
                      }
                      alt={currentUser.name}
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = '/images/worship_team_profile.png';
                      }}
                    />
                  </div>
                </AvatarFrame>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-theme-ivory truncate">
                    {currentUser.name}
                    <Verified id={currentUser.id} />
                  </p>
                  <p className="text-[10px] text-theme-gold font-semibold truncate">
                    {currentUser.username ? `@${currentUser.username}` : currentUser.role_title}
                  </p>
                </div>
              </div>

              <button
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  setIsAuthModalOpen(true);
                }}
                className="px-2.5 py-1.5 rounded-xl text-[11px] font-black bg-gradient-to-r from-theme-gold to-[#D69F35] hover:from-theme-gold-light hover:to-theme-gold text-theme-bg transition-all flex items-center gap-1 shrink-0 shadow-[0_0_10px_rgba(229,175,69,0.25)] cursor-pointer active:scale-95"
              >
                <UserCheck className="w-3.5 h-3.5 text-theme-bg" />
                <span>Account</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              {moreItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveModule(item.id);
                      setIsMoreMenuOpen(false);
                    }}
                    className={`flex items-center gap-2 p-2.5 min-h-12 rounded-2xl border text-left transition-all cursor-pointer ${!isAdmin && item.id === 'rehearsals' ? 'col-span-2' : ''} ${
                      isActive
                        ? 'bg-gradient-to-r from-theme-gold to-[#D69F35] text-theme-bg border-theme-gold-light/60 shadow-[0_0_12px_rgba(229,175,69,0.3)] font-black'
                        : 'bg-theme-bg-secondary border-theme-border text-theme-muted hover:text-theme-ivory hover:bg-theme-surface'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="text-xs font-bold">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="Main"
        className="phone-dock md:hidden no-print"
        data-hidden={!isVisible && !isMoreMenuOpen && !isQuickAddOpen}
        onFocus={() => setIsVisible(true)}
      >
        {leftTabs.map(renderTab)}
        <button
          type="button"
          className="dock-create"
          aria-label="Create a lineup"
          aria-expanded={isQuickAddOpen}
          onClick={() => {
            setIsMoreMenuOpen(false);
            setIsQuickAddOpen(!isQuickAddOpen);
          }}
        >
          <Plus />
        </button>
        {rightTabs.map(renderTab)}
        <button
          type="button"
          aria-current={isMoreActive ? 'page' : undefined}
          aria-expanded={isMoreMenuOpen}
          onClick={() => {
            setIsQuickAddOpen(false);
            setIsMoreMenuOpen(!isMoreMenuOpen);
          }}
        >
          <MoreHorizontal />
          More
        </button>
      </nav>
    </>
  );
};
