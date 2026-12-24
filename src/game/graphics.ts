export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface GraphicsSettings {
  /** Screens with more pixels than this are drawn a little softer. */
  maxPixelRatio: number;
  /** Width of the shadow image in pixels, or 0 for no shadows. */
  shadowSize: number;
  /** Coloured light that the bricks and power-ups cast on the back panel. */
  glow: boolean;
  /** Bright spots bleed softly into their surroundings. */
  bloom: boolean;
}

export const GRAPHICS_SETTINGS: Record<GraphicsQuality, GraphicsSettings> = {
  low: { maxPixelRatio: 1, shadowSize: 0, glow: false, bloom: false },
  medium: { maxPixelRatio: 1.5, shadowSize: 1024, glow: true, bloom: false },
  high: { maxPixelRatio: 2, shadowSize: 2048, glow: true, bloom: true },
};

export const DEFAULT_GRAPHICS: GraphicsQuality = 'medium';

export function isGraphicsQuality(value: unknown): value is GraphicsQuality {
  return value === 'low' || value === 'medium' || value === 'high';
}
