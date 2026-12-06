import { useState } from 'react';
import { act } from '../game/act';
import {
  KENNEL_RULES as K, ATTR_LABEL, activeDogs, ageGainFactor, applyTraining, effAge, findDog, stageName, trainBlock, useKennel,
  type ExerciseId, type Grade, type Trainable,
} from '../game/kennel';
import { CoatSwatch } from './DogViewer';
import { Meter, ageLabel, StatBars } from './KennelScreen';
import { MiniGameHost } from './MiniGames';
import { playFanfare } from '../audio/sfx';

const EX_ICON: Record<ExerciseId, string> = { trap: '🚪', sprint: '⚡', corner: '↪️', endurance: '🫀', recall: '📣', swim: '🌊' };

interface Result { grade: Grade; gains: Partial<Record<Trainable, number>>; capped: Trainable[]; detail: string; ex: ExerciseId }

export function TrainingScreen({ onBack, preselect }: { onBack: () => void; preselect?: string | null }) {
  const k = useKennel();
  const dogs = activeDogs(k).filter((d) => d.ageMonths >= K.aging.trainMinMonths);
  const [sel, setSel] = useState<string | null>(preselect && findDog(k, preselect) ? preselect : dogs[0]?.id ?? null);
  const [playing, setPlaying] = useState<ExerciseId | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const dog = sel ? findDog(k, sel) : null;

  return (
    <div className="screen page-screen training-screen">
      <header className="arcade-header">
        <button className="btn-ghost" onClick={onBack}>◀ MENU</button>
        <div className="header-title">
          <div className="kicker">{k.name.toUpperCase()} · DAY {k.day}</div>
          <h1>TRAINING GROUNDS</h1>
        </div>
        <span />
      </header>
      <div className="dog-strip">
        {dogs.map((d) => (
          <button key={d.id} className={`dog-chip ${d.id === sel ? 'selected' : ''}`} onClick={() => setSel(d.id)}>
            <CoatSwatch look={d.look} size={22} /> {d.name}
          </button>
        ))}
        {dogs.length === 0 && <p className="fine">No dogs old enough to train.</p>}
      </div>
      {dog && (
        <div className="training-body">
          <div className="panel">
            <h3>{dog.name.toUpperCase()} <small>{ageLabel(dog.ageMonths)} · {stageName(effAge(dog))}</small></h3>
            <Meter label="Fatigue" value={dog.fatigue} tone={dog.fatigue > 60 ? 'bad' : undefined} />
            <Meter label="Condition" value={dog.condition} tone={dog.condition < 50 ? 'bad' : 'good'} />
            <Meter label="Mood" value={dog.mood} tone="gold" />
            <Meter label="Learning speed" value={ageGainFactor(effAge(dog), dog.potentials.maturityRate) * 100} tone="gold" />
            {dog.diet.sessionsLeft > 0 && <p className="fine">🍽 {dog.diet.name}: +{Math.round((dog.diet.mult - 1) * 100)}% to {dog.diet.focus} training for {dog.diet.sessionsLeft} more sessions.</p>}
            <p className="fine">Young dogs learn fastest. Veterans gain slowly, and their ceilings close in with age.</p>
            <StatBars dog={dog} />
          </div>
          <div className="exercises">
            {(Object.keys(K.exercises) as ExerciseId[]).map((ex) => {
              const e = K.exercises[ex];
              const block = trainBlock(dog, ex);
              return (
                <button key={ex} className="exercise" disabled={!!block} onClick={() => { setResult(null); setPlaying(ex); }} title={block ?? ''}>
                  <span className="ex-icon">{EX_ICON[ex]}</span>
                  <b>{e.name}</b>
                  <span className="ex-blurb">{e.blurb}</span>
                  <span className="ex-gains">{Object.keys(e.gains).map((g) => ATTR_LABEL[g as Trainable]).join(' · ')}</span>
                  <span className={`ex-cost ${e.fatigue < 0 ? 'good' : ''}`}>{e.fatigue < 0 ? `Recovers ${-e.fatigue} fatigue` : `+${e.fatigue} fatigue`}</span>
                  {block && <span className="ex-block">{block}</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {playing && dog && (
        <div className="modal mg-modal">
          <MiniGameHost
            exercise={playing}
            title={K.exercises[playing].name.toUpperCase()}
            onCancel={() => setPlaying(null)}
            onFinish={(score, detail) => {
              let r: ReturnType<typeof applyTraining>;
              try {
                r = act<ReturnType<typeof applyTraining>>({ t: 'train', dogId: dog.id, ex: playing, score });
              } catch {
                setPlaying(null);
                return;
              }
              if (r.grade === 'S' || r.grade === 'A') playFanfare(true);
              setResult({ ...r, detail, ex: playing });
              setPlaying(null);
            }}
          />
        </div>
      )}
      {result && dog && (
        <div className="modal" onClick={() => setResult(null)}>
          <div className="modal-card result-card" onClick={(e) => e.stopPropagation()}>
            <div className="kicker">{K.exercises[result.ex].name.toUpperCase()}</div>
            <div className={`grade g${result.grade}`}>{result.grade}</div>
            <p className="fine">{result.detail}</p>
            <ul className="gains">
              {Object.entries(result.gains).map(([a, v]) => <li key={a}><span>{ATTR_LABEL[a as Trainable]}</span><b>+{v?.toFixed(1)}</b></li>)}
              {Object.keys(result.gains).length === 0 && <li><span>No gains this time.</span></li>}
            </ul>
            {result.capped.length > 0 && <p className="fine warn">{result.capped.map((c) => ATTR_LABEL[c]).join(', ')} {result.capped.length > 1 ? 'are' : 'is'} at {dog.name}'s ceiling for this age.</p>}
            <div className="row-actions">
              <button className="btn-start" disabled={!!trainBlock(dog, result.ex)} onClick={() => { const ex = result.ex; setResult(null); setPlaying(ex); }}>AGAIN</button>
              <button className="btn-ghost" onClick={() => setResult(null)}>DONE</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
