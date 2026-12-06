import { useState } from 'react';
import { act } from '../game/act';
import gameData from '../data';
import { KENNEL_RULES as K, rating, useKennel, type KennelDog, type OwnerProfile } from '../game/kennel';
import { DISTANCE_NAMES, bestTrip } from '../game/racing';
import { NATIONS, currentOwner, flag } from '../net/account';
import { Crest } from './Crest';
import { FACE_COUNT, Face } from './Face';
import { DogViewer, CoatSwatch } from './DogViewer';
import { StatBars, ageLabel } from './KennelScreen';
import { scoutStars } from './LitterChooser';

// A new owner: who you are (name, kennel, flag, colours, crest), then your first dog, chosen from three.

export interface OwnerDraft { owner: OwnerProfile; kennelName: string }

export function OwnerForm({ draft, onChange }: { draft: OwnerDraft; onChange: (d: OwnerDraft) => void }) {
  const o = draft.owner;
  const set = (p: Partial<OwnerProfile>) => onChange({ ...draft, owner: { ...o, ...p } });
  return (
    <div className="owner-form">
      <div className="owner-preview">
        {o.face !== undefined && <Face id={o.face} size={72} title="Your portrait" />}
        <Crest owner={o} size={o.face !== undefined ? 60 : 84} />
        <div>
          <b>{draft.kennelName || 'Your kennel'}</b>
          <span>{flag(o.nation)} {o.name || 'Owner'}</span>
        </div>
      </div>
      <label className="field">
        <span>YOUR NAME</span>
        <input value={o.name} maxLength={20} placeholder="e.g. Sam" onChange={(e) => set({ name: e.target.value })} />
      </label>
      <div className="field">
        <span>YOUR PORTRAIT</span>
        <div className="face-picks" role="radiogroup" aria-label="Portrait">
          {Array.from({ length: FACE_COUNT }, (_, i) => (
            <button key={i} role="radio" aria-checked={o.face === i} aria-label={`Portrait ${i + 1}`} className={`face-pick ${o.face === i ? 'on' : ''}`} onClick={() => set({ face: i })}>
              <Face id={i} size={52} />
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span>KENNEL NAME</span>
        <input value={draft.kennelName} maxLength={24} placeholder="e.g. Moonrise Kennels" onChange={(e) => onChange({ ...draft, kennelName: e.target.value })} />
        <small>Pups you breed often carry its first word.</small>
      </label>
      <div className="field">
        <span>KENNEL PREFIX</span>
        <div className="prefix-picks" role="radiogroup" aria-label="Kennel prefix">
          {gameData.names.prefixes.map((p) => (
            <button key={p} role="radio" aria-checked={o.prefix === p} className={`prefix-pick ${o.prefix === p ? 'on' : ''}`} onClick={() => set({ prefix: p })}>{p}</button>
          ))}
        </div>
        <small>Your homebred pups carry it, like real greyhound kennels{o.prefix ? `: ${o.prefix} Comet, ${o.prefix} Biscuit…` : '.'}</small>
      </div>
      <label className="field">
        <span>HOME COUNTRY</span>
        <select value={o.nation} onChange={(e) => set({ nation: e.target.value })}>
          {NATIONS.map(([code, name]) => <option key={code} value={code}>{flag(code)} {name}</option>)}
        </select>
      </label>
      <div className="field">
        <span>KENNEL COLOURS</span>
        {[0, 1].map((slot) => (
          <div key={slot} className="swatches" role="radiogroup" aria-label={slot ? 'Second colour' : 'First colour'}>
            {K.owner.colours.map((c) => (
              <button key={c} role="radio" aria-checked={o.colours[slot] === c} className={`swatch ${o.colours[slot] === c ? 'on' : ''}`} style={{ background: c }}
                onClick={() => set({ colours: (slot ? [o.colours[0], c] : [c, o.colours[1]]) as [string, string] })} />
            ))}
          </div>
        ))}
      </div>
      <div className="field">
        <span>CREST</span>
        <div className="crest-picks" role="radiogroup" aria-label="Crest">
          {K.owner.crests.map((c) => (
            <button key={c} role="radio" aria-checked={o.crest === c} className={`crest-pick ${o.crest === c ? 'on' : ''}`} onClick={() => set({ crest: c })} aria-label={c}>
              <Crest owner={{ ...o, crest: c }} size={36} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function defaultDraft(name: string): OwnerDraft {
  const online = currentOwner();
  return {
    owner: { name: online?.name ?? '', nation: online?.nationality ?? 'GB', colours: ['#1e63d6', '#ffd23f'], crest: 'paw', prefix: gameData.names.prefixes[Math.floor(Math.random() * gameData.names.prefixes.length)] },
    kennelName: name,
  };
}

function StarterCard({ d, picked, onPick }: { d: KennelDog; picked: boolean; onPick: () => void }) {
  const st = gameData.styles[d.runningStyle];
  return (
    <button className={`starter-card ${picked ? 'on' : ''}`} onClick={onPick} aria-pressed={picked}>
      <div className="starter-head">
        <b>{d.sex === 'dog' ? '♂' : '♀'} {d.name}</b>
        <span><CoatSwatch look={d.look} size={14} /> {d.look.name}</span>
      </div>
      <p className="fine">{ageLabel(d.ageMonths)} · {st.name} · {gameData.personalities[d.personality].name}</p>
      <p className="fine gold">Rating {rating(d)} · {scoutStars(d)} <small>potential</small> · Best over: {DISTANCE_NAMES[bestTrip(d.runningStyle)].toLowerCase()}</p>
      <StatBars dog={d} />
    </button>
  );
}

export function SetupScreen({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const k = useKennel();
  const [step, setStep] = useState<'owner' | 'dog'>('owner');
  const [draft, setDraft] = useState<OwnerDraft>(() => defaultDraft(k.name));
  const [pick, setPick] = useState<string | null>(null);
  const offer = k.starterOffer ?? [];
  const ready = draft.owner.name.trim().length > 0 && draft.kennelName.trim().length > 0;
  return (
    <div className="screen page-screen setup-screen">
      <header className="arcade-header">
        <button className="btn-ghost" onClick={step === 'dog' ? () => setStep('owner') : onBack}>◀ {step === 'dog' ? 'BACK' : 'MENU'}</button>
        <div className="header-title">
          <div className="kicker">NEW OWNER · STEP {step === 'owner' ? 1 : 2} OF 2</div>
          <h1>{step === 'owner' ? 'WELCOME, OWNER' : 'PICK OF THE LITTER'}</h1>
        </div>
        <span className="credits">{k.credits.toLocaleString()} gns</span>
      </header>
      <div className="setup-body">
        {step === 'owner' ? (
          <>
            <p className="setup-lead">Every great kennel starts with one dog and a name on the gate. Tell us who you are.</p>
            <OwnerForm draft={draft} onChange={setDraft} />
            <div className="row-actions">
              <button className="btn-start" disabled={!ready} onClick={() => setStep('dog')}>NEXT: YOUR FIRST DOG ▶</button>
            </div>
          </>
        ) : (
          <>
            <p className="setup-lead">A local breeder has a litter of {offer.length}, {Math.round(offer[0]?.ageMonths ?? 18)} months old and nearly ready to race{(() => { const sire = offer[0]?.sireId ? k.registry[offer[0].sireId] : null; const dam = offer[0]?.damId ? k.registry[offer[0].damId] : null; return sire && dam ? `, by ${sire.name} out of ${dam.name}` : ''; })()}. You get the pick of the litter. Choose well: this is where your dynasty starts. More dogs come up in the Sales Ring every Monday.</p>
            <img className="litter-art" src={`${import.meta.env.BASE_URL}cutscenes/litter.webp`} alt="A litter of greyhound pups asleep in a basket" />
            <DogViewer looks={offer.map((d) => d.look)} focus={Math.max(0, offer.findIndex((d) => d.id === pick))} height={180} />
            <div className="starter-grid">
              {offer.map((d) => <StarterCard key={d.id} d={d} picked={pick === d.id} onPick={() => setPick(d.id)} />)}
            </div>
            <div className="row-actions">
              <button className="btn-start" disabled={!pick} onClick={() => {
                act({ t: 'starter', dogId: pick!, owner: { ...draft.owner, name: draft.owner.name.trim() }, kennelName: draft.kennelName });
                onDone();
              }}>{pick ? `WELCOME HOME, ${offer.find((d) => d.id === pick)?.name.toUpperCase()} ▶` : 'PICK A DOG'}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
