import { useState } from 'react';
import { kennel, useKennel, activeDogs } from '../game/kennel';
import {
  FACILITIES, FACILITY_IDS, STAFF, STAFF_IDS, buildFacility, capacityOf, hasStaff, hireStaff, levelOf, nextLevel, releaseStaff, weeklyWages,
  type FacilityId, type StaffId,
} from '../game/facilities';
import { BarryBubble, barry } from './BarryBubble';
import { Face } from './Face';
import type { Call } from '../game/announcer';

// Kennel upgrades and staff (docs/FACILITIES.md): build facilities level by level, hire staff on a
// weekly wage. The bonuses work everywhere (training, overnight rest, litters, kennel places).

export function FacilitiesScreen({ onBack }: { onBack: () => void }) {
  const k = useKennel();
  const [msg, setMsg] = useState<string | null>(null);
  const [call, setCall] = useState<Call | null>(null);
  const build = (f: FacilityId) => {
    let r = { ok: false, message: '' };
    kennel.update((s) => { r = buildFacility(s, f); });
    setMsg(r.message);
    if (r.ok) setCall(barry().line('upgradeBuilt', performance.now() / 1000));
  };
  const hire = (id: StaffId) => {
    let r = { ok: false, message: '' };
    kennel.update((s) => { r = hireStaff(s, id); });
    setMsg(r.message);
    if (r.ok) setCall(barry().line('staffHired', performance.now() / 1000));
  };
  const release = (id: StaffId) => {
    if (!confirm(`Let your ${STAFF[id].name} go?`)) return;
    let r = { ok: false, message: '' };
    kennel.update((s) => { r = releaseStaff(s, id); });
    setMsg(r.message);
  };
  const wages = weeklyWages(k);
  return (
    <div className="screen page-screen facilities-screen">
      <header className="arcade-header">
        <button className="btn-ghost" onClick={onBack}>◀ MENU</button>
        <div className="header-title">
          <div className="kicker">{k.name.toUpperCase()}</div>
          <h1>KENNEL UPGRADES</h1>
        </div>
        <span className="credits-pill">💰 {k.credits.toLocaleString()}</span>
      </header>
      <div className="hall-hero">
        <img src={`${import.meta.env.BASE_URL}title/art-giza-trainer.webp`} alt="" draggable={false} />
        <div className="hall-hero-text">
          <b>{activeDogs(k).length}/{capacityOf(k)} places · staff wages {wages} a week</b>
          <span>Build once and keep it. Staff are paid every Monday.</span>
        </div>
      </div>
      {msg && <div className="toast-line" role="status">{msg}</div>}
      <div className="hall-body">
        <h3 className="hall-sub">FACILITIES</h3>
        <div className="facility-grid">
          {FACILITY_IDS.map((f) => {
            const fac = FACILITIES[f];
            const lv = levelOf(k, f);
            const next = nextLevel(k, f);
            const cost = next?.cost ?? 0;
            return (
              <div key={f} className="panel facility">
                <div className="facility-top">
                  <span className="facility-icon" aria-hidden>{fac.icon}</span>
                  <div>
                    <b>{fac.name}</b>
                    <span className="pips" aria-label={`Level ${lv} of ${fac.levels.length - 1}`}>
                      {fac.levels.slice(1).map((_, i) => <i key={i} className={i < lv ? 'on' : ''} />)}
                    </span>
                  </div>
                </div>
                <p className="fine">{fac.blurb}</p>
                <div className="facility-now">Now: <b>{fac.levels[lv].label}</b>{next && <> → <b>{next.label}</b></>}</div>
                {next
                  ? <button className="btn-start small" disabled={k.credits < cost} onClick={() => build(f)}>UPGRADE · {cost.toLocaleString()} cr</button>
                  : <span className="facility-done">✓ FULLY BUILT</span>}
              </div>
            );
          })}
        </div>
        <h3 className="hall-sub">STAFF</h3>
        <div className="facility-grid">
          {STAFF_IDS.map((id) => {
            const st = STAFF[id];
            const on = hasStaff(k, id);
            return (
              <div key={id} className={`panel facility ${on ? 'hired' : ''}`}>
                <div className="facility-top">
                  <Face id={st.face} size={52} title={st.name} />
                  <div>
                    <b>{st.name}</b>
                    <span className="fine">{st.wage} credits a week{on ? ' · on the team' : ''}</span>
                  </div>
                </div>
                <p className="fine">{st.blurb}</p>
                {on
                  ? <button className="btn-ghost small" onClick={() => release(id)}>LET GO</button>
                  : <button className="btn-start small" disabled={k.credits < st.wage} onClick={() => hire(id)}>HIRE · {st.wage} cr first week</button>}
              </div>
            );
          })}
        </div>
      </div>
      <BarryBubble call={call} className="floating" hideAfter={8000} />
    </div>
  );
}
