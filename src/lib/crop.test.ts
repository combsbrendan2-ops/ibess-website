import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampCrop, initialCrop, panCrop, sourceRect, zoomCrop } from './crop';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);

const WIDE = { width: 1000, height: 500 };
const VIEW = 280;

test('initial crop covers the viewport and is centered', () => {
  const s = initialCrop(WIDE, VIEW);
  assert.equal(s.zoom, 1);
  assert.equal(s.y, 0);
  assert.equal(s.x, -140); // 560 wide on screen, centered in 280
  const r = sourceRect(WIDE, VIEW, s);
  near(r.sx, 250);
  near(r.sy, 0);
  near(r.size, 500);
});

test('panning stops at the photo edges', () => {
  const s = initialCrop(WIDE, VIEW);
  assert.deepEqual(panCrop(WIDE, VIEW, s, 1000, 1000), { zoom: 1, x: 0, y: 0 });
  assert.deepEqual(panCrop(WIDE, VIEW, s, -1000, -1000), { zoom: 1, x: -280, y: 0 });
});

test('zoom is clamped to 1-3 and keeps the center point', () => {
  const s = initialCrop(WIDE, VIEW);
  const z = zoomCrop(WIDE, VIEW, s, 2);
  assert.equal(z.zoom, 2);
  const r = sourceRect(WIDE, VIEW, z);
  near(r.size, 250);
  near(r.sx + r.size / 2, 500);
  near(r.sy + r.size / 2, 250);
  assert.equal(zoomCrop(WIDE, VIEW, s, 9).zoom, 3);
  assert.equal(zoomCrop(WIDE, VIEW, s, 0.2).zoom, 1);
});

test('zooming out from a corner pulls the photo back over the viewport', () => {
  const corner = panCrop(WIDE, VIEW, zoomCrop(WIDE, VIEW, initialCrop(WIDE, VIEW), 3), -5000, -5000);
  const out = zoomCrop(WIDE, VIEW, corner, 1);
  assert.deepEqual(out, clampCrop(WIDE, VIEW, out));
  const r = sourceRect(WIDE, VIEW, out);
  assert.ok(r.sx >= 0 && r.sx + r.size <= WIDE.width + 1e-9);
  assert.ok(r.sy >= 0 && r.sy + r.size <= WIDE.height + 1e-9);
});
