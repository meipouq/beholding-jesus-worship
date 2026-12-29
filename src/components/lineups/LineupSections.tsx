import { useState, type ReactNode } from 'react';
import { Check, ChevronDown, Crown, Guitar, Mic2, MonitorPlay, type LucideIcon } from 'lucide-react';
import type { TeamMember } from '../../types';
import { classifyMemberGroup } from '../../utils/teamRoles';
import { Verified } from '../common/RoleIdentity';
import './lineup-editor.css';

export function Panel({
  title,
  icon: Icon,
  summary,
  children,
  initial = false,
}: {
  title: string;
  icon: LucideIcon;
  summary: string;
  children: ReactNode;
  initial?: boolean;
}) {
  const [open, setOpen] = useState(initial);
  return (
    <section className="plan-section">
      <h2>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="plan-icon">
            <Icon />
          </span>
          <span>
            {title}
            <small>{summary}</small>
          </span>
          <ChevronDown />
        </button>
      </h2>
      <div hidden={!open} className="plan-content">
        {children}
      </div>
    </section>
  );
}

function Face({ person }: { person: TeamMember }) {
  return (
    <span className="plan-face" aria-hidden="true">
      {person.name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0])
        .join('')}
      {person.avatar?.includes('/') && (
        <img loading="lazy" src={person.avatar} alt="" onError={(e) => (e.currentTarget.hidden = true)} />
      )}
    </span>
  );
}

type Group = 'leaders' | 'vocals' | 'band' | 'media';
type GroupConfig = {
  id: Group;
  title: string;
  icon: LucideIcon;
  people: TeamMember[];
  ids: string[];
  update: (ids: string[]) => void;
};

export function TeamPicker({
  members,
  leaders,
  vocals,
  crew,
  onLeaders,
  onVocals,
  onCrew,
}: {
  members: TeamMember[];
  leaders: string[];
  vocals: string[];
  crew: string[];
  onLeaders: (ids: string[]) => void;
  onVocals: (ids: string[]) => void;
  onCrew: (ids: string[]) => void;
}) {
  const [active, setActive] = useState<Group | null>(null);
  const media = members.filter((m) => classifyMemberGroup(m) === 'tech');
  const band = members.filter(
    (m) => classifyMemberGroup(m) === 'musician' || (crew.includes(m.id) && !media.includes(m))
  );
  function crewGroup(people: TeamMember[]) {
    const inGroup = (id: string) => people.some((p) => p.id === id);
    return {
      people,
      ids: crew.filter(inGroup),
      update: (ids: string[]) => onCrew([...crew.filter((id) => !inGroup(id)), ...ids]),
    };
  }
  const groups: GroupConfig[] = [
    {
      id: 'leaders',
      title: 'Worship leaders',
      icon: Crown,
      people: members,
      ids: leaders,
      update: onLeaders,
    },
    {
      id: 'vocals',
      title: 'Vocalists',
      icon: Mic2,
      people: members.filter((m) => m.vocal_range !== 'Instrumentalist' || vocals.includes(m.id)),
      ids: vocals,
      update: onVocals,
    },
    { id: 'band', title: 'Musicians', icon: Guitar, ...crewGroup(band) },
    { id: 'media', title: 'Media team', icon: MonitorPlay, ...crewGroup(media) },
  ];
  return (
    <div className="plan-groups">
      {groups.map(({ id, title, icon: Icon, people, ids, update }) => {
        const open = active === id;
        const limited = id === 'leaders';
        const selected = ids
          .map((key) => people.find((p) => p.id === key))
          .filter((p): p is TeamMember => !!p);
        return (
          <div key={id} className="plan-group">
            <button
              type="button"
              aria-expanded={open}
              className="plan-group-toggle"
              onClick={(event) => {
                const button = event.currentTarget;
                setActive(open ? null : id);
                if (!open) requestAnimationFrame(() => button.scrollIntoView({ block: 'nearest' }));
              }}
            >
              <Icon />
              <span>
                {title}
                <small>
                  {selected.length
                    ? selected.map((p) => p.name).join(', ')
                    : limited
                      ? 'Choose 1 to 3 leaders'
                      : 'No one selected'}
                </small>
              </span>
              {!open && selected.length > 0 && (
                <span className="plan-stack">
                  {selected.slice(0, 3).map((p) => (
                    <Face key={p.id} person={p} />
                  ))}
                </span>
              )}
              <b>
                {selected.length}
                {limited ? '/3' : ''}
              </b>
              <ChevronDown />
            </button>
            {open && (
              <div className="plan-choices">
                {people.length === 0 ? (
                  <p>No matching members in the team directory.</p>
                ) : (
                  <>
                    <div className="plan-tools">
                      <span>
                        {limited ? 'First selected leads the service.' : 'Tap a name to select or remove.'}
                      </span>
                      {!limited && (
                        <button type="button" onClick={() => update(people.map((p) => p.id))}>
                          Select all
                        </button>
                      )}
                      <button type="button" disabled={!ids.length} onClick={() => update([])}>
                        Clear
                      </button>
                    </div>
                    <div className="plan-people">
                      {people.map((person) => {
                        const picked = ids.includes(person.id);
                        const available = person.availability === 'Available';
                        return (
                          <button
                            type="button"
                            key={person.id}
                            aria-pressed={picked}
                            disabled={limited && !picked && ids.length >= 3}
                            onClick={() =>
                              update(picked ? ids.filter((key) => key !== person.id) : [...ids, person.id])
                            }
                          >
                            <Face person={person} />
                            <span>
                              {person.name}
                              <Verified id={person.id} />
                              <small>{id === 'vocals' ? person.vocal_range : person.role_title}</small>
                              {person.availability && (
                                <small className={available ? 'plan-free' : 'plan-away'}>
                                  {person.availability}
                                </small>
                              )}
                            </span>
                            {picked && <Check />}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
