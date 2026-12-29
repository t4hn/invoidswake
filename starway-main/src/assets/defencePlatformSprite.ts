import defencePlatformSpriteSrc from './defence-platform-sprite.webp';

let cachedImg: HTMLImageElement | null = null;
let loadStarted = false;

/**
 * Starts loading the top-down orbital Defence Platform sprite (idempotent)
 * and returns the loaded HTMLImageElement once ready, or null while loading.
 */
export function getDefencePlatformSprite(): HTMLImageElement | null {
  if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
    return cachedImg;
  }
  if (!loadStarted && typeof Image !== 'undefined') {
    loadStarted = true;
    const img = new Image();
    img.decoding = 'async';
    img.src = defencePlatformSpriteSrc;
    img.onload = () => {
      cachedImg = img;
    };
  }
  return null;
}

export function preloadDefencePlatformSprite(): void {
  getDefencePlatformSprite();
}
