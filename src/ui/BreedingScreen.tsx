import { useMemo, useState } from 'react';
import gameData from '../data';
import { KENNEL_RULES as K, ATTR_LABEL, breed, breedingCheck, findDog, kennel, useKennel, type KennelDog } from '../game/kennel';
import { coefficientOfInbreeding, forecastLitter, genotypeString, overallPotential, type PerfTrait, type Registry } from '../sim/genetics';
import { hashSeed } from '../sim/rng';
import { CoatSwatch, DogViewer } from './DogViewer';
import { ageLabel } from './KennelScreen';

const KEY_TRAITS: PerfTrait[] = ['topSpeed', 'acceleration', 'trapReaction', 'stamina', 'cornering', 'raceIntelligence'];

function stars(v: number) {
  const n = Math.max(1, Math.min(5, Math.round((v - 35) / 9)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

function Pedigree({ id, reg }: { id: string; reg: Registry }) {
  const box = (rid: string | null, depth: number) => {
    const r = rid ? reg[rid] : null;
    return (
      <div className={`ped-node d${depth}`}>
        <div className="ped-card">
          {r?.look ? <CoatSwatch look={r.look} size={14} /> : <span className="coat-swatch unknown" />}
          <span>{r ? r.name : 'Unrecorded'}</span>
        </div>
        {depth < 2 && (
          <div className="ped-parents">
            {box(r?.sireId ?? null, depth + 1)}
            {box(r?.damId ?? null, depth + 1)}
          </div>
        )}
      </div>
    );
  };
  return <div className="pedigree">{box(id, 0)}</div>;
}

function Picker({ title, dogs, value, onPick, note }: { title: string; dogs: KennelDog[]; value: string | null; onPick: (id: string) => void; note?: string }) {
  return (
    <div className="picker">
      <h3>{title}</h3>
      {dogs.length === 0 && <p className="fine">{note ?? 'None available.'}</p>}
      {dogs.map((d) => (
        <button key={d.id} className={`dog-row ${value === d.id ? 'selected' : ''}`} onClick={() => onPick(d.id)}>
          <CoatSwatch look={d.look} size={30} />
          <div className="dog-row-main">
            <strong>{d.name}</strong>
            <span>{ageLabel(d.ageMonths)} · {d.origin === 'stud' ? 'Stud book' : d.status === 'retired' ? 'Retired' : gameData.styles[d.runningStyle].name}</span>
          </div>
          <span className="dog-row-rating" title="Genetic potential (scouted)">{stars(overallPotential(d.potentials))}</span>
        </button>
      ))}
    </div>
  );
}

export function BreedingScreen({ onBack, onKennel, preselect }: { onBack: () => void; onKennel: (id?: string) => void; preselect?: string | null }) {
  const k = useKennel();
  const pre = preselect ? findDog(k, preselect) : null;
  const eligibleAge = (d: KennelDog) => d.ageMonths >= K.aging.raceMinMonths && d.status !== 'rehomed';
  const sires = [...k.dogs.filter((d) => d.sex === 'dog' && eligibleAge(d))];
  const dams = k.dogs.filter((d) => d.sex === 'bitch' && eligibleAge(d));
  const [sireId, setSire] = useState<string | null>(pre?.sex === 'dog' ? pre.id : sires[0]?.id ?? k.studs[0]?.id ?? null);
  const [damId, setDam] = useState<string | null>(pre?.sex === 'bitch' ? pre.id : dams[0]?.id ?? null);
  const [litter, setLitter] = useState<KennelDog[] | null>(null);
  const [focus, setFocus] = useState(0);
  const sire = sireId ? findDog(k, sireId) : null;
  const dam = damId ? findDog(k, damId) : null;

  const check = sire && dam ? breedingCheck(k, sire.id, dam.id) : null;
  const forecast = useMemo(() => {
    if (!sire || !dam) return null;
    const coi = coefficientOfInbreeding(sire.id, dam.id, k.registry);
    return forecastLitter(sire.genome, dam.genome, hashSeed(k.seed, `${sire.id}-${dam.id}`), coi, 500, Math.max(overallPotential(sire.potentials), overallPotential(dam.potentials)) + 1);
  }, [sire?.id, dam?.id, k.registry, k.seed]);

  return (
    <div className="screen page-screen breeding-screen">
      <header className="arcade-header">
        <button className="btn-ghost" onClick={onBack}>◀ MENU</button>
        <div className="header-title">
          <div className="kicker">{k.name.toUpperCase()} · DAY {k.day}</div>
          <h1>BREEDING CENTER</h1>
        </div>
        <button className="btn-ghost" onClick={() => onKennel()}>KENNEL ▶</button>
      </header>

      <div className="breed-body">
        <div className="breed-pickers">
          <Picker title="SIRE · YOUR DOGS" dogs={sires} value={sireId} onPick={setSire} note="No dogs of breeding age yet." />
          <Picker title="SIRE · STUD BOOK" dogs={k.studs} value={sireId} onPick={setSire} />
          <Picker title="DAM · YOUR BITCHES" dogs={dams} value={damId} onPick={setDam} note="No bitches of breeding age yet." />
        </div>

        <div className="breed-main">
          {sire && dam ? (
            <>
              <DogViewer looks={[sire.look, dam.look]} height={210} />
              <div className="parents">
                {[sire, dam].map((p) => (
                  <div key={p.id} className="parent-card">
                    <div className="parent-head">
                      <b>{p.sex === 'dog' ? '♂' : '♀'} {p.name}</b>
                      <span>{p.look.name}</span>
                    </div>
                    <div className="dna" title="Coat DNA test: E K B D S T loci">🧬 {genotypeString(p.genome)}</div>
                    <Pedigree id={p.id} reg={k.registry} />
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="fine">Pick a sire and a dam.</p>
          )}
        </div>

        <aside className="breed-report">
          <h3>SCOUTING REPORT</h3>
          {check && (
            <div className={`elig ${check.ok ? 'ok' : 'no'}`}>
              <b>{check.ok ? 'ELIGIBLE' : 'NOT ELIGIBLE'}</b>
              <span>Inbreeding (COI) {(check.coi * 100).toFixed(1)}%</span>
              {check.reasons.map((r) => <p key={r} className="warn">{r}</p>)}
              {check.warnings.map((r) => <p key={r} className="caution">{r}</p>)}
            </div>
          )}
          {forecast && (
            <>
              <h4>LIKELY COATS</h4>
              <ul className="coat-odds">
                {forecast.coats.slice(0, 7).map((c) => (
                  <li key={c.name}><CoatSwatch look={c.look} size={18} /><span>{c.name}</span><b>{c.pct < 1 ? '<1' : Math.round(c.pct)}%</b></li>
                ))}
                {forecast.coats.length > 7 && <li className="fine">+{forecast.coats.length - 7} rarer coats</li>}
              </ul>
              <h4>POTENTIAL RANGE <small>10th–90th percentile</small></h4>
              <div className="ranges">
                {KEY_TRAITS.map((t) => {
                  const r = forecast.traits[t];
                  return (
                    <div className="range" key={t}>
                      <span>{ATTR_LABEL[t]}</span>
                      <div className="range-track"><i style={{ left: `${r.p10}%`, width: `${Math.max(2, r.p90 - r.p10)}%` }} /><em style={{ left: `${r.mean}%` }} /></div>
                    </div>
                  );
                })}
              </div>
              <p className="fine">Chance a pup outclasses both parents: <b className="gold">{forecast.exceptionalPct.toFixed(1)}%</b></p>
              {dam && <p className="fine">{dam.name}'s nutrition: {Math.round(dam.nutrition * 100)}%. Well-fed dams give pups a better start.</p>}
            </>
          )}
          <button
            className="btn-start"
            disabled={!check?.ok}
            onClick={() => {
              if (!sire || !dam) return;
              const pups = kennel.update((s) => breed(s, sire.id, dam.id));
              setLitter(pups);
              setFocus(0);
            }}
          >
            BREED ▶
          </button>
        </aside>
      </div>

      {litter && (
        <div className="modal">
          <div className="modal-card litter-card">
            <div className="kicker">A LITTER OF {litter.length}</div>
            <h2>WELCOME TO THE KENNEL</h2>
            <DogViewer looks={litter.map((p) => p.look)} focus={focus} height={220} />
            <div className="pups">
              {litter.map((p, i) => (
                <button key={p.id} className={`pup ${focus === i ? 'selected' : ''}`} onClick={() => setFocus(i)}>
                  <b>{p.sex === 'dog' ? '♂' : '♀'} {p.name}</b>
                  <span><CoatSwatch look={p.look} size={14} /> {p.look.name}</span>
                  <span>{gameData.styles[p.runningStyle].name} · {gameData.personalities[p.personality].name}</span>
                  <span className="gold">{stars(overallPotential(p.potentials) + (((p.look.seed % 7) - 3)))} <small>scouted</small></span>
                </button>
              ))}
            </div>
            <div className="row-actions">
              <button className="btn-start" onClick={() => onKennel(litter[focus]?.id)}>SEE THEM IN THE KENNEL</button>
              <button className="btn-ghost" onClick={() => setLitter(null)}>KEEP BREEDING</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
