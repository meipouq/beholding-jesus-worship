import { useState } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import type { ServiceLineup } from '../../types';
import { scheduleLabel } from '../../utils/availability';
import { formatDisplayTime } from '../../utils/timeFormat';
import { LeaderNames } from '../common/RoleIdentity';
import { FullLineupCard } from './FullLineupCard';

interface UpcomingServicesListProps {
  lineups: ServiceLineup[];
  now: Date;
  onShare: (lineup: ServiceLineup) => void;
  onCreateLineup: () => void;
}

export function UpcomingServicesList({ lineups, now, onShare, onCreateLineup }: UpcomingServicesListProps) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  return (
    <section className="home-panel">
      <header>
        <h2>Upcoming services</h2>
        <button onClick={onCreateLineup}>
          <Plus />
          New lineup
        </button>
      </header>
      {(showAll ? lineups : lineups.slice(0, 3)).map((lineup) => {
        const open = expanded === lineup.id;
        return (
          <div key={lineup.id}>
            <button
              className="home-row"
              aria-expanded={open}
              onClick={() => setExpanded(open ? null : lineup.id)}
            >
              <time dateTime={lineup.service_date}>{scheduleLabel(lineup.service_date)}</time>
              <span>
                {lineup.title}
                <small>
                  {lineup.service_time && formatDisplayTime(lineup.service_time) + ' · '}
                  Lead <LeaderNames lineup={lineup} fallback="TBD" />
                </small>
              </span>
              <ChevronRight />
            </button>
            {open && (
              <div className="pb-3">
                <FullLineupCard lineup={lineup} now={now} onShare={onShare} />
              </div>
            )}
          </div>
        );
      })}
      {lineups.length > 3 && (
        <button
          className="w-full py-3 text-xs font-bold text-[#E5AF45]"
          aria-expanded={showAll}
          onClick={() => setShowAll(!showAll)}
        >
          {showAll ? 'Show fewer' : 'Show all ' + lineups.length + ' services'}
        </button>
      )}
    </section>
  );
}
