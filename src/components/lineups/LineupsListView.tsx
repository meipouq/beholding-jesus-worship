import React, { useState, useEffect, useRef } from 'react';
import {
  Plus,
  CalendarDays,
  Crown,
  Copy,
  Printer,
  Pencil,
  Trash2,
  CheckCircle2,
  Share2,
  Ban,
  RotateCcw,
  Ellipsis,
  Play,
  Sun,
  Moon,
  Music2,
  X,
  ChevronDown,
  FileMusic,
} from 'lucide-react';
import { useWorship } from '../../context/WorshipContext';
import type { ServiceLineup } from '../../types';
import { LeaderNames, SongLead } from '../common/RoleIdentity';
import { LineupBuilderView } from './LineupBuilderView';
import { LineupPrintModal } from './LineupPrintModal';
import { LineupShareModal } from './LineupShareModal';
import { getLineupSchedule } from '../../utils/serviceSchedule';
import { formatDisplayTime } from '../../utils/timeFormat';
import { songSections, youtubeVideoId } from '../../utils/lineupCard';
import './lineup-cards.css';

const filters = ['All', 'Upcoming', 'Drafts', 'Completed', 'Cancelled'] as const;
type Filter = (typeof filters)[number];
type Entry = ReturnType<typeof getLineupSchedule>[number];

function LineupCard({
  entry,
  next,
  onEdit,
  onPrint,
  onShare,
}: {
  entry: Entry;
  next: boolean;
  onEdit: () => void;
  onPrint: () => void;
  onShare: () => void;
}) {
  const { lineup, status, startDate } = entry;
  const {
    songs,
    playVideo,
    openChords,
    duplicateLineup,
    deleteLineup,
    cancelLineup,
    completeLineup,
    publishLineup,
  } = useWorship();
  const menu = useRef<HTMLDialogElement>(null);
  const total = lineup.songs?.length || 0;
  const featured = next || status === 'ongoing';
  const action = (callback: () => void) => () => {
    menu.current?.close();
    callback();
  };
  return (
    <article className={'set-card' + (featured ? ' is-featured' : '')}>
      <header>
        <div>
          <span className={'set-state ' + status}>{next ? 'Next up' : status}</span>
          <h2>{lineup.title}</h2>
        </div>
        <button
          className="set-more"
          aria-label={'Actions for ' + lineup.title}
          aria-haspopup="dialog"
          onClick={() => menu.current?.showModal()}
        >
          <Ellipsis />
        </button>
      </header>
      <div className="set-meta">
        <CalendarDays />
        <span>
          {lineup.service_date
            ? startDate.toLocaleDateString('en-US', {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })
            : 'Date pending'}
          {lineup.service_time && '  ·  ' + formatDisplayTime(lineup.service_time)}
        </span>
      </div>
      <div className="set-meta set-lead">
        <Crown />
        <span>
          <span className="sr-only">Worship leader </span>
          <LeaderNames lineup={lineup} fallback="Leader pending" />
        </span>
      </div>
      {songSections(lineup.songs).map(({ category, songs: items, offset }) => {
        const Icon = category === 'JOYFUL' ? Sun : category === 'SOLEMN' ? Moon : Music2;
        return (
          <section key={offset} className="set-section">
            <h3 className={category === 'SOLEMN' ? 'solemn' : ''}>
              <Icon />
              {category}
            </h3>
            {items.map((item, i) => {
              const original = songs.find((s) => s.id === item.song_id);
              const video = youtubeVideoId(item.youtube_url ?? original?.youtube_url);
              const artist = item.artist || original?.artist;
              const key = item.selected_key || item.original_key || original?.original_key || '—';
              return (
                <div className="set-track" key={item.id || i}>
                  <details>
                    <summary>
                      <span className="set-num">{String(offset + i + 1).padStart(2, '0')}</span>
                      <span className="set-title">
                        {item.title}
                        {artist && <small>{artist}</small>}
                      </span>
                      <span className="set-key">
                        <span className="sr-only">Key </span>
                        {key}
                      </span>
                    </summary>
                    <div className="set-info">
                      <div>
                        Lead · <SongLead song={item} lineup={lineup} />
                      </div>
                      {item.original_key && <div>Original key · {item.original_key}</div>}
                      {original?.tempo_bpm && <div>{original.tempo_bpm} BPM</div>}
                      {item.notes && <p>{item.notes}</p>}
                      {original && (original.chords || original.lyrics) && (
                        <button onClick={() => openChords(original)}>
                          <FileMusic />
                          Lyrics &amp; chords
                        </button>
                      )}
                    </div>
                  </details>
                  {video && (
                    <button
                      className="set-play"
                      aria-label={'Play ' + item.title + ' on YouTube'}
                      onClick={() => playVideo(item.title, 'https://www.youtube.com/watch?v=' + video)}
                    >
                      <Play fill="currentColor" />
                    </button>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}
      {!total && (
        <button className="set-empty" onClick={onEdit}>
          <Plus /> Add songs
        </button>
      )}
      <footer>
        <span>
          <Music2 />
          {total} {total === 1 ? 'song' : 'songs'}
        </span>
        <button onClick={onShare}>
          <Share2 /> Share
        </button>
      </footer>
      <dialog
        className="set-menu"
        ref={menu}
        aria-label="Lineup actions"
        onClick={(e) => {
          if (e.target === menu.current) menu.current.close();
        }}
      >
        <div>
          <header>
            <h2>{lineup.title}</h2>
            <button aria-label="Close actions" onClick={() => menu.current?.close()}>
              <X />
            </button>
          </header>
          <button onClick={action(onEdit)}>
            <Pencil />
            Edit lineup
          </button>
          <button
            onClick={action(() => {
              duplicateLineup(lineup.id);
              window.alert('Copy saved in Drafts.');
            })}
          >
            <Copy />
            Duplicate
          </button>
          <button onClick={action(onShare)}>
            <Share2 />
            Share lineup
          </button>
          <button onClick={action(onPrint)}>
            <Printer />
            Print setlist
          </button>
          {status !== 'completed' && status !== 'cancelled' && (
            <button
              onClick={action(() => {
                if (window.confirm('Mark “' + lineup.title + '” as completed?')) completeLineup(lineup.id);
              })}
            >
              <CheckCircle2 />
              Mark completed
            </button>
          )}
          {status === 'cancelled' ? (
            <button onClick={action(() => publishLineup(lineup.id))}>
              <RotateCcw />
              Re-publish
            </button>
          ) : (
            <button
              onClick={action(() => {
                if (window.confirm('Cancel “' + lineup.title + '”?')) cancelLineup(lineup.id);
              })}
            >
              <Ban />
              Cancel service
            </button>
          )}
          <button
            className="danger"
            onClick={action(() => {
              if (window.confirm('Delete “' + lineup.title + '”? This cannot be undone.'))
                deleteLineup(lineup.id);
            })}
          >
            <Trash2 />
            Delete lineup
          </button>
        </div>
      </dialog>
    </article>
  );
}

export const LineupsListView: React.FC = () => {
  const {
    lineups,
    songs,
    activeLineupId,
    setActiveLineupId,
    shouldOpenLineupBuilder,
    clearOpenLineupBuilder,
  } = useWorship();
  const [isBuilding, setIsBuilding] = useState(false);
  const [filter, setFilter] = useState<Filter>('All');
  const [printing, setPrinting] = useState<ServiceLineup | null>(null);
  const [sharing, setSharing] = useState<ServiceLineup | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [shared, setShared] = useState(() => new URLSearchParams(location.search).get('lineup'));
  useEffect(() => {
    if (shouldOpenLineupBuilder) {
      setIsBuilding(true);
      clearOpenLineupBuilder();
    }
  }, [shouldOpenLineupBuilder, clearOpenLineupBuilder]);
  useEffect(() => {
    if (isBuilding) return;
    const refresh = () => setNow(new Date());
    refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [isBuilding]);
  if (isBuilding) return <LineupBuilderView lineupId={activeLineupId} onBack={() => setIsBuilding(false)} />;
  const edit = (id: string | null) => {
    setActiveLineupId(id);
    setIsBuilding(true);
  };
  const schedule = getLineupSchedule(lineups, now);
  const next = schedule.find((e) => e.status === 'upcoming');
  const groups = {
    Upcoming: schedule.filter((e) => e.status === 'ongoing' || e.status === 'upcoming'),
    Drafts: schedule.filter((e) => e.status === 'draft'),
    Completed: schedule.filter((e) => e.status === 'completed'),
    Cancelled: schedule.filter((e) => e.status === 'cancelled'),
  };
  const cards = (entries: Entry[]) => (
    <div className="set-grid">
      {entries.map((entry) => {
        const l = entry.lineup;
        return (
          <LineupCard
            key={l.id}
            entry={entry}
            next={entry === next}
            onEdit={() => edit(l.id)}
            onPrint={() => setPrinting(l)}
            onShare={() =>
              setSharing({
                ...l,
                songs: (l.songs || []).map((item) => {
                  const original = songs.find((s) => s.id === item.song_id);
                  return {
                    ...item,
                    artist: item.artist || original?.artist || '',
                    youtube_url: item.youtube_url ?? original?.youtube_url,
                  };
                }),
              })
            }
          />
        );
      })}
    </div>
  );
  const visible = shared
    ? schedule.filter((e) => e.lineup.id === shared)
    : groups[filter === 'All' ? 'Upcoming' : filter];
  return (
    <div className="set-page">
      <div className="set-top">
        <h1>Service Lineups</h1>
        {shared ? (
          <button
            onClick={() => {
              const url = new URL(location.href);
              url.searchParams.delete('lineup');
              history.replaceState(history.state, '', url);
              setShared(null);
            }}
          >
            All lineups
          </button>
        ) : (
          <button onClick={() => edit(null)}>
            <Plus />
            New lineup
          </button>
        )}
      </div>
      {!shared && (
        <div className="set-tabs" aria-label="Filter lineups">
          {filters.map((tab) => (
            <button key={tab} aria-pressed={filter === tab} onClick={() => setFilter(tab)}>
              {tab} <span>{tab === 'All' ? schedule.length : groups[tab].length}</span>
            </button>
          ))}
        </div>
      )}
      {visible.length ? (
        cards(visible)
      ) : (
        <p className="set-none">
          {shared
            ? 'Shared lineup unavailable. Check your connection or open All lineups.'
            : filter === 'All' || filter === 'Upcoming'
              ? 'No upcoming services scheduled.'
              : 'No ' + filter.toLowerCase() + ' lineups.'}
        </p>
      )}
      {!shared &&
        filter === 'All' &&
        (['Drafts', 'Completed', 'Cancelled'] as const).map(
          (group) =>
            groups[group].length > 0 && (
              <details className="set-fold" key={group}>
                <summary>
                  {group} <span>{groups[group].length}</span>
                  <ChevronDown />
                </summary>
                {cards(groups[group])}
              </details>
            )
        )}
      {sharing && <LineupShareModal lineup={sharing} onClose={() => setSharing(null)} />}
      {printing && <LineupPrintModal lineup={printing} onClose={() => setPrinting(null)} />}
    </div>
  );
};
