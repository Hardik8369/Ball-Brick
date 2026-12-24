/** The look of a level. Colours are chosen so that the pale ball stands out from everything else. */
export interface LevelTheme {
  id: string;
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

/** Every level uses the first theme until the other four are designed. */
export function themeForLevel(_level: number): LevelTheme {
  return LAGOON;
}
