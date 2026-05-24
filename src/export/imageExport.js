'use strict';

const { createCanvas } = require('canvas');
const MapDraw = require('../../public/mapDraw');

// PNG export: parchment border + title strip + the SAME rendering the web UI
// uses (via the shared MapDraw module) + a references legend.
//
// All dimensions adapt to the map:
//   - small maps get big tiles + a generous legend
//   - giant maps get small tiles + a multi-column legend
//   - canvas size stays in a sensible range (~800..4500px on longest dim)
//
// The render is deterministic for a given map (no Math.random); parchment
// noise is seeded off map.seedHash so the same map → byte-identical PNG.

function renderMapPng(map, opts = {}) {
  const tileSize  = opts.tileSize  || pickTileSize(map);
  const padding   = opts.padding   || scaledPadding(tileSize);
  const showLegend = opts.legend !== false;

  const mapW = map.width  * tileSize;
  const mapH = map.height * tileSize;

  // ---- Legend layout (computed up front so we know canvas size) ----------
  const legendEntries = collectLegendEntries(map);
  const legendBlocks  = buildLegendBlocks(legendEntries);
  const titleH = scaledTitleH(tileSize);

  let legendLayout = null;
  if (showLegend) {
    // Legend gets enough vertical room to flow into columns at most equal to
    // (mapH + titleH). For very tiny maps we still give it a minimum height
    // so the references are readable.
    const availableH = Math.max(mapH, 600);
    legendLayout = layoutLegend(legendBlocks, availableH);
  }

  const legendW = legendLayout ? legendLayout.totalW : 0;
  const legendH = legendLayout ? legendLayout.usedH  : 0;

  const totalW = padding * 2 + mapW + (legendW ? legendW + padding : 0);
  const totalH = padding * 2 + titleH + Math.max(mapH, legendH);

  // Hard guard: if the math somehow produced something absurd, bail.
  if (totalW > 20000 || totalH > 20000) {
    throw new Error(`Map too large to render: would produce ${totalW}x${totalH} canvas`);
  }

  const canvas = createCanvas(totalW, totalH);
  const ctx = canvas.getContext('2d');

  // Parchment background for the whole sheet — deterministic for this map
  drawParchment(ctx, 0, 0, totalW, totalH, map.seedHash || 0);

  // Title strip — font size scales modestly with tile size
  drawTitle(ctx, map, padding, padding, totalW - padding * 2, tileSize);

  // Map area — delegate ALL drawing (tiles, jitter, decorations, POIs,
  // entities, vignette) to the shared MapDraw module so PNG output matches
  // the web canvas pixel-for-pixel at the same tileSize.
  const ox = padding;
  const oy = padding + titleH;
  ctx.save();
  ctx.translate(ox, oy);
  const numbered = MapDraw.renderFullMap(ctx, map, tileSize);
  ctx.restore();

  // Map cartouche border — line weights scale with tile size
  drawCartouche(ctx, ox, oy, mapW, mapH, tileSize);

  if (legendLayout) {
    drawLegend(ctx,
      ox + mapW + padding, padding + titleH,
      legendLayout, map);
  }

  return canvas.toBuffer('image/png');
}

// ---- Adaptive sizing ------------------------------------------------------

// Pick a tile size that keeps the output PNG in a reasonable range.
// Targets ~3000px on the longest dimension for normal maps; clamps so small
// maps still produce a substantial image and huge maps don't OOM.
function pickTileSize(map) {
  const longest = Math.max(map.width, map.height);
  if (longest <= 16)  return 64;  // a few-tile map gets nice big icons
  if (longest <= 40)  return 48;
  if (longest <= 80)  return 32;
  if (longest <= 120) return 24;
  if (longest <= 200) return 16;
  if (longest <= 300) return 11;
  if (longest <= 400) return 8;
  return 6;                       // 500x500 → 3000x3000
}

function scaledPadding(ts) { return Math.max(16, Math.min(48, Math.round(ts + 8))); }
function scaledTitleH(ts)  { return Math.max(40, Math.min(72, Math.round(ts * 1.8 + 16))); }

// ---- Title + cartouche ----------------------------------------------------

function drawTitle(ctx, map, x, y, maxW, ts) {
  const titleFontSize = Math.max(16, Math.min(34, ts * 1.0 + 12));
  const subFontSize   = Math.max(10, Math.min(18, ts * 0.5 + 8));

  ctx.fillStyle = '#1a1714';
  ctx.font = `bold ${titleFontSize}px "DejaVu Serif", serif`;
  ctx.textBaseline = 'top';
  ctx.fillText(truncate(map.name, 80), x, y);

  ctx.font = `${subFontSize}px "DejaVu Sans", sans-serif`;
  ctx.fillStyle = '#4a4036';
  const poiCount = (map.entities.pois || []).length;
  const parts = [
    map.biomeLabel,
    `${map.width}\u00d7${map.height}`,
    `seed: ${map.seed}`,
    `party level ${map.partyLevel}`,
    `${map.entities.monsters.length}M / ${map.entities.npcs.length}N / ${map.entities.items.length}I` +
      (poiCount ? ` / ${poiCount}P` : '')
  ];
  ctx.fillText(parts.join('  \u2022  '), x, y + titleFontSize + 6);
  ctx.textBaseline = 'alphabetic';
}

function drawCartouche(ctx, x, y, w, h, ts) {
  const innerLW = Math.max(2, Math.min(5, ts * 0.12));
  const outerLW = Math.max(1, Math.min(2, ts * 0.05));
  const inset   = Math.max(4, ts * 0.25);

  ctx.strokeStyle = '#1a1714';
  ctx.lineWidth = innerLW;
  ctx.strokeRect(x - 1, y - 1, w + 2, h + 2);
  ctx.strokeStyle = '#8a6a3a';
  ctx.lineWidth = outerLW;
  ctx.strokeRect(x - inset, y - inset, w + inset * 2, h + inset * 2);
}

// ---- Legend layout (multi-column flow) ------------------------------------

function collectLegendEntries(map) {
  const numbered = MapDraw.numberEntities(map);
  const pois = (map.entities.pois || []).map((p, i) => ({
    kind: 'poi', _n: i + 1, ...p
  }));
  return [...numbered, ...pois];
}

// Convert entries into a flat list of "rows": group headers, entry rows,
// spacers. This is what gets packed into columns.
const GROUPS = [
  { kind: 'monster', label: 'Monsters', prefix: 'M' },
  { kind: 'npc',     label: 'NPCs',     prefix: 'N' },
  { kind: 'item',    label: 'Items',    prefix: 'I' },
  { kind: 'poi',     label: 'Places',   prefix: 'P' }
];

const ROW_HEIGHT    = 18;
const HEADER_HEIGHT = 22;
const SPACER_HEIGHT = 8;
const COL_GAP       = 16;
const COL_WIDTH     = 240;
const LEGEND_TOP_PAD = 32;          // for "References" title
const LEGEND_BOTTOM_PAD = 60;       // for biome blurb
const MAX_LEGEND_COLS = 4;          // cap to keep canvas reasonable

function buildLegendBlocks(entries) {
  const rows = [];
  for (const g of GROUPS) {
    const list = entries.filter(e => e.kind === g.kind);
    if (list.length === 0) continue;
    rows.push({ type: 'header', label: g.label });
    for (const e of list) {
      rows.push({ type: 'entry', entity: e, prefix: g.prefix });
    }
    rows.push({ type: 'spacer' });
  }
  return rows;
}

function rowHeightOf(r) {
  return r.type === 'header' ? HEADER_HEIGHT
       : r.type === 'spacer' ? SPACER_HEIGHT
       : ROW_HEIGHT;
}

// Greedy column packing.
// Tries to fit all rows within availableH using as few columns as possible
// (up to MAX_LEGEND_COLS). If still doesn't fit, allows columns to grow to
// availableH * 1.5 and finally truncates with an ellipsis row.
function layoutLegend(rows, availableH) {
  if (rows.length === 0) {
    return { cols: 0, colW: 0, usedH: 0, totalW: 0, columns: [] };
  }
  const totalRowH = rows.reduce((s, r) => s + rowHeightOf(r), 0);
  const usableH = availableH - LEGEND_TOP_PAD - LEGEND_BOTTOM_PAD;

  // How many columns do we need at this column height?
  let cols = Math.min(MAX_LEGEND_COLS, Math.max(1, Math.ceil(totalRowH / usableH)));
  let colMaxH = Math.max(usableH, Math.ceil(totalRowH / cols));

  // Pack greedily into columns. If still overflows, grow column height up
  // to 1.5x; if STILL overflows, truncate.
  let columns = packColumns(rows, colMaxH, cols);
  if (columns.flat().length < rows.length) {
    colMaxH = Math.ceil(colMaxH * 1.5);
    columns = packColumns(rows, colMaxH, cols);
    if (columns.flat().length < rows.length) {
      // truncate the last column with an ellipsis row
      const dropped = rows.length - columns.flat().length;
      columns[columns.length - 1].push({
        type: 'ellipsis',
        text: `\u2026 ${dropped} more (see JSON / PDF for full list)`
      });
    }
  }

  const usedH = LEGEND_TOP_PAD + Math.max(...columns.map(c =>
    c.reduce((s, r) => s + rowHeightOf(r), 0)
  )) + LEGEND_BOTTOM_PAD;
  const totalW = cols * COL_WIDTH + (cols - 1) * COL_GAP;

  return { cols, colW: COL_WIDTH, usedH, totalW, columns };
}

function packColumns(rows, maxColH, cols) {
  const out = Array.from({ length: cols }, () => []);
  let ci = 0;
  let used = 0;
  for (const r of rows) {
    const h = rowHeightOf(r);
    // Don't start a column with a spacer
    if (r.type === 'spacer' && out[ci].length === 0) continue;
    if (used + h > maxColH && ci < cols - 1) {
      ci++;
      used = 0;
      // Don't start a new column with a spacer
      if (r.type === 'spacer') continue;
    }
    if (used + h > maxColH && ci === cols - 1) break; // overflow
    out[ci].push(r);
    used += h;
  }
  return out;
}

// ---- Legend rendering -----------------------------------------------------

function drawLegend(ctx, x, y, layout, map) {
  if (!layout || layout.cols === 0) return;
  const { cols, colW, columns } = layout;
  const titleW = cols * colW + (cols - 1) * COL_GAP;

  // "References" title spans all columns
  ctx.fillStyle = '#1a1714';
  ctx.font = 'bold 18px "DejaVu Serif", serif';
  ctx.textBaseline = 'top';
  ctx.fillText('References', x, y);
  ctx.strokeStyle = '#8a6a3a';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + 24);
  ctx.lineTo(x + titleW, y + 24);
  ctx.stroke();

  for (let ci = 0; ci < columns.length; ci++) {
    const colX = x + ci * (colW + COL_GAP);
    let cy = y + LEGEND_TOP_PAD;
    for (const r of columns[ci]) {
      if (r.type === 'header') {
        ctx.fillStyle = '#3a2e22';
        ctx.font = 'bold 14px "DejaVu Sans", sans-serif';
        ctx.textBaseline = 'top';
        ctx.fillText(r.label, colX, cy);
        cy += HEADER_HEIGHT;
      } else if (r.type === 'spacer') {
        cy += SPACER_HEIGHT;
      } else if (r.type === 'ellipsis') {
        ctx.fillStyle = '#6a5a44';
        ctx.font = 'italic 11px "DejaVu Sans", sans-serif';
        ctx.textBaseline = 'top';
        ctx.fillText(r.text, colX, cy);
        cy += ROW_HEIGHT;
      } else {
        const e = r.entity;
        drawLegendChip(ctx, colX + 10, cy + 8, e, r.prefix);
        ctx.fillStyle = '#1a1714';
        ctx.font = '12px "DejaVu Sans", sans-serif';
        ctx.textBaseline = 'top';
        ctx.fillText(truncate(describeEntity(e), maxCharsForColW(colW)), colX + 28, cy + 3);
        cy += ROW_HEIGHT;
      }
    }
  }

  // Biome blurb — wraps under the legend columns, spans full legend width
  const tallestColH = Math.max(...columns.map(c =>
    c.reduce((s, r) => s + rowHeightOf(r), 0)
  ));
  const blurbY = y + LEGEND_TOP_PAD + tallestColH + 18;
  ctx.font = 'italic 12px "DejaVu Serif", serif';
  ctx.fillStyle = '#4a4036';
  ctx.textBaseline = 'top';
  wrapText(ctx, map.biomeDescription, x, blurbY, titleW, 16);
  ctx.textBaseline = 'alphabetic';
}

// Roughly how many chars fit in a column at 12px sans-serif. Approximate but
// good enough — truncation just adds an ellipsis.
function maxCharsForColW(colW) { return Math.max(20, Math.floor(colW / 6)); }

const CHIP_COLORS = {
  monster: '#b03a3a', item: '#c89a3a', npc: '#3a7ac8', poi: '#5a5046'
};

function drawLegendChip(ctx, cx, cy, e, prefix) {
  ctx.fillStyle = CHIP_COLORS[e.kind] || '#888';
  ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#1a1714';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 10px "DejaVu Sans", sans-serif';
  ctx.fillText(`${prefix}${e._n}`, cx, cy);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
}

// ---- Entity descriptors ---------------------------------------------------

function describeEntity(e) {
  if (e.kind === 'monster') {
    return `${e.ref.name} (CR ${formatCR(e.ref.cr)}${e.group > 1 ? ` \u00d7${e.group}` : ''})`;
  }
  if (e.kind === 'item') {
    return `${e.ref.name} [${e.ref.rarity}]`;
  }
  if (e.kind === 'npc') {
    return `${e.ref.name} \u2014 ${e.ref.species} ${e.ref.class}`;
  }
  if (e.kind === 'poi') {
    return `${e.label} (${e.poiKind})`;
  }
  return e.ref?.name || 'Unknown';
}

function formatCR(cr) {
  if (cr == null)   return '?';
  if (cr === 0)     return '0';
  if (cr === 0.125) return '1/8';
  if (cr === 0.25)  return '1/4';
  if (cr === 0.5)   return '1/2';
  return String(cr);
}

function truncate(s, n) {
  s = String(s || '');
  return s.length > n ? s.slice(0, n - 1) + '\u2026' : s;
}

function wrapText(ctx, text, x, y, maxW, lineH) {
  const words = String(text || '').split(/\s+/);
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y);
      y += lineH;
      line = w;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, y);
}

// ---- Parchment background (deterministic) ---------------------------------

// Simple seeded LCG so the parchment grain is reproducible for a given map.
function makeSeededRng(seed) {
  let s = (seed >>> 0) || 0xdeadbeef;
  return function () {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function drawParchment(ctx, x, y, w, h, seedHash) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#efe2c2');
  grad.addColorStop(1, '#dcc89a');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  // Cap grain iterations so huge canvases don't spend seconds on dots.
  const rng = makeSeededRng(seedHash ^ 0xc0ffee);
  const grainCount = Math.min(30000, Math.floor((w * h) / 600));
  for (let i = 0; i < grainCount; i++) {
    const px = rng() * w;
    const py = rng() * h;
    ctx.fillStyle = `rgba(80, 60, 30, ${0.04 + rng() * 0.05})`;
    ctx.fillRect(px, py, 1, 1);
  }

  const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.4,
                                       w / 2, h / 2, Math.max(w, h) * 0.7);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(60,40,20,0.18)');
  ctx.fillStyle = vg;
  ctx.fillRect(x, y, w, h);
}

module.exports = { renderMapPng, formatCR, pickTileSize };
