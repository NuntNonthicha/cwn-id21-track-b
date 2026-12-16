/**
 * Test-file generator (TEST-DATA §5). Everything is generated at runtime into OUT_DIR; nothing large is committed.
 *  - JPG: a real 64×64 baseline JPEG (solid colour, 247 bytes, made once with ffmpeg and embedded here).
 *  - PNG: a real 64×64 PNG encoded with zlib; exact-byte PNGs pad a `tEXt` chunk before IEND (CRC correct).
 *  - fake.jpg: ASCII "not a real jpeg" · doc.pdf: a minimal real PDF.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export const OUT_DIR = path.resolve(process.env.E2E_FILES_DIR || path.join(__dirname, '.files'));

const JPEG_64 = Buffer.from(
  '/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYwLjMxLjEwMgD/2wBDAAgKCgsKCw0NDQ0NDRAPEBAQEBAQEBAQEBASEhIVFRUSEhIQEBISFBQVFRcXFxUVFRUXFxkZGR4eHBwjIyQrKzP/xABMAAEBAAAAAAAAAAAAAAAAAAAABQEBAQAAAAAAAAAAAAAAAAAAAAYQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCABAAEADASIAAhEAAxEA/9oADAMBAAIRAxEAPwCCAu06AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//2Q==',
  'base64',
);

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Real 64×64 RGB PNG. `totalBytes` → pad with one tEXt chunk so the file is exactly that size. */
export function png64(totalBytes?: number): Buffer {
  const w = 64, h = 64;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([0x33, 0x66, 0xcc], y * (1 + w * 3) + 1 + x * 3);
  const head = Buffer.concat([PNG_SIG, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw))]);
  const iend = chunk('IEND', Buffer.alloc(0));
  if (totalBytes === undefined) return Buffer.concat([head, iend]);
  const keyword = Buffer.from('Comment\0', 'latin1');
  const pad = totalBytes - head.length - iend.length - 12 - keyword.length; // 12 = length + type + CRC
  if (pad < 0) throw new Error(`png64: ${totalBytes} too small`);
  const text = chunk('tEXt', Buffer.concat([keyword, Buffer.alloc(pad, 0x41)]));
  const out = Buffer.concat([head, text, iend]);
  if (out.length !== totalBytes) throw new Error(`png64: got ${out.length} want ${totalBytes}`);
  return out;
}

const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 64 64]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
  'latin1',
);

/** Content for a test file name: `_fake.jpg` → ASCII, `.pdf` → PDF, `_s<bytes>.png` → exact-size PNG, `.png` → PNG, else JPG. */
function contentFor(name: string): Buffer {
  if (/_fake\.jpg$/.test(name)) return Buffer.from('not a real jpeg');
  if (/\.pdf$/.test(name)) return PDF;
  const exact = /_s(\d{6,})\.png$/.exec(name);
  if (exact) return png64(Number(exact[1]));
  if (/\.png$/.test(name)) return png64();
  return JPEG_64;
}

/** Writes the named files (once) and returns their absolute paths in the same order. */
export function makeFiles(names: string[]): string[] {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  return names.map((n) => {
    const p = path.join(OUT_DIR, n);
    if (!fs.existsSync(p)) fs.writeFileSync(p, contentFor(n));
    return p;
  });
}

/** `seq('n10000_v700_g10700_m0_p', 1, 30, 3)` → …_p001.jpg … _p030.jpg */
export function seq(prefix: string, from: number, to: number, width: number, ext = '.jpg'): string[] {
  const out: string[] = [];
  for (let i = from; i <= to; i++) out.push(`${prefix}${String(i).padStart(width, '0')}${ext}`);
  return out;
}

export const OKF = 'n10000_v700_g10700_m0_';
export const WARNF = 'n10000_v700_g10700_m1_';
