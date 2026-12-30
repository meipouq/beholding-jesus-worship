import { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';

type Notice = { message: string; tone: 'success' | 'warning' | 'error' };
const eventName = 'worship:notice';

export function notify(message: string, tone: Notice['tone'] = 'error') {
  window.dispatchEvent(new CustomEvent<Notice>(eventName, { detail: { message, tone } }));
}

export function ToastRegion() {
  const [queue, setQueue] = useState<Notice[]>([]);
  const [paused, setPaused] = useState(false);
  const current = queue[0];
  const dismiss = () => setQueue((items) => items.slice(1));

  useEffect(() => {
    const receive = (event: Event) => {
      const notice = (event as CustomEvent<Notice>).detail;
      setQueue((items) => [...items, notice]);
    };
    window.addEventListener(eventName, receive);
    return () => window.removeEventListener(eventName, receive);
  }, []);

  useEffect(() => {
    if (!current || paused) return;
    const timer = window.setTimeout(dismiss, current.tone === 'success' ? 4500 : 10000);
    return () => window.clearTimeout(timer);
  }, [current, paused]);

  if (!current) return null;
  const success = current.tone === 'success';
  const Icon = success ? CheckCircle2 : AlertCircle;
  return (
    <div
      className="app-notice no-print"
      data-tone={current.tone}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <Icon aria-hidden="true" />
      <span role={success ? 'status' : 'alert'}>{current.message}</span>
      <button
        aria-label="Dismiss notification"
        onClick={() => {
          setPaused(false);
          dismiss();
        }}
      >
        <X />
      </button>
    </div>
  );
}
