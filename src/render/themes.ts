// The look of each raceway (tracks.json `theme`). Palm Valley's values are the original
// stadium's, unchanged; the others are original placeholder looks (docs/TRACKS.md).

type RGB = [number, number, number];
export interface StadiumTheme {
  sky: { top: RGB; mid: RGB; low: RGB; sun: RGB; sunDir: [number, number, number]; horizon: RGB; stars: number };
  fog: [string, number, number];
  hemi: [string, string, number];
  sun: [string, number];
  flood: number;
  exposure: number;
  ground: { base: string; specks: string[]; tint: string };
  grass: { base: string; specks: string[] };
  track: { base: string; specks: string[]; lines: string };
  stand: { a: string; b: string; back: string; roof: string };
  props: 'palm' | 'oak' | 'neon' | 'spire';
  backdrop: 'mountains' | 'hills' | 'skyline' | 'woods' | 'pyramids';
  backdropColors: [string, string];
  /** Floodlight glow strength (night tracks glow more). */
  glow: number;
  boards: [string, string, string][];
  /** Which sponsor strip A to hang (public/ads/strip-<id>.webp). */
  stripA: string;
  screenSub: string;
}

export const THEMES: Record<string, StadiumTheme> = {
  desert: {
    sky: { top: [0.04, 0.06, 0.2], mid: [0.24, 0.16, 0.42], low: [0.98, 0.52, 0.32], sun: [1.0, 0.55, 0.25], sunDir: [-0.8, 0.08, -0.6], horizon: [0.55, 0.32, 0.36], stars: 0 },
    fog: ['#7a4f6e', 180, 900],
    hemi: ['#9fb0ff', '#7a5232', 1.5],
    sun: ['#ffc89a', 1.6],
    flood: 1.3,
    exposure: 1.05,
    ground: { base: '#b8875a', specks: ['#9c6f45', '#cfa070', '#8a5f3a'], tint: '#c79a6c' },
    grass: { base: '#3d8f3c', specks: ['#2f7a31', '#4aa346'] },
    track: { base: '#c98f5a', specks: ['#b07a48', '#dca46e', '#a86f40', '#e4b07c'], lines: '#e8c39a' },
    stand: { a: '#2b3a8f', b: '#24307a', back: '#1a2160', roof: '#d8dbe6' },
    props: 'palm',
    backdrop: 'mountains',
    backdropColors: ['#6b3f5e', '#7d4a5f'],
    glow: 1,
    boards: [['PALM VALLEY RACEWAY', '#ffcc22', '#1b2a6b'], ['TINY MANA STUDIOS', '#ffffff', '#d4235a'], ['DESERT KIBBLE CO.', '#1b1b1b', '#ffb21f'], ['GOC  •  OWNERS CLUB', '#ffffff', '#178a4a']],
    stripA: 'a',
    screenSub: 'PALM VALLEY RACEWAY',
  },
  park: {
    sky: { top: [0.22, 0.42, 0.78], mid: [0.48, 0.66, 0.9], low: [0.86, 0.9, 0.92], sun: [1.0, 0.95, 0.8], sunDir: [0.5, 0.45, -0.7], horizon: [0.6, 0.7, 0.62], stars: 0 },
    fog: ['#a9c3c9', 220, 1000],
    hemi: ['#d8ecff', '#4f6b3a', 1.7],
    sun: ['#fff4dc', 1.9],
    flood: 0.6,
    exposure: 1.0,
    ground: { base: '#4f8a3e', specks: ['#3f7a34', '#5d9a48', '#6aa653'], tint: '#6aa25a' },
    grass: { base: '#3f9a42', specks: ['#2f8a36', '#53ad52'] },
    track: { base: '#b9845a', specks: ['#a1714c', '#cc9468', '#946644', '#d6a276'], lines: '#e9cdb0' },
    stand: { a: '#2f6b3f', b: '#285c36', back: '#1d4228', roof: '#f0f0ea' },
    props: 'oak',
    backdrop: 'hills',
    backdropColors: ['#4f7f45', '#5d8f50'],
    glow: 0.35,
    boards: [['EMERALD PARK', '#ffffff', '#1f7a3d'], ['TINY MANA STUDIOS', '#ffffff', '#d4235a'], ['SHAMROCK SNACKS', '#1b1b1b', '#9be36b'], ['GOC  •  OWNERS CLUB', '#ffcc22', '#1b2a6b']],
    stripA: 'a-emerald',
    screenSub: 'EMERALD PARK',
  },
  neon: {
    sky: { top: [0.01, 0.01, 0.05], mid: [0.06, 0.02, 0.14], low: [0.4, 0.06, 0.35], sun: [0.2, 0.8, 1.0], sunDir: [0.0, -0.2, -1.0], horizon: [0.25, 0.05, 0.25], stars: 1 },
    fog: ['#2a0f3a', 160, 820],
    hemi: ['#7a5cff', '#2a1430', 1.1],
    sun: ['#ff5fd2', 0.7],
    flood: 1.6,
    exposure: 1.1,
    ground: { base: '#3a2a3a', specks: ['#2c1f2e', '#4a364a', '#24182a'], tint: '#5a4458' },
    grass: { base: '#1d5a4a', specks: ['#16483c', '#256a58'] },
    track: { base: '#b07a56', specks: ['#986846', '#c48a62', '#8a5a3e', '#d09670'], lines: '#ffd1f0' },
    stand: { a: '#3a1b6b', b: '#2c1458', back: '#160a2e', roof: '#ff4fbf' },
    props: 'neon',
    backdrop: 'skyline',
    backdropColors: ['#1a1030', '#24143e'],
    glow: 1.6,
    boards: [['NEON SANDS', '#ff4fbf', '#0b0b1e'], ['TINY MANA STUDIOS', '#ffffff', '#d4235a'], ['LUCKY BONE DINER', '#20f0ff', '#1a0a2e'], ['GOC  •  OWNERS CLUB', '#ffcc22', '#1b2a6b']],
    stripA: 'a-neon',
    screenSub: 'NEON SANDS',
  },
  classic: {
    sky: { top: [0.06, 0.1, 0.28], mid: [0.25, 0.32, 0.55], low: [0.92, 0.7, 0.52], sun: [1.0, 0.72, 0.45], sunDir: [0.75, 0.05, -0.65], horizon: [0.42, 0.42, 0.5], stars: 0.3 },
    fog: ['#5b6280', 200, 950],
    hemi: ['#b9c6ff', '#4b3a2a', 1.45],
    sun: ['#ffd2a0', 1.3],
    flood: 1.4,
    exposure: 1.05,
    ground: { base: '#3f6a36', specks: ['#355c2e', '#4a7a40', '#2f5229'], tint: '#58824c' },
    grass: { base: '#3a8a3e', specks: ['#2d7a33', '#479a49'] },
    track: { base: '#a77450', specks: ['#8f6244', '#b9845c', '#80583c', '#c4906a'], lines: '#e4cdb4' },
    stand: { a: '#7a1f2b', b: '#6a1a25', back: '#3a1016', roof: '#e8e2d0' },
    props: 'spire',
    backdrop: 'woods',
    backdropColors: ['#2f4a2c', '#3a5634'],
    glow: 1.1,
    boards: [['CROWN PARK', '#ffd56a', '#5a1020'], ['TINY MANA STUDIOS', '#ffffff', '#d4235a'], ['ROYAL BISCUIT CO.', '#1b1b1b', '#e8d8a8'], ['GOC  •  OWNERS CLUB', '#ffffff', '#178a4a']],
    stripA: 'a-crown',
    screenSub: 'CROWN PARK',
  },
  giza: {
    sky: { top: [0.01, 0.02, 0.08], mid: [0.05, 0.06, 0.2], low: [0.32, 0.18, 0.28], sun: [1.0, 0.8, 0.4], sunDir: [0.0, -0.3, -1.0], horizon: [0.22, 0.14, 0.18], stars: 1 },
    fog: ['#1c1530', 220, 1000],
    hemi: ['#8a8cff', '#3a2a1c', 1.15],
    sun: ['#ffcf7a', 0.6],
    flood: 1.6,
    exposure: 1.1,
    ground: { base: '#8a6a4a', specks: ['#76583c', '#9c7a56', '#6a4e34'], tint: '#9a7a58' },
    grass: { base: '#2f7a3a', specks: ['#24682f', '#3a8a44'] },
    track: { base: '#c08a58', specks: ['#a87648', '#d29a68', '#9a6a40', '#dcaa78'], lines: '#ffe0b0' },
    stand: { a: '#1d3a7a', b: '#16306a', back: '#0e1e48', roof: '#e8c06a' },
    props: 'palm',
    backdrop: 'pyramids',
    backdropColors: ['#e0a24a', '#c88a3a'],
    glow: 1.4,
    boards: [["THE PHARAOH'S CUP", '#ffd56a', '#0e1e48'], ['TINY MANA STUDIOS', '#ffffff', '#d4235a'], ['NILE NIBBLES', '#1b1b1b', '#ffcf4a'], ['GOC  •  OWNERS CLUB', '#ffffff', '#178a4a']],
    stripA: 'a-giza',
    screenSub: "THE PHARAOH'S OVAL · GIZA",
  },
};

export const themeFor = (id: string | undefined) => THEMES[id ?? 'desert'] ?? THEMES.desert;
