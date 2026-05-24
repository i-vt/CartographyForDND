'use strict';

// Points of Interest — multi-tile landmarks that give the map *places*, not just
// terrain. Each POI is stamped into the grid as a footprint of a special tile
// kind ('structure'), and also recorded as a first-class entity so the renderer
// can draw its icon (house cluster, cave mouth, tower, ...) on top of the base
// tile colors. POIs block monster / item / NPC placement on their footprints.

// ---- POI kind catalog ------------------------------------------------------
// Each kind defines:
//   size:   [w, h] footprint in tiles
//   render: visual style key the renderer (frontend + PNG) knows how to draw
//   names:  pool of evocative labels to roll one from
//   stamp:  optional override tile to write into the grid (default 'structure')

const POI_KINDS = {
  village: {
    size: [4, 4], render: 'village',
    names: [
      'Hollowmere', 'Ashford', 'Greycopse', 'Thistle Hollow', 'Larkspur',
      'Oakenfold', 'Ravenrest', 'Stillwater', 'Briarwick', 'Fenmoor'
    ]
  },
  hamlet: {
    size: [3, 3], render: 'village',
    names: [
      'Three Stones', 'Willow Bend', 'Sparrowfell', 'Mistwell', 'Hearthrow',
      'Coppervale', 'Honey Hollow', 'Saltmarsh Corner'
    ]
  },
  tavern: {
    size: [2, 2], render: 'tavern',
    names: [
      'The Crooked Lantern', 'The Sleeping Drake', 'The Salt & Spear',
      'The Iron Cup', 'The Black Boar', 'The Greenmantle', 'The Last Coin',
      'The Pilgrim\u2019s Rest', 'The Hollow Tankard', 'The Drowned Crow'
    ]
  },
  inn: {
    size: [3, 2], render: 'tavern',
    names: [
      'The Wayfarer\u2019s Welcome', 'The Crossroads Inn', 'Old Goose Inn',
      'The Amber Hearth', 'The Roadside Lantern', 'The Drovers\u2019 Inn'
    ]
  },
  cave: {
    size: [2, 2], render: 'cave',
    names: [
      'Whispering Cave', 'Mouth of the Hollow Hill', 'The Black Cleft',
      'Stoneweep Cavern', 'Old Grim\u2019s Hole', 'The Sunken Gape',
      'Mossfang Cave', 'The Hush of Stone'
    ]
  },
  tower: {
    size: [2, 3], render: 'tower',
    names: [
      'The Solitary Spire', 'Owlwatch Tower', 'The Pale Finger',
      'Hexwarden Tower', 'The Listening Mast', 'Greycap\u2019s Folly',
      'The Sundered Beacon'
    ]
  },
  shrine: {
    size: [2, 2], render: 'shrine',
    names: [
      'Shrine of the Old Hunt', 'Wayside Shrine', 'The Moss Altar',
      'Stonewreath Shrine', 'Shrine of the Forgotten Saint',
      'The Twilight Cairn', 'The Listening Stones'
    ]
  },
  ruin: {
    size: [3, 3], render: 'ruin',
    names: [
      'The Broken Chapter House', 'Old Watchwall', 'The Sunken Foundation',
      'The Last Hold', 'A Nameless Ruin', 'Wargrave Stones',
      'The Half-Buried Hall'
    ]
  },
  camp: {
    size: [2, 2], render: 'camp',
    names: [
      'Hunter\u2019s Camp', 'Bandit Encampment', 'Pilgrim Camp',
      'Forester\u2019s Camp', 'Caravan Halt', 'A Wary Bivouac',
      'Trapper\u2019s Hide'
    ]
  },
  farm: {
    size: [4, 3], render: 'farm',
    names: [
      'Greenfield Farmstead', 'Oldhayes Farm', 'The Wheel & Plough',
      'Marsh\u2019s Holding', 'Bramble Acre', 'Mossgate Farm'
    ]
  },
  dock: {
    size: [3, 2], render: 'dock',
    names: [
      'The Old Pier', 'Fisher\u2019s Dock', 'Greyhulk Wharf', 'The Last Mooring',
      'Crab-claw Quay'
    ]
  },
  lighthouse: {
    size: [2, 3], render: 'lighthouse',
    names: [
      'Saltspire Light', 'The Lonely Beacon', 'Gullcry Lighthouse',
      'Watcher of the Reef'
    ]
  },
  wreck: {
    size: [3, 2], render: 'wreck',
    names: [
      'A Broken Hull', 'The Splintered Keel', 'Wreck of the Stormcrow',
      'The Beached Galley'
    ]
  },
  monolith: {
    size: [1, 1], render: 'monolith',
    names: [
      'The Standing Stone', 'A Weathered Menhir', 'The Watcher Stone',
      'The Star-cut Monolith', 'A Solitary Cairn'
    ]
  },
  oasis: {
    size: [3, 3], render: 'oasis',
    names: [
      'The Mirror Pool', 'Travelers\u2019 Rest', 'The Date-Palm Spring',
      'A Hidden Oasis'
    ]
  },
  forge: {
    size: [2, 2], render: 'forge',
    names: [
      'The Cinder Forge', 'Anvilmouth', 'Blackstone Forge',
      'The Smoking Hammer'
    ]
  },
  mine: {
    size: [3, 2], render: 'mine',
    names: [
      'The Old Workings', 'Karst-Deep Mine', 'The Forgotten Adit',
      'Shaft of the Seven Brothers'
    ]
  },
  market: {
    size: [3, 3], render: 'market',
    names: [
      'The Mid-week Market', 'Stallman\u2019s Square', 'The Hag\u2019s Bazaar',
      'Cobbleside Market'
    ]
  },
  temple: {
    size: [3, 3], render: 'temple',
    names: [
      'Temple of the Quiet Hand', 'The Pillared Sanctum', 'Hall of Lanterns',
      'The Old Faith'
    ]
  },
  witch_hut: {
    size: [2, 2], render: 'witch_hut',
    names: [
      'The Crookback Hut', 'A Skull-charmed Cottage', 'Mother Yew\u2019s Hut',
      'The Witch\u2019s Bidding'
    ]
  }
};

// ---- Biome -> eligible POI kinds with weights and count ranges -------------
// `count` is [min, max] POIs of any kind on a map.
// `pool` is the weighted set of kinds this biome chooses from.

const BIOME_POIS = {
  forest: {
    count: [2, 4],
    pool: [
      ['hamlet', 1], ['cave', 2], ['shrine', 2], ['ruin', 2],
      ['camp', 3], ['tower', 1], ['witch_hut', 2], ['monolith', 2]
    ]
  },
  dungeon: {
    // Dungeons already have rooms — add a few highlight chambers
    count: [1, 3],
    pool: [
      ['shrine', 2], ['ruin', 2], ['tower', 1]
    ]
  },
  desert: {
    count: [2, 4],
    pool: [
      ['oasis', 4], ['ruin', 3], ['camp', 2], ['monolith', 2],
      ['temple', 1], ['cave', 1]
    ]
  },
  arctic: {
    count: [1, 3],
    pool: [
      ['cave', 3], ['camp', 2], ['ruin', 2], ['monolith', 2],
      ['shrine', 1], ['tower', 1]
    ]
  },
  swamp: {
    count: [2, 3],
    pool: [
      ['witch_hut', 3], ['ruin', 2], ['camp', 2], ['shrine', 1],
      ['dock', 1], ['monolith', 2]
    ]
  },
  mountain: {
    count: [2, 4],
    pool: [
      ['cave', 4], ['mine', 2], ['ruin', 2], ['tower', 2],
      ['shrine', 1], ['monolith', 2], ['camp', 1]
    ]
  },
  coastal: {
    count: [2, 4],
    pool: [
      ['dock', 3], ['lighthouse', 2], ['wreck', 3], ['hamlet', 2],
      ['tavern', 1], ['ruin', 1], ['cave', 1]
    ]
  },
  urban: {
    // Replace some of the rooms with named city features
    count: [3, 6],
    pool: [
      ['tavern', 3], ['inn', 2], ['market', 2], ['temple', 2],
      ['forge', 2], ['shrine', 1]
    ]
  },
  underdark: {
    count: [2, 4],
    pool: [
      ['cave', 3], ['mine', 3], ['ruin', 2], ['shrine', 1],
      ['monolith', 2]
    ]
  },
  plains: {
    count: [2, 4],
    pool: [
      ['hamlet', 3], ['village', 1], ['farm', 3], ['tavern', 2],
      ['inn', 1], ['camp', 1], ['monolith', 2], ['shrine', 1]
    ]
  },
  volcanic: {
    count: [1, 3],
    pool: [
      ['forge', 3], ['ruin', 2], ['cave', 2], ['shrine', 1],
      ['mine', 1], ['monolith', 1]
    ]
  }
};

// ---- Placement -------------------------------------------------------------
// Find an empty rectangle of given size: every tile in the footprint must be a
// passable tile (not water/wall/lava/etc.). For coast/water-adjacent POIs we
// also accept water tiles. We also reject if the area overlaps another POI's
// footprint that has already been placed.

const STRUCTURE_TILE = 'structure';

function rectIsEmpty(grid, x, y, w, h, isOk, reserved) {
  const H = grid.length, W = grid[0].length;
  if (x < 1 || y < 1 || x + w > W - 1 || y + h > H - 1) return false;
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) {
      if (!isOk(grid[yy][xx])) return false;
      if (reserved.has(yy * 10000 + xx)) return false;
    }
  }
  return true;
}

function stampRect(grid, x, y, w, h, tile, reserved) {
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) {
      grid[yy][xx] = tile;
      reserved.add(yy * 10000 + xx);
    }
  }
}

// Some POI kinds want a near-water position (dock, lighthouse, wreck).
// They still occupy passable tiles but we prefer ones adjacent to water.
const NEAR_WATER = new Set(['dock', 'lighthouse', 'wreck']);

function isNearWater(grid, x, y, w, h) {
  const H = grid.length, W = grid[0].length;
  for (let yy = y - 1; yy <= y + h; yy++) {
    for (let xx = x - 1; xx <= x + w; xx++) {
      if (yy < 0 || xx < 0 || yy >= H || xx >= W) continue;
      const t = grid[yy][xx];
      if (t === 'water' || t === 'deep_water' || t === 'shallow' ||
          t === 'stream' || t === 'oasis') return true;
    }
  }
  return false;
}

const { isPassable } = require('./terrain');

function placePois(biome, biomeKey, rng, grid, getPassableTiles) {
  const cfg = BIOME_POIS[biomeKey];
  if (!cfg) return [];

  // A tile is OK to stamp a POI on if it isn't impassable terrain (walls,
  // deep water, lava, cliffs, structures already placed, etc.). This pulls
  // from the same source of truth that controls monster/item placement, so
  // POIs and entities agree on what "open ground" means.
  const isOk = (tile) => isPassable(tile);

  const reserved = new Set();
  const placed = [];

  const [minN, maxN] = cfg.count;
  const target = rng.int(minN, maxN);

  let attempts = 0;
  while (placed.length < target && attempts < 200) {
    attempts++;
    const kind = rng.weighted(cfg.pool.map(([k, w]) => ({ value: k, weight: w })));
    const def = POI_KINDS[kind];
    if (!def) continue;
    const [w, h] = def.size;

    // Try a handful of random positions for this kind
    let placedHere = false;
    for (let tries = 0; tries < 30; tries++) {
      const x = rng.int(1, grid[0].length - w - 2);
      const y = rng.int(1, grid.length - h - 2);
      if (!rectIsEmpty(grid, x, y, w, h, isOk, reserved)) continue;
      if (NEAR_WATER.has(kind) && !isNearWater(grid, x, y, w, h)) continue;
      stampRect(grid, x, y, w, h, STRUCTURE_TILE, reserved);
      placed.push({
        kind: 'poi',
        poiKind: kind,
        render: def.render,
        x, y, w, h,
        label: rng.pick(def.names)
      });
      placedHere = true;
      break;
    }
    // If we couldn't place this kind, that's fine — just keep trying others
    if (!placedHere) continue;
  }

  return placed;
}

module.exports = { placePois, POI_KINDS, BIOME_POIS, STRUCTURE_TILE };
