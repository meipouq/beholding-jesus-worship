import { Clock } from 'lucide-react';
import type { ServiceLineup } from '../../types';
import { calculateServiceCountdown } from '../../utils/serviceSchedule';

export function ServiceCountdownTimer({ lineup, now }: { lineup: ServiceLineup; now: Date }) {
  const { days, hours, minutes, seconds, isOngoing, isExpired } = calculateServiceCountdown(lineup, now);
  if (isExpired) return null;
  const time = [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
  return (
    <div className="set-meta set-countdown" role="timer">
      <Clock />
      {isOngoing ? 'Ends in' : 'Starts in'}
      <strong>
        {days > 0 && days + 'd '}
        {time}
      </strong>
    </div>
  );
}
