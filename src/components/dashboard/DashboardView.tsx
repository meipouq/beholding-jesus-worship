import { AvailabilityDialog } from '../common/Availability';
import { availabilityInfo, scheduleLabel, localDay } from '../../utils/availability';
import { Verified } from '../common/RoleIdentity';
import React, { useState, useEffect, useMemo } from 'react';
import {
  Music2,
  Users,
  Calendar,
  ArrowRight,
  ListMusic,
  ChevronRight,
  Plus,
  Eye,
  EyeOff,
  RefreshCw,
  BookOpen,
  Radio,
  Headphones,
  ChartColumn,
  History,
  Clock,
} from 'lucide-react';
import { useWorship } from '../../context/WorshipContext';
import { ServiceLineup, TeamMember } from '../../types';
import { LineupShareModal } from '../lineups/LineupShareModal';
import { FullLineupCard } from './FullLineupCard';
import { UpcomingServicesList } from './UpcomingServicesList';
import { ServiceHistorySection } from './ServiceHistorySection';
import {
  getSortedUpcomingLineups,
  getCompletedServiceHistory,
  parseServiceDateTime,
} from '../../utils/serviceSchedule';
import { formatDisplayTime } from '../../utils/timeFormat';
import './dashboard.css';

const shortcuts = [
  ['songs', 'Songs', Music2],
  ['lineups', 'Lineups', ListMusic],
  ['practice', 'Practice Studio', Headphones],
  ['live', 'Live Worship', Radio],
] as const;

const WORSHIP_VERSES = [
  { ref: 'John 4:24', text: 'Worship the Father in spirit and in truth.' },
  { ref: 'Psalm 95:1', text: 'Come, let us sing for joy to the Lord.' },
  { ref: 'Colossians 3:16', text: 'Sing to God with gratitude in your hearts.' },
  { ref: 'Psalm 100:2', text: 'Worship the Lord with gladness; come with joyful songs.' },
  { ref: 'Hebrews 12:28', text: 'Worship God acceptably with reverence and awe.' },
];

function getTimeGreeting(now: Date): string {
  const hr = now.getHours();
  if (hr < 12) return 'Good Morning';
  if (hr < 18) return 'Good Afternoon';
  return 'Good Evening';
}

function getAvailabilityPillStyle(status: TeamMember['availability']) {
  switch (status) {
    case 'Available':
      return {
        dot: 'bg-[#79BB8B]',
        badge: 'bg-emerald-950/75 text-[#79BB8B] border-[#79BB8B]/40 hover:border-[#79BB8B]',
      };
    case 'Rehearsal Only':
      return {
        dot: 'bg-blue-400',
        badge: 'bg-blue-950/75 text-blue-300 border-blue-400/40 hover:border-blue-300',
      };
    case 'Unavailable':
      return { dot: 'bg-red-400', badge: 'bg-red-950/75 text-red-300 border-red-400/40' };
    case 'Limited Availability':
    case 'Travel':
      return {
        dot: 'bg-theme-gold-light',
        badge: 'bg-amber-950/75 text-theme-gold-light border-theme-gold-light/40 hover:border-theme-gold-light',
      };
    default:
      return {
        dot: 'bg-theme-muted',
        badge: 'bg-theme-card/85 text-theme-muted border-theme-border hover:border-theme-muted',
      };
  }
}

export const DashboardView: React.FC = () => {
  const {
    songs,
    members,
    rehearsals,
    lineups,
    activities,
    duplicateLineup,
    saveMember,

    isAdmin,
    setPracticeSongId,
    setIsAuthModalOpen,
    setActiveModule,
    setActiveLineupId,
    openCreateLineup,
    currentUser,
  } = useWorship();

  const [sharingLineup, setSharingLineup] = useState<ServiceLineup | null>(null);
  const [isPhotoPeek, setIsPhotoPeek] = useState(false);
  const [verseIdx, setVerseIdx] = useState(() => new Date().getDate() % WORSHIP_VERSES.length);

  // Real-time timer to trigger automatic promotion/rotation the exact second a service reaches its end time
  const [currentTime, setCurrentTime] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const today = localDay(currentTime);
  const [primaryLineup, ...laterServices] = getSortedUpcomingLineups(lineups, currentTime);
  const historyLineups = getCompletedServiceHistory(lineups, currentTime);
  const recentSongs = useMemo(
    () =>
      songs
        .filter((song) => Number.isFinite(Date.parse(song.created_at)))
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
        .slice(0, 3),
    [songs],
  );
  const events = useMemo(
    () =>
      rehearsals
        .filter((event) => event.date >= today)
        .sort(
          (a, b) =>
            parseServiceDateTime(a.date, a.start_time).startDate.getTime() -
            parseServiceDateTime(b.date, b.start_time).startDate.getTime(),
        )
        .slice(0, 3),
    [rehearsals, today],
  );

  const handleCreateLineup = () => {
    openCreateLineup();
  };

  const handleDuplicateLineup = (id: string) => {
    const duplicated = duplicateLineup(id);
    setActiveLineupId(duplicated.id);
    setActiveModule('lineups');
  };

  // Interactive Welcome Banner helpers
  const liveMemberRecord = members.find((m) => m.id === currentUser?.id) || currentUser;
  const rawName = (liveMemberRecord?.name || 'Team').trim();
  const nameParts = rawName.split(/\s+/);
  const displayName = nameParts.length >= 3 ? `${nameParts[0]} ${nameParts[1]}` : nameParts[0] || 'Team';
  const rawRole = (liveMemberRecord?.role_title || '').trim();
  const displayRole =
    rawRole && !['random', 'test', 'none', 'n/a', 'na', '-'].includes(rawRole.toLowerCase())
      ? rawRole
      : 'Worship Team';
  const [editingAvailability, setEditingAvailability] = useState(false);
  const { current: userAvailability, description } = availabilityInfo(liveMemberRecord);
  const availStyle = getAvailabilityPillStyle(userAvailability);
  const greetingLabel = getTimeGreeting(currentTime);
  const currentVerse = WORSHIP_VERSES[verseIdx % WORSHIP_VERSES.length];

  const nextShortLabel = primaryLineup
    ? scheduleLabel(primaryLineup.service_date) +
      ' · ' +
      primaryLineup.songs.length +
      (primaryLineup.songs.length === 1 ? ' song' : ' songs')
    : 'Plan Lineup';

  const handleCycleVerse = () => {
    setVerseIdx((prev) => (prev + 1) % WORSHIP_VERSES.length);
  };

  const handleOpenNextService = () => {
    if (primaryLineup) {
      document.getElementById('home-service')?.scrollIntoView({ block: 'start' });
    } else {
      handleCreateLineup();
    }
  };

  return (
    <div className="space-y-6 pb-20 md:pb-8 max-w-7xl mx-auto">
      {editingAvailability && (
        <AvailabilityDialog
          member={liveMemberRecord}
          save={saveMember}
          close={() => setEditingAvailability(false)}
        />
      )}
      {/* =========================================================================
          DESKTOP INTERACTIVE WELCOME HERO BANNER (Face-Safe Layout)
         ========================================================================= */}
      <div className="hidden md:block group relative overflow-hidden rounded-3xl border border-theme-border hover:border-theme-gold/45 shadow-card bg-theme-bg-secondary min-h-[228px] text-theme-ivory transition-colors duration-300">
        <div
          className="absolute inset-0 bg-cover bg-[center_20%] transition-transform duration-700 ease-out group-hover:scale-[1.02]"
          style={{ backgroundImage: `url('/images/team_welcome_hero.jpg')` }}
        />
        {/* Left-anchored gradient keeps team faces on the right bright & visible; fades out completely in Photo Peek mode */}
        <div
          className={`absolute inset-0 bg-gradient-to-r from-theme-bg/95 via-theme-bg/70 via-42% to-transparent transition-opacity duration-300 ${
            isPhotoPeek ? 'opacity-0' : 'opacity-100'
          }`}
        />

        {/* Top-Right Photo Peek Toggle (Always reachable without covering faces) */}
        <button
          type="button"
          onClick={() => setIsPhotoPeek((prev) => !prev)}
          className="absolute top-4 right-4 z-20 px-3 py-1.5 rounded-full bg-theme-bg/75 hover:bg-theme-bg backdrop-blur-md border border-theme-gold/35 text-[11px] font-bold text-theme-ivory hover:text-theme-gold-light flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
          title={isPhotoPeek ? 'Show Welcome Controls' : 'View Full Team Photo'}
        >
          {isPhotoPeek ? (
            <EyeOff className="w-3.5 h-3.5 text-theme-gold" />
          ) : (
            <Eye className="w-3.5 h-3.5 text-theme-gold" />
          )}
          <span>{isPhotoPeek ? 'Show Controls' : 'View Photo'}</span>
        </button>

        {/* Left Content Column (Never covers faces on right) */}
        <div
          className={`relative z-10 p-7 sm:p-8 flex flex-col justify-between min-h-[228px] max-w-lg transition-all duration-300 ${
            isPhotoPeek ? 'opacity-0 pointer-events-none translate-y-1' : 'opacity-100'
          }`}
        >
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-theme-gold text-[11px] tracking-widest uppercase font-bold drop-shadow-xs">
                {greetingLabel}
              </span>
              <button
                type="button"
                onClick={() => setIsAuthModalOpen(true)}
                className="px-2 py-0.5 rounded-full bg-theme-card/85 hover:bg-theme-surface border border-theme-gold/30 text-[10px] font-bold text-theme-gold-light transition-colors cursor-pointer"
                title="View or switch account"
              >
                {displayRole}
              </button>
            </div>

            <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-theme-ivory mt-1 leading-snug drop-shadow-sm">
              Welcome, {displayName}!
            </h1>
            <p className="text-xs font-semibold text-theme-gold/90 mt-0.5 drop-shadow-xs">
              Beholding Jesus Worship Team
            </p>

            {/* Tappable Worship Verse Pill */}
            <button
              type="button"
              onClick={handleCycleVerse}
              className="mt-2 inline-flex items-center gap-1.5 text-left text-theme-muted hover:text-theme-ivory text-xs italic font-serif transition-colors cursor-pointer group/verse"
              title="Tap to see another worship verse"
            >
              <BookOpen className="w-3.5 h-3.5 text-theme-gold shrink-0" />
              <span>
                "{currentVerse.text}" —{' '}
                <strong className="not-italic text-theme-gold">{currentVerse.ref}</strong>
              </span>
            </button>
          </div>

          {/* Interactive Action Pills Row */}
          <div className="flex items-center gap-2 flex-wrap pt-4">
            <button
              type="button"
              onClick={() => setEditingAvailability(true)}
              title={description}
              aria-haspopup="dialog"
              className={`px-3 py-1.5 rounded-full text-[11px] font-bold border backdrop-blur-md flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 ${availStyle.badge}`}
            >
              <span className={`w-2 h-2 rounded-full ${availStyle.dot}`} />
              <span>{userAvailability}</span>
              <RefreshCw className="w-3 h-3 opacity-70" />
            </button>

            <button
              type="button"
              onClick={handleOpenNextService}
              className="px-3 py-1.5 rounded-full text-[11px] font-bold bg-theme-card/85 hover:bg-theme-surface text-theme-ivory border border-theme-gold/40 hover:border-theme-gold backdrop-blur-md flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
            >
              <Calendar className="w-3.5 h-3.5 text-theme-gold" />
              <span>{nextShortLabel}</span>
              <ArrowRight className="w-3 h-3 text-theme-gold" />
            </button>

            <button
              type="button"
              onClick={() => setActiveModule('vocalists')}
              className="px-3 py-1.5 rounded-full text-[11px] font-bold bg-theme-card/85 hover:bg-theme-surface text-theme-ivory border border-theme-border hover:border-theme-gold/40 backdrop-blur-md flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
            >
              <Users className="w-3.5 h-3.5 text-theme-gold" />
              <span>Team ({members.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* =========================================================================
          MOBILE INTERACTIVE HERO (Faces Kept Clear Above)
         ========================================================================= */}
      <div className="block md:hidden space-y-4">
        {/* Mobile Hero Banner */}
        <div className="relative overflow-hidden rounded-3xl border border-theme-border shadow-card bg-theme-bg-secondary text-theme-ivory min-h-[240px] flex flex-col justify-between p-4">
          <div
            className="absolute inset-0 bg-cover bg-[center_14%] transition-transform duration-700"
            style={{ backgroundImage: `url('/images/team_welcome_hero.jpg')` }}
          />
          {/* Bottom-only gradient keeps all team faces visible in the upper area */}
          <div
            className={`absolute inset-0 bg-gradient-to-t from-theme-bg/95 via-theme-bg/55 via-40% to-transparent transition-opacity duration-300 ${
              isPhotoPeek ? 'opacity-0' : 'opacity-100'
            }`}
          />

          {/* Compact Top Corners: Role Chip (left) + Photo Peek Toggle (right) */}
          <div className="relative z-20 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setIsAuthModalOpen(true)}
              className={`px-2.5 py-1 rounded-full bg-theme-bg/70 backdrop-blur-md border border-theme-gold/30 text-[10px] font-bold text-theme-gold-light transition-opacity duration-300 cursor-pointer ${
                isPhotoPeek ? 'opacity-0 pointer-events-none' : 'opacity-100'
              }`}
            >
              {displayRole}
            </button>

            <button
              type="button"
              onClick={() => setIsPhotoPeek((prev) => !prev)}
              className="px-2.5 py-1 rounded-full bg-theme-bg/70 backdrop-blur-md border border-theme-gold/35 text-[10px] font-bold text-theme-ivory flex items-center gap-1 cursor-pointer active:scale-95"
            >
              {isPhotoPeek ? (
                <EyeOff className="w-3 h-3 text-theme-gold" />
              ) : (
                <Eye className="w-3 h-3 text-theme-gold" />
              )}
              <span>{isPhotoPeek ? 'Show Info' : 'Photo'}</span>
            </button>
          </div>

          {/* Compact Bottom Bar: Personalized Welcome + 1-Tap Controls */}
          <div
            className={`relative z-10 pt-14 space-y-2 transition-all duration-300 ${
              isPhotoPeek ? 'opacity-0 pointer-events-none translate-y-2' : 'opacity-100'
            }`}
          >
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-theme-gold drop-shadow-xs">
                {greetingLabel} • Beholding Jesus Worship Team
              </p>
              <h2 className="text-xl font-extrabold text-theme-ivory leading-tight drop-shadow-sm mt-0.5">
                Welcome, {displayName}!
              </h2>
              <button
                type="button"
                onClick={handleCycleVerse}
                className="mt-0.5 text-[11px] text-theme-muted italic font-serif flex items-center gap-1 text-left cursor-pointer"
              >
                <BookOpen className="w-3 h-3 text-theme-gold shrink-0" />
                <span className="truncate max-w-[305px]">
                  "{currentVerse.text}" —{' '}
                  <strong className="not-italic text-theme-gold">{currentVerse.ref}</strong>
                </span>
              </button>
            </div>

            {/* Single Organized Interactive Pill Row on Phone */}
            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
              <button
                type="button"
                onClick={() => setEditingAvailability(true)}
                title={description}
                aria-haspopup="dialog"
                className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold border backdrop-blur-md flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 ${availStyle.badge}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${availStyle.dot}`} />
                <span>{userAvailability}</span>
                <RefreshCw className="w-2.5 h-2.5 opacity-75" />
              </button>

              <button
                type="button"
                onClick={handleOpenNextService}
                className="px-2.5 py-1 rounded-full text-[10.5px] font-bold bg-theme-card/85 text-theme-ivory border border-theme-gold/40 backdrop-blur-md flex items-center gap-1 transition-all cursor-pointer active:scale-95"
              >
                <Calendar className="w-3 h-3 text-theme-gold" />
                <span>{nextShortLabel}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveModule('vocalists')}
                className="px-2.5 py-1 rounded-full text-[10.5px] font-bold bg-theme-card/85 text-theme-ivory border border-theme-border backdrop-blur-md flex items-center gap-1 transition-all cursor-pointer active:scale-95"
              >
                <Users className="w-3 h-3 text-theme-gold" />
                <span>Team ({members.length})</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="home-layout">
        <div className="home-column">
          <section id="home-service" aria-label="Featured service" className="scroll-mt-24">
            {primaryLineup ? (
              <FullLineupCard lineup={primaryLineup} now={currentTime} primary onShare={setSharingLineup} />
            ) : (
              <div className="bg-theme-card rounded-3xl p-6 border border-theme-border shadow-soft text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-theme-bg-secondary border border-theme-border text-theme-gold flex items-center justify-center mx-auto">
                  <Calendar className="w-6 h-6 text-theme-gold" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-theme-ivory">No Upcoming Service Lineup</h3>
                  <p className="text-xs text-theme-muted mt-0.5">
                    Your next published lineup will appear here.
                  </p>
                </div>
                <button
                  onClick={handleCreateLineup}
                  className="px-4 py-2.5 rounded-2xl bg-theme-gold text-theme-bg hover:bg-theme-gold-light text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4 text-theme-bg" />
                  <span>Create Service Lineup</span>
                </button>
              </div>
            )}
          </section>

          <div className="home-schedule space-y-4">
            {laterServices.length > 0 && (
              <UpcomingServicesList
                lineups={laterServices}
                now={currentTime}
                onShare={setSharingLineup}
                onCreateLineup={handleCreateLineup}
              />
            )}
            <section className="home-panel">
              <header>
                <h2>Team schedule</h2>
                <button onClick={() => setActiveModule('rehearsals')}>
                  Calendar <ArrowRight />
                </button>
              </header>
              {events.length === 0 && <p>No upcoming events.</p>}
              {events.map((event) => (
                <button className="home-row" key={event.id} onClick={() => setActiveModule('rehearsals')}>
                  <time dateTime={event.date}>{scheduleLabel(event.date)}</time>
                  <span>
                    {event.title}
                    <small>
                      {[formatDisplayTime(event.start_time), event.venue].filter(Boolean).join(' · ')}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            </section>
            {historyLineups.length > 0 && (
              <details className="home-panel home-archive">
                <summary>
                  <History />
                  Past services <span>{historyLineups.length}</span>
                  <ChevronRight />
                </summary>
                <ServiceHistorySection
                  historyLineups={historyLineups}
                  songs={songs}
                  onDuplicateLineup={handleDuplicateLineup}
                  onShareLineup={setSharingLineup}
                />
              </details>
            )}
          </div>
        </div>
        <div className="home-column">
          <nav aria-label="Quick actions" className="home-actions">
            {shortcuts.map(([module, label, Icon]) => (
              <button
                key={module}
                onClick={() => {
                  if (module === 'live') setActiveLineupId(primaryLineup?.id || '');
                  setActiveModule(module);
                }}
              >
                <Icon aria-hidden="true" />
                {label}
              </button>
            ))}
          </nav>

          <div className="home-library space-y-4">
            {recentSongs.length > 0 && (
              <section className="home-panel">
                <header>
                  <h2>Recently added songs</h2>
                  <button onClick={() => setActiveModule('songs')}>
                    Library <ArrowRight />
                  </button>
                </header>
                {recentSongs.map((song) => (
                  <button
                    key={song.id}
                    className="home-row"
                    title="Open in Practice Studio"
                    aria-label={'Practice ' + song.title + ' by ' + song.artist}
                    onClick={() => {
                      setPracticeSongId(song.id);
                      setActiveModule('practice');
                    }}
                  >
                    <span>
                      {song.title}
                      <small>{song.artist}</small>
                    </span>
                    {song.original_key && <b>{song.original_key}</b>}
                    <Headphones />
                  </button>
                ))}
              </section>
            )}
            {isAdmin && (
              <button className="home-panel home-row" onClick={() => setActiveModule('admin')}>
                <ChartColumn />
                <span>
                  Admin Center<small>Team access and ministry analytics</small>
                </span>
                <ChevronRight />
              </button>
            )}
            {activities.length > 0 && (
              <details className="home-panel">
                <summary>
                  <Clock />
                  Recent activity
                  <ChevronRight />
                </summary>
                <div className="space-y-3 pb-4">
                  {activities.slice(0, 3).map((act) => (
                    <div key={act.id} className="flex items-start gap-3">
                      <div className="w-8 h-8 rounded-full bg-theme-bg-secondary border border-theme-border text-theme-gold flex items-center justify-center text-xs font-bold shrink-0">
                        {act.user_avatar && act.user_avatar.length <= 3
                          ? act.user_avatar
                          : act.user_name
                              .split(' ')
                              .map((n) => n[0])
                              .join('')
                              .slice(0, 2)
                              .toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs text-theme-ivory leading-tight">
                          <span className="font-semibold text-theme-ivory">
                            {act.action}
                            <Verified id={act.user_id} />
                          </span>
                        </p>
                        <span className="text-[10px] text-theme-muted mt-0.5 block">{act.timestamp}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        </div>
      </div>
      {/* Share / Save as Photo Modal */}
      {sharingLineup && <LineupShareModal lineup={sharingLineup} onClose={() => setSharingLineup(null)} />}
    </div>
  );
};
