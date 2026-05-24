#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { loadAll } = require('../src/dataLoader');
const { generateMap, listBiomes } = require('../src/generator');
const { exportJson } = require('../src/export/jsonExport');
// imageExport and pdfExport pulled in lazily — they require the native canvas
// binding, which we only need when actually rendering PNG/PDF output.
function loadImageExport() { return require('../src/export/imageExport'); }
function loadPdfExport() { return require('../src/export/pdfExport'); }

const HELP = `
dnd-mapgen - scriptable D&D map generator

Usage:
  dnd-mapgen list-biomes
  dnd-mapgen generate [options]

Options:
  --biome <key>           Biome key (default: forest)
  --width <n>             Map width in tiles (default: 40, range 8..120)
  --height <n>            Map height in tiles (default: 30, range 8..120)
  --seed <string>         Seed (any string or number). Same seed = same map.
  --party-level <n>       Suggested party level (default: 3)
  --monsters <n>          Monster placements (default: 6)
  --items <n>             Item placements (default: 4)
  --npcs <n>              NPC placements (default: 3)
  --name <string>         Map name override
  --format <json|png|pdf> Output format. May be passed multiple times.
                          If omitted, defaults to json.
  --out <path>            Output path (extension auto-added per format).
                          Defaults to ./map.<ext>. If multiple --format
                          values are given, uses the base name and adds
                          the right extension per format.
  --tile-size <n>         Tile size in pixels for PNG (default: 32)
  --config <path>         Read all of the above from a JSON file. CLI
                          flags override fields in the config.

Examples:
  dnd-mapgen list-biomes
  dnd-mapgen generate --biome arctic --seed dragonhoard --format pdf --out hoard
  dnd-mapgen generate --config ./mymap.json --format json --format png
`;

function parseArgs(argv) {
  const out = { _: [], format: [] };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const key = a.slice(2);
    const val = (i + 1 < argv.length && !argv[i + 1].startsWith('--')) ? argv[++i] : true;
    if (key === 'format') out.format.push(val);
    else out[key] = val;
  }
  return out;
}

function asInt(v, d) { const n = parseInt(v, 10); return Number.isFinite(n) ? n : d; }

async function main() {
  const argv = process.argv;
  if (argv.includes('--help') || argv.includes('-h')) { console.log(HELP); return; }

  const cmd = argv[2];
  if (!cmd) { console.log(HELP); return; }

  if (cmd === 'list-biomes') {
    const biomes = listBiomes();
    console.log('Available biomes:');
    for (const b of biomes) console.log(`  ${b.key.padEnd(12)} ${b.label} \u2014 ${b.description}`);
    return;
  }

  if (cmd !== 'generate') {
    console.error(`Unknown command: ${cmd}`);
    console.log(HELP);
    process.exit(1);
  }

  const args = parseArgs(argv);

  // Merge with --config if provided
  let cfg = {};
  if (args.config) {
    const cfgPath = path.resolve(String(args.config));
    cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  }

  const data = loadAll();
  const opts = {
    biome:        args.biome        || cfg.biome        || 'forest',
    width:        asInt(args.width,  cfg.width  || 40),
    height:       asInt(args.height, cfg.height || 30),
    seed:         args.seed != null  ? args.seed : (cfg.seed != null ? cfg.seed : String(Date.now())),
    partyLevel:   asInt(args['party-level'], cfg.partyLevel || 3),
    monsterCount: asInt(args.monsters, cfg.monsterCount ?? 6),
    itemCount:    asInt(args.items,    cfg.itemCount ?? 4),
    npcCount:     asInt(args.npcs,     cfg.npcCount ?? 3),
    name:         args.name || cfg.name || null
  };

  const formats = args.format.length ? args.format : (cfg.formats || ['json']);
  const baseOut = String(args.out || cfg.out || 'map');

  console.log(`[cli] generating ${opts.biome} ${opts.width}x${opts.height} seed=${opts.seed}`);
  const map = generateMap(opts, data);
  console.log(`[cli] placed ${map.entities.monsters.length} monsters, ${map.entities.items.length} items, ${map.entities.npcs.length} NPCs`);

  for (const fmt of formats) {
    const file = baseOut.match(/\.(json|png|pdf)$/i) ? baseOut : `${baseOut}.${fmt}`;
    if (fmt === 'json') {
      fs.writeFileSync(file, exportJson(map, { pretty: true }));
      console.log(`[cli] wrote ${file}`);
    } else if (fmt === 'png') {
      const tileSize = asInt(args['tile-size'], cfg.tileSize || 32);
      const { renderMapPng } = loadImageExport();
      const png = renderMapPng(map, { tileSize, legend: true });
      fs.writeFileSync(file, png);
      console.log(`[cli] wrote ${file}`);
    } else if (fmt === 'pdf') {
      const { exportPdf } = loadPdfExport();
      const pdf = await exportPdf(map);
      fs.writeFileSync(file, pdf);
      console.log(`[cli] wrote ${file}`);
    } else {
      console.error(`[cli] unknown format: ${fmt}`);
    }
  }
}

main().catch(err => { console.error(err); process.exit(1); });
