import { useEffect, useState } from 'react';
import { kennel, useKennel } from '../game/kennel';
import { resolveEncounter, type Encounter } from '../game/encounters';
import { Face } from './Face';
import { hushNpc, nameClips, numberClips, playNpc } from '../audio/npcVoice';
import { findDog } from '../game/kennel';

// Paddock encounters (docs/ENCOUNTERS.md): whoever turned up at the kennel gate, their pitch, and
// your choice. After choosing, the card shows what happened.

const KICKER: Record<Encounter['kind'], string> = {
  prince: 'A ROYAL VISITOR', friend: 'A FRIENDLY FACE', scammer: 'A SHADY OFFER', thief: 'TROUBLE AT THE KENNEL',
  admirer: 'AN ADMIRER', mentor: 'AN OLD HAND', wager: 'A SIDE WAGER',
};

export function EncounterCard() {
  const k = useKennel();
  const e = k.encounters?.pending ?? null;
  const [done, setDone] = useState<{ e: Encounter; text: string } | null>(null);
  const show = done?.e ?? e;
  // The visitor speaks as the card opens (their recorded voice; silent until recorded).
  useEffect(() => {
    if (!e) return;
    void playNpc(greeting(e, findDog(k, e.dogId ?? '')?.name ?? ''));
    return () => hushNpc();
  }, [e?.day, e?.kind]);
  if (!show) return null;
  const choose = (id: string) => {
    let text = '';
    const was = e!;
    kennel.update((s) => { text = resolveEncounter(s, id); });
    setDone({ e: was, text });
    const reply = was.kind === 'prince' ? (id === 'decline' ? 'prince-decline' : /haggle/.test(text) ? 'prince-nohaggle' : 'prince-deal')
      : was.kind === 'scammer' && id === 'stewards' && /catch/.test(text) ? 'zizi-caught' : null;
    hushNpc();
    if (reply) void playNpc([reply]);
  };
  return (
    <div className="modal encounter-modal" role="dialog" aria-label={KICKER[show.kind]}>
      <div className={`modal-card encounter-card kind-${show.kind}`}>
        <div className="kicker">{KICKER[show.kind]}</div>
        <div className="encounter-top">
          <Face id={show.face} size={112} title={show.name} />
          <div>
            <h2>{show.name}</h2>
            {!done && <p className="encounter-text">{show.text}</p>}
          </div>
        </div>
        {done ? (
          <>
            <p className="encounter-text outcome">{done.text}</p>
            <button className="btn-start" onClick={() => setDone(null)}>CARRY ON</button>
          </>
        ) : (
          <div className="encounter-choices">
            {show.choices.map((c, i) => (
              <button key={c.id} className={i === 0 ? 'btn-start' : 'btn-ghost'} disabled={/· (\d[\d,]*) cr/.test(c.label) && k.credits < Number(c.label.match(/· (\d[\d,]*) cr/)![1].replace(/,/g, '')) && !c.label.startsWith('Sell')} onClick={() => choose(c.id)}>{c.label}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** The clips a visitor says as they arrive (src/data/npcVoices.json). */
function greeting(e: Encounter, dogName: string): string[] {
  switch (e.kind) {
    case 'prince': {
      const name = nameClips(dogName);
      return [...(name ? [...name, 'prince-offer'] : ['prince-offer-generic']), 'prince-price', ...numberClips(e.amount ?? 0), 'num-credits', 'prince-close'];
    }
    case 'scammer': return [`zizi-intro-${e.day % 2}`, `zizi-product-${e.product ?? 0}`, 'zizi-price'];
    case 'wager': return [`wager-${e.side}-${e.stake}`];
    case 'admirer': return [`${e.voice ?? 'admirerF'}-0`];
    case 'friend': return ['friend-0'];
    case 'mentor': return ['professor-0'];
    default: return [];
  }
}

