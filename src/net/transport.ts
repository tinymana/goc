// Message transport for a race room: Supabase Realtime broadcast + presence in
// production, an in-memory hub for tests (and ?net=local for two tabs on one machine).

import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './config';

export interface Member {
  ownerId: string;
  name: string;
  role: 'racer' | 'spectator';
}

export interface Transport {
  send(event: string, payload: Record<string, unknown>): void;
  on(event: string, cb: (payload: Record<string, unknown>) => void): void;
  /** Members currently connected to the room (including me). */
  members(): Member[];
  onMembers(cb: (m: Member[]) => void): void;
  close(): void;
}

// ------------------------------------------------------------ Supabase Realtime

export async function realtimeTransport(roomId: string, me: Member): Promise<Transport> {
  const handlers = new Map<string, ((p: Record<string, unknown>) => void)[]>();
  const memberCbs: ((m: Member[]) => void)[] = [];
  let current: Member[] = [me];
  const ch: RealtimeChannel = supabase().channel(`goc-room-${roomId}`, {
    config: { broadcast: { self: false, ack: false }, presence: { key: me.ownerId } },
  });
  ch.on('broadcast', { event: '*' }, (msg) => {
    for (const cb of handlers.get(msg.event) ?? []) cb((msg.payload ?? {}) as Record<string, unknown>);
  });
  ch.on('presence', { event: 'sync' }, () => {
    const state = ch.presenceState() as Record<string, Member[]>;
    current = Object.values(state).map((v) => v[0]).filter(Boolean);
    memberCbs.forEach((cb) => cb(current));
  });
  await new Promise<void>((resolve) => {
    const t = setTimeout(resolve, 6000);
    ch.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await ch.track(me);
        clearTimeout(t);
        resolve();
      }
    });
  });
  return {
    send: (event, payload) => void ch.send({ type: 'broadcast', event, payload }),
    on: (event, cb) => handlers.set(event, [...(handlers.get(event) ?? []), cb]),
    members: () => current,
    onMembers: (cb) => memberCbs.push(cb),
    close: () => void supabase().removeChannel(ch),
  };
}

// ------------------------------------------------------------ in-memory (tests)

/** A room on one machine: every transport created from the same hub hears the others. */
export class MemoryHub {
  private peers: { me: Member; deliver: (event: string, p: Record<string, unknown>) => void; membersChanged: () => void }[] = [];
  /** Messages are delivered after `latency` ms (0 = next microtask), in order per sender. */
  constructor(public latency = 0) {}

  transport(me: Member): Transport {
    const handlers = new Map<string, ((p: Record<string, unknown>) => void)[]>();
    const memberCbs: ((m: Member[]) => void)[] = [];
    const peer = {
      me,
      deliver: (event: string, p: Record<string, unknown>) => {
        for (const cb of handlers.get(event) ?? []) cb(structuredClone(p));
      },
      membersChanged: () => memberCbs.forEach((cb) => cb(this.peers.map((x) => x.me))),
    };
    this.peers.push(peer);
    this.peers.forEach((p) => p.membersChanged());
    return {
      send: (event, payload) => {
        for (const p of this.peers) {
          if (p === peer) continue;
          if (this.latency > 0) setTimeout(() => p.deliver(event, payload), this.latency);
          else queueMicrotask(() => p.deliver(event, payload));
        }
      },
      on: (event, cb) => handlers.set(event, [...(handlers.get(event) ?? []), cb]),
      members: () => this.peers.map((p) => p.me),
      onMembers: (cb) => memberCbs.push(cb),
      close: () => {
        this.peers = this.peers.filter((p) => p !== peer);
        this.peers.forEach((p) => p.membersChanged());
      },
    };
  }
}
