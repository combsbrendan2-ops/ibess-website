'use client';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Dialog } from '@/components/calendar/overlays';
import { buttonClass, labelClass } from '@/components/hub/ui';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  cropScale,
  initialCrop,
  panCrop,
  sourceRect,
  zoomCrop,
  type CropState,
  type ImageSize,
} from '@/lib/crop';

const VIEW = 280;
const OUTPUT = 512;
const STEP = 10;

function exportCrop(img: HTMLImageElement, size: ImageSize, crop: CropState): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = OUTPUT;
  canvas.height = OUTPUT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('Your browser couldn’t crop the photo. Try another browser.'));
  // JPEG has no transparency: give see-through PNGs a white background instead of black
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, OUTPUT, OUTPUT);
  ctx.imageSmoothingQuality = 'high';
  const { sx, sy, size: side } = sourceRect(size, VIEW, crop);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, OUTPUT, OUTPUT);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Your browser couldn’t crop the photo. Try another browser.'))),
      'image/jpeg',
      0.9,
    ),
  );
}

/**
 * Crop a headshot: the photo sits under a 280px circle; drag or use the arrow keys
 * to move it and the Zoom slider to scale it. "Use photo" hands back a 512×512 JPEG.
 */
export default function HeadshotCropper({
  file,
  onCancel,
  onUse,
}: {
  file: File;
  onCancel: () => void;
  /** Upload the cropped photo. Throw to show the error in the cropper and keep it open. */
  onUse: (blob: Blob) => Promise<void>;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [size, setSize] = useState<ImageSize | null>(null);
  const [crop, setCrop] = useState<CropState>({ zoom: 1, x: 0, y: 0 });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    setSize(null);
    setError('');
    return () => URL.revokeObjectURL(next);
  }, [file]);

  const onLoad = () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    const s = { width: img.naturalWidth, height: img.naturalHeight };
    setSize(s);
    setCrop(initialCrop(s, VIEW));
  };

  const pan = (dx: number, dy: number) => size && setCrop((c) => panCrop(size, VIEW, c, dx, dy));
  const zoomTo = (z: number) => size && setCrop((c) => zoomCrop(size, VIEW, c, z));

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!size || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    pan(e.clientX - d.x, e.clientY - d.y);
    drag.current = { ...d, x: e.clientX, y: e.clientY };
  };
  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === e.pointerId) drag.current = null;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? STEP * 4 : STEP;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    if (moves[e.key]) {
      e.preventDefault();
      pan(...moves[e.key]);
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      zoomTo(crop.zoom + 0.1);
    } else if (e.key === '-') {
      e.preventDefault();
      zoomTo(crop.zoom - 0.1);
    }
  };

  const use = async () => {
    if (!size || !imgRef.current) return;
    setBusy(true);
    setError('');
    try {
      await onUse(await exportCrop(imgRef.current, size, crop));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The photo didn’t upload. Try again.');
      setBusy(false);
    }
  };

  const scale = size ? cropScale(size, VIEW, crop.zoom) : 1;

  return (
    <Dialog label="Crop your photo" onClose={() => !busy && onCancel()} width="max-w-sm">
      <div className="p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-ink">Crop your photo</h2>
        <p id="crop-hint" className="mt-1 text-sm text-slate">
          Drag the photo or use the arrow keys to center your face in the circle.
        </p>

        <div
          data-autofocus
          tabIndex={0}
          role="group"
          aria-label="Photo position"
          aria-describedby="crop-hint"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={onKeyDown}
          className="relative mx-auto mt-5 cursor-grab touch-none select-none overflow-hidden rounded-lg bg-mist outline-none focus-visible:ring-2 focus-visible:ring-cobalt focus-visible:ring-offset-2 active:cursor-grabbing"
          style={{ width: VIEW, height: VIEW }}
        >
          {url && (
            // A local object URL, drawn to a canvas on export; next/image doesn't apply
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={imgRef}
              src={url}
              alt=""
              draggable={false}
              onLoad={onLoad}
              onError={() => setError('That photo couldn’t be opened. Choose a different file.')}
              className="absolute left-0 top-0 max-w-none origin-top-left"
              style={
                size
                  ? {
                      width: size.width * scale,
                      height: size.height * scale,
                      transform: `translate(${crop.x}px, ${crop.y}px)`,
                    }
                  : { visibility: 'hidden' }
              }
            />
          )}
          {/* Circle mask: everything outside the avatar circle is dimmed */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full border-2 border-white/90"
            style={{ boxShadow: '0 0 0 9999px rgb(15 23 42 / 0.55)' }}
          />
        </div>

        <div className="mt-5">
          <div className="flex items-center justify-between">
            <label htmlFor="crop-zoom" className={labelClass}>
              Zoom
            </label>
            <span className="text-sm tabular-nums text-slate">{crop.zoom.toFixed(1)}×</span>
          </div>
          <input
            id="crop-zoom"
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={crop.zoom}
            disabled={!size}
            onChange={(e) => zoomTo(Number(e.target.value))}
            aria-valuetext={`${crop.zoom.toFixed(1)} times`}
            className="mt-2 w-full accent-ink"
          />
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-md bg-alert-soft px-3 py-2 text-sm text-alert">
            {error}
          </p>
        )}

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className={buttonClass.secondary} onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={buttonClass.primary} onClick={use} disabled={!size || busy}>
            {busy ? 'Uploading…' : 'Use photo'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
