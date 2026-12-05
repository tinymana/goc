import gameData from '../data';

export const ordinal = (n: number) => {
  const s = ['TH', 'ST', 'ND', 'RD'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

/** Greyhound-style margin: SH, HD, NK, then lengths to the nearest quarter. */
export function marginLabel(lengths: number): string {
  if (lengths <= 0.001) return 'DH';
  if (lengths < 0.15) return 'SH';
  if (lengths < 0.3) return 'HD';
  if (lengths < 0.45) return 'NK';
  const q = Math.round(lengths * 4) / 4;
  const whole = Math.floor(q);
  const frac = q - whole;
  const f = frac === 0.25 ? '¼' : frac === 0.5 ? '½' : frac === 0.75 ? '¾' : '';
  if (whole >= 15) return 'DIST';
  return `${whole || ''}${f}`.trim() || '½';
}

export const jacket = (trap: number) => gameData.jackets[trap - 1];

export function TrapChip({ trap, size = 'md' }: { trap: number; size?: 'sm' | 'md' | 'lg' }) {
  const j = jacket(trap);
  return (
    <span
      className={`trap-chip trap-chip-${size}${j.stripe ? ' striped' : ''}`}
      style={{ background: j.color, color: j.number }}
      aria-label={`Trap ${trap}, ${j.name}`}
    >
      {trap}
    </span>
  );
}
