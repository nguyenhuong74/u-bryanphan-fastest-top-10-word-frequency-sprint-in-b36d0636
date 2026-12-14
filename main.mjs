// Top-10 word frequency in Node (stdlib only, no network).
//
// Reads the only file in the input dir (<id>.in; dirs overridable via
// MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR) and writes the ten most
// frequent lowercase a-z words to <id>.out, one per line as
// "word count": count descending, ties lexicographic ascending, so a
// tie at the 10th place keeps the lexicographically first words.
//
// Counting avoids per-word string allocation: the raw bytes are scanned
// once and each word of up to 12 letters is packed exactly into two
// 32-bit integers (5 bits per letter, values 1..26, so the packing is
// injective and length is recoverable) and counted in a custom
// open-addressing hash table over typed arrays. Longer words go to a
// second table keyed by a 32-bit hash of the whole word plus its
// length, and a slot only counts as the same word after the actual
// bytes compare equal, so hash collisions never merge distinct words.
// If a sample of the file shows very long words on average, native
// split + Map counting is faster there and is used instead.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const name = readdirSync(inDir).find((f) => f.endsWith('.in'));
const id = name.slice(0, -3);
const buf = readFileSync(inDir + '/' + name);
const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
const n = bytes.length;

// Best ten so far, sorted by count desc then word asc. A candidate
// enters only if it beats the current 10th entry, which resolves ties
// at the cutoff exactly.
const topWords = [];
const topCounts = [];
function consider(c, w) {
  const m = topWords.length;
  if (m === 10 && (c < topCounts[9] || (c === topCounts[9] && w > topWords[9]))) return;
  let i = m < 10 ? m : 9;
  while (i > 0 && (topCounts[i - 1] < c || (topCounts[i - 1] === c && topWords[i - 1] > w))) {
    topWords[i] = topWords[i - 1];
    topCounts[i] = topCounts[i - 1];
    i--;
  }
  topWords[i] = w;
  topCounts[i] = c;
}
function finish() {
  let out = '';
  for (let i = 0; i < topWords.length; i++) out += topWords[i] + ' ' + topCounts[i] + '\n';
  writeFileSync(outDir + '/' + id + '.out', out);
}

// Sample the head of the file: with very long words on average the
// native split/Map path beats a JS byte scan.
let sampleEnd = n < 8192 ? n : 8192;
let letters = 0;
let sWords = 0;
let inWord = 0;
for (let i = 0; i < sampleEnd; i++) {
  if ((bytes[i] - 97) >>> 0 < 26) {
    letters++;
    if (!inWord) { sWords++; inWord = 1; }
  } else inWord = 0;
}

if (sWords > 0 && letters > sWords * 11) {
  const counts = new Map();
  const parts = buf.toString('latin1').split(/\s+/);
  for (let i = 0; i < parts.length; i++) {
    const w = parts[i];
    if (w) counts.set(w, (counts.get(w) | 0) + 1);
  }
  counts.forEach((c, w) => consider(c, w));
  finish();
} else {
  // Packed-pair table for words up to 12 letters: stride 3 (p, q, count),
  // p = first up-to-6 letters packed, q = remaining up-to-6 packed.
  // p is never 0 for a real word, so p === 0 marks an empty slot.
  let size = 1024;
  while (size < 131072 && size * 6 < n) size <<= 1;
  let mask = size - 1;
  let slots = new Int32Array(size * 3);
  let occ = []; // occupied slot indices, for the final top-10 scan
  let limit = (size * 0.7) | 0;

  // Long-word table (>12 letters): stride 4 (hash, offset, len, count),
  // allocated lazily; len === 0 marks an empty slot.
  let lsize = 4096;
  let lshift = 32 - 12;
  let lmask = lsize - 1;
  let lslots = null;
  let locc = [];
  let llimit = (lsize * 0.7) | 0;

  function grow() {
    const old = slots;
    const oldOcc = occ;
    size <<= 1;
    mask = size - 1;
    limit = (size * 0.7) | 0;
    slots = new Int32Array(size * 3);
    occ = [];
    for (let j = 0; j < oldOcc.length; j++) {
      const oi = oldOcc[j] * 3;
      const p = old[oi];
      const q = old[oi + 1];
      const h = p ^ q;
      let idx = (h ^ (h >>> 16)) & mask;
      while (slots[idx * 3] !== 0) idx = (idx + 1) & mask;
      const ni = idx * 3;
      slots[ni] = p;
      slots[ni + 1] = q;
      slots[ni + 2] = old[oi + 2];
      occ.push(idx);
    }
  }
  function lgrow() {
    const old = lslots;
    const oldOcc = locc;
    lsize <<= 1;
    lshift--;
    lmask = lsize - 1;
    llimit = (lsize * 0.7) | 0;
    lslots = new Int32Array(lsize * 4);
    locc = [];
    for (let j = 0; j < oldOcc.length; j++) {
      const oi = oldOcc[j] * 4;
      const h = old[oi];
      let idx = Math.imul(h, 2654435761) >>> lshift;
      while (lslots[idx * 4 + 2] !== 0) idx = (idx + 1) & lmask;
      const ni = idx * 4;
      lslots[ni] = h;
      lslots[ni + 1] = old[oi + 1];
      lslots[ni + 2] = old[oi + 2];
      lslots[ni + 3] = old[oi + 3];
      locc.push(idx);
    }
  }

  let i = 0;
  while (i < n) {
    let c = bytes[i];
    if (c < 97 || c > 122) { i++; continue; }
    const start = i;
    // Accumulate 5 bits per letter; after the word, the low 30 bits
    // hold its last up-to-6 letters.
    let p = 0;
    while (i < n) {
      c = bytes[i];
      if (c < 97 || c > 122) break;
      p = (p << 5) | (c - 96);
      i++;
    }
    const len = i - start;
    if (len <= 12) {
      let q = 0;
      if (len > 6) {
        q = p & ((1 << ((len - 6) * 5)) - 1);
        p = 0;
        for (let k = start; k < start + 6; k++) p = (p << 5) | (bytes[k] - 96);
      }
      const h = p ^ q;
      let idx = (h ^ (h >>> 16)) & mask;
      for (;;) {
        const si = idx * 3;
        if (slots[si] === p && slots[si + 1] === q) { slots[si + 2]++; break; }
        if (slots[si] === 0) {
          slots[si] = p;
          slots[si + 1] = q;
          slots[si + 2] = 1;
          occ.push(idx);
          if (occ.length > limit) grow();
          break;
        }
        idx = (idx + 1) & mask;
      }
    } else {
      if (lslots === null) lslots = new Int32Array(lsize * 4);
      let h = 2166136261 | 0;
      for (let k = start; k < i; k++) h = Math.imul(h ^ bytes[k], 16777619);
      let idx = Math.imul(h, 2654435761) >>> lshift;
      for (;;) {
        const si = idx * 4;
        const sl = lslots[si + 2];
        if (sl === 0) {
          lslots[si] = h;
          lslots[si + 1] = start;
          lslots[si + 2] = len;
          lslots[si + 3] = 1;
          locc.push(idx);
          if (locc.length > llimit) lgrow();
          break;
        }
        if (sl === len && lslots[si] === h) {
          const so = lslots[si + 1];
          let eq;
          if (len > 64) {
            eq = buf.compare(buf, so, so + len, start, i) === 0;
          } else {
            eq = true;
            for (let k = 0; k < len; k++) {
              if (bytes[so + k] !== bytes[start + k]) { eq = false; break; }
            }
          }
          if (eq) { lslots[si + 3]++; break; }
        }
        idx = (idx + 1) & lmask;
      }
    }
  }

  function decodePacked(p) {
    if (p < 32) return String.fromCharCode(p + 96);
    if (p < 1024) return String.fromCharCode((p >> 5) + 96, (p & 31) + 96);
    if (p < 32768) return String.fromCharCode((p >> 10) + 96, ((p >> 5) & 31) + 96, (p & 31) + 96);
    if (p < 1048576) return String.fromCharCode((p >> 15) + 96, ((p >> 10) & 31) + 96, ((p >> 5) & 31) + 96, (p & 31) + 96);
    if (p < 33554432) return String.fromCharCode((p >> 20) + 96, ((p >> 15) & 31) + 96, ((p >> 10) & 31) + 96, ((p >> 5) & 31) + 96, (p & 31) + 96);
    return String.fromCharCode((p >> 25) + 96, ((p >> 20) & 31) + 96, ((p >> 15) & 31) + 96, ((p >> 10) & 31) + 96, ((p >> 5) & 31) + 96, (p & 31) + 96);
  }

  // Scan occupied slots for the top ten, decoding a word only when its
  // count can reach the current 10th place. When the table is dense a
  // sequential slot scan beats chasing occupied indices.
  if (occ.length * 4 > size) {
    for (let j = 0; j < size; j++) {
      const si = j * 3;
      if (slots[si] === 0) continue;
      const c = slots[si + 2];
      if (topWords.length === 10 && c < topCounts[9]) continue;
      const q = slots[si + 1];
      consider(c, q ? decodePacked(slots[si]) + decodePacked(q) : decodePacked(slots[si]));
    }
  } else {
    for (let j = 0; j < occ.length; j++) {
      const si = occ[j] * 3;
      const c = slots[si + 2];
      if (topWords.length === 10 && c < topCounts[9]) continue;
      const q = slots[si + 1];
      consider(c, q ? decodePacked(slots[si]) + decodePacked(q) : decodePacked(slots[si]));
    }
  }
  if (locc.length) {
    const text = buf.toString('latin1');
    for (let j = 0; j < locc.length; j++) {
      const si = locc[j] * 4;
      const c = lslots[si + 3];
      if (topWords.length === 10 && c < topCounts[9]) continue;
      consider(c, text.slice(lslots[si + 1], lslots[si + 1] + lslots[si + 2]));
    }
  }
  finish();
}
