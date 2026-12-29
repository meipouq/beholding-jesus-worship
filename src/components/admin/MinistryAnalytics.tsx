import { useMemo, useState } from 'react';
import { Users, Music2, CalendarCheck, UserCheck } from 'lucide-react';
import { useWorship } from '../../context/WorshipContext';
import { classifyMemberGroup, TEAM_GROUP_META, type TeamRoleGroup } from '../../utils/teamRoles';
import { monthWindow, summarize } from './analytics';
import { Verified } from '../common/RoleIdentity';
import './analytics.css';

type Person = { id: string; name: string; role_title: string; hasAuthAccount: boolean };
const colors = ['#edbd6c', '#8dcabc', '#ae9fe1', '#82b9e9'];
const monthLabel = (key: string) =>
  new Date(key + '-01T12:00:00').toLocaleDateString('en', { month: 'short', year: 'numeric' });

export function MinistryAnalytics({ people, accountsReady }: { people: Person[]; accountsReady: boolean }) {
  const { lineups, members, isAdmin } = useWorship();
  const [range, setRange] = useState(6);
  const [focus, setFocus] = useState('');
  const [sort, setSort] = useState('most');
  const [search, setSearch] = useState('');
  const [allSongs, setAllSongs] = useState(false);
  const now = new Date();
  const months = monthWindow(now, range);
  const selected = months.includes(focus) ? focus : '';
  const totals = useMemo(() => summarize(lineups, months), [lineups, range, months[range - 1]]);
  const stats = selected ? summarize(lineups, [selected]) : totals;
  if (!isAdmin) return null;

  const roster = people.map((person) => ({ ...person, count: stats.appearances.get(person.id) ?? 0 }));
  const active = roster.filter((p) => p.count > 0).length;
  const rows = roster
    .filter(
      (p) => p.name.toLowerCase().includes(search.trim().toLowerCase()) && (sort !== 'none' || p.count === 0)
    )
    .sort(
      (a, b) => (sort === 'most' ? b.count - a.count : a.count - b.count) || a.name.localeCompare(b.name)
    );
  const peak = Math.max(1, ...totals.timeline.values());
  const groups = (Object.keys(TEAM_GROUP_META) as TeamRoleGroup[]).map((group, i) => ({
    name: TEAM_GROUP_META[group].badgeLabel,
    color: colors[i],
    count: members.filter((p) => classifyMemberGroup(p) === group).length,
  }));
  const cards = [
    {
      label: 'Team members',
      value: people.length,
      hint: accountsReady ? people.filter((p) => p.hasAuthAccount).length + ' registered' : 'Directory only',
      Icon: Users,
    },
    {
      label: 'Services',
      value: stats.services,
      hint: stats.scheduled + ' other scheduled lineups',
      Icon: CalendarCheck,
    },
    {
      label: 'Members scheduled',
      value: active,
      hint: people.length - active + ' without assignments',
      Icon: UserCheck,
    },
    { label: 'Unique songs', value: stats.songs.length, hint: 'Across completed sets', Icon: Music2 },
  ];
  return (
    <section className="insights" aria-label="Ministry analytics">
      <div className="insight-range">
        <strong aria-live="polite">
          {selected ? monthLabel(selected) : monthLabel(months[0]) + ' – ' + monthLabel(months[range - 1])}
        </strong>
        <div>
          {[3, 6, 12].map((n) => (
            <button
              key={n}
              aria-pressed={n === range && !selected}
              onClick={() => {
                setRange(n);
                setFocus('');
              }}
            >
              {n} months
            </button>
          ))}
        </div>
      </div>
      <div className="insight-metrics">
        {cards.map(({ label, value, hint, Icon }, i) => (
          <article key={label}>
            <Icon style={{ color: colors[i] }} />
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{hint}</small>
          </article>
        ))}
      </div>
      <div className="insight-panels">
        <article>
          <h2>Service trends</h2>
          <p>Completed lineups by month. Select a month to filter.</p>
          <div className="insight-chart">
            {[...totals.timeline].map(([key, count]) => (
              <button
                key={key}
                aria-pressed={key === selected}
                aria-label={monthLabel(key) + ', ' + count + ' services'}
                onClick={() => setFocus(selected === key ? '' : key)}
              >
                <b>{count}</b>
                <i style={{ height: count ? (count / peak) * 95 : 2 }} />
                <span>{monthLabel(key).split(' ')[0]}</span>
              </button>
            ))}
          </div>
          {selected && (
            <button className="insight-link" onClick={() => setFocus('')}>
              Show all {range} months
            </button>
          )}
        </article>
        <article>
          <h2>Ministry teams</h2>
          <p>Current directory by primary role</p>
          <div className="insight-distribution">
            {groups.map((g) => (
              <i key={g.name} style={{ background: g.color, flex: g.count }} />
            ))}
          </div>
          {groups.map((g) => (
            <div key={g.name} className="insight-group">
              <i style={{ background: g.color }} />
              {g.name}
              <b>{g.count}</b>
            </div>
          ))}
        </article>
        <article>
          <h2>Serving balance</h2>
          <p>Completed services per current team member</p>
          <div className="insight-filters">
            <input
              value={search}
              placeholder="Find a member"
              aria-label="Find a member"
              onChange={(e) => setSearch(e.target.value)}
            />
            <select value={sort} aria-label="Serving order" onChange={(e) => setSort(e.target.value)}>
              <option value="most">Most scheduled</option>
              <option value="least">Least scheduled</option>
              <option value="none">Unscheduled</option>
            </select>
          </div>
          <div className="insight-scroll">
            {rows.map((p) => (
              <div key={p.id} className="insight-entry">
                <div>
                  {p.name}
                  <Verified id={p.id} />
                  <small>{p.role_title}</small>
                </div>
                <meter min={0} max={stats.services || 1} value={p.count} aria-label={p.name + ' services'} />
                <b>{p.count}</b>
              </div>
            ))}
            {!rows.length && <p>No members match this filter.</p>}
          </div>
        </article>
        <article>
          <h2>Top songs</h2>
          <p>Ranked by number of completed services</p>
          <div className="insight-scroll">
            {stats.songs.slice(0, allSongs ? undefined : 5).map((song, i) => (
              <div className="insight-entry" key={song.id}>
                <em>{String(i + 1).padStart(2, '0')}</em>
                <div>
                  {song.title}
                  <small>{song.artist}</small>
                </div>
                <b>{song.count}</b>
              </div>
            ))}
            {!stats.songs.length && <p>No songs recorded for this period.</p>}
          </div>
          {stats.songs.length > 5 && (
            <button className="insight-link" onClick={() => setAllSongs(!allSongs)}>
              {allSongs ? 'Show top five' : 'Show all ' + stats.songs.length + ' songs'}
            </button>
          )}
        </article>
      </div>
      <p>
        Each person and song counts once per completed lineup. Assignments don’t confirm attendance.
        Co-leaders saved by name alone may be missing from the counts. Team size and roles reflect today’s
        directory.
      </p>
    </section>
  );
}
