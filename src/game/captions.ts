// Broadcast captions built from actual race events. Phase 4 replaces this with
// the voiced commentary system; the event -> line mapping stays the same shape.

import type { RaceEvent, RaceSetup } from '../sim/types';

export interface Caption {
  id: number;
  text: string;
  tone: 'info' | 'hot' | 'player';
}

let nextId = 1;

export function captionFor(e: RaceEvent, setup: RaceSetup, playerTrap: number | null): Caption | null {
  const name = (trap?: number) => {
    const entry = setup.entries.find((x) => x.trap === trap);
    return entry ? `${entry.dog.name.toUpperCase()} (${trap})` : '';
  };
  const mine = e.trap === playerTrap;
  const make = (text: string, tone: Caption['tone'] = 'info'): Caption => ({ id: nextId++, text, tone: mine && tone === 'info' ? 'player' : tone });
  switch (e.kind) {
    case 'trapsOpen': return make("THE TRAPS ARE UP — THEY'RE AWAY!", 'hot');
    case 'fastBreak': return make(`${name(e.trap)} FLIES OUT OF THE BOXES!`);
    case 'slowBreak': return make(`${name(e.trap)} MISSES THE BREAK!`);
    case 'firstBend': return make(`${name(e.trap)} LEADS INTO THE FIRST BEND`);
    case 'leaderChange': return make(`${name(e.trap)} TAKES THE LEAD!`, 'hot');
    case 'checked': return mine ? make(`${name(e.trap)} IS CHECKED IN TRAFFIC`) : null;
    case 'bump': return mine || e.other === playerTrap ? make(`BUMPING! ${name(e.trap)} AND ${name(e.other)} COLLIDE`) : null;
    case 'wide': return mine ? make(`${name(e.trap)} RUNS WIDE ON THE BEND`) : null;
    case 'overtake': return make(`${name(e.trap)} MOVES INTO THE PLACES`);
    case 'homeStraight': return make(`INTO THE HOME STRAIGHT — ${name(e.trap)} IN FRONT!`, 'hot');
    case 'lateCharge': return make(`HERE COMES ${name(e.trap)} WITH A LATE CHARGE!`, 'hot');
    case 'burst': return mine ? make('FINAL BURST!', 'player') : null;
    case 'ignored': return mine ? make(`${name(e.trap)} ISN'T LISTENING…`) : null;
    case 'photoFinish': return make('PHOTO FINISH!', 'hot');
    case 'upset': return make(`UPSET! ${name(e.trap)} STUNS THE FIELD!`, 'hot');
    case 'record': return make(`TRACK RECORD! ${e.value?.toFixed(2)}s`, 'hot');
    case 'finish': return e.value === 1 ? make(`${name(e.trap)} WINS!`, 'hot') : null;
    default: return null;
  }
}
