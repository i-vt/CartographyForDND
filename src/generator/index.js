'use strict';

const { Rng } = require('./rng');
const { BIOMES } = require('./biomes');
const { generateTerrain, findPassableTiles } = require('./terrain');
const { placeMonsters, placeLoot, placeNpcs } = require('./encounters');
const { placePois, STRUCTURE_TILE } = require('./pois');
const { buildFocalPoints, makeClusteredSampler } = require('./clustering');

function generateMap(opts, data) {
  const {
    biome: biomeKey = 'forest',
    width = 40,
    height = 30,
    seed = 'unseeded',
    partyLevel = 3,
    monsterCount = 6,
    itemCount = 4,
    npcCount = 3,
    name = null
  } = opts;

  const biome = BIOMES[biomeKey];
  if (!biome) throw new Error(`Unknown biome: ${biomeKey}`);

  const W = clamp(width, 8, 500);
  const H = clamp(height, 8, 500);

  const rng = new Rng(seed);
  const terrain = generateTerrain(biome, rng, W, H, rng.seed);
  const grid = terrain.grid;

  const passable = findPassableTiles(grid);
  if (passable.length === 0) {
    // catastrophic terrain: force at least the borders to be passable so we can place things
    for (let x = 0; x < W; x++) grid[Math.floor(H / 2)][x] = biome.baseTile;
    passable.push(...findPassableTiles(grid));
  }

  // Place POIs first — they stamp 'structure' tiles into the grid that the
  // renderer paints differently and that entities must not spawn on top of.
  const pois = placePois(biome, biomeKey, rng, grid, () => findPassableTiles(grid));

  // Recompute passable list AFTER POIs claim their footprints (structure is impassable).
  const passableAfterPois = findPassableTiles(grid);

  // Build clustering anchors: POI centers become focal points so entities
  // cluster around them with appropriate affinity (monsters near caves and
  // ruins, NPCs near villages and inns, items near markets and shrines).
  // Without this, 600 monsters scatter uniformly across a 400x400 map and
  // the map reads as featureless noise.
  const focalPoints = buildFocalPoints(
    { width: W, height: H, entities: { pois } },
    passableAfterPois
  );
  const monsterSampler = makeClusteredSampler(passableAfterPois, focalPoints, 'monster');
  const itemSampler    = makeClusteredSampler(passableAfterPois, focalPoints, 'item');
  const npcSampler     = makeClusteredSampler(passableAfterPois, focalPoints, 'npc');

  const monsters = placeMonsters(biome, rng, passableAfterPois, data.monsters,
    { count: monsterCount, partyLevel, sampler: monsterSampler });
  const items    = placeLoot(biome, rng, passableAfterPois, data.items,
    { count: itemCount, sampler: itemSampler });
  const npcs     = placeNpcs(biome, rng, passableAfterPois, data,
    { count: npcCount, sampler: npcSampler });

  // The 'structure' tile is shared across biomes — give it a sensible dark
  // earthy color so it reads as "built thing" regardless of biome palette.
  const palette = { ...biome.palette, structure: '#2a221a' };

  const map = {
    schema: 'dnd-mapgen/1',
    name: name || `${biome.label} \u2013 seed:${seed}`,
    biome: biomeKey,
    biomeLabel: biome.label,
    biomeDescription: biome.description,
    width: W,
    height: H,
    seed: String(seed),
    seedHash: rng.seed,
    partyLevel,
    palette,
    grid,
    rooms: terrain.rooms || null,
    entities: {
      monsters,
      items,
      npcs,
      pois
    },
    generatedAt: new Date().toISOString()
  };

  return map;
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function listBiomes() {
  return Object.entries(BIOMES).map(([key, b]) => ({
    key,
    label: b.label,
    description: b.description,
    generator: b.generator
  }));
}

module.exports = { generateMap, listBiomes, BIOMES };
