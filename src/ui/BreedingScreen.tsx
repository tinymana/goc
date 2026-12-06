import { useEffect, useMemo, useState } from 'react';
import { act } from '../game/act';
import gameData from '../data';
import { isProven } from '../game/bloodlines';
import {
  KENNEL_RULES as K, ATTR_LABEL, breedingCheck, breedingForm, findDog, kennel, litterBoost, rareOutlook, studFee, useKennel, type KennelDog, type KennelState, type PendingLitter,
} from '../game/kennel';
import { RARE_TIERS, coefficientOfInbreeding, forecastLitter, genotypeString, overallPotential, type PerfTrait, type Registry } from '../sim/genetics';
import { hashSeed } from '../sim/rng';
import { CoatSwatch, DogViewer } from './DogViewer';
import { ageLabel } from './KennelScreen';
import { Cutscene } from './Cutscene';
import { LitterChooser } from './LitterChooser';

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
            <strong>{d.name}{isProven(kennel.getState(), d.id) && <span className="proven-badge" title="Proven parent: offspring have won titles or races. Adds to a litter's breeding form.">⭐ PROVEN</span>}</strong>
            <span>{ageLabel(d.ageMonths)} · {d.origin === 'stud' ? `Stud fee ${studFee(d)} gns` : d.status === 'retired' ? 'Retired' : gameData.styles[d.runningStyle].name}</span>
          </div>
          <span className="dog-row-rating" title="Genetic potential (scouted)">{stars(overallPotential(d.potentials))}</span>
        </button>
      ))}
    </div>
  );
}

function FormPanel({ k, d }: { k: KennelState; d: KennelDog }) {
  const f = breedingForm(k, d);
  const bloomDays = d.bloom ? Math.max(0, K.bloom.days - (k.day - d.bloom.day)) : 0;
  const r = d.record;
  return (
    <div className="form-panel" title="Breeding form: race prestige and bloom from exotic food. A pair in form gives better pups.">
      <div className="form-row"><span>Prestige</span><div className="form-bar"><i style={{ width: `${f.prestige * 100}%` }} /></div>
        <small>{d.origin === 'stud' ? 'Proven sire' : `${r.wins} win${r.wins === 1 ? '' : 's'}${r.onlineWins ? ` (${r.onlineWins} online)` : ''}${d.titles?.length ? ` · ${d.titles.length} title${d.titles.length === 1 ? '' : 's'}` : ''}`}</small></div>
      <div className="form-row"><span>Bloom</span><div className="form-bar bloom"><i style={{ width: `${f.bloom * 100}%` }} /></div>
        <small>{f.bloom > 0 ? `${d.bloom!.food} · ${bloomDays} day${bloomDays === 1 ? '' : 's'} left` : d.origin === 'stud' ? 'Kept by the stud farm' : 'Feed an exotic food it loves'}</small></div>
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
  const [cut, setCut] = useState<{ sire: string; dam: string; pups: number; boost: number } | null>(null);
  // Hold the litter on screen through the auction (the save clears it as soon as you choose).
  const [shown, setShown] = useState<PendingLitter | null>(null);
  useEffect(() => {
    if (k.litter && !shown && !cut) setShown(k.litter);
  }, [k.litter, shown, cut]);
  const sire = sireId ? findDog(k, sireId) : null;
  const dam = damId ? findDog(k, damId) : null;

  const check = sire && dam ? breedingCheck(k, sire.id, dam.id) : null;
  const boost = sire && dam ? litterBoost(k, sire.id, dam.id) : 0;
  const fee = sire ? studFee(sire) : 0;
  const forecast = useMemo(() => {
    if (!sire || !dam) return null;
    const coi = coefficientOfInbreeding(sire.id, dam.id, k.registry);
    return forecastLitter(sire.genome, dam.genome, hashSeed(k.seed, `${sire.id}-${dam.id}`), coi, 500, Math.max(overallPotential(sire.potentials), overallPotential(dam.potentials)) + 1, boost);
  }, [sire?.id, dam?.id, k.registry, k.seed, boost]);

  return (
    <div className="screen page-screen breeding-screen">
      <header className="arcade-header">
        <button className="btn-ghost" onClick={onBack}>◀ MENU</button>
        <div className="header-title">
          <div className="kicker">{k.name.toUpperCase()} · DAY {k.day}</div>
          <h1>BREEDING CENTER</h1>
        </div>
        <div className="header-side">
          <span className="credits">{k.credits.toLocaleString()} gns</span>
          <button className="btn-ghost" onClick={() => onKennel()}>KENNEL ▶</button>
        </div>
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
                    <FormPanel k={k} d={p} />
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
              <div className="range" key="longevity">
                <span>Longevity</span>
                <div className="range-track"><i style={{ left: `${forecast.longevity.p10}%`, width: `${Math.max(2, forecast.longevity.p90 - forecast.longevity.p10)}%` }} /><em style={{ left: `${forecast.longevity.mean}%` }} /></div>
              </div>
              <p className="fine">Chance a pup outclasses both parents: <b className="gold">{forecast.exceptionalPct.toFixed(1)}%</b></p>
              {sire && dam && (() => {
                const r = rareOutlook(k, sire.id, dam.id);
                const per = r.chance;
                return (
                  <p className="fine rare-odds">✦ Rare coat: about <b className="gold">1 in {Math.max(2, Math.round(1 / per))}</b> pups · possible: {r.tiers.map((t) => RARE_TIERS[t].label).join(', ')}
                    {!r.tiers.includes('legendary') ? '. Two champions open Legendary coats.' : !r.tiers.includes('ultra') ? '. Champions in peak form open Ultra rare.' : '. Ultra rare is possible… and once in a lifetime, a Mythic.'}</p>
                );
              })()}
              <p className="fine">Breeding form: <b className={boost >= 0.5 ? 'gold' : ''}>{boost >= 0.85 ? 'Peak' : boost >= 0.5 ? 'Strong' : boost >= 0.2 ? 'Some' : 'None'} ({Math.round(boost * 100)}%)</b>. Race wins and an exotic meal the dog loves give the pups a better draw of their parents' best genes.</p>
              {dam && <p className="fine">{dam.name}'s nutrition: {Math.round(dam.nutrition * 100)}%. Well-fed dams give pups a better start.</p>}
            </>
          )}
          <button
            className="btn-start"
            disabled={!check?.ok}
            onClick={() => {
              if (!sire || !dam) return;
              const l = act<PendingLitter>({ t: 'breed', sire: sire.id, dam: dam.id });
              setCut({ sire: sire.name, dam: dam.name, pups: l.pups.length, boost: l.boost });
            }}
          >
            BREED ▶{fee ? ` · ${fee} gns fee` : ''}
          </button>
        </aside>
      </div>

      {cut && (
        <Cutscene
          id="breeding"
          kicker="BREEDING CENTER"
          title={<>{cut.sire} × {cut.dam}</>}
          lines={[
            `A litter of ${cut.pups} is on the way.`,
            cut.boost >= 0.85 ? 'Both in peak form: this could be a special litter.' : cut.boost >= 0.5 ? 'A pair in fine form.' : 'Every pup a roll of the genetic dice.',
          ]}
          onDone={() => setCut(null)}
        />
      )}
      {!cut && shown && <LitterChooser litter={shown} onDone={(id) => { setShown(null); if (id) onKennel(id); }} />}
    </div>
  );
}
