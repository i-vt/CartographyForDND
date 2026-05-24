'use strict';

const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');

// Parse "1/4", "1/2", "1/8", or a number into a real number.
function parseCR(cr) {
  if (cr === undefined || cr === null) return null;
  if (typeof cr === 'number') return cr;
  const s = String(cr).trim();
  if (s.includes('/')) {
    const [a, b] = s.split('/').map(Number);
    if (b) return a / b;
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function readJson(file) {
  const full = path.join(DATA_DIR, file);
  if (!fs.existsSync(full)) {
    console.warn(`[data] missing ${file}, skipping`);
    return [];
  }
  try {
    const raw = fs.readFileSync(full, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.error(`[data] failed to parse ${file}:`, e.message);
    return [];
  }
}

function loadAll() {
  const monsters = readJson('monsters.json').map(m => ({
    ...m,
    _cr: parseCR(m.properties && m.properties['Challenge Rating']),
    _type: (m.properties && String(m.properties.Type || '').toLowerCase()) || '',
    _size: (m.properties && String(m.properties.Size || '').toLowerCase()) || '',
    _alignment: (m.properties && String(m.properties.Alignment || '').toLowerCase()) || '',
    _search: ((m.name || '') + ' ' + (m.description || '')).toLowerCase()
  }));

  const items = readJson('items.json').map(i => ({
    ...i,
    _itemType: (i.properties && String(i.properties['Item Type'] || '').toLowerCase()) || '',
    _rarity: (i.properties && String(i.properties['Item Rarity'] || '').toLowerCase()) || 'common',
    _search: ((i.name || '') + ' ' + (i.description || '')).toLowerCase()
  }));

  const species = readJson('species.json').map(s => ({
    ...s,
    _search: ((s.name || '') + ' ' + (s.description || '')).toLowerCase()
  }));

  const classes  = readJson('classes.json').map(c => ({
    ...c,
    _search: ((c.name || '') + ' ' + (c.description || '')).toLowerCase()
  }));

  const backgrounds = readJson('backgrounds.json').map(b => ({
    ...b,
    _search: ((b.name || '') + ' ' + (b.description || '')).toLowerCase()
  }));

  const spells = readJson('spells.json').map(s => ({
    ...s,
    _level: s.properties && s.properties.Level,
    _school: (s.properties && String(s.properties.School || '').toLowerCase()) || '',
    _search: ((s.name || '') + ' ' + (s.description || '')).toLowerCase()
  }));

  console.log(`[data] loaded: ${monsters.length} monsters, ${items.length} items, ${species.length} species, ${classes.length} classes, ${backgrounds.length} backgrounds, ${spells.length} spells`);

  return { monsters, items, species, classes, backgrounds, spells };
}

// ---- Query helpers ---------------------------------------------------------

function filterMonsters(monsters, opts = {}) {
  const {
    types = null,          // array of type strings
    minCR = 0,
    maxCR = 30,
    keywords = [],         // any of these in name+desc
    requireKeyword = false // if true at least one keyword must match
  } = opts;

  return monsters.filter(m => {
    if (m._cr === null) return false;
    if (m._cr < minCR || m._cr > maxCR) return false;
    if (types && types.length && !types.some(t => m._type.includes(t.toLowerCase()))) return false;
    if (requireKeyword && keywords.length) {
      if (!keywords.some(k => m._search.includes(k.toLowerCase()))) return false;
    }
    return true;
  });
}

function filterItems(items, opts = {}) {
  const {
    types = null,           // item type substrings
    rarities = null,        // rarity strings
    keywords = [],
    requireKeyword = false
  } = opts;
  return items.filter(it => {
    if (rarities && rarities.length && !rarities.includes(it._rarity)) return false;
    if (types && types.length && !types.some(t => it._itemType.includes(t.toLowerCase()))) return false;
    if (requireKeyword && keywords.length) {
      if (!keywords.some(k => it._search.includes(k.toLowerCase()))) return false;
    }
    return true;
  });
}

module.exports = { loadAll, filterMonsters, filterItems, parseCR, DATA_DIR };
