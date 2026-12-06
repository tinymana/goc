import { CARD_TIERS, type CareerCard } from '../game/cards';
import { CoatSwatch } from './DogViewer';

// A collectible career card (docs/CARDS.md): the tier sets the frame, a rare coat adds the holo finish.

export function CareerCardView({ card, onClick }: { card: CareerCard; onClick?: () => void }) {
  const holo = !!card.look.rare;
  const s = card.stats;
  return (
    <button type="button" className={`career-card tier-${card.tier} ${holo ? 'holo' : ''}`} onClick={onClick} aria-label={`${card.name}: ${card.label}, season ${card.season}`}>
      <span className="cc-tier">{CARD_TIERS[card.tier].label.toUpperCase()}{holo ? ' · HOLO' : ''}</span>
      <span className="cc-art"><CoatSwatch look={card.look} size={86} /></span>
      <b className="cc-name">{card.name}</b>
      <span className="cc-label">{card.label}</span>
      <span className="cc-stats">
        <span><b>{s.rating}</b>RTG</span>
        <span><b>{s.wins}/{s.starts}</b>WINS</span>
        <span><b>{s.best ? s.best.toFixed(2) : '—'}</b>BEST</span>
      </span>
      <span className="cc-foot">{s.grade}{s.titles ? ` · 🏆 ${s.titles}` : ''} · Season {card.season}</span>
    </button>
  );
}

export function CardAlbum({ cards, empty }: { cards: CareerCard[]; empty: string }) {
  if (!cards.length) return <div className="panel hall-empty"><p className="fine">{empty}</p></div>;
  return <div className="card-album">{cards.map((c) => <CareerCardView key={c.id} card={c} />)}</div>;
}
