import {
  getShipSprite,
  preloadShipSprite,
  type ProcessedShipSprite,
} from './shipSprites';

export type { ProcessedShipSprite };

export function preloadHeavyCruiserSprite(): Promise<ProcessedShipSprite | null> {
  return preloadShipSprite('HEAVY_CRUISER');
}

export function getHeavyCruiserSprite(): ProcessedShipSprite | null {
  return getShipSprite('HEAVY_CRUISER');
}
