import { getSupabase } from '../services/supabase';

export const cues = ['Repeat', 'Build up', 'Soft', 'End song'] as const;
export type Scene = { index: number; cue: string; blank: boolean; theme: number; revision: number };
export type Frame = Scene & { lineup: string; version: string; sent: number; ended: boolean };
export type Host = { key: CryptoKey; publicKey: JsonWebKey; code: string };
const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
const signature = { name: 'ECDSA', hash: 'SHA-256' };
const bytes = (value: string) => new TextEncoder().encode(value);

export async function digest(value: string) {
  const hash = await crypto.subtle.digest('SHA-256', bytes(value));
  return Array.from(new Uint8Array(hash).slice(0, 8), (n) => n.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}
const fingerprint = (key: JsonWebKey) => digest(key.x + '.' + key.y);

// The invite identifies the controller's public key. Only the originating tab holds the signing key.
export async function makeHost(): Promise<Host> {
  const pair = (await crypto.subtle.generateKey(algorithm, false, ['sign', 'verify'])) as CryptoKeyPair;
  const publicKey = await crypto.subtle.exportKey('jwk', pair.publicKey);
  return { key: pair.privateKey, publicKey, code: await fingerprint(publicKey) };
}
type Envelope = { publicKey: JsonWebKey; data: string; proof: number[] };
async function seal(host: Host, frame: Frame): Promise<Envelope> {
  const data = JSON.stringify(frame);
  const proof = await crypto.subtle.sign(signature, host.key, bytes(data));
  return { data, proof: Array.from(new Uint8Array(proof)), publicKey: host.publicKey };
}
export async function readFrame(message: Envelope, code: string): Promise<Frame | undefined> {
  try {
    if (
      !message ||
      typeof message.data !== 'string' ||
      message.data.length > 2000 ||
      message.proof?.length !== 64
    )
      return;
    if ((await fingerprint(message.publicKey)) !== code) return;
    const key = await crypto.subtle.importKey('jwk', message.publicKey, algorithm, false, ['verify']);
    if (!(await crypto.subtle.verify(signature, key, new Uint8Array(message.proof), bytes(message.data))))
      return;
    const f = JSON.parse(message.data);
    if (
      Number.isSafeInteger(f.index) &&
      f.index >= 0 &&
      Number.isSafeInteger(f.sent) &&
      Math.abs(Date.now() - f.sent) < 120000
    )
      return f;
  } catch {
    return;
  }
}

export function connect(
  code: string,
  host: Host | null,
  events: {
    receive: (frame: Frame) => void;
    status: (online: boolean) => void;
    count: (n: number) => void;
  }
) {
  const topic = 'worship-stage-' + code;
  const db = getSupabase();
  const channel = db?.channel(topic, { config: { broadcast: { self: false } } });
  const local = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(topic) : null;
  let closed = false,
    online = false,
    last = 0,
    lastSent = 0;
  let scene: Omit<Frame, 'sent' | 'ended'> | undefined;
  let ending = false;
  const peers = new Map<string, number>();
  const device = crypto.randomUUID();
  function send(event: string, payload: object) {
    local?.postMessage({ event, payload });
    if (online) void channel?.send({ type: 'broadcast', event, payload }).catch(() => events.status(false));
  }
  async function publish(ended = false) {
    if (!host || !scene || closed || (ending && !ended)) return;
    const sent = Math.max(Date.now(), lastSent + 1);
    lastSent = sent;
    const envelope = await seal(host, { ...scene, sent, ended });
    if (!closed && sent === lastSent) send('scene', envelope);
  }
  async function accept(event: string, payload: any) {
    if (closed) return;
    if (event === 'peer' && host && typeof payload?.device === 'string') {
      const fresh = !peers.has(payload.device);
      if (payload.left) peers.delete(payload.device);
      else peers.set(payload.device, Date.now());
      events.count(peers.size);
      if (fresh && !payload.left) void publish();
    }
    if (event === 'scene' && !host) {
      const frame = await readFrame(payload, code);
      if (frame && !closed && frame.sent > last) {
        last = frame.sent;
        events.receive(frame);
      }
    }
  }
  function pulse() {
    if (closed) return;
    if (host) {
      peers.forEach((seen, id) => {
        if (Date.now() - seen > 15000) peers.delete(id);
      });
      events.count(peers.size);
      void publish();
    } else send('peer', { device });
  }
  if (local) local.onmessage = (e) => void accept(e.data.event, e.data.payload);
  channel
    ?.on('broadcast', { event: 'scene' }, ({ payload }) => void accept('scene', payload))
    .on('broadcast', { event: 'peer' }, ({ payload }) => void accept('peer', payload))
    .subscribe((state) => {
      if (closed) return;
      online = state === 'SUBSCRIBED';
      events.status(online);
      if (online) pulse();
    });
  pulse();
  const timer = setInterval(pulse, 4000);
  window.addEventListener('focus', pulse);
  return {
    update(next: typeof scene) {
      scene = next;
      void publish();
    },
    async end() {
      ending = true;
      await publish(true);
    },
    close() {
      if (!host) send('peer', { device, left: true });
      closed = true;
      clearInterval(timer);
      window.removeEventListener('focus', pulse);
      local?.close();
      if (channel) void db?.removeChannel(channel);
    },
  };
}
