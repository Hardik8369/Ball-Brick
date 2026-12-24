export type ThemeId = 'lagoon' | 'dunes' | 'meadow' | 'frost' | 'cosmos';

/** The look of a level. Fields are dark and no brick is near white, so the pale ball always stands out. */
export interface LevelTheme {
  id: ThemeId;
  name: string;
  /** One colour per brick row, repeating. */
  bricks: number[];
  armored: number;
  field: number;
  wall: number;
  wallStripe: number;
}

export const LAGOON: LevelTheme = {
  id: 'lagoon',
  name: 'Coral Lagoon',
  bricks: [0xff5d5d, 0xff9838, 0xffc928, 0x25cf9c, 0x2fa8f0],
  armored: 0x8a6bea,
  field: 0x06222f,
  wall: 0x14a39a,
  wallStripe: 0xffc928,
};

const THEMES: LevelTheme[] = [
  LAGOON,
  {
    id: 'dunes',
    name: 'Sunset Dunes',
    bricks: [0xffb52e, 0xff7a3d, 0xf4476b, 0xb64fd0, 0x23c3b5],
    armored: 0x5f7fe8,
    field: 0x2a1230,
    wall: 0xd9573f,
    wallStripe: 0xffd75a,
  },
  {
    id: 'meadow',
    name: 'Mint Meadow',
    bricks: [0xf55b9a, 0xffc928, 0x7bd63c, 0x1fbf8f, 0x3aa0ff],
    armored: 0x9a6a45,
    field: 0x0a2a20,
    wall: 0x3f9f45,
    wallStripe: 0xffe36b,
  },
  {
    id: 'frost',
    name: 'Frosty Peaks',
    bricks: [0x37b6ff, 0x5b7cff, 0xa367f5, 0xff6fae, 0x22d0c0],
    armored: 0x50709a,
    field: 0x0a1c3c,
    wall: 0x3b7fd0,
    wallStripe: 0x9df0ff,
  },
  {
    id: 'cosmos',
    name: 'Cosmic Castle',
    bricks: [0xff4f8b, 0xff8a3d, 0xffd02e, 0x2fdca6, 0x38b0ff],
    armored: 0x7d6bb0,
    field: 0x130d2e,
    wall: 0x7a43d6,
    wallStripe: 0x47f0c0,
  },
];

/** Rows of glass and stone take turns. */
export function rowSurface(row: number): 'glass' | 'stone' {
  return row % 2 === 0 ? 'glass' : 'stone';
}

export function themeForLevel(level: number): LevelTheme {
  return THEMES[(level - 1) % THEMES.length];
}
