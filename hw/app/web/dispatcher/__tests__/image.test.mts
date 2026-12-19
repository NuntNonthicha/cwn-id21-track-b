/**
 * Serving image contract (ai/train/common.py target_size · prepare_image_bytes): the web must send what the model was
 * trained on. Expected sizes below were printed by common.target_size (Python, round half-to-even).
 * The sharp part is skipped where sharp is not installed (it ships inside the web image).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareImage, targetSize } from '../ai-client.ts';

test('targetSize = common.target_size (incl. half-to-even 2.5 -> 2)', () => {
  const cases: [number, number, [number, number]][] = [
    [1700, 2200, [992, 1280]], [2200, 1700, [1280, 992]], [640, 640, [1280, 1280]], [1240, 1754, [896, 1280]],
    [100, 3000, [32, 1280]], [4000, 30, [1280, 32]], [1600, 1200, [1280, 960]], [800, 1100, [928, 1280]],
    [160, 2560, [64, 1280]],
  ];
  for (const [w, h, want] of cases) assert.deepEqual(targetSize(w, h), want, `${w}x${h}`);
});

let sharp: any = null;
try { sharp = (await import('sharp')).default; } catch { /* not installed here */ }

test('prepareImage: A4 scan 2481x3508 -> 896x1280 JPEG', { skip: sharp ? false : 'sharp not installed' }, async () => {
  const raw = await sharp({ create: { width: 2481, height: 3508, channels: 3, background: '#ffffff' } }).png().toBuffer();
  const out = await prepareImage(raw);
  const m = await sharp(out).metadata();
  assert.equal(m.format, 'jpeg');
  assert.deepEqual([m.width, m.height], [896, 1280]);
});

test('prepareImage: undecodable bytes are returned unchanged', async () => {
  const junk = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  assert.deepEqual(await prepareImage(junk), junk);
});
