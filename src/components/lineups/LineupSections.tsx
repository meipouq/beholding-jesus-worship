import { useState, type ReactNode } from 'react';
import { Check, ChevronDown, Crown, Mic2, type LucideIcon } from 'lucide-react';
import type { TeamMember } from '../../types';
import './lineup-editor.css';

export function Panel({
  title,
  icon: Icon,
  summary,
  children,
  initial = false,
  fixed = false,
}: {
  title: string;
  icon: LucideIcon;
  summary: string;
  children: ReactNode;
  initial?: boolean;
  fixed?: boolean;
}) {
  const [open, setOpen] = useState(initial);
  return (
    <section className="plan-section">
      <h2>
        {fixed ? (
          <span className="plan-fixed">
            <span className="plan-icon">
              <Icon />
            </span>
            <span>
              {title}
              <small>{summary}</small>
            </span>
          </span>
        ) : (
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
        )}
      </h2>
      <div hidden={!fixed && !open} className="plan-content">
        {children}
      </div>
    </section>
  );
}

export function TeamPicker({
  singers,
  leaders,
  vocals,
  onLeaders,
  onVocals,
}: {
  singers: TeamMember[];
  leaders: string[];
  vocals: string[];
  onLeaders: (ids: string[]) => void;
  onVocals: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = singers.filter((person) => vocals.includes(person.id));

  function names(ids: string[], update: (ids: string[]) => void, limit?: number) {
    return (
      <div className="plan-names">
        {singers.map(({ id, name }) => {
          const picked = ids.includes(id);
          return (
            <button
              type="button"
              key={id}
              aria-pressed={picked}
              disabled={!picked && limit !== undefined && ids.length >= limit}
              onClick={() => update(picked ? ids.filter((key) => key !== id) : [...ids, id])}
            >
              {picked && <Check />}
              {name}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="plan-groups">
      <div className="plan-group plan-leaders">
        <div className="plan-group-toggle">
          <Crown />
          <span>
            Worship leaders<small>Choose up to 3. The first person leads.</small>
          </span>
          <b>{leaders.length}/3</b>
        </div>
        {singers.length ? (
          names(leaders, onLeaders, 3)
        ) : (
          <div className="plan-names">Add a worship leader or vocalist to the team directory first.</div>
        )}
      </div>
      <div className="plan-group">
        <button
          type="button"
          aria-expanded={open}
          className="plan-group-toggle"
          onClick={(event) => {
            const button = event.currentTarget;
            setOpen(!open);
            if (!open) requestAnimationFrame(() => button.scrollIntoView({ block: 'nearest' }));
          }}
        >
          <Mic2 />
          <span>
            Vocalists<small>{selected.map((person) => person.name).join(', ') || 'No one selected'}</small>
          </span>
          <b>{selected.length}</b>
          <ChevronDown />
        </button>
        {open && (
          <div className="plan-choices">
            {!singers.length ? (
              <p>No singers in the team directory.</p>
            ) : (
              <>
                <div className="plan-tools">
                  <span>Tap a name to select or remove.</span>
                  <button type="button" onClick={() => onVocals(singers.map((person) => person.id))}>
                    Select all
                  </button>
                  <button type="button" disabled={!vocals.length} onClick={() => onVocals([])}>
                    Clear
                  </button>
                </div>
                {names(vocals, onVocals)}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
