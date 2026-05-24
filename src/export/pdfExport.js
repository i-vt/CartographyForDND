'use strict';

const PDFDocument = require('pdfkit');
const { renderMapPng, formatCR, pickTileSize } = require('./imageExport');

// Stream a PDF to a writable stream
function exportPdf(map, opts = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, info: {
      Title: map.name,
      Subject: `D&D Map (${map.biomeLabel})`,
      Producer: 'dnd-map-generator',
      CreationDate: new Date()
    }});

    const chunks = [];
    doc.on('data', c => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // ---- Cover page
    const accent = '#8a6a3a';
    const dark   = '#1a1714';

    doc.rect(0, 0, doc.page.width, 110).fill('#1a1714');
    doc.fillColor('#e8d8b0').font('Times-Bold').fontSize(28).text(map.name, 48, 36, { width: doc.page.width - 96 });
    doc.fillColor('#c6a96a').font('Times-Italic').fontSize(13).text(map.biomeLabel, 48, 72);

    doc.fillColor(dark).font('Times-Roman').fontSize(11);
    doc.text('', 48, 130);
    doc.text(`Biome: ${map.biomeLabel}`, { continued: false });
    doc.text(`Dimensions: ${map.width} \u00d7 ${map.height} tiles`);
    doc.text(`Seed: ${map.seed}  (hash ${map.seedHash})`);
    doc.text(`Recommended party level: ${map.partyLevel}`);
    doc.text(`Generated: ${map.generatedAt}`);
    doc.moveDown(0.5);
    doc.font('Times-Italic').fillColor('#4a4036').text(map.biomeDescription, { width: doc.page.width - 96 });

    // ---- Map image
    doc.moveDown(1);
    const startY = doc.y;
    try {
      // Pick a tile size targeting ~1800px PNG so the PDF stays a reasonable
      // file size — PDFKit will scale to fit the page anyway, but a 9000px
      // embed for a 400x400 map would blow file size to 50+MB.
      const ts = pickPdfTileSize(map);
      const png = renderMapPng(map, { tileSize: ts, legend: false });
      const maxW = doc.page.width - 96;
      const maxH = doc.page.height - startY - 60;
      doc.image(png, 48, startY, { fit: [maxW, maxH], align: 'center' });
    } catch (err) {
      doc.fillColor('red').text(`Map image render failed: ${err.message}`);
    }

    // ---- Appendix: References
    doc.addPage();
    drawSectionHeader(doc, 'References', accent, dark);

    const groups = [
      { kind: 'monster', label: 'Encounters' },
      { kind: 'npc',     label: 'Non-Player Characters' },
      { kind: 'item',    label: 'Items & Loot' },
      { kind: 'poi',     label: 'Places' }
    ];
    const all = [
      ...numberKind(map.entities.monsters, 'monster'),
      ...numberKind(map.entities.npcs,     'npc'),
      ...numberKind(map.entities.items,    'item'),
      ...numberKind(map.entities.pois || [], 'poi')
    ];

    for (const g of groups) {
      const list = all.filter(e => e.kind === g.kind);
      if (list.length === 0) continue;
      doc.moveDown(0.5);
      doc.font('Times-Bold').fontSize(16).fillColor(dark).text(`${g.label}  (${list.length})`);
      doc.moveTo(48, doc.y).lineTo(doc.page.width - 48, doc.y).strokeColor(accent).lineWidth(0.75).stroke();
      doc.moveDown(0.3);
      for (const e of list) renderEntityCard(doc, e, accent, dark);
    }

    // ---- Tile legend — paginates across pages instead of truncating
    doc.addPage();
    drawSectionHeader(doc, 'Tile Legend', accent, dark);
    renderTileLegend(doc, map, accent, dark);

    doc.end();
  });
}

// Pick a tile size for the PDF-embedded PNG so the embedded image stays
// around 1500-2200px on its longest dimension. PDFKit scales it to the page
// area regardless, so this just controls file size.
function pickPdfTileSize(map) {
  const longest = Math.max(map.width, map.height);
  // Aim for ~1800px on longest side
  const ideal = Math.round(1800 / longest);
  return Math.max(4, Math.min(36, ideal));
}

// Tile legend: 2 columns per page; if more tiles than fit, start a new page
// rather than silently dropping anything (the old code did `if (col >= 2) break`).
function renderTileLegend(doc, map, accent, dark) {
  const tilesUsed = new Set();
  for (const row of map.grid) for (const t of row) tilesUsed.add(t);
  const items = Array.from(tilesUsed).sort();

  const cols = 2;
  const rowH = 22;
  const colW = (doc.page.width - 96) / cols;
  let col = 0, rowInCol = 0;
  let cy = doc.y;
  const startCY = doc.y;
  const maxRowsPerCol = Math.max(1, Math.floor((doc.page.height - cy - 60) / rowH));

  doc.font('Times-Roman').fontSize(11).fillColor(dark);

  for (const t of items) {
    const cx = 48 + col * colW;
    doc.rect(cx, cy, 14, 14).fill(map.palette && map.palette[t] || '#444');
    doc.fillColor(dark).font('Times-Roman').fontSize(11).text(t, cx + 20, cy + 2);
    cy += rowH;
    rowInCol++;
    if (rowInCol >= maxRowsPerCol) {
      col++; rowInCol = 0; cy = startCY;
      if (col >= cols) {
        // Continue on a new page
        doc.addPage();
        drawSectionHeader(doc, 'Tile Legend (continued)', accent, dark);
        col = 0;
        cy = doc.y;
      }
    }
  }
}

function drawSectionHeader(doc, title, accent, dark) {
  doc.font('Times-Bold').fontSize(22).fillColor(dark).text(title);
  doc.moveTo(48, doc.y).lineTo(doc.page.width - 48, doc.y).strokeColor(accent).lineWidth(1.5).stroke();
  doc.moveDown(0.5);
}

function numberKind(arr, kind) {
  return arr.map((e, i) => ({ ...e, kind, _n: i + 1 }));
}

function renderEntityCard(doc, e, accent, dark) {
  if (doc.y > doc.page.height - 140) doc.addPage();

  const tag = entityTag(e);
  doc.font('Times-Bold').fontSize(13).fillColor(dark);
  doc.text(`${tag}  ${entityTitle(e)}`, { continued: false });

  doc.font('Times-Italic').fontSize(10).fillColor('#4a4036');
  doc.text(entitySubtitle(e));

  doc.font('Times-Roman').fontSize(10).fillColor(dark);
  const desc = entityDescription(e);
  if (desc) doc.text(truncate(desc, 700), { width: doc.page.width - 96 });

  const meta = entityMeta(e);
  if (meta) {
    doc.font('Times-Italic').fontSize(9).fillColor('#6a5a44');
    doc.text(meta);
  }
  doc.moveDown(0.6);
}

function entityTag(e) {
  if (e.kind === 'monster') return `[M${e._n}]`;
  if (e.kind === 'item')    return `[I${e._n}]`;
  if (e.kind === 'npc')     return `[N${e._n}]`;
  if (e.kind === 'poi')     return `[P${e._n}]`;
  return `[?${e._n}]`;
}

function entityTitle(e) {
  if (e.kind === 'monster') {
    return `${e.ref.name} \u2014 CR ${formatCR(e.ref.cr)}${e.group > 1 ? ` (group of ${e.group})` : ''}`;
  }
  if (e.kind === 'item') {
    return `${e.ref.name}  [${e.ref.rarity}]`;
  }
  if (e.kind === 'npc') {
    return `${e.ref.name}`;
  }
  if (e.kind === 'poi') {
    return `${e.label}`;
  }
  return e.ref?.name || '';
}

function entitySubtitle(e) {
  if (e.kind === 'monster') {
    return `${capitalize(e.ref.size)} ${e.ref.type}${e.ref.alignment ? `, ${e.ref.alignment}` : ''} \u2014 placed at (${e.x}, ${e.y})`;
  }
  if (e.kind === 'item') {
    return `${capitalize(e.ref.itemType || 'item')} \u2014 placed at (${e.x}, ${e.y})`;
  }
  if (e.kind === 'npc') {
    return `Level ${e.ref.level} ${e.ref.species} ${e.ref.class} \u2014 background: ${e.ref.background} \u2014 disposition: ${e.ref.disposition} \u2014 placed at (${e.x}, ${e.y})`;
  }
  if (e.kind === 'poi') {
    return `${capitalize(e.poiKind)} \u2014 ${e.w}\u00d7${e.h} tiles \u2014 footprint at (${e.x}, ${e.y})`;
  }
  return '';
}

function entityDescription(e) {
  if (e.kind === 'monster') return e.ref.description;
  if (e.kind === 'item')    return e.ref.description;
  if (e.kind === 'npc') {
    const parts = [];
    if (e.ref.speciesRef && e.ref.speciesRef.description) {
      parts.push(`Species (${e.ref.species}): ${truncate(e.ref.speciesRef.description, 320)}`);
    }
    if (e.ref.classRef && e.ref.classRef.description) {
      parts.push(`Class (${e.ref.class}): ${truncate(e.ref.classRef.description, 320)}`);
    }
    if (e.ref.backgroundRef && e.ref.backgroundRef.description) {
      parts.push(`Background (${e.ref.background}): ${truncate(e.ref.backgroundRef.description, 320)}`);
    }
    return parts.join('\n\n');
  }
  return '';
}

function entityMeta(e) {
  if (e.kind === 'monster' || e.kind === 'item') {
    if (e.ref.publisher || e.ref.book) {
      return `Source: ${[e.ref.publisher, e.ref.book].filter(Boolean).join(' \u2014 ')}`;
    }
  }
  return '';
}

function capitalize(s) {
  s = String(s || '');
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

function truncate(s, n) {
  s = String(s || '');
  return s.length > n ? s.slice(0, n - 1) + '\u2026' : s;
}

module.exports = { exportPdf };
