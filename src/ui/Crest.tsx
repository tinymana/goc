import type { ReactElement } from 'react';
import type { OwnerProfile } from '../game/kennel';

// The owner's kennel crest: a shield split in the two kennel colours, with an emblem.
// Original placeholder art (docs/ASSET_MANIFEST.md).

const EMBLEMS: Record<string, ReactElement> = {
  paw: (
    <g>
      <ellipse cx="50" cy="68" rx="15" ry="12" />
      <ellipse cx="32" cy="50" rx="6" ry="8" />
      <ellipse cx="44" cy="42" rx="6" ry="8" />
      <ellipse cx="56" cy="42" rx="6" ry="8" />
      <ellipse cx="68" cy="50" rx="6" ry="8" />
    </g>
  ),
  star: <polygon points="50,30 56,48 75,48 60,59 66,77 50,66 34,77 40,59 25,48 44,48" />,
  crown: <path d="M28 72 L24 40 L38 54 L50 34 L62 54 L76 40 L72 72 Z" />,
  bolt: <path d="M56 28 L32 62 H48 L42 86 L68 50 H52 Z" />,
  moon: <path d="M60 30 A26 26 0 1 0 64 80 A20 20 0 1 1 60 30 Z" />,
  heart: <path d="M50 80 C30 66 24 56 24 47 C24 38 31 32 39 32 C44 32 48 35 50 39 C52 35 56 32 61 32 C69 32 76 38 76 47 C76 56 70 66 50 80 Z" />,
  diamond: <polygon points="50,28 72,56 50,84 28,56" />,
  flame: <path d="M50 84 C36 84 28 74 30 62 C32 52 40 46 42 36 C48 42 50 48 50 54 C54 48 58 44 58 36 C66 44 72 54 70 66 C68 76 60 84 50 84 Z" />,
};

const SHIELD = 'M10 8 H90 V58 C90 88 50 112 50 112 C50 112 10 88 10 58 Z';

export function Crest({ owner, size = 48, title }: { owner?: Pick<OwnerProfile, 'colours' | 'crest'> | null; size?: number; title?: string }) {
  const [a, b] = owner?.colours ?? ['#1e63d6', '#ffd23f'];
  const id = `crest-${a.slice(1)}-${b.slice(1)}-${owner?.crest ?? 'paw'}`;
  return (
    <svg className="crest" width={size} height={size * 1.2} viewBox="0 0 100 120" role="img" aria-label={title ?? 'Kennel crest'}>
      <defs>
        <clipPath id={id}><path d={SHIELD} /></clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        <rect x="0" y="0" width="100" height="120" fill={a} />
        <polygon points="100,0 100,120 0,120" fill={b} />
      </g>
      <path d={SHIELD} fill="none" stroke="#ffd86b" strokeWidth="5" />
      <g fill="#ffffff" stroke="#151515" strokeWidth="3" strokeLinejoin="round">{EMBLEMS[owner?.crest ?? 'paw'] ?? EMBLEMS.paw}</g>
    </svg>
  );
}
