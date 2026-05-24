'use strict';

// Deterministic 32-bit PRNG. Same seed yields same map.
function mulberry32(seed) {
  let s = seed >>> 0;
  return function rng() {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Hash a string into a uint32 seed (FNV-1a) so seeds can be human readable.
function hashSeed(input) {
  if (typeof input === 'number') return input >>> 0;
  const str = String(input || 'default');
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

class Rng {
  constructor(seed) {
    this.seed = hashSeed(seed);
    this._r = mulberry32(this.seed);
  }
  next() { return this._r(); }
  range(min, max) { return min + (max - min) * this._r(); }
  int(min, max) { return Math.floor(this.range(min, max + 1)); }
  pick(arr) { return arr[Math.floor(this._r() * arr.length)]; }
  weighted(items) {
    // items: [{ value, weight }]
    const total = items.reduce((s, i) => s + i.weight, 0);
    let r = this._r() * total;
    for (const it of items) {
      r -= it.weight;
      if (r <= 0) return it.value;
    }
    return items[items.length - 1].value;
  }
  shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this._r() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  chance(p) { return this._r() < p; }
}

// Value noise. Cheap, deterministic, no native deps.
function smoothstep(t) { return t * t * (3 - 2 * t); }

function makeNoise(seed) {
  const baseRng = mulberry32(hashSeed(seed));
  const cache = new Map();
  function gridVal(x, y) {
    const k = `${x}|${y}`;
    let v = cache.get(k);
    if (v === undefined) {
      // Re-hash so noise is spatially decorrelated
      const h = mulberry32(hashSeed(`${seed}:${x}:${y}`));
      v = h();
      cache.set(k, v);
    }
    return v;
  }
  function sample(x, y, scale = 6) {
    const xi = Math.floor(x / scale);
    const yi = Math.floor(y / scale);
    const xf = (x / scale) - xi;
    const yf = (y / scale) - yi;
    const a = gridVal(xi, yi);
    const b = gridVal(xi + 1, yi);
    const c = gridVal(xi, yi + 1);
    const d = gridVal(xi + 1, yi + 1);
    const u = smoothstep(xf);
    const v = smoothstep(yf);
    return a * (1 - u) * (1 - v) + b * u * (1 - v)
         + c * (1 - u) * v       + d * u * v;
  }
  // Fractal Brownian motion (layered noise) for richer terrain
  function fbm(x, y, opts = {}) {
    const { octaves = 4, scale = 8, persistence = 0.55, lacunarity = 2.0 } = opts;
    let amp = 1, freq = 1, sum = 0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * sample(x * freq, y * freq, scale);
      norm += amp;
      amp *= persistence;
      freq *= lacunarity;
    }
    // Ignore baseRng (kept for future use), return normalized 0..1
    void baseRng;
    return sum / norm;
  }
  return { sample, fbm };
}

module.exports = { Rng, makeNoise, hashSeed };
