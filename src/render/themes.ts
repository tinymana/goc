// The look of each raceway (tracks.json `theme`), matched to the CD's raceway paintings
// (public/raceways). Original placeholder looks (docs/TRACKS.md, ASSET_MANIFEST).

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
  backdrop: 'mountains' | 'hills' | 'skyline' | 'woods' | 'pyramids' | 'temples' | 'citadel' | 'nile' | 'port' | 'resort';
  backdropColors: [string, string];
  /** Pyramids lit gold at night (drawn unlit so they glow) rather than sunlit sandstone. */
  backdropLit?: boolean;
  /** Sea or river colour behind the back straight (render/scenery.ts). */
  water?: string;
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
    backdrop: 'pyramids',
    backdropColors: ['#d29a5a', '#bf8648'],
    glow: 1,
    boards: [['GIZA ROYAL RACEWAY', '#ffcc22', '#1b2a6b'], ['TINY MANA STUDIOS', '#ffffff', '#d4235a'], ['DESERT KIBBLE CO.', '#1b1b1b', '#ffb21f'], ['GOC  •  OWNERS CLUB', '#ffffff', '#178a4a']],
    stripA: 'a',
    screenSub: 'GIZA ROYAL RACEWAY · PALM VALLEY CLUB',
  },
  luxor: {
    sky: { top: [0.1, 0.06, 0.28], mid: [0.6, 0.28, 0.52], low: [1.0, 0.62, 0.32], sun: [1.0, 0.6, 0.25], sunDir: [0.7, 0.07, -0.7], horizon: [0.7, 0.4, 0.4], stars: 0 },
    fog: ['#a8607a', 220, 1000],
    hemi: ['#ffc0d8', '#7a5232', 1.5],
    sun: ['#ffc080', 1.7],
    flood: 1.2,
    exposure: 1.05,
    ground: { base: '#c4925e', specks: ['#a87a4c', '#d6a470', '#94683e'], tint: '#d0a070' },
    grass: { base: '#3d8f3c', specks: ['#2f7a31', '#4aa346'] },
    track: { base: '#c48a56', specks: ['#ac7646', '#d89c66', '#a06c40', '#e2ac78'], lines: '#ffe0b0' },
    stand: { a: '#5a2a6b', b: '#4a225a', back: '#2c1238', roof: '#e8c06a' },
    props: 'palm',
    backdrop: 'temples',
    backdropColors: ['#d6a468', '#c08e56'],
    glow: 0.9,
    boards: [['LUXOR HERITAGE PARK', '#ffd56a', '#5a2a6b'], ['TINY MANA STUDIOS', '#ffffff', '#d4235a'], ['THEBES TEA ROOMS', '#1b1b1b', '#ffcf4a'], ['GOC  •  OWNERS CLUB', '#ffffff', '#178a4a']],
    stripA: 'a-luxor',
    screenSub: 'LUXOR HERITAGE PARK',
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
    boards: [['CAIRO METROPOLITAN', '#ffcf4a', '#0b0b1e'], ['TINY MANA STUDIOS', '#ffffff', '#d4235a'], ['LUCKY BONE DINER', '#20f0ff', '#1a0a2e'], ['GOC  •  OWNERS CLUB', '#ffcc22', '#1b2a6b']],
    stripA: 'a-cairo',
    screenSub: 'CAIRO METROPOLITAN',
  },
  alexandria: {
    sky: { top: [0.16, 0.36, 0.78], mid: [0.42, 0.62, 0.92], low: [0.86, 0.9, 0.96], sun: [1.0, 0.95, 0.82], sunDir: [0.5, 0.5, -0.7], horizon: [0.6, 0.74, 0.86], stars: 0 },
    fog: ['#a8c4dc', 240, 1100],
    hemi: ['#d8ecff', '#7a6a4a', 1.7],
    sun: ['#fff4dc', 1.9],
    flood: 0.6,
    exposure: 1.0,
    ground: { base: '#d2b88a', specks: ['#bea474', '#e2c89a', '#b09466'], tint: '#dcc496' },
    grass: { base: '#3f9a42', specks: ['#2f8a36', '#53ad52'] },
    track: { base: '#c99a64', specks: ['#b0844e', '#dcaa74', '#a07444', '#e6b884'], lines: '#fff0d0' },
    stand: { a: '#f0e8d8', b: '#e0d4bc', back: '#1b3a6b', roof: '#2a5a9a' },
    props: 'palm',
    backdrop: 'citadel',
    backdropColors: ['#dcc494', '#c8ae7c'],
    water: '#1f7fc0',
    glow: 0.35,
    boards: [['ALEXANDRIA GRAND', '#ffffff', '#0e3a6b'], ['TINY MANA STUDIOS', '#ffffff', '#d4235a'], ['PHAROS LEMONADE', '#1b1b1b', '#ffe14f'], ['GOC  •  OWNERS CLUB', '#ffcc22', '#1b2a6b']],
    stripA: 'a-alex',
    screenSub: 'ALEXANDRIA GRAND',
  },
  nile: {
    sky: { top: [0.2, 0.42, 0.78], mid: [0.5, 0.68, 0.9], low: [0.96, 0.88, 0.74], sun: [1.0, 0.92, 0.7], sunDir: [-0.5, 0.55, -0.6], horizon: [0.86, 0.76, 0.6], stars: 0 },
    fog: ['#d8c4a0', 240, 1100],
    hemi: ['#e8f2ff', '#8a6a3a', 1.7],
    sun: ['#fff0cc', 2.0],
    flood: 0.5,
    exposure: 1.02,
    ground: { base: '#d8a868', specks: ['#c49458', '#e8b878', '#b08048'], tint: '#e0b070' },
    grass: { base: '#4a9a3c', specks: ['#3a8a30', '#5aaa48'] },
    track: { base: '#d0a066', specks: ['#b88a52', '#e2b076', '#a87c48', '#eabe86'], lines: '#fff0d0' },
    stand: { a: '#c8582a', b: '#b04a22', back: '#6a2a14', roof: '#f4ead8' },
    props: 'palm',
    backdrop: 'nile',
    backdropColors: ['#e6b066', '#d49c56'],
    water: '#2f7fa8',
    glow: 0.3,
    boards: [['ASWAN DESERT CIRCUIT', '#ffe0a0', '#8a4a1a'], ['TINY MANA STUDIOS', '#ffffff', '#d4235a'], ['FELUCCA FIZZ', '#1b1b1b', '#7fd4ff'], ['GOC  •  OWNERS CLUB', '#ffffff', '#178a4a']],
    stripA: 'a-aswan',
    screenSub: 'ASWAN DESERT CIRCUIT',
  },
  port: {
    sky: { top: [0.12, 0.1, 0.3], mid: [0.6, 0.34, 0.42], low: [1.0, 0.56, 0.28], sun: [1.0, 0.6, 0.25], sunDir: [0.6, 0.06, -0.8], horizon: [0.62, 0.38, 0.34], stars: 0 },
    fog: ['#8a5a5a', 220, 1000],
    hemi: ['#ffc8b0', '#5a4a3a', 1.5],
    sun: ['#ffb070', 1.6],
    flood: 1.3,
    exposure: 1.05,
    ground: { base: '#a88a64', specks: ['#947654', '#bc9c74', '#80664a'], tint: '#b49670' },
    grass: { base: '#3d8a3c', specks: ['#2f7a31', '#4a9a46'] },
    track: { base: '#c08a58', specks: ['#a87648', '#d29a68', '#9a6a40', '#dcaa78'], lines: '#ffe0b0' },
    stand: { a: '#2a3a4a', b: '#22303e', back: '#141e28', roof: '#c8402a' },
    props: 'palm',
    backdrop: 'port',
    backdropColors: ['#9a7a5a', '#8a6a4c'],
    water: '#2c5a7a',
    glow: 1.1,
    boards: [['SUEZ INTERNATIONAL', '#ff8a3a', '#1a2a3a'], ['TINY MANA STUDIOS', '#ffffff', '#d4235a'], ['CANAL CARGO CO.', '#ffffff', '#2a6ab8'], ['GOC  •  OWNERS CLUB', '#ffcc22', '#1b2a6b']],
    stripA: 'a-suez',
    screenSub: 'SUEZ INTERNATIONAL',
  },
  resort: {
    sky: { top: [0.08, 0.1, 0.34], mid: [0.5, 0.36, 0.62], low: [1.0, 0.6, 0.48], sun: [1.0, 0.7, 0.4], sunDir: [0.6, 0.05, -0.8], horizon: [0.64, 0.5, 0.58], stars: 0.2 },
    fog: ['#9a7a9a', 220, 1000],
    hemi: ['#d8d0ff', '#7a6a4a', 1.5],
    sun: ['#ffc8a0', 1.5],
    flood: 1.4,
    exposure: 1.05,
    ground: { base: '#e0c89a', specks: ['#ccb486', '#ecd6aa', '#bca278'], tint: '#e8d0a0' },
    grass: { base: '#3fa04a', specks: ['#2f8a3a', '#53b45a'] },
    track: { base: '#c99a64', specks: ['#b0844e', '#dcaa74', '#a07444', '#e6b884'], lines: '#fff0d0' },
    stand: { a: '#f4f0e6', b: '#e4dccc', back: '#0a5a6a', roof: '#ffffff' },
    props: 'palm',
    backdrop: 'resort',
    backdropColors: ['#f4f0e6', '#e8e0d0'],
    water: '#1fb0c0',
    glow: 1.2,
    boards: [['SHARM DIAMOND CLUB', '#ffffff', '#0a5a6a'], ['TINY MANA STUDIOS', '#ffffff', '#d4235a'], ['CORAL COVE SUNCREAM', '#1b1b1b', '#7ff0e8'], ['GOC  •  OWNERS CLUB', '#ffcc22', '#1b2a6b']],
    stripA: 'a-sharm',
    screenSub: 'SHARM EL SHEIKH DIAMOND CLUB',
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
    backdropLit: true,
    glow: 1.4,
    boards: [["THE PHARAOH'S CUP", '#ffd56a', '#0e1e48'], ['TINY MANA STUDIOS', '#ffffff', '#d4235a'], ['NILE NIBBLES', '#1b1b1b', '#ffcf4a'], ['GOC  •  OWNERS CLUB', '#ffffff', '#178a4a']],
    stripA: 'a-giza',
    screenSub: "PHARAOH'S CROWN STADIUM · GIZA",
  },
};

export const themeFor = (id: string | undefined) => THEMES[id ?? 'desert'] ?? THEMES.desert;
