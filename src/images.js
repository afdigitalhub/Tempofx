'use strict';
/*
 * Profile photo checks. Accepts only real JPEG, PNG or WebP files (checked by their bytes, not by the name or the
 * browser's label), reads their size in pixels, and removes hidden metadata such as phone GPS location, camera
 * details and comments before the photo is stored. Animated images are refused.
 */
const MIME = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

function kind(b) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length > 8 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a) return 'png';
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

function jpeg(b) {
  const keep = [b.subarray(0, 2)];
  let i = 2, w = 0, h = 0;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) throw new Error('Damaged JPEG');
    const m = b[i + 1];
    if (m === 0xd8 || (m >= 0xd0 && m <= 0xd7) || m === 0x01) { keep.push(b.subarray(i, i + 2)); i += 2; continue; }
    if (m === 0xd9) { keep.push(b.subarray(i, i + 2)); break; }
    const len = b.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > b.length) throw new Error('Damaged JPEG');
    const seg = b.subarray(i, i + 2 + len);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { h = b.readUInt16BE(i + 5); w = b.readUInt16BE(i + 7); }
    if (m === 0xda) { keep.push(b.subarray(i)); i = b.length; break; } // start of image data: copy the rest unchanged
    const meta = (m >= 0xe1 && m <= 0xef && m !== 0xee) || m === 0xfe; // APP1–APP15 (EXIF, XMP, IPTC…) except Adobe APP14, and comments
    if (!meta) keep.push(seg);
    i += 2 + len;
  }
  return { data: Buffer.concat(keep), w, h };
}

function png(b) {
  const keep = [b.subarray(0, 8)];
  let i = 8, w = 0, h = 0, animated = false;
  while (i + 12 <= b.length) {
    const len = b.readUInt32BE(i), type = b.toString('ascii', i + 4, i + 8), end = i + 12 + len;
    if (end > b.length) throw new Error('Damaged PNG');
    if (type === 'IHDR') { w = b.readUInt32BE(i + 8); h = b.readUInt32BE(i + 12); }
    if (type === 'acTL') animated = true;
    if (!['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME'].includes(type)) keep.push(b.subarray(i, end));
    i = end;
    if (type === 'IEND') break;
  }
  if (animated) throw new Error('Animated images are not allowed');
  return { data: Buffer.concat(keep), w, h };
}

function webp(b) {
  const chunks = [];
  let i = 12, w = 0, h = 0, vp8x = null;
  while (i + 8 <= b.length) {
    const type = b.toString('ascii', i, i + 4), len = b.readUInt32LE(i + 4), end = i + 8 + len + (len & 1);
    if (i + 8 + len > b.length) throw new Error('Damaged WebP');
    if (type === 'ANIM' || type === 'ANMF') throw new Error('Animated images are not allowed');
    if (type === 'VP8X') { w = (b.readUIntLE(i + 12, 3) + 1); h = (b.readUIntLE(i + 15, 3) + 1); }
    if (type === 'VP8 ' && !w) { w = b.readUInt16LE(i + 14) & 0x3fff; h = b.readUInt16LE(i + 16) & 0x3fff; }
    if (type === 'VP8L' && !w) { const v = b.readUInt32LE(i + 9); w = (v & 0x3fff) + 1; h = ((v >> 14) & 0x3fff) + 1; }
    if (type !== 'EXIF' && type !== 'XMP ') { const c = Buffer.from(b.subarray(i, Math.min(end, b.length))); if (type === 'VP8X') { c[8] &= ~0x0c; vp8x = c; } chunks.push(c); } // clear the EXIF/XMP flags
    i = end;
  }
  const body = Buffer.concat(chunks), head = Buffer.alloc(12);
  head.write('RIFF', 0, 'ascii'); head.writeUInt32LE(body.length + 4, 4); head.write('WEBP', 8, 'ascii');
  return { data: Buffer.concat([head, body]), w, h, vp8x: !!vp8x };
}

// Returns { mime, data, w, h } or throws an Error with a plain-language message.
function cleanImage(buf, declared) {
  const k = kind(buf);
  if (!k) throw new Error('That file is not a JPG, PNG or WebP photo.');
  if (declared && MIME[k] !== declared && !(declared === 'image/jpg' && k === 'jpeg')) throw new Error('The photo type does not match its contents.');
  const r = k === 'jpeg' ? jpeg(buf) : k === 'png' ? png(buf) : webp(buf);
  if (!(r.w >= 32 && r.h >= 32)) throw new Error('That photo is too small (at least 32 × 32 pixels).');
  if (r.w > 4096 || r.h > 4096) throw new Error('That photo is too large (at most 4096 × 4096 pixels).');
  return { mime: MIME[k], data: r.data, w: r.w, h: r.h };
}

module.exports = { cleanImage, kind };
