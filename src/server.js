'use strict';

const express = require('express');
const path = require('path');
const { loadAll } = require('./dataLoader');
const { generateMap, listBiomes } = require('./generator');
const { exportJson } = require('./export/jsonExport');
// imageExport / pdfExport require the native canvas binding. Load them lazily
// so the server still boots and serves /api/biomes, /api/stats, /api/generate,
// and /api/export/json even if the canvas binding isn't available.
function loadImageExport() { return require('./export/imageExport'); }
function loadPdfExport() { return require('./export/pdfExport'); }

const PORT = parseInt(process.env.PORT || '3000', 10);

const data = loadAll();

const app = express();
// Big maps with many entities can produce JSON payloads in the tens of MB
// when echoed back for export. The default 100KB / our old 2MB limit was
// blocking 400x400 maps. 50MB is plenty for a 500x500 + max entities case
// (~10MB) with headroom; the heavy work is generation, not parsing.
app.use(express.json({ limit: '50mb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));

// ---- Reference data --------------------------------------------------------

app.get('/api/biomes', (req, res) => {
  res.json({ biomes: listBiomes() });
});

app.get('/api/stats', (req, res) => {
  res.json({
    monsters:    data.monsters.length,
    items:       data.items.length,
    species:     data.species.length,
    classes:     data.classes.length,
    backgrounds: data.backgrounds.length,
    spells:      data.spells.length
  });
});

// ---- Map generation --------------------------------------------------------

function parseGenOpts(body) {
  return {
    biome:        body.biome || 'forest',
    width:        body.width || 40,
    height:       body.height || 30,
    seed:         body.seed != null ? body.seed : String(Date.now()),
    partyLevel:   body.partyLevel || 3,
    // Accept both `monsterCount` (web UI) and `monsters` (CLI / scripts).
    monsterCount: body.monsterCount ?? body.monsters ?? 6,
    itemCount:    body.itemCount    ?? body.items    ?? 4,
    npcCount:     body.npcCount     ?? body.npcs     ?? 3,
    name:         body.name || null
  };
}

app.post('/api/generate', (req, res) => {
  try {
    const opts = parseGenOpts(req.body || {});
    const map = generateMap(opts, data);
    res.json(map);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// ---- Exports ---------------------------------------------------------------
// Each export endpoint accepts EITHER an already-generated `map` in the body
// OR the same opts as /api/generate (in which case it generates first).

function getMapFromBody(body) {
  if (body && body.map && body.map.schema === 'dnd-mapgen/1') return body.map;
  return generateMap(parseGenOpts(body || {}), data);
}

app.post('/api/export/json', (req, res) => {
  try {
    const map = getMapFromBody(req.body);
    const out = exportJson(map, { pretty: req.query.pretty !== '0' });
    const filename = safeFilename(map.name) + '.json';
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(out);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/export/image', (req, res) => {
  try {
    const map = getMapFromBody(req.body);
    const tileSize = parseInt(req.query.tileSize || (req.body && req.body.tileSize) || '32', 10);
    const { renderMapPng } = loadImageExport();
    const png = renderMapPng(map, { tileSize, legend: true });
    const filename = safeFilename(map.name) + '.png';
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(png);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/export/pdf', async (req, res) => {
  try {
    const map = getMapFromBody(req.body);
    const { exportPdf } = loadPdfExport();
    const pdf = await exportPdf(map);
    const filename = safeFilename(map.name) + '.pdf';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(pdf);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

function safeFilename(s) {
  return String(s || 'map').replace(/[^a-z0-9-_]+/gi, '_').slice(0, 80);
}

// ---- Health & root ---------------------------------------------------------

app.get('/api/health', (req, res) => res.json({ ok: true, version: '1.0.0' }));

app.listen(PORT, () => {
  console.log(`[dnd-mapgen] listening on http://localhost:${PORT}`);
});
