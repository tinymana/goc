import { useEffect, useMemo, useState } from 'react';
import { capacityOf } from '../game/facilities';
import gameData from '../data';
import {
  KENNEL_RULES as K, TRAINABLE, ATTR_LABEL, activeDogs, agingRead, bloomLevel, breedingForm, ceilingFactor, effAge,
  findDog, raceBlock, rating, stageName, useKennel,
  type CareResult, type ExoticId, type FoodId, type KennelDog,
} from '../game/kennel';
import { act } from '../game/act';
import { BEDS, KIT_ITEMS, KIT_SLOTS, bedOf, kitIn } from '../game/kit';
import { cardsOf } from '../game/cards';
import { FLAVOR_ICON_ID, Icon } from './Icon';
import { CardAlbum } from './CareerCard';
import type { KennelAction } from '../game/actions';
import type { DayResult } from '../game/career';
import { useCloudKennel } from '../net/account';
import { Cutscene } from './Cutscene';
import { Crest } from './Crest';
import { Face } from './Face';
import { EncounterCard } from './EncounterCard';
import { StandingBadge } from './StandingBadge';
import { NamingScroll } from './NamingScroll';
import { OwnerForm, type OwnerDraft } from './SetupScreen';
import { SeasonRecord } from './CalendarScreen';
import { calendarOf, championships, dayName, feeBlock, gradeOf, roundDay, gradeProgress, gradeInfo, nextRace, theName, titleName, ROUND_NAMES } from '../game/racing';
import { BarryBubble, barry } from './BarryBubble';
import type { Call, Moment } from '../game/announcer';
import type { Flavor } from '../sim/genetics';
import { CoatSwatch, DogViewer, RareBadge } from './DogViewer';

interface Props {
  onBack: () => void;
  onTrain: (id: string) => void;
  onRace: (id: string) => void;
  onBreed: (id: string) => void;
  selectedId?: string | null;
}

const INTRO_KEY = 'goc.seen.kennelIntro';
const seenIntro = () => {
  try {
    return localStorage.getItem(INTRO_KEY) === '1';
  } catch {
    return true;
  }
};

export const FLAVOR_ICON: Record<Flavor, string> = { chicken: '🍗', beef: '🥩', fish: '🐟', lamb: '🐑', turkey: '🦃', liver: '🦴' };
export const TASTE_WORD: Record<string, string> = { '2': 'Loves', '1': 'Likes', '0': 'Neutral', '-1': 'Dislikes', '-2': 'Hates' };

export function ageLabel(m: number) {
  const y = Math.floor(m / 12);
  const mo = Math.floor(m % 12);
  return y ? `${y}y ${mo}m` : `${mo}m`;
}

export function Meter({ label, value, tone }: { label: string; value: number; tone?: 'good' | 'bad' | 'gold' }) {
  return (
    <div className="meter">
      <span>{label}</span>
      <div className="meter-bar"><i className={tone ?? ''} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>
      <b>{Math.round(value)}</b>
    </div>
  );
}

export function StatBars({ dog }: { dog: KennelDog }) {
  return (
    <div className="statbars">
      {TRAINABLE.map((t) => {
        const ceil = dog.potentials[t] * ceilingFactor(effAge(dog));
        // Scouted ceiling: shown to the nearest 5, not exactly (it's hidden genetics).
        const scouted = Math.round(ceil / 5) * 5;
        return (
          <div className="statbar" key={t}>
            <span>{ATTR_LABEL[t]}</span>
            <div className="statbar-track">
              <i className="ceil" style={{ left: `${Math.min(100, scouted)}%` }} title={`Scouted ceiling ~${scouted}`} />
              <i className="cur" style={{ width: `${dog.stats[t]}%` }} />
            </div>
            <b>{Math.floor(dog.stats[t])}</b>
          </div>
        );
      })}
    </div>
  );
}

export function KennelScreen({ onBack, onTrain, onRace, onBreed, selectedId }: Props) {
  const k = useKennel();
  const dogs = useMemo(() => [...k.dogs].sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1)), [k.dogs]);
  const [sel, setSel] = useState<string>(selectedId ?? activeDogs(k)[0]?.id ?? k.dogs[0]?.id);
  const [toast, setToast] = useState<string | null>(null);
  const [feeding, setFeeding] = useState(false);
  const [kitOpen, setKitOpen] = useState(false);
  const [cardsOpen, setCardsOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [intro, setIntro] = useState(() => !seenIntro());
  const [farewell, setFarewell] = useState<{ dog: KennelDog; hall: boolean; rehomed?: boolean } | null>(null);
  const [barryCall, setBarryCall] = useState<Call | null>(null);
  const [editing, setEditing] = useState(false);
  const barrySays = (m: Moment) => setBarryCall(barry().line(m, performance.now() / 1000));
  const dog = findDog(k, sel) ?? k.dogs[0];
  const cloud = useCloudKennel();

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const care = (a: KennelAction) => setToast(act<CareResult>(a).message);
  if (!dog) return null;
  const blockRace = raceBlock(dog, k.day);
  const known = dog.knownTastes;
  const sire = dog.sireId ? k.registry[dog.sireId] : null;
  const dam = dog.damId ? k.registry[dog.damId] : null;
  const fedToday = dog.fedDay === k.day;

  return (
    <div className="screen page-screen kennel-screen">
      <header className="arcade-header">
        <button className="btn-ghost" onClick={onBack}>MENU</button>
        <div className="header-title">
          <div className="kicker">{k.name.toUpperCase()} · {(() => { const c = calendarOf(k.day); return `${c.dayName.toUpperCase()} · WK ${c.week} · S${c.season}`; })()}</div>
          <h1>MY KENNEL</h1>
        </div>
        <div className="header-side">
        {k.owner && <button className="owner-btn" onClick={() => setEditing(true)} aria-label="Owner profile">{k.owner.face !== undefined ? <Face id={k.owner.face} size={34} round /> : <Crest owner={k.owner} size={30} />}</button>}
        <span className="credits" title="Guineas (fictional): win races and sell pups at auction">{k.credits.toLocaleString()} gns</span>
        <button
          className="btn-ghost"
          onClick={() => {
            const sum = act<DayResult>({ t: 'endDay' });
            setToast(sum.notes.length ? sum.notes.slice(0, 3).join(' ') : `Day ${sum.day}. Everyone's rested.`);
          }}
        >
          END DAY ☾
        </button>
        </div>
      </header>
      <div className="kennel-strip"><StandingBadge onBarry={setBarryCall} /></div>
      {!k.owner && (
        <button className="litter-banner owner-banner" onClick={() => setEditing(true)}>🛡 Set up your owner profile: your name, kennel colours and crest ▶</button>
      )}
      {(() => {
        const today = k.dogs.filter((d) => d.status === 'active' && nextRace(d, k.day).kind === 'champ');
        if (!today.length) return null;
        return <div className="litter-banner today-banner">🏁 Championship day: {today.map((d) => `${d.name} (${nextRace(d, k.day).short})`).join(', ')}. Race before you end the day!</div>;
      })()}
      {k.litter && (
        <button className="litter-banner" onClick={() => onBreed(k.litter!.damId)}>🐾 A litter of {k.litter.pups.length} is waiting: choose which pups to keep ▶</button>
      )}

      <div className="kennel-body">
        <aside className="dog-list">
          {dogs.map((d) => (
            <button key={d.id} className={`dog-row ${d.id === dog.id ? 'selected' : ''} ${d.status !== 'active' ? 'retired' : ''}`} onClick={() => setSel(d.id)}>
              <CoatSwatch look={d.look} size={34} />
              <div className="dog-row-main">
                <strong>{d.name}</strong>
                <span>{d.sex === 'dog' ? '♂' : '♀'} {ageLabel(d.ageMonths)} · {d.status === 'active' ? stageName(effAge(d)) : d.status === 'retired' ? 'Retired' : 'Rehomed'}</span>
              </div>
              <span className="dog-row-rating">{d.status === 'active' && d.ageMonths >= K.aging.raceMinMonths && <small className="grade-tag">{gradeInfo(gradeOf(d)).short}</small>}{rating(d)}</span>
            </button>
          ))}
          <p className="fine">{activeDogs(k).length}/{capacityOf(k)} kennel places</p>
        </aside>

        <section className="dog-detail">
          <div className="detail-top">
            <DogViewer looks={[dog.look]} height={240} className="detail-viewer" />
            <div className="detail-id">
              <h2 onClick={() => setRenaming(true)} title="Choose a new name from the royal naming scroll">{dog.name} <small>📜</small></h2>
              {renaming && <NamingScroll dogId={dog.id} current={dog.name} onClose={() => setRenaming(false)} />}
              <div className="chips">
                <span className="chip-i">{dog.sex === 'dog' ? 'Dog' : 'Bitch'}</span>
                <span className="chip-i">{ageLabel(dog.ageMonths)} · {stageName(effAge(dog))}</span>
                <span className="chip-i">{gameData.styles[dog.runningStyle].name}</span>
                <span className="chip-i">{gameData.personalities[dog.personality].name}</span>
                <span className="chip-i">Gen {dog.generation}</span>
                {dog.ageMonths >= K.aging.raceMinMonths && dog.origin !== 'stud' && <span className="chip-i grade-chip">{gradeInfo(gradeOf(dog)).name}</span>}
              </div>
              <p className="coat-name"><CoatSwatch look={dog.look} size={18} /> {dog.look.name} <RareBadge look={dog.look} /></p>
              {(sire || dam) && <p className="fine">by {sire?.name ?? '?'} out of {dam?.name ?? '?'}</p>}
              <p className="fine">Record: {dog.record.starts} starts · {dog.record.wins}-{dog.record.seconds}-{dog.record.thirds}{dog.record.onlineWins ? ` (${dog.record.onlineWins} online wins)` : ''}{dog.record.bestTime ? ` · best ${dog.record.bestTime.toFixed(2)}s` : ''}{dog.record.earnings ? ` · earned ${dog.record.earnings} gns` : ''}{dog.sex === 'bitch' ? ` · litters ${dog.litters}/3` : ''}</p>
              {!!dog.titles?.length && <p className="fine gold titles">{dog.titles.map((t) => <span key={t}>🏆 {titleName(t)}</span>)}</p>}
              {agingRead(dog) && <p className="fine">⏳ {agingRead(dog)}</p>}
              {(() => {
                const f = breedingForm(k, dog);
                if (f.form <= 0) return null;
                return <p className="fine gold">✨ Breeding form {Math.round(f.form * 100)}%{bloomLevel(k, dog) > 0 ? ` · in bloom (${dog.bloom?.food})` : ''}</p>;
              })()}
            </div>
          </div>

          <div className="detail-grid">
            <div className="panel">
              <h3>CARE</h3>
              <Meter label="Condition" value={dog.condition} tone={dog.condition < 50 ? 'bad' : 'good'} />
              <Meter label="Fatigue" value={dog.fatigue} tone={dog.fatigue > 60 ? 'bad' : undefined} />
              <Meter label="Mood" value={dog.mood} tone="gold" />
              <Meter label="Bond" value={dog.bond} tone="gold" />
              {dog.diet.sessionsLeft > 0 && <p className="fine">Diet boost: {dog.diet.name} ({dog.diet.focus}) · {dog.diet.sessionsLeft} sessions left</p>}
              <div className="tastes">
                {(Object.keys(FLAVOR_ICON) as Flavor[]).map((f) => (
                  <span key={f} className={`taste t${known[f] ?? 'x'}`} title={known[f] !== undefined ? `${TASTE_WORD[String(known[f])]} ${f}` : `${f}: not tried yet`}>
                    <Icon id={FLAVOR_ICON_ID[f]} size={26} /><small>{known[f] !== undefined ? TASTE_WORD[String(known[f])] : '?'}</small>
                  </span>
                ))}
              </div>
              {dog.status === 'active' && (
                <div className="care-actions">
                  <button className="btn-ghost" disabled={fedToday} onClick={() => setFeeding(true)}><Icon id="kennelMix" size={22} /> {fedToday ? 'FED TODAY' : 'FEED'}</button>
                  <button className="btn-ghost" onClick={() => care({ t: 'water', dogId: dog.id })}><Icon id="water" size={22} /> WATER</button>
                  <button className="btn-ghost" onClick={() => care({ t: 'pet', dogId: dog.id })}><Icon id="pet" size={22} /> PET</button>
                  <button className="btn-ghost" onClick={() => care({ t: 'treat', dogId: dog.id })}><Icon id="treat" size={22} /> TREAT</button>
                  <button className="btn-ghost" onClick={() => setKitOpen(true)}><Icon id={bedOf(dog).id} size={22} /> BED & KIT</button>
                </div>
              )}
              {cardsOf(k, dog.id).length > 0 && (
                <button className="btn-ghost small cards-btn" onClick={() => setCardsOpen(true)}>🃏 {cardsOf(k, dog.id).length} CAREER CARD{cardsOf(k, dog.id).length === 1 ? '' : 'S'}</button>
              )}
              {dog.origin !== 'stud' && (
                <p className="fine kit-line">Sleeps on: <Icon id={bedOf(dog).id} size={18} /> {bedOf(dog).name}{KIT_SLOTS.some((sl) => kitIn(dog, sl)) ? <> · Kit: {KIT_SLOTS.map((sl) => kitIn(dog, sl)).filter(Boolean).map((it) => <span key={it!.id} title={it!.name}><Icon id={it!.id} size={18} /> </span>)}</> : null}</p>
              )}
            </div>
            <div className="panel">
              <h3>ABILITIES <small>bar = now · tick = scouted ceiling</small></h3>
              <StatBars dog={dog} />
            </div>
          </div>

          {dog.status === 'active' && dog.origin !== 'stud' && dog.ageMonths >= K.aging.raceMinMonths && <RacingPanel dog={dog} onToast={setToast} />}

          {dog.status === 'active' && (
            <div className="detail-actions">
              <button className="btn-start" disabled={!!(blockRace ?? feeBlock(k, dog))} title={blockRace ?? feeBlock(k, dog) ?? ''} onClick={() => onRace(dog.id)}>{(() => { const r = nextRace(dog, k.day); return r.kind === 'champ' ? `${r.short.toUpperCase()} ▶` : `RACE ▶${r.fee ? ` · ${r.fee} gns` : ''}`; })()}</button>
              <button className="btn-start alt" onClick={() => onTrain(dog.id)}>TRAIN</button>
              <button className="btn-start alt" disabled={dog.ageMonths < K.aging.raceMinMonths} onClick={() => onBreed(dog.id)}>BREED</button>
              {dog.ageMonths < K.aging.raceMinMonths && !cloud && (
                <button className="btn-ghost" onClick={() => act({ t: 'raise', dogId: dog.id })} title="Prototype shortcut until the career calendar arrives">RAISE TO RACING AGE ⏩</button>
              )}
              <button className="btn-ghost" onClick={() => { if (confirm(`Retire ${dog.name}? Retired dogs stay as kennel companions and can still breed.`)) { let hall = false; hall = act<boolean>({ t: 'retire', dogId: dog.id, route: 'retired' }); setFarewell({ dog, hall }); barrySays(hall ? 'hallInduct' : 'retired'); } }}>RETIRE</button>
            </div>
          )}
          {dog.status === 'retired' && (
            <div className="detail-actions">
              <button className="btn-start alt" onClick={() => onBreed(dog.id)}>BREED</button>
              <button className="btn-ghost" onClick={() => { if (confirm(`Rehome ${dog.name} with a loving family?`)) { let hall = false; hall = act<boolean>({ t: 'retire', dogId: dog.id, route: 'rehomed' }); if (hall) setFarewell({ dog, hall, rehomed: true }); barrySays(hall ? 'hallInduct' : 'rehomed'); } }}>REHOME 🏡</button>
            </div>
          )}
          {blockRace && dog.status === 'active' && <p className="fine warn">{blockRace}</p>}
        </section>
      </div>

      {feeding && (
        <div className="modal" onClick={() => setFeeding(false)}>
          <div className="modal-card food-card" onClick={(e) => e.stopPropagation()}>
            <h2>FEED {dog.name.toUpperCase()}</h2>
            <p className="fine">One meal a day. Diets support training, they don't add stats on their own.</p>
            <div className="food-list">
              {K.foods.map((f) => {
                const kt = known[f.flavor as Flavor];
                return (
                  <button
                    key={f.id}
                    className="food"
                    onClick={() => {
                      setFeeding(false);
                      care({ t: 'feed', dogId: dog.id, food: f.id as FoodId });
                    }}
                  >
                    <span className="food-icon"><Icon id={f.id} size={40} /></span>
                    <span className="food-main"><b>{f.name}</b><small>{f.blurb}{f.focus ? ` Boosts ${f.focus} training.` : ''}</small></span>
                    <span className={`taste t${kt ?? 'x'}`}>{kt !== undefined ? TASTE_WORD[String(kt)] : '?'}</span>
                  </button>
                );
              })}
            </div>
            <h3 className="exotic-head">EXOTIC PANTRY <small>{k.credits.toLocaleString()} gns</small></h3>
            <p className="fine">A rare meal the dog loves puts it in bloom for {K.bloom.days} days. Breed in bloom (and with race wins behind it) for better pups.</p>
            <div className="food-list">
              {K.exoticFoods.map((f) => {
                const kt = known[f.flavor as Flavor];
                const have = k.pantry[f.id as ExoticId] ?? 0;
                return (
                  <div key={f.id} className="food exotic">
                    <span className="food-icon"><Icon id={FLAVOR_ICON_ID[f.flavor]} size={40} /></span>
                    <span className="food-main"><b>{f.name}</b><small>{f.blurb} · {have} in stock</small></span>
                    <span className={`taste t${kt ?? 'x'}`}>{kt !== undefined ? TASTE_WORD[String(kt)] : '?'}</span>
                    <span className="exotic-btns">
                      <button className="btn-ghost small" disabled={k.credits < f.price} onClick={() => care({ t: 'buyExotic', food: f.id as ExoticId })}>BUY {f.price}</button>
                      <button className="btn-ghost small" disabled={!have || fedToday} onClick={() => { setFeeding(false); const r = act<CareResult>({ t: 'feedExotic', dogId: dog.id, food: f.id as ExoticId }); setToast(r.message); if (r.ok && r.taste !== undefined && r.taste !== 0) barrySays(r.taste > 0 ? 'exoticLoved' : 'exoticMeh'); }}>FEED</button>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {cardsOpen && (
        <div className="modal" onClick={() => setCardsOpen(false)}>
          <div className="modal-card cards-modal" onClick={(e) => e.stopPropagation()}>
            <h2>{dog.name.toUpperCase()} · CAREER CARDS</h2>
            <CardAlbum cards={cardsOf(k, dog.id)} empty="No cards yet." />
            <button className="btn-start" onClick={() => setCardsOpen(false)}>DONE</button>
          </div>
        </div>
      )}
      {kitOpen && (
        <div className="modal" onClick={() => setKitOpen(false)}>
          <div className="modal-card food-card kit-card" onClick={(e) => e.stopPropagation()}>
            <h2>BED & KIT · {dog.name.toUpperCase()}</h2>
            <p className="fine">Bought for {dog.name} and kept for life. Comfort helps a dog recover and stay happy; it never buys speed. You have <b className="gold">{k.credits.toLocaleString()} gns</b>.</p>
            <h3 className="exotic-head">BEDS</h3>
            <div className="food-list">
              {BEDS.map((b) => {
                const mine = bedOf(dog).id === b.id;
                return (
                  <div key={b.id} className={`food exotic ${mine ? 'owned' : ''}`}>
                    <span className="food-icon"><Icon id={b.id} size={44} /></span>
                    <span className="food-main"><b>{b.name}</b><small>{b.blurb}{b.recovery > 1 ? ` Recovers ${Math.round((b.recovery - 1) * 100)}% faster overnight.` : ''}</small></span>
                    <span className="exotic-btns">{mine ? <span className="fine gold">IN USE</span> : <button className="btn-ghost small" disabled={k.credits < b.price} onClick={() => care({ t: 'buyKit', dogId: dog.id, item: b.id })}>{b.price ? `BUY ${b.price.toLocaleString()}` : 'USE'}</button>}</span>
                  </div>
                );
              })}
            </div>
            <h3 className="exotic-head">KIT <small>one per slot: coat, collar, toy</small></h3>
            <div className="food-list">
              {KIT_ITEMS.map((it) => {
                const mine = dog.kit?.[it.slot] === it.id;
                return (
                  <div key={it.id} className={`food exotic ${mine ? 'owned' : ''}`}>
                    <span className="food-icon"><Icon id={it.id} size={44} /></span>
                    <span className="food-main"><b>{it.name}</b><small>{it.blurb}</small></span>
                    <span className="exotic-btns">{mine ? <span className="fine gold">WEARING</span> : <button className="btn-ghost small" disabled={k.credits < it.price} onClick={() => care({ t: 'buyKit', dogId: dog.id, item: it.id })}>BUY {it.price.toLocaleString()}</button>}</span>
                  </div>
                );
              })}
            </div>
            <button className="btn-start" onClick={() => setKitOpen(false)}>DONE</button>
          </div>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
      <BarryBubble call={barryCall} className="floating" hideAfter={9000} />
      {!intro && !farewell && !(k.lastSeason && !k.lastSeason.seen) && <EncounterCard />}
      {editing && <OwnerModal onClose={() => setEditing(false)} />}
      {k.lastSeason && !k.lastSeason.seen && (
        <div className="modal" onClick={() => act({ t: 'seenSeason' })}>
          <div className="modal-card season-review" onClick={(e) => e.stopPropagation()}>
            <div className="kicker">END OF SEASON {k.lastSeason.season}</div>
            <h2>SEASON REVIEW</h2>
            <SeasonRecord s={k.lastSeason} title={k.name.toUpperCase()} />
            <p className="fine">Season {k.lastSeason.season + 1} starts today: the Puppy Cup and the Suez Canal Sprint this week, then the Silver Collar and the Diamond Stakes, the Veterans' Stakes and the Desert Marathon, the Derby, and the Pharaoh's Cup.</p>
            <button className="btn-start" onClick={() => act({ t: 'seenSeason' })}>ON TO SEASON {k.lastSeason.season + 1} ▶</button>
          </div>
        </div>
      )}
      {intro && (
        <Cutscene
          id="trainer"
          kicker={k.name.toUpperCase()}
          title="WELCOME TO YOUR KENNEL"
          lines={['Feed them, train them, race them, breed the next champion.', 'Every dog has its own genes, its own tastes, and its own story.']}
          duration={6000}
          onDone={() => {
            try { localStorage.setItem(INTRO_KEY, '1'); } catch { /* fine */ }
            setIntro(false);
          }}
        />
      )}
      {farewell && (
        <Cutscene
          id={farewell.hall ? 'winner' : 'retirement'}
          kicker={farewell.hall ? '⭐ INDUCTED INTO THE HALL OF FAME' : 'A WELL-EARNED RETIREMENT'}
          title={farewell.dog.name.toUpperCase()}
          lines={[
            `${farewell.dog.record.starts} starts · ${farewell.dog.record.wins} win${farewell.dog.record.wins === 1 ? '' : 's'}${farewell.dog.titles?.length ? ` · ${farewell.dog.titles.length} title${farewell.dog.titles.length === 1 ? '' : 's'}` : ''}${farewell.dog.record.earnings ? ` · ${farewell.dog.record.earnings} guineas earned` : ''}`,
            farewell.hall ? (farewell.rehomed ? 'A legend of the track, off to a loving home. Their plaque hangs in the Hall of Fame forever.' : 'A legend of the track. Their plaque hangs in the Hall of Fame, and they are still welcome in the Breeding Center.') : 'Feet up, blanket on. Still welcome in the Breeding Center.',
          ]}
          duration={6500}
          drift="right"
          onDone={() => setFarewell(null)}
        />
      )}
    </div>
  );
}

/** Grade, progress to the next grade, and the championships this dog can enter. */
function RacingPanel({ dog, onToast }: { dog: KennelDog; onToast: (m: string) => void }) {
  const k = useKennel();
  const p = gradeProgress(dog);
  const champs = championships(k, dog);
  return (
    <div className="panel racing-panel">
      <h3>RACING <small>{p.grade.blurb}</small></h3>
      <div className="grade-row">
        <span className="grade-badge">{p.grade.short}</span>
        <div className="grade-main">
          <b>{p.grade.name}</b>
          {p.grade.id === 'maiden' ? <span className="fine">A first win lifts {dog.name} to Grade 4.</span>
            : p.next ? (
              <>
                <div className="grade-bar"><i style={{ width: `${Math.min(100, (100 * p.points) / p.need)}%` }} /></div>
                <span className="fine">{p.points}/{p.need} points to {p.next.name} · win 3, second 2, third 1</span>
              </>
            ) : <span className="fine">Top grade. The Derby awaits.</span>}
          {p.poorRuns >= 2 && p.grade.id !== 'maiden' && p.grade.id !== 'g4' && <span className="fine warn">{p.poorRuns} tough runs in a row: two more and {dog.name} drops a grade.</span>}
        </div>
      </div>
      <div className="champ-list">
        {champs.map(({ c, ok, reason, entered, days, season }) => (
          <div key={c.id} className={`champ-row ${entered ? 'entered' : ok ? '' : 'closed'}`}>
            <span className="champ-icon" aria-hidden>{c.icon}</span>
            <div className="champ-main">
              <b>{c.name}</b>
              <span className="fine">{entered ? `Entered · ${ROUND_NAMES[dog.champ!.round].toLowerCase()} on ${dayName(roundDay(dog)!)} (day ${roundDay(dog)})` : reason ?? `${c.blurb} Heat ${days[0] === k.day ? 'today' : `day ${days[0]}`}${season !== calendarOf(k.day).season ? ` (season ${season})` : ''} · winner ${c.prize['1'].toLocaleString()} gns.`}</span>
            </div>
            {entered ? (
              <button className="btn-ghost small" onClick={() => { if (confirm(`Withdraw ${dog.name} from ${theName(c)}? The entry fee isn't refunded.`)) act({ t: 'withdraw', dogId: dog.id }); }}>WITHDRAW</button>
            ) : (
              <button className="btn-ghost small" disabled={!ok} onClick={() => onToast(act<{ message: string }>({ t: 'enterChamp', dogId: dog.id, champ: c.id }).message)}>ENTER · {c.fee} gns</button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Edit the owner profile (name, kennel name, flag, colours, crest). */
function OwnerModal({ onClose }: { onClose: () => void }) {
  const k = useKennel();
  const [draft, setDraft] = useState<OwnerDraft>(() => ({ owner: k.owner ?? { name: '', nation: 'GB', colours: ['#1e63d6', '#ffd23f'], crest: 'paw' }, kennelName: k.name }));
  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-card owner-modal" onClick={(e) => e.stopPropagation()}>
        <h2>OWNER PROFILE</h2>
        <OwnerForm draft={draft} onChange={setDraft} />
        <div className="row-actions">
          <button className="btn-ghost" onClick={onClose}>CANCEL</button>
          <button className="btn-start" disabled={!draft.owner.name.trim() || !draft.kennelName.trim()} onClick={() => {
            act({ t: 'profile', owner: { ...draft.owner, name: draft.owner.name.trim() }, kennelName: draft.kennelName.trim() });
            onClose();
          }}>SAVE</button>
        </div>
      </div>
    </div>
  );
}

