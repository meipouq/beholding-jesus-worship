import { useState, useEffect, useRef } from 'react';
import { X, CalendarDays, Check } from 'lucide-react';
import {
  availabilityDraft,
  availabilityInfo,
  descriptions,
  localDay,
  type Availability,
} from '../../utils/availability';
import type { TeamMember } from '../../types';
import './availability.css';

const statuses = Object.keys(descriptions) as Array<keyof typeof descriptions>;
export function AvailabilityFields({
  value,
  onChange,
}: {
  value: Availability;
  onChange: (v: Availability) => void;
}) {
  const start = value.availability_start;
  const end = value.availability_end;
  return (
    <div className="availability-fields">
      <div className="availability-options" role="group" aria-label="Availability status">
        {statuses.map((item, i) => (
          <button
            type="button"
            key={item}
            title={descriptions[item]}
            aria-pressed={value.availability === item}
            onClick={() => onChange({ ...value, availability: item })}
          >
            <i data-tone={i} />
            {item}
            {item === value.availability && <Check size={14} />}
          </button>
        ))}
      </div>
      <p aria-live="polite">{descriptions[availabilityInfo(value).status]}</p>
      <label className="availability-toggle">
        <input
          type="checkbox"
          checked={!!start}
          onChange={(e) => {
            const day = e.target.checked ? localDay() : null;
            onChange({ ...value, availability_start: day, availability_end: day });
          }}
        />
        Set a date or date range
      </label>
      {start && (
        <>
          <div className="availability-dates">
            <label>
              From
              <input
                type="date"
                required
                value={start}
                onChange={(e) => {
                  const day = e.target.value;
                  if (day)
                    onChange({
                      ...value,
                      availability_start: day,
                      availability_end: !end || end === start || end < day ? day : end,
                    });
                }}
              />
            </label>
            <label>
              Through
              <input
                required
                type="date"
                min={start}
                value={end || ''}
                onChange={(e) => onChange({ ...value, availability_end: e.target.value })}
              />
            </label>
          </div>
          <p>Use the same date for one day. Outside these dates you’ll show as Available.</p>
        </>
      )}
      <label>
        Team note <span>(optional)</span>
        <textarea
          rows={2}
          maxLength={240}
          value={value.availability_note || ''}
          onChange={(e) => onChange({ ...value, availability_note: e.target.value || null })}
          placeholder="For example, available after 4 pm"
        />
      </label>
      <p>Visible to the team. Leave out private details.</p>
    </div>
  );
}

export function AvailabilityDialog({
  member,
  save,
  close,
}: {
  member: TeamMember;
  save: (m: TeamMember) => Promise<boolean>;
  close: () => void;
}) {
  const [value, setValue] = useState(() => availabilityDraft(member));
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="profile-dialog"
      aria-labelledby="availability-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        className="availability-dialog"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          try {
            if (await save({ ...member, ...value })) close();
          } finally {
            setBusy(false);
          }
        }}
      >
        <header>
          <CalendarDays size={21} />
          <h2 id="availability-title">My availability</h2>
          <button type="button" aria-label="Close availability" disabled={busy} onClick={close}>
            <X size={19} />
          </button>
        </header>
        <fieldset disabled={busy}>
          <AvailabilityFields value={value} onChange={setValue} />
          <button className="availability-submit" type="submit">
            {busy ? 'Saving…' : 'Save availability'}
          </button>
        </fieldset>
      </form>
    </dialog>
  );
}

export function AvailabilityBadge({ member }: { member: TeamMember }) {
  const [today, setToday] = useState(() => localDay());
  useEffect(() => {
    const id = setInterval(() => setToday(localDay()), 30000);
    return () => clearInterval(id);
  }, []);
  const info = availabilityInfo(member, today);
  return (
    <>
      <span className="availability-status" title={info.description}>
        <i data-tone={statuses.indexOf(info.current)} />
        {info.current}
      </span>
      {(info.period || info.note) && (
        <div className="basis-full text-[11px] text-[#c5b9a9] break-words min-w-0">
          {info.period && (
            <div className="text-[#edbd68]" title={descriptions[info.status]}>
              {info.future ? 'Upcoming · ' + info.status + ' · ' : ''}
              {info.period}
            </div>
          )}
          {info.note && <div className="whitespace-pre-wrap [overflow-wrap:anywhere]">{info.note}</div>}
        </div>
      )}
    </>
  );
}
