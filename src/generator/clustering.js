'use strict';

// Spatial clustering for entity placement.
//
// Without this, monsters/items/NPCs are scattered uniformly across every
// passable tile. The map ends up feeling random — there's nowhere on it that
// reads as "the destination."
//
// With this, each POI on the map becomes a focal point. Entities are sampled
// from a circle around a focal point, with falloff and a small uniform
// scatter rate so things don't all stack on one square. Different entity
// kinds favor different POI types (monsters around caves and ruins, NPCs
// around villages and taverns, items around markets and shrines).

// ---- POI affinity: which kinds of POI each entity kind clusters around ----
const POI_AFFINITIES = {
  monster: {
    cave: 5, ruin: 4, witch_hut: 4, wreck: 4, mine: 3, camp: 3,
    monolith: 2, tower: 2, shrine: 1, forge: 1,
    // Settlements get a small weight so monsters aren't entirely absent there
    // — every village has a problem.
    village: 1, hamlet: 1, tavern: 1, inn: 1, market: 1, temple: 1, oasis: 1
  },
  item: {
    market: 5, tavern: 4, inn: 4, forge: 4,
    village: 3, hamlet: 3, temple: 3, oasis: 3,
    ruin: 2, dock: 2, mine: 2, shrine: 2, witch_hut: 2,
    cave: 1, wreck: 2, camp: 2, lighthouse: 2, monolith: 1, tower: 2, farm: 2
  },
  npc: {
    hamlet: 5, village: 5, inn: 4, tavern: 4, market: 4,
    temple: 3, farm: 3, forge: 2, dock: 2, camp: 2, lighthouse: 2,
    witch_hut: 1, shrine: 2, oasis: 2, tower: 1,
    cave: 1, ruin: 1, mine: 1
  }
};

function affinityWeight(kind, poiKind) {
  const a = POI_AFFINITIES[kind];
  if (!a) return 1;
  return a[poiKind] != null ? a[poiKind] : 1;
}

// ---- Focal point construction -------------------------------------------

// Build the set of clustering anchors for a map. Each anchor has a center,
// a cluster radius, and the precomputed list of passable tiles inside that
// radius (so per-entity sampling is O(1)).
//
// If the map has no POIs, the map center becomes a single fallback anchor
// with a generous radius — still better than pure uniform.
function buildFocalPoints(map, passableTiles) {
  const pois = (map.entities && map.entities.pois) || [];
  const W = map.width, H = map.height;

  // Radius scales with map dimensions, but also widens when there are few
  // anchors (so a 400x400 map with one POI isn't an absurd hotspot).
  const baseRadius = Math.max(10, Math.min(W, H) / 6);

  let anchors;
  if (pois.length > 0) {
    anchors = pois.map(p => ({
      poiKind: p.poiKind,
      x: p.x + p.w / 2,
      y: p.y + p.h / 2,
      // Bigger POIs draw more entities
      size: p.w * p.h,
      // Cluster radius widens slightly when POIs are scarce
      radius: baseRadius * (pois.length <= 2 ? 1.6 : pois.length <= 4 ? 1.2 : 1.0)
    }));
  } else {
    // No POIs: anchor on the geometric center
    anchors = [{
      poiKind: '_center',
      x: W / 2,
      y: H / 2,
      size: 1,
      radius: baseRadius * 2.0
    }];
  }

  // Precompute nearby-passable lists for each anchor. One scan over passable
  // tiles per anchor — far cheaper than per-entity filtering.
  for (const a of anchors) {
    const r2 = a.radius * a.radius;
    a.nearTiles = passableTiles.filter(([x, y]) => {
      const dx = x - a.x, dy = y - a.y;
      return dx * dx + dy * dy <= r2;
    });
  }

  return anchors;
}

// ---- Tile sampler --------------------------------------------------------

// Returns a function `(rng) => [x, y]` that picks a passable tile clustered
// around the focal points, weighted by affinity for the given entity kind.
//
// `scatterChance` is the probability a draw skips clustering and samples
// uniformly from the whole map. Default 0.20 — clear concentration around
// POIs with a few outliers so the map doesn't feel artificially neat.
function makeClusteredSampler(passableTiles, focalPoints, entityKind, opts = {}) {
  const scatterChance = opts.scatterChance != null ? opts.scatterChance : 0.20;

  // Affinity-weighted anchor list. Filter out anchors whose near-tile set is
  // empty (e.g. a POI surrounded by walls).
  const weighted = focalPoints
    .map(a => ({
      value: a,
      weight: affinityWeight(entityKind, a.poiKind) * Math.sqrt(a.size || 1)
    }))
    .filter(w => w.value.nearTiles.length > 0 && w.weight > 0);

  // If no usable anchor for this kind, fall back to uniform.
  if (weighted.length === 0 || !passableTiles.length) {
    return (rng) => {
      if (!passableTiles.length) return null;
      return rng.pick(passableTiles);
    };
  }

  return (rng) => {
    if (rng.chance(scatterChance)) return rng.pick(passableTiles);
    const anchor = rng.weighted(weighted);
    return rng.pick(anchor.nearTiles);
  };
}

module.exports = { buildFocalPoints, makeClusteredSampler, affinityWeight };
