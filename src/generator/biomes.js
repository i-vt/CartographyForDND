'use strict';

// Each biome defines:
//   - label, description
//   - palette: tile -> hex color (used for image export & UI)
//   - tiles: ordered list of tile keys this biome can place
//   - generator: 'noise' | 'rooms' | 'caves' | 'coast'
//   - noiseLayers: [{ name, scale, threshold, tile }] for noise generator
//   - encounter: monster filter hints (types, CR bounds, keywords)
//   - loot: item filter hints
//   - speciesHints, classHints: substrings preferred when generating NPCs
//   - features: optional named features rolled per map (shrines, ruins, etc.)

const BIOMES = {
  forest: {
    label: 'Verdant Forest',
    description: 'Dense canopy, mossed boulders, sunlit clearings. Old paths if you know where to look.',
    palette: {
      grass: '#3f6b3a', dense_tree: '#1c3a1f', tree: '#2c5230', clearing: '#6b8a4a',
      bush: '#34622f', flowers: '#7d8f4a', path: '#8a7048', stream: '#3d6e8a',
      rock: '#6e6a5a', shrine: '#a78b5a'
    },
    generator: 'noise',
    baseTile: 'grass',
    noiseLayers: [
      { scale: 7,  above: 0.62, tile: 'dense_tree' },
      { scale: 5,  above: 0.52, tile: 'tree' },
      { scale: 9,  below: 0.32, tile: 'clearing' },
      { scale: 14, between: [0.48, 0.52], tile: 'stream' },
      { scale: 11, above: 0.78, tile: 'rock' }
    ],
    scatter: [
      { tile: 'flowers', density: 0.015 },
      { tile: 'bush',    density: 0.04  }
    ],
    encounter: {
      types: ['beast', 'fey', 'plant', 'humanoid'],
      minCR: 0, maxCR: 8,
      keywords: ['forest', 'wood', 'tree', 'fey', 'sylvan', 'grove'],
      preferKeyword: true
    },
    loot: {
      types: ['adventuring gear', 'potion', 'wondrous'],
      rarities: ['common', 'uncommon', 'rare'],
      keywords: ['herb', 'leaf', 'wood', 'druid', 'ranger']
    },
    speciesHints: ['elf', 'firbolg', 'dryad', 'centaur', 'halfling', 'gnome'],
    classHints:   ['ranger', 'druid', 'rogue'],
    features: ['ancient_tree', 'mushroom_ring', 'forest_shrine', 'hunters_blind']
  },

  dungeon: {
    label: 'Forgotten Dungeon',
    description: 'Cut-stone halls and forgotten chambers. Something below was meant to stay sealed.',
    palette: {
      wall: '#1a1714', floor: '#3a342c', door: '#7a5a2f', rubble: '#4a4136',
      water: '#2a4a5a', altar: '#8a6a3a', pillar: '#5a5046', pit: '#0e0c0a',
      moss: '#3a4a2a'
    },
    generator: 'rooms',
    baseTile: 'wall',
    encounter: {
      types: ['undead', 'aberration', 'construct', 'fiend', 'humanoid', 'monstrosity'],
      minCR: 0, maxCR: 12,
      keywords: ['dungeon', 'crypt', 'tomb', 'undead', 'skeleton', 'lich', 'dark']
    },
    loot: {
      types: ['weapon', 'armor', 'ring', 'wondrous', 'scroll', 'potion'],
      rarities: ['common', 'uncommon', 'rare', 'very rare'],
      keywords: ['magic', 'ancient', 'cursed', 'enchanted']
    },
    speciesHints: ['human', 'dwarf', 'tiefling', 'drow'],
    classHints:   ['rogue', 'fighter', 'cleric', 'wizard'],
    features: ['altar', 'sarcophagus', 'magic_circle', 'pit_trap', 'treasure_pile']
  },

  desert: {
    label: 'Blistering Desert',
    description: 'Wind-scoured dunes, sun-bleached bones, mirages over distant ruins.',
    palette: {
      sand: '#d6b676', dune: '#bf9a55', sand_dark: '#a07a3a', rock: '#7a6a4a',
      oasis: '#3d6e8a', palm: '#456a2a', cactus: '#5a8a4a', bones: '#d9d2b6',
      ruin: '#8a7656'
    },
    generator: 'noise',
    baseTile: 'sand',
    noiseLayers: [
      { scale: 9,  above: 0.62, tile: 'dune' },
      { scale: 6,  above: 0.78, tile: 'sand_dark' },
      { scale: 18, below: 0.20, tile: 'oasis' },
      { scale: 11, above: 0.85, tile: 'rock' }
    ],
    scatter: [
      { tile: 'cactus', density: 0.012 },
      { tile: 'bones',  density: 0.006 },
      { tile: 'palm',   density: 0.008, near: 'oasis' }
    ],
    encounter: {
      types: ['dragon', 'elemental', 'beast', 'undead', 'monstrosity', 'humanoid'],
      minCR: 0, maxCR: 14,
      keywords: ['desert', 'sand', 'dune', 'fire', 'sun', 'mummy', 'jackal'],
      preferKeyword: true
    },
    loot: {
      types: ['scroll', 'wondrous', 'potion'],
      rarities: ['common', 'uncommon', 'rare'],
      keywords: ['fire', 'sun', 'ancient', 'sand']
    },
    speciesHints: ['human', 'genasi', 'aasimar', 'tabaxi'],
    classHints:   ['monk', 'sorcerer', 'ranger'],
    features: ['oasis', 'buried_ruin', 'caravan_wreck', 'pyramid_entrance']
  },

  arctic: {
    label: 'Frozen Tundra',
    description: 'Snowbound wastes where the wind never stops. Tracks vanish in minutes.',
    palette: {
      snow: '#e6ebf0', deep_snow: '#c9d2dc', ice: '#a8c8d8', frozen_water: '#7d9fb5',
      rock: '#4a4f55', pine: '#2a3a2a', drift: '#d4dde6', cairn: '#6a6e74'
    },
    generator: 'noise',
    baseTile: 'snow',
    noiseLayers: [
      { scale: 8,  above: 0.62, tile: 'deep_snow' },
      { scale: 6,  above: 0.80, tile: 'ice' },
      { scale: 15, below: 0.25, tile: 'frozen_water' },
      { scale: 11, above: 0.82, tile: 'rock' }
    ],
    scatter: [
      { tile: 'pine',  density: 0.012 },
      { tile: 'drift', density: 0.03  }
    ],
    encounter: {
      types: ['beast', 'giant', 'elemental', 'dragon', 'monstrosity', 'fey'],
      minCR: 0, maxCR: 12,
      keywords: ['ice', 'snow', 'cold', 'frost', 'arctic', 'tundra', 'winter', 'glacier'],
      preferKeyword: true
    },
    loot: {
      types: ['weapon', 'wondrous', 'potion'],
      rarities: ['common', 'uncommon', 'rare'],
      keywords: ['cold', 'frost', 'ice', 'fur', 'warm']
    },
    speciesHints: ['human', 'goliath', 'dwarf', 'tabaxi'],
    classHints:   ['barbarian', 'ranger', 'druid'],
    features: ['ice_cavern', 'frozen_corpse', 'standing_cairn', 'aurora']
  },

  swamp: {
    label: 'Mire of Whispers',
    description: 'Knee-deep muck, hanging moss, sounds you cannot place. Bring a torch.',
    palette: {
      mud: '#3a3826', water: '#2a3a2a', deep_water: '#1a2620', reed: '#5a6a3a',
      tree: '#2c3a26', moss: '#3a5236', willow: '#445a3a', ruin: '#5a5040',
      lilypad: '#4a6a3a'
    },
    generator: 'noise',
    baseTile: 'mud',
    noiseLayers: [
      { scale: 8,  below: 0.45, tile: 'water' },
      { scale: 11, below: 0.28, tile: 'deep_water' },
      { scale: 6,  above: 0.62, tile: 'tree' },
      { scale: 9,  above: 0.55, tile: 'moss' },
      { scale: 14, above: 0.80, tile: 'ruin' }
    ],
    scatter: [
      { tile: 'reed',    density: 0.04 },
      { tile: 'lilypad', density: 0.02, near: 'water' }
    ],
    encounter: {
      types: ['beast', 'undead', 'monstrosity', 'aberration', 'plant', 'fey', 'dragon'],
      minCR: 0, maxCR: 10,
      keywords: ['swamp', 'bog', 'marsh', 'mire', 'hag', 'crocodile', 'will-o', 'ooze'],
      preferKeyword: true
    },
    loot: {
      types: ['wondrous', 'potion', 'scroll'],
      rarities: ['common', 'uncommon', 'rare'],
      keywords: ['hex', 'curse', 'venom', 'rot']
    },
    speciesHints: ['lizardfolk', 'bullywug', 'tiefling', 'human'],
    classHints:   ['druid', 'warlock', 'ranger'],
    features: ['witch_hut', 'sunken_idol', 'corpse_tree', 'mire_shrine']
  },

  mountain: {
    label: 'Stormpeak Highlands',
    description: 'Switchback trails, screaming wind, things older than the stone.',
    palette: {
      rock: '#5e5448', stone: '#7a6e5e', cliff: '#3a342c', snow: '#dfe5ec',
      grass: '#5a6a3a', path: '#8a7048', pine: '#2a4a3a', cave: '#1a1714'
    },
    generator: 'noise',
    baseTile: 'rock',
    noiseLayers: [
      { scale: 9,  below: 0.42, tile: 'grass' },
      { scale: 7,  above: 0.65, tile: 'stone' },
      { scale: 12, above: 0.78, tile: 'cliff' },
      { scale: 18, above: 0.88, tile: 'snow' },
      { scale: 15, between: [0.55, 0.58], tile: 'path' }
    ],
    scatter: [
      { tile: 'pine', density: 0.014, near: 'grass' },
      { tile: 'cave', density: 0.004 }
    ],
    encounter: {
      types: ['giant', 'dragon', 'beast', 'monstrosity', 'elemental', 'humanoid'],
      minCR: 0, maxCR: 16,
      keywords: ['mountain', 'giant', 'stone', 'eagle', 'goat', 'griffon', 'dragon', 'dwarf'],
      preferKeyword: true
    },
    loot: {
      types: ['weapon', 'armor', 'wondrous'],
      rarities: ['common', 'uncommon', 'rare', 'very rare'],
      keywords: ['stone', 'iron', 'climb', 'mountain']
    },
    speciesHints: ['dwarf', 'goliath', 'aarakocra', 'human'],
    classHints:   ['fighter', 'barbarian', 'cleric'],
    features: ['eagles_nest', 'mountain_pass', 'abandoned_mine', 'dwarven_hold']
  },

  coastal: {
    label: 'Stormbreak Coast',
    description: 'Salt-crusted rocks, broken hulls, smugglers\u2019 lanterns at low tide.',
    palette: {
      water: '#2c5a7a', deep_water: '#1c3a5a', shallow: '#4a82a0', sand: '#d6c896',
      grass: '#5a7a4a', rock: '#5a5246', driftwood: '#7a5a3a', wreck: '#3a2a1a',
      reed: '#5a6a3a'
    },
    generator: 'coast',
    baseTile: 'sand',
    encounter: {
      types: ['beast', 'monstrosity', 'humanoid', 'aberration', 'elemental', 'dragon'],
      minCR: 0, maxCR: 12,
      keywords: ['sea', 'water', 'coast', 'pirate', 'shark', 'kraken', 'sahuagin', 'merfolk', 'fish'],
      preferKeyword: true
    },
    loot: {
      types: ['weapon', 'wondrous', 'potion'],
      rarities: ['common', 'uncommon', 'rare'],
      keywords: ['water', 'sea', 'salt', 'pearl', 'ship']
    },
    speciesHints: ['triton', 'merfolk', 'human', 'tabaxi', 'tortle'],
    classHints:   ['rogue', 'fighter', 'sorcerer'],
    features: ['wrecked_ship', 'smugglers_cave', 'lighthouse', 'tide_pool']
  },

  urban: {
    label: 'Riverside Town',
    description: 'Cobbled streets, lantern-lit alleys, deals struck behind shuttered windows.',
    palette: {
      cobble: '#5a564e', street: '#6a6256', building: '#7a5a3a', roof: '#5a3a2a',
      market: '#a07a3a', water: '#2c5a7a', bridge: '#7a5a3a', garden: '#4a6a3a',
      plaza: '#8a7a5a', wall: '#3a342c'
    },
    generator: 'rooms',
    baseTile: 'cobble',
    roomOpts: { roomMinSize: 3, roomMaxSize: 6, density: 'high', floor: 'building', wall: 'wall', corridor: 'street' },
    encounter: {
      types: ['humanoid', 'undead', 'fiend'],
      minCR: 0, maxCR: 8,
      keywords: ['thief', 'bandit', 'guard', 'cult', 'noble', 'spy', 'assassin', 'rat']
    },
    loot: {
      types: ['adventuring gear', 'wondrous', 'potion', 'scroll'],
      rarities: ['common', 'uncommon'],
      keywords: ['cloak', 'coin', 'lock', 'deed']
    },
    speciesHints: ['human', 'halfling', 'tiefling', 'half-elf', 'dragonborn'],
    classHints:   ['rogue', 'bard', 'fighter', 'wizard'],
    features: ['market_square', 'guard_post', 'tavern', 'temple', 'thieves_den']
  },

  underdark: {
    label: 'The Underdark',
    description: 'Lightless caverns of glowing fungus. Drow patrols. Worse things deeper.',
    palette: {
      cave: '#1a1612', floor: '#2c2622', rock: '#3a342c', fungus: '#7a4a8a',
      glow: '#5aaab0', water: '#1a2a3a', crystal: '#8a6ad6', spore: '#5a3a6a',
      chasm: '#0a0806'
    },
    generator: 'caves',
    baseTile: 'cave',
    encounter: {
      types: ['aberration', 'monstrosity', 'fiend', 'beast', 'humanoid', 'fey'],
      minCR: 0, maxCR: 16,
      keywords: ['underdark', 'drow', 'duergar', 'mind', 'beholder', 'cave', 'spider', 'fungus'],
      preferKeyword: true
    },
    loot: {
      types: ['wondrous', 'weapon', 'ring', 'scroll'],
      rarities: ['uncommon', 'rare', 'very rare'],
      keywords: ['dark', 'shadow', 'drow', 'poison', 'glow']
    },
    speciesHints: ['drow', 'duergar', 'svirfneblin', 'tiefling'],
    classHints:   ['warlock', 'rogue', 'wizard'],
    features: ['fungal_grove', 'drow_outpost', 'crystal_chamber', 'spore_cloud']
  },

  plains: {
    label: 'Open Grasslands',
    description: 'Rolling green to every horizon. Old stones the elders still avoid.',
    palette: {
      grass: '#6e8a4a', tall_grass: '#5a7a3a', flowers: '#a0a44a', dirt: '#7a6a3a',
      rock: '#7a7060', stream: '#3d6e8a', tree: '#3a5230', shrine: '#a78b5a'
    },
    generator: 'noise',
    baseTile: 'grass',
    noiseLayers: [
      { scale: 9,  above: 0.55, tile: 'tall_grass' },
      { scale: 14, below: 0.25, tile: 'stream' },
      { scale: 11, above: 0.85, tile: 'rock' }
    ],
    scatter: [
      { tile: 'flowers', density: 0.02 },
      { tile: 'tree',    density: 0.008 },
      { tile: 'dirt',    density: 0.01 }
    ],
    encounter: {
      types: ['beast', 'humanoid', 'monstrosity', 'fey'],
      minCR: 0, maxCR: 8,
      keywords: ['plain', 'grass', 'horse', 'wolf', 'bandit', 'nomad']
    },
    loot: {
      types: ['adventuring gear', 'wondrous', 'potion'],
      rarities: ['common', 'uncommon'],
      keywords: ['horse', 'travel', 'road']
    },
    speciesHints: ['human', 'halfling', 'centaur'],
    classHints:   ['ranger', 'fighter', 'bard'],
    features: ['standing_stones', 'old_road', 'campsite', 'shrine']
  },

  volcanic: {
    label: 'Cinder Wastes',
    description: 'Black glass underfoot, lava cracks, the smell of sulfur. Step carefully.',
    palette: {
      ash: '#3a322c', basalt: '#2a2622', lava: '#d65a1a', glow: '#f0a040',
      rock: '#1a1614', vent: '#8a3a1a', obsidian: '#0a0a0e', cinder: '#5a3a2a'
    },
    generator: 'noise',
    baseTile: 'ash',
    noiseLayers: [
      { scale: 7,  above: 0.62, tile: 'basalt' },
      { scale: 14, below: 0.22, tile: 'lava' },
      { scale: 9,  above: 0.85, tile: 'obsidian' },
      { scale: 12, between: [0.42, 0.46], tile: 'glow' }
    ],
    scatter: [
      { tile: 'vent',   density: 0.006 },
      { tile: 'cinder', density: 0.02  }
    ],
    encounter: {
      types: ['elemental', 'dragon', 'fiend', 'monstrosity', 'construct'],
      minCR: 1, maxCR: 18,
      keywords: ['fire', 'lava', 'magma', 'salamander', 'efreet', 'devil', 'volcanic'],
      preferKeyword: true
    },
    loot: {
      types: ['weapon', 'ring', 'wondrous'],
      rarities: ['uncommon', 'rare', 'very rare', 'legendary'],
      keywords: ['fire', 'flame', 'molten', 'forge']
    },
    speciesHints: ['genasi', 'tiefling', 'dragonborn'],
    classHints:   ['sorcerer', 'warlock', 'paladin'],
    features: ['lava_bridge', 'forge_shrine', 'cinder_pit', 'obsidian_arch']
  }
};

module.exports = { BIOMES };
