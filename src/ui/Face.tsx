import F from '../data/faces.json';

// The CD's character portraits (public/faces/atlas.webp, src/data/faces.json): owners, rivals, staff.

export const FACE_COUNT = F.count;
/** A stable face for any name (CPU owners, bidders), avoiding the reserved ones when possible. */
export function faceFor(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return (h >>> 0) % F.count;
}

export function Face({ id, size = 48, round = false, title }: { id: number; size?: number; round?: boolean; title?: string }) {
  const i = ((id % F.count) + F.count) % F.count;
  const scale = size / F.w;
  const h = Math.round(F.h * scale);
  const col = i % F.cols, row = Math.floor(i / F.cols);
  const rows = Math.ceil(F.count / F.cols);
  return (
    <span
      className={`face ${round ? 'round' : ''}`}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      style={{
        width: size, height: round ? size : h,
        backgroundImage: `url(${import.meta.env.BASE_URL}faces/atlas.webp)`,
        backgroundSize: `${F.cols * F.w * scale}px ${rows * F.h * scale}px`,
        backgroundPosition: `-${col * F.w * scale}px -${row * F.h * scale + (round ? (h - size) * 0.25 : 0)}px`,
      }}
    />
  );
}
