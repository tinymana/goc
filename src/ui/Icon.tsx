// The CD's icon set (public/ui/icons, assets/ui/source/icons.png): foods, care, training, beds and kit.

export type IconId =
  | 'kennelMix' | 'sprintMix' | 'powerBowl' | 'staminaFeast' | 'mindMeal' | 'recoveryStew' | 'treat' | 'water'
  | 'pet' | 'trap' | 'sprint' | 'corner' | 'endurance' | 'recall' | 'swim' | 'stopwatch'
  | 'straw' | 'fleece' | 'raised' | 'memory' | 'daybed' | 'toy' | 'collar' | 'jewelCollar' | 'warmCoat' | 'coolCoat';

/** Each flavour shown by the food that carries it (the liver biscuit is the treat). */
export const FLAVOR_ICON_ID: Record<string, IconId> = { chicken: 'sprintMix', beef: 'powerBowl', fish: 'staminaFeast', lamb: 'mindMeal', turkey: 'recoveryStew', liver: 'treat' };

export function Icon({ id, size = 32, className = '' }: { id: string; size?: number; className?: string }) {
  return <img className={`ui-icon ${className}`} src={`${import.meta.env.BASE_URL}ui/icons/${id}.webp`} alt="" aria-hidden width={size} height={size} draggable={false} style={{ width: size, height: size }} />;
}
