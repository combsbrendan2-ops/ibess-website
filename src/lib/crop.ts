/**
 * Geometry for the headshot cropper. Pure, so it can be tested without a browser.
 *
 * The photo sits in a square viewport of `view` px. At zoom 1 it just covers the
 * viewport (the short side fits). `x`/`y` are the photo's top-left corner relative
 * to the viewport's, so they are always <= 0 while the photo covers it.
 */

export type CropState = { zoom: number; x: number; y: number };
export type ImageSize = { width: number; height: number };

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;

/** On-screen pixels per image pixel at the given zoom. */
export function cropScale(img: ImageSize, view: number, zoom: number): number {
  return (view / Math.min(img.width, img.height)) * zoom;
}

/** Keep the photo covering the viewport: no empty edges. */
export function clampCrop(img: ImageSize, view: number, s: CropState): CropState {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, s.zoom));
  const scale = cropScale(img, view, zoom);
  const w = img.width * scale;
  const h = img.height * scale;
  const clamp = (v: number, min: number) => Math.min(0, Math.max(min, v));
  return { zoom, x: clamp(s.x, view - w), y: clamp(s.y, view - h) };
}

/** Zoom 1, centered. */
export function initialCrop(img: ImageSize, view: number): CropState {
  const scale = cropScale(img, view, 1);
  return clampCrop(img, view, {
    zoom: 1,
    x: (view - img.width * scale) / 2,
    y: (view - img.height * scale) / 2,
  });
}

/** Change zoom while keeping the point under the viewport's center fixed. */
export function zoomCrop(img: ImageSize, view: number, s: CropState, zoom: number): CropState {
  const before = cropScale(img, view, s.zoom);
  const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
  const after = cropScale(img, view, next);
  const cx = (view / 2 - s.x) / before;
  const cy = (view / 2 - s.y) / before;
  return clampCrop(img, view, { zoom: next, x: view / 2 - cx * after, y: view / 2 - cy * after });
}

/** Move the photo by (dx, dy) screen pixels. */
export function panCrop(img: ImageSize, view: number, s: CropState, dx: number, dy: number): CropState {
  return clampCrop(img, view, { ...s, x: s.x + dx, y: s.y + dy });
}

/** The square of the original image that is visible, in image pixels, for drawImage. */
export function sourceRect(img: ImageSize, view: number, s: CropState): { sx: number; sy: number; size: number } {
  const scale = cropScale(img, view, s.zoom);
  return { sx: -s.x / scale, sy: -s.y / scale, size: view / scale };
}
