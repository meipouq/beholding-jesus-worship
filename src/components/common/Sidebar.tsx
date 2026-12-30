import { AvatarFrame, Verified } from '../common/RoleIdentity';
import React from 'react';
import {
  LayoutDashboard,
  AudioLines,
  Radio,
  MonitorPlay,
  Music2,
  Users,
  ListMusic,
  Calendar,
  UserCheck,
  ShieldCheck,
  LogIn,
} from 'lucide-react';
import { useWorship, AppModule } from '../../context/WorshipContext';
import { Logo } from './Logo';

export const Sidebar: React.FC = () => {
  const {
    activeModule,
    setActiveModule,
    currentUser,
    isAuthenticated,
    isAdmin,
    isSuperAdmin,
    setIsAuthModalOpen,
  } = useWorship();

  const navItems: Array<{
    id: AppModule;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
    adminOnly?: boolean;
  }> = [
    { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
    { id: 'songs', label: 'Song Library', icon: Music2 },
    { id: 'lineups', label: 'Service Lineups', icon: ListMusic },
    { id: 'practice', label: 'Practice Studio', icon: AudioLines },
    { id: 'live', label: 'Live Worship', icon: Radio },
    { id: 'presentation', label: 'Presentation', icon: MonitorPlay },
    { id: 'vocalists', label: 'Members & Team', icon: Users },
    { id: 'rehearsals', label: 'Rehearsals & Events', icon: Calendar },
    ...(isAdmin
      ? [{ id: 'admin' as AppModule, label: 'Admin Center', icon: ShieldCheck, adminOnly: true }]
      : []),
  ];

  const initials = currentUser?.name
    ? currentUser.name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'BJ';

  return (
    <aside className="w-64 bg-theme-bg-secondary text-theme-muted flex flex-col justify-between h-screen fixed left-0 top-0 z-30 select-none border-r border-theme-border no-print">
      {/* Top Header & Branding */}
      <div className="p-4 pb-2 overflow-y-auto">
        <div className="flex flex-col items-center justify-center text-center pb-4">
          <Logo variant="dark" size="lg" showText={false} className="mb-2" />
          <h1 className="font-sans font-extrabold tracking-widest text-theme-ivory text-[13.5px] uppercase leading-tight">
            Beholding Jesus
          </h1>
          <p className="font-sans text-[10px] uppercase tracking-[0.18em] text-theme-gold mt-0.5 font-bold">
            Worship Team
          </p>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Main" className="side-links">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeModule === item.id;

            return (
              <button
                key={item.id}
                onClick={() => setActiveModule(item.id)}
                aria-current={isActive ? 'page' : undefined}
                data-group={item.id === 'practice' ? 'Studio' : item.id === 'vocalists' ? 'Team' : undefined}
              >
                <div className="flex items-center gap-3">
                  <Icon className="w-[18px] h-[18px]" />
                  <span>{item.label}</span>
                </div>

                {item.adminOnly ? (
                  <span
                    className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md ${
                      isSuperAdmin
                        ? 'bg-gradient-to-r from-theme-gold-light to-theme-gold text-theme-bg'
                        : 'bg-theme-gold/20 text-theme-gold-light border border-theme-gold/40'
                    }`}
                  >
                    {isSuperAdmin ? 'Super' : 'Admin'}
                  </span>
                ) : item.badge && item.badge > 0 ? (
                  <span className="bg-[#E57373] text-theme-bg text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-4 text-center">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom User Account Card & Signature */}
      <div className="p-4 pt-2 border-t border-theme-border space-y-3">
        {/* User Account Bar */}
        <button
          onClick={() => setIsAuthModalOpen(true)}
          className="w-full text-left p-2.5 rounded-2xl bg-theme-card hover:bg-theme-surface border border-theme-border hover:border-theme-gold/40 transition-all group flex items-center justify-between gap-2.5 cursor-pointer"
          title="Account Settings / Log In / Register"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AvatarFrame id={currentUser.id}>
              <div className="w-8 h-8 rounded-full bg-theme-bg-secondary text-theme-ivory font-bold text-xs flex items-center justify-center shrink-0 overflow-hidden shadow-xs border border-theme-border ring-1 ring-theme-gold/30">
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
              <div className="flex items-center gap-1">
                <span className="text-xs font-bold text-theme-ivory group-hover:text-theme-gold-light transition-colors truncate leading-tight">
                  {currentUser.name}
                  <Verified id={currentUser.id} />
                </span>
              </div>
              <p className="text-[10px] text-theme-gold font-semibold truncate">
                {currentUser.username ? `@${currentUser.username}` : currentUser.role_title}
              </p>
            </div>
          </div>

          <div className="p-1 rounded-lg bg-theme-bg-secondary border border-theme-border text-theme-muted group-hover:text-theme-gold transition-colors shrink-0">
            <UserCheck className="w-3.5 h-3.5 text-theme-gold" />
          </div>
        </button>

        {/* Signature: "For His Glory" */}
        <div className="px-2 pt-1 flex items-center justify-center transform -rotate-3 hover:rotate-0 transition-transform duration-300">
          <img
            src="/images/for_his_glory.png"
            alt="For His Glory"
            className="w-32 h-auto object-contain opacity-85 hover:opacity-100 transition-opacity filter drop-shadow-sm select-none"
            onError={(e) => {
              (e.target as HTMLElement).style.display = 'none';
              const parent = (e.target as HTMLElement).parentElement;
              if (parent) {
                const text = document.createElement('span');
                text.className = 'font-cursive text-xl text-theme-muted italic tracking-wider';
                text.innerText = 'For His Glory';
                parent.appendChild(text);
              }
            }}
          />
        </div>
      </div>
    </aside>
  );
};
