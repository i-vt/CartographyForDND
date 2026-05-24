'use strict';

const { makeNoise } = require('./rng');

// ---- Noise-based terrain (forest, desert, arctic, swamp, mountain, plains, volcanic)

function generateNoiseTerrain(biome, rng, width, height, seed) {
  const noise = makeNoise(seed);
  const grid = Array.from({ length: height }, () => Array(width).fill(biome.baseTile));

  // Apply each layer in order. Later layers overwrite earlier ones where they trigger.
  for (const layer of (biome.noiseLayers || [])) {
    const lscale = layer.scale || 8;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const v = noise.fbm(x, y, { scale: lscale, octaves: 3 });
        let hit = false;
        if (layer.above !== undefined && v > layer.above) hit = true;
        if (layer.below !== undefined && v < layer.below) hit = true;
        if (layer.between && v >= layer.between[0] && v <= layer.between[1]) hit = true;
        if (hit) grid[y][x] = layer.tile;
      }
    }
  }

  // Scatter features (small, low-density)
  for (const s of (biome.scatter || [])) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (rng.chance(s.density)) {
          if (s.near) {
            // require an adjacent tile of that type
            let ok = false;
            for (let dy = -1; dy <= 1 && !ok; dy++) {
              for (let dx = -1; dx <= 1 && !ok; dx++) {
                const nx = x + dx, ny = y + dy;
                if (nx >= 0 && ny >= 0 && nx < width && ny < height && grid[ny][nx] === s.near) ok = true;
              }
            }
            if (!ok) continue;
          }
          // do not overwrite "important" already-placed tiles like stream/oasis/lava
          const cur = grid[y][x];
          if (cur === biome.baseTile || cur === 'grass' || cur === 'sand' || cur === 'snow' || cur === 'mud' || cur === 'ash' || cur === 'rock') {
            grid[y][x] = s.tile;
          }
        }
      }
    }
  }

  return grid;
}

// ---- Room/corridor terrain (dungeon, urban)

function generateRoomTerrain(biome, rng, width, height) {
  const opts = biome.roomOpts || {};
  const wallTile     = opts.wall     || 'wall';
  const floorTile    = opts.floor    || 'floor';
  const corridorTile = opts.corridor || floorTile;
  const doorTile     = 'door';
  const grid = Array.from({ length: height }, () => Array(width).fill(wallTile));
  const rooms = [];

  // ---- Scaling: room count + room size must scale with map area, or large
  // maps end up with 10 tiny rooms connected by hundred-tile-long hallways.
  const area = width * height;
  const sizeScale = Math.max(1, Math.min(3, Math.min(width, height) / 60));
  const minSize = opts.roomMinSize || 4;
  const maxSize = Math.floor((opts.roomMaxSize || 8) * sizeScale);

  // One room per ~avgRoomArea/density tiles of map. Keeps fill ratio roughly
  // constant: small maps get few rooms, big maps get many (capped at 600 to
  // bound placement time).
  const densityFrac = opts.density === 'high' ? 0.50 : 0.30;
  const avgRoomArea = ((minSize + maxSize) / 2) ** 2;
  const target = Math.max(
    opts.density === 'high' ? 18 : 10,
    Math.min(600, Math.floor(area * densityFrac / avgRoomArea))
  );
  const maxAttempts = Math.max(400, target * 30);

  let attempts = 0;
  while (rooms.length < target && attempts < maxAttempts) {
    attempts++;
    const w = rng.int(minSize, maxSize);
    const h = rng.int(minSize, maxSize);
    const x = rng.int(1, width - w - 2);
    const y = rng.int(1, height - h - 2);
    const newRoom = { x, y, w, h };

    const overlaps = rooms.some(r =>
      !(x + w + 1 < r.x || x > r.x + r.w + 1 ||
        y + h + 1 < r.y || y > r.y + r.h + 1));
    if (overlaps) continue;

    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) grid[yy][xx] = floorTile;
    }
    if (rooms.length > 0) {
      // Connect to the NEAREST already-placed room (not the previous one in
      // insertion order). This keeps corridors short on big maps and produces
      // a branching dungeon layout instead of one long daisy chain.
      const ncx = x + w / 2, ncy = y + h / 2;
      let nearest = rooms[0];
      let bestDist = Infinity;
      for (const r of rooms) {
        const dx = (r.x + r.w / 2) - ncx;
        const dy = (r.y + r.h / 2) - ncy;
        const d = dx * dx + dy * dy;
        if (d < bestDist) { bestDist = d; nearest = r; }
      }
      const cx1 = Math.floor(nearest.x + nearest.w / 2);
      const cy1 = Math.floor(nearest.y + nearest.h / 2);
      const cx2 = Math.floor(x + w / 2);
      const cy2 = Math.floor(y + h / 2);
      // L-shaped corridor
      if (rng.chance(0.5)) {
        carveH(grid, cx1, cx2, cy1, corridorTile);
        carveV(grid, cy1, cy2, cx2, corridorTile);
      } else {
        carveV(grid, cy1, cy2, cx1, corridorTile);
        carveH(grid, cx1, cx2, cy2, corridorTile);
      }
    }
    rooms.push(newRoom);
  }

  // Add a few extra "loop" corridors between nearby rooms so the dungeon
  // isn't a strict tree (gives the layout some circulation).
  const loopCount = Math.floor(rooms.length * 0.15);
  for (let i = 0; i < loopCount; i++) {
    const a = rng.pick(rooms);
    // find a non-adjacent reasonably close partner
    let b = null, bestD = Infinity;
    for (const r of rooms) {
      if (r === a) continue;
      const dx = (r.x + r.w / 2) - (a.x + a.w / 2);
      const dy = (r.y + r.h / 2) - (a.y + a.h / 2);
      const d = dx * dx + dy * dy;
      // skip the very-nearest (it's likely already directly connected)
      if (d > 16 && d < bestD) { bestD = d; b = r; }
    }
    if (!b) continue;
    const cx1 = Math.floor(a.x + a.w / 2), cy1 = Math.floor(a.y + a.h / 2);
    const cx2 = Math.floor(b.x + b.w / 2), cy2 = Math.floor(b.y + b.h / 2);
    if (rng.chance(0.5)) { carveH(grid, cx1, cx2, cy1, corridorTile); carveV(grid, cy1, cy2, cx2, corridorTile); }
    else                 { carveV(grid, cy1, cy2, cx1, corridorTile); carveH(grid, cx1, cx2, cy2, corridorTile); }
  }

  // Place a door where a corridor meets a room edge (best-effort)
  for (const r of rooms) {
    const edges = [];
    for (let xx = r.x; xx < r.x + r.w; xx++) {
      if (grid[r.y - 1] && grid[r.y - 1][xx] === corridorTile) edges.push([xx, r.y]);
      if (grid[r.y + r.h] && grid[r.y + r.h][xx] === corridorTile) edges.push([xx, r.y + r.h - 1]);
    }
    for (let yy = r.y; yy < r.y + r.h; yy++) {
      if (grid[yy][r.x - 1] === corridorTile) edges.push([r.x, yy]);
      if (grid[yy][r.x + r.w] === corridorTile) edges.push([r.x + r.w - 1, yy]);
    }
    if (edges.length && rng.chance(0.7)) {
      const [dx, dy] = rng.pick(edges);
      grid[dy][dx] = doorTile;
    }
  }

  return { grid, rooms };
}

function carveH(grid, x1, x2, y, tile) {
  const [a, b] = x1 < x2 ? [x1, x2] : [x2, x1];
  for (let x = a; x <= b; x++) if (grid[y]) grid[y][x] = tile;
}
function carveV(grid, y1, y2, x, tile) {
  const [a, b] = y1 < y2 ? [y1, y2] : [y2, y1];
  for (let y = a; y <= b; y++) if (grid[y]) grid[y][x] = tile;
}

// ---- Cave terrain (underdark) via cellular automata

function generateCaveTerrain(biome, rng, width, height) {
  const wallTile  = 'rock';
  const floorTile = 'floor';
  // Random fill
  let grid = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => rng.chance(0.45) ? wallTile : floorTile)
  );
  // Smooth 5 passes
  for (let pass = 0; pass < 5; pass++) {
    const next = grid.map(row => row.slice());
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        let walls = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            if (grid[y + dy][x + dx] === wallTile) walls++;
          }
        }
        next[y][x] = walls >= 5 ? wallTile : floorTile;
      }
    }
    grid = next;
  }
  // Border = wall
  for (let x = 0; x < width; x++) { grid[0][x] = wallTile; grid[height - 1][x] = wallTile; }
  for (let y = 0; y < height; y++) { grid[y][0] = wallTile; grid[y][width - 1] = wallTile; }

  // Sprinkle feature tiles on floor
  const features = ['fungus', 'glow', 'crystal', 'spore', 'water'];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (grid[y][x] !== floorTile) continue;
      if (rng.chance(0.04)) grid[y][x] = rng.pick(features);
    }
  }

  return grid;
}

// ---- Coastal terrain: water on one side (random edge), land on the other

function generateCoastTerrain(biome, rng, width, height, seed) {
  const noise = makeNoise(seed);
  const grid = Array.from({ length: height }, () => Array(width).fill('sand'));
  const edge = rng.pick(['N', 'S', 'E', 'W']);

  function dist(x, y) {
    // distance to the chosen edge, normalized 0..1
    if (edge === 'N') return y / height;
    if (edge === 'S') return (height - 1 - y) / height;
    if (edge === 'W') return x / width;
    return (width - 1 - x) / width;
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const d = dist(x, y);
      const wobble = noise.fbm(x, y, { scale: 9, octaves: 3 }) * 0.2 - 0.1;
      const t = d + wobble;
      if      (t < 0.18) grid[y][x] = 'deep_water';
      else if (t < 0.30) grid[y][x] = 'water';
      else if (t < 0.40) grid[y][x] = 'shallow';
      else if (t < 0.55) grid[y][x] = 'sand';
      else if (t < 0.75) grid[y][x] = 'grass';
      else               grid[y][x] = 'rock';
    }
  }

  // Scatter coastal features
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const t = grid[y][x];
      if (t === 'sand' && rng.chance(0.012)) grid[y][x] = 'driftwood';
      if (t === 'grass' && rng.chance(0.01)) grid[y][x] = 'reed';
      if ((t === 'sand' || t === 'shallow') && rng.chance(0.003)) grid[y][x] = 'wreck';
    }
  }

  return grid;
}

// ---- Dispatcher

function generateTerrain(biome, rng, width, height, seed) {
  switch (biome.generator) {
    case 'rooms': {
      const { grid, rooms } = generateRoomTerrain(biome, rng, width, height);
      return { grid, rooms };
    }
    case 'caves':
      return { grid: generateCaveTerrain(biome, rng, width, height) };
    case 'coast':
      return { grid: generateCoastTerrain(biome, rng, width, height, seed) };
    case 'noise':
    default:
      return { grid: generateNoiseTerrain(biome, rng, width, height, seed) };
  }
}

// Find tiles where an entity can be placed (not in walls/deep water/lava etc)
const IMPASSABLE = new Set([
  'wall', 'cliff', 'deep_water', 'lava', 'chasm', 'pit', 'rock', 'cave', 'obsidian',
  'frozen_water', 'building', 'structure'
]);

function isPassable(tile) { return !IMPASSABLE.has(tile); }

function findPassableTiles(grid) {
  const out = [];
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[0].length; x++) {
      if (isPassable(grid[y][x])) out.push([x, y]);
    }
  }
  return out;
}

module.exports = { generateTerrain, isPassable, findPassableTiles };
