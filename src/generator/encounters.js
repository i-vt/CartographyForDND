'use strict';

const { filterMonsters, filterItems } = require('../dataLoader');

// First name pools by broad species family. Not every NPC fits perfectly,
// but it gives flavorful, biome-appropriate names without external data.
const NAME_POOLS = {
  elven:   ['Aelar', 'Ilrune', 'Sariel', 'Theren', 'Mialee', 'Caladrel', 'Ilphas', 'Naivara', 'Quarion'],
  dwarven: ['Bardryn', 'Thoradin', 'Vondal', 'Brottor', 'Eberk', 'Gurdis', 'Harbek', 'Riswynn'],
  human:   ['Aldric', 'Cassia', 'Edric', 'Gwen', 'Halren', 'Marya', 'Petros', 'Renna', 'Tomas'],
  halfling:['Pim', 'Tibba', 'Lyle', 'Nedda', 'Osborn', 'Rosie', 'Wellby'],
  orcish:  ['Grom', 'Hroth', 'Murak', 'Shagga', 'Vorgak', 'Yazgur'],
  draconic:['Akra', 'Balasar', 'Donaar', 'Heskan', 'Patrin', 'Rhogar', 'Sora'],
  infernal:['Akmenos', 'Damaia', 'Ekemon', 'Kallista', 'Lerissa', 'Mordai', 'Therai'],
  generic: ['Ash', 'Coren', 'Dren', 'Fynn', 'Kestrel', 'Larn', 'Mavis', 'Soren', 'Vex']
};

const SURNAMES = ['of the Black Hill', 'Stormhand', 'Ashbrook', 'Pale', 'Bryn', 'Vellis', 'Karth',
                  'the Fortunate', 'the Quiet', 'Greycloak', 'Ironvale', 'Thornfall', 'Marrowwood'];

function pickNamePool(speciesName) {
  const s = String(speciesName || '').toLowerCase();
  if (/elf|eladrin|aasimar/.test(s))             return 'elven';
  if (/dwarf|duergar/.test(s))                   return 'dwarven';
  if (/halfling/.test(s))                        return 'halfling';
  if (/orc|goblin|hobgoblin|bugbear|goliath/.test(s)) return 'orcish';
  if (/dragonborn|kobold|lizard/.test(s))        return 'draconic';
  if (/tiefling|warlock/.test(s))                return 'infernal';
  if (/human/.test(s))                           return 'human';
  return 'generic';
}

function pickByHints(rng, pool, hints, searchKey = '_search') {
  if (!pool || pool.length === 0) return null;
  if (!hints || hints.length === 0) return rng.pick(pool);
  // Weighted: items matching a hint get higher weight.
  const weighted = pool.map(p => {
    const s = p[searchKey] || ((p.name || '') + ' ' + (p.description || '')).toLowerCase();
    const hit = hints.some(h => s.includes(h.toLowerCase()));
    return { value: p, weight: hit ? 5 : 1 };
  });
  return rng.weighted(weighted);
}

function rollCRForPartyLevel(rng, partyLevel) {
  // Map party level -> a soft CR range. Encounters can still spike.
  const center = Math.max(0.125, partyLevel * 0.6);
  const variance = Math.max(1, partyLevel * 0.4);
  return {
    min: Math.max(0, center - variance),
    max: center + variance
  };
}

// ---- Monster placement -----------------------------------------------------

// `sampler` is an optional `(rng) => [x, y]` that picks a clustered tile.
// When absent, falls back to uniform random over passableTiles.
function placeMonsters(biome, rng, passableTiles, allMonsters, opts) {
  const { count = 6, partyLevel = 3, sampler = null } = opts;
  const { min, max } = rollCRForPartyLevel(rng, partyLevel);
  const enc = biome.encounter || {};

  // First pass: filter strictly by biome keywords + types + CR
  let pool = filterMonsters(allMonsters, {
    types: enc.types,
    minCR: Math.max(min, enc.minCR ?? 0),
    maxCR: Math.min(max, enc.maxCR ?? 30),
    keywords: enc.keywords,
    requireKeyword: !!enc.preferKeyword
  });
  // Fallback: drop the keyword requirement
  if (pool.length < 4) {
    pool = filterMonsters(allMonsters, {
      types: enc.types,
      minCR: Math.max(min, enc.minCR ?? 0),
      maxCR: Math.min(max, enc.maxCR ?? 30),
      keywords: enc.keywords,
      requireKeyword: false
    });
  }
  // Further fallback: drop type
  if (pool.length < 4) {
    pool = filterMonsters(allMonsters, {
      minCR: Math.max(min, enc.minCR ?? 0),
      maxCR: Math.min(max, enc.maxCR ?? 30)
    });
  }
  if (pool.length === 0) return [];

  const tiles = sampleTiles(rng, passableTiles, count, sampler);
  const placed = [];
  for (const [x, y] of tiles) {
    // Group up: roll a 2-4 size group sometimes, weighted lower CR.
    const m = pickByHints(rng, pool, enc.keywords || []);
    const groupSize = m._cr <= 1 ? rng.int(1, 4) : (m._cr <= 4 ? rng.int(1, 2) : 1);
    placed.push({
      kind: 'monster',
      x, y,
      group: groupSize,
      ref: {
        name: m.name,
        type: m._type,
        cr: m._cr,
        size: m._size,
        alignment: m._alignment,
        description: m.description,
        publisher: m.publisher,
        book: m.book
      }
    });
  }
  return placed;
}

// Sample `count` tiles either via the clustered sampler (with sampling) or
// uniformly without replacement (when no sampler is provided). The sampler
// path samples WITH replacement — for huge counts (600 monsters) that's
// fine and gives the desired cluster density.
function sampleTiles(rng, passableTiles, count, sampler) {
  if (!sampler) {
    return rng.shuffle(passableTiles).slice(0, count);
  }
  const out = [];
  for (let i = 0; i < count; i++) {
    const t = sampler(rng);
    if (t) out.push(t);
  }
  return out;
}

// ---- Loot placement --------------------------------------------------------

function placeLoot(biome, rng, passableTiles, allItems, opts) {
  const { count = 4, sampler = null } = opts;
  const loot = biome.loot || {};
  let pool = filterItems(allItems, {
    types: loot.types,
    rarities: loot.rarities,
    keywords: loot.keywords,
    requireKeyword: false
  });
  if (pool.length < 4) {
    pool = filterItems(allItems, { rarities: loot.rarities || ['common', 'uncommon'] });
  }
  if (pool.length === 0) return [];

  const tiles = sampleTiles(rng, passableTiles, count, sampler);
  return tiles.map(([x, y]) => {
    const it = pickByHints(rng, pool, loot.keywords || []);
    return {
      kind: 'item',
      x, y,
      ref: {
        name: it.name,
        rarity: it._rarity,
        itemType: it._itemType,
        description: it.description,
        publisher: it.publisher,
        book: it.book
      }
    };
  });
}

// ---- NPC generation --------------------------------------------------------

function generateNpc(biome, rng, data) {
  const { species, classes, backgrounds } = data;
  const sp = pickByHints(rng, species,     biome.speciesHints || []);
  const cl = pickByHints(rng, classes,     biome.classHints   || []);
  const bg = pickByHints(rng, backgrounds, biome.classHints   || []);
  const pool = NAME_POOLS[pickNamePool(sp && sp.name)] || NAME_POOLS.generic;
  const first = rng.pick(pool);
  const last  = rng.chance(0.6) ? ' ' + rng.pick(SURNAMES) : '';
  const level = rng.int(1, 8);

  // tiny disposition roll
  const disposition = rng.pick(['friendly', 'wary', 'hostile', 'curious', 'desperate', 'secretive']);

  return {
    name: first + last,
    level,
    species: sp ? sp.name : 'Human',
    class: cl ? cl.name : 'Commoner',
    background: bg ? bg.name : 'Folk',
    disposition,
    speciesRef: sp ? { description: sp.description, publisher: sp.publisher, book: sp.book } : null,
    classRef:   cl ? { description: cl.description, publisher: cl.publisher, book: cl.book } : null,
    backgroundRef: bg ? { description: bg.description, publisher: bg.publisher, book: bg.book } : null
  };
}

function placeNpcs(biome, rng, passableTiles, data, opts) {
  const { count = 3, sampler = null } = opts;
  const tiles = sampleTiles(rng, passableTiles, count, sampler);
  return tiles.map(([x, y]) => ({
    kind: 'npc',
    x, y,
    ref: generateNpc(biome, rng, data)
  }));
}

module.exports = { placeMonsters, placeLoot, placeNpcs, generateNpc };
