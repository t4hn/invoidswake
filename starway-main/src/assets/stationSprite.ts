import homeStationSpriteSrc from './home-station-sprite.webp';

let cachedImg: HTMLImageElement | null = null;
let loadStarted = false;

/**
 * Starts loading the top-down Home Capital Station sprite (idempotent)
 * and returns the loaded HTMLImageElement once ready, or null while loading.
 */
export function getHomeStationSprite(): HTMLImageElement | null {
  if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
    return cachedImg;
  }
  if (!loadStarted && typeof Image !== 'undefined') {
    loadStarted = true;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      cachedImg = img;
    };
    img.onerror = () => {
      loadStarted = false;
    };
    img.src = homeStationSpriteSrc;
    if (img.complete && img.naturalWidth > 0) {
      cachedImg = img;
      return cachedImg;
    }
  }
  return null;
}

export function preloadHomeStationSprite(): void {
  getHomeStationSprite();
}
