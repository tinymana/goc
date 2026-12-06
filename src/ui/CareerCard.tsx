import { CARD_TIERS, type CardTier, type CareerCard } from '../game/cards';
import type { CoatLook } from '../sim/genetics';

// A collectible career card (docs/CARDS.md): the CD's tier frames (public/ui/cards) over a portrait in the
// dog's coat (public/ui/portraits). A rare coat adds the holo finish.

const ART = `${import.meta.env.BASE_URL}ui/`;
/** Where each frame's portrait window and stats band sit, in % of the frame. */
const FRAME: Record<CardTier, { ratio: number; win: [number, number, number, number]; band: [number, number] }> = {
  bronze: { ratio: 420 / 639, win: [8.3, 7.5, 91.4, 65.6], band: [70, 95] },
  silver: { ratio: 420 / 629, win: [8.8, 7.5, 91.2, 65.3], band: [70, 95] },
  gold: { ratio: 420 / 631, win: [8.6, 7.8, 91.2, 65.5], band: [70, 95] },
  legend: { ratio: 420 / 711, win: [8.8, 20.3, 91.2, 69.3], band: [74.5, 94] },
};

/** The portrait for a coat: the nearest of the six painted coats (rare coats get a finish on top). */
export function portraitOf(look: CoatLook): { src: string; filter?: string } {
  const r = look.rare?.id;
  if (r === 'nubis') return { src: `${ART}portraits/fawn.webp`, filter: 'sepia(0.6) saturate(2.2) brightness(1.12) hue-rotate(-8deg)' };
  if (r === 'sphinx') return { src: `${ART}portraits/black.webp`, filter: 'contrast(1.15) brightness(0.85)' };
  if (r === 'ra') return { src: `${ART}portraits/fawn.webp`, filter: 'brightness(1.6) saturate(0.25) drop-shadow(0 0 14px rgba(255,190,90,0.9))' };
  const coat = look.pattern === 'parti' || look.color === 'white' ? 'parti' : look.color === 'brindle' || look.pattern === 'brindle' ? 'brindle' : look.color;
  return { src: `${ART}portraits/${['black', 'blue', 'red', 'fawn', 'brindle', 'parti'].includes(coat) ? coat : 'fawn'}.webp` };
}

export function CareerCardView({ card, onClick }: { card: CareerCard; onClick?: () => void }) {
  const holo = !!card.look.rare;
  const f = FRAME[card.tier];
  const p = portraitOf(card.look);
  const s = card.stats;
  return (
    <button type="button" className={`career-card tier-${card.tier} ${holo ? 'holo' : ''}`} style={{ aspectRatio: String(f.ratio) }} onClick={onClick} aria-label={`${card.name}: ${card.label}, season ${card.season}`}>
      <span className="cc-window" style={{ left: `${f.win[0]}%`, top: `${f.win[1]}%`, width: `${f.win[2] - f.win[0]}%`, height: `${f.win[3] - f.win[1]}%` }}>
        <img src={p.src} alt="" draggable={false} style={p.filter ? { filter: p.filter } : undefined} />
        <span className="cc-tier">{CARD_TIERS[card.tier].label.toUpperCase()}{holo ? ' · HOLO' : ''}</span>
        <span className="cc-season">S{card.season}</span>
      </span>
      <img className="cc-frame" src={`${ART}cards/${card.tier}.webp`} alt="" draggable={false} />
      <span className="cc-band" style={{ top: `${f.band[0]}%`, height: `${f.band[1] - f.band[0]}%` }}>
        <b className="cc-name">{card.name}</b>
        <span className="cc-label">{card.label}</span>
        <span className="cc-stats">{s.rating} rtg · {s.wins}/{s.starts} wins · {s.best ? `${s.best.toFixed(2)}s` : '—'}</span>
      </span>
    </button>
  );
}

export function CardAlbum({ cards, empty }: { cards: CareerCard[]; empty: string }) {
  if (!cards.length) return <div className="panel hall-empty"><p className="fine">{empty}</p></div>;
  return <div className="card-album">{cards.map((c) => <CareerCardView key={c.id} card={c} />)}</div>;
}
