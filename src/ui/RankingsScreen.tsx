import { useEffect, useState } from 'react';
import { ApiError, api, flag, useOwner } from '../net/account';
import type { CoatLook } from '../sim/genetics';
import { CoatSwatch } from './DogViewer';

// Online rankings, from official (server-replayed) races only.

interface Row { races: number; wins: number; places: number; best: number | null }
interface Data {
  owners: (Row & { id: string; name: string; nationality: string })[];
  dogs: (Row & { dog_id: string; name: string; look: CoatLook | null; owner: string; nationality: string })[];
  fastest: { name: string; look: CoatLook | null; owner: string; nationality: string; time: number }[];
  mine: (Row & { id: string }) | null;
}
type Tab = 'owners' | 'dogs' | 'fastest';

const t2 = (x: number | null | undefined) => (x === null || x === undefined || !Number.isFinite(x) ? '—' : `${Number(x).toFixed(2)}s`);
const pct = (w: number, n: number) => (n ? `${Math.round((w / n) * 100)}%` : '—');

export function RankingsScreen({ onBack }: { onBack: () => void }) {
  const owner = useOwner();
  const [tab, setTab] = useState<Tab>('owners');
  const [period, setPeriod] = useState<'all' | 'week'>('all');
  const [data, setData] = useState<Data | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setMsg(null);
    api<Data>('rankings', { period })
      .then((d) => alive && setData(d))
      .catch((e) => alive && setMsg(e instanceof ApiError ? e.message : 'Could not reach the rankings. Check your connection.'));
    return () => { alive = false; };
  }, [period]);

  const myPlace = data && owner ? data.owners.findIndex((o) => o.id === owner.id) : -1;

  return (
    <div className="screen page-screen online-screen">
      <header className="arcade-header">
        <button className="btn-ghost" onClick={onBack}>◀ BACK</button>
        <div className="header-title"><div className="kicker">ONLINE · OFFICIAL RESULTS ONLY</div><h1>RANKINGS</h1></div>
        <span />
      </header>
      <div className="rank-body">
        <div className="rank-controls">
          <div className="seg">
            {(['owners', 'dogs', 'fastest'] as Tab[]).map((t) => (
              <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'owners' ? 'OWNERS' : t === 'dogs' ? 'DOGS' : 'FASTEST'}</button>
            ))}
          </div>
          <div className="seg">
            <button className={period === 'all' ? 'on' : ''} onClick={() => setPeriod('all')}>ALL TIME</button>
            <button className={period === 'week' ? 'on' : ''} onClick={() => setPeriod('week')}>THIS WEEK</button>
          </div>
        </div>
        {owner && data?.mine && (
          <div className="rank-mine">
            <span>{flag(owner.nationality)} <b>{owner.name}</b>{myPlace >= 0 ? ` · #${myPlace + 1}` : ''}</span>
            <span>{data.mine.wins} wins · {data.mine.places} top-3 · {data.mine.races} races · best {t2(data.mine.races ? data.mine.best : null)}</span>
          </div>
        )}
        {msg && <p className="fine warn">{msg}</p>}
        {!data && !msg && <p className="fine">Loading…</p>}
        {data && tab === 'owners' && (
          <table className="rank-table">
            <thead><tr><th>#</th><th>OWNER</th><th>WINS</th><th>TOP 3</th><th>RACES</th><th className="hide-sm">WIN %</th></tr></thead>
            <tbody>
              {data.owners.map((o, i) => (
                <tr key={o.id} className={o.id === owner?.id ? 'me' : ''}>
                  <td>{i + 1}</td><td>{flag(o.nationality)} <b>{o.name}</b></td><td>{o.wins}</td><td>{o.places}</td><td>{o.races}</td><td className="hide-sm">{pct(o.wins, o.races)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {data && tab === 'dogs' && (
          <table className="rank-table">
            <thead><tr><th>#</th><th>GREYHOUND</th><th>WINS</th><th>RACES</th><th>BEST</th></tr></thead>
            <tbody>
              {data.dogs.map((d, i) => (
                <tr key={d.dog_id} className={d.owner === owner?.name ? 'mine' : ''}>
                  <td>{i + 1}</td>
                  <td><span className="rank-dog">{d.look && <CoatSwatch look={d.look} size={16} />} <b>{d.name}</b></span><small className="owner-tag"> {flag(d.nationality)} {d.owner}</small></td>
                  <td>{d.wins}</td><td>{d.races}</td><td>{t2(d.best)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {data && tab === 'fastest' && (
          <>
            <p className="fine">Fastest times at Palm Valley Raceway, 480m.</p>
            <table className="rank-table">
              <thead><tr><th>#</th><th>GREYHOUND</th><th>TIME</th></tr></thead>
              <tbody>
                {data.fastest.map((d, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td><span className="rank-dog">{d.look && <CoatSwatch look={d.look} size={16} />} <b>{d.name}</b></span><small className="owner-tag"> {flag(d.nationality)} {d.owner}</small></td>
                    <td className="gold">{t2(d.time)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        {data && ((tab === 'owners' && !data.owners.length) || (tab === 'dogs' && !data.dogs.length) || (tab === 'fastest' && !data.fastest.length)) && (
          <p className="fine">No official races {period === 'week' ? 'this week' : 'yet'}. Win one in Multiplayer and you're on the board.</p>
        )}
      </div>
    </div>
  );
}
