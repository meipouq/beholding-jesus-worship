import type { ReactNode } from 'react';
import { BadgeCheck, Crown, Shield } from 'lucide-react';
import { useWorship } from '../../context/WorshipContext';
import type { AccountRole, LineupSongItem, ServiceLineup } from '../../types';
import './role-identity.css';

type Identity = { id?: string; role?: AccountRole };

function useInsignia({ id, role }: Identity) {
  const { badgeRoles, currentUser, isAuthenticated, isSuperAdmin } = useWorship();
  if (!id || !isAuthenticated) return;
  const resolved =
    role ??
    badgeRoles?.get(id) ??
    (id === currentUser.id ? (isSuperAdmin ? 'super_admin' : currentUser.role) : undefined);
  if (resolved === 'super_admin') return { label: 'Super Admin', style: 'gold' };
  if (resolved === 'admin') return { label: 'Admin', style: 'blue' };
}

export function Verified(props: Identity) {
  const badge = useInsignia(props);
  return badge ? (
    <span
      className={'role-check role-' + badge.style}
      role="img"
      aria-label={badge.label}
      title={badge.label}
    >
      <BadgeCheck aria-hidden="true" />
    </span>
  ) : null;
}

export function AvatarFrame({ children, ...identity }: Identity & { children: ReactNode }) {
  const badge = useInsignia(identity);
  if (!badge) return <>{children}</>;
  const Icon = badge.style === 'gold' ? Crown : Shield;
  return (
    <div className={'role-frame role-' + badge.style}>
      {children}
      <span className="role-pin" aria-label={badge.label} title={badge.label} role="img">
        <Icon aria-hidden="true" />
      </span>
    </div>
  );
}

export function LeaderNames({ lineup, fallback }: { lineup: ServiceLineup; fallback?: string }) {
  if (!lineup.worship_leaders?.length) {
    const name = lineup.worship_leader_name || fallback || '';
    const split = name.search(/, | & /);
    if (split >= 0)
      return (
        <>
          {name.slice(0, split)}
          <Verified id={lineup.worship_leader_id} />
          {name.slice(split)}
        </>
      );
    return (
      <>
        {name}
        <Verified id={lineup.worship_leader_id} />
      </>
    );
  }
  return (
    <>
      {lineup.worship_leaders.map((person, i) => (
        <span key={person.id}>
          {i ? ', ' : ''}
          {person.name}
          <Verified id={person.id} />
        </span>
      ))}
    </>
  );
}

export function SongLead({ song, lineup }: { song: LineupSongItem; lineup: ServiceLineup }) {
  return song.assigned_vocalist_name ? (
    <>
      {song.assigned_vocalist_name}
      <Verified id={song.assigned_vocalist_id} />
    </>
  ) : (
    <LeaderNames lineup={lineup} fallback="Worship Leader" />
  );
}
