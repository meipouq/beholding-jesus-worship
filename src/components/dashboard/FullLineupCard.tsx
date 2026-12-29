import { Mic2 } from 'lucide-react';
import { useWorship } from '../../context/WorshipContext';
import type { ServiceLineup } from '../../types';
import { getLineupLifecycleStatus, parseServiceDateTime } from '../../utils/serviceSchedule';
import { Verified } from '../common/RoleIdentity';
import { LineupCard } from '../lineups/LineupCard';
import { ServiceCountdownTimer } from './ServiceCountdownTimer';

interface FullLineupCardProps {
  lineup: ServiceLineup;
  now: Date;
  primary?: boolean;
  onShare: (lineup: ServiceLineup) => void;
}

export function FullLineupCard({ lineup, now, primary, onShare }: FullLineupCardProps) {
  const { openEditLineup } = useWorship();
  const status = getLineupLifecycleStatus(lineup, now);
  const { startDate } = parseServiceDateTime(lineup.service_date, lineup.service_time);
  return (
    <LineupCard
      key={lineup.id}
      entry={{ lineup, status, startDate }}
      next={!!primary && status === 'upcoming'}
      onEdit={() => openEditLineup(lineup.id)}
      onShare={onShare}
    >
      {lineup.theme && <div className="set-meta">Theme · {lineup.theme}</div>}
      {!!lineup.assigned_vocalists?.length && (
        <div className="set-meta">
          <Mic2 />
          <span>
            <span className="sr-only">Vocalists </span>
            {lineup.assigned_vocalists.map((v, index) => (
              <span key={v.id}>
                {index > 0 && ', '}
                {v.name}
                <Verified id={v.id} />
              </span>
            ))}
          </span>
        </div>
      )}
      {primary && <ServiceCountdownTimer lineup={lineup} now={now} />}
    </LineupCard>
  );
}
