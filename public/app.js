'use strict';

// ============ State ============
const state = {
  biomes: [],
  map: null,
  tileSize: 24,
  activeTab: 'monsters'
};

// ============ Element references ============
const $ = id => document.getElementById(id);
const els = {
  biome: $('biome'), biomeDesc: $('biomeDesc'),
  width: $('width'), height: $('height'),
  seed: $('seed'), newSeed: $('newSeed'),
  partyLevel: $('partyLevel'),
  monsterCount: $('monsterCount'), itemCount: $('itemCount'), npcCount: $('npcCount'),
  name: $('name'),
  generate: $('generate'),
  exports: document.querySelectorAll('.export-btn'),
  stats: $('stats'),
  mapTitle: $('mapTitle'), mapSub: $('mapSub'),
  canvas: $('mapCanvas'), tooltip: $('tooltip'), loading: $('loading'),
  zoomIn: $('zoomIn'), zoomOut: $('zoomOut'),
  refsList: $('refsList'),
  tabs: document.querySelectorAll('.tab')
};

// ============ Boot ============
async function boot() {
  try {
    const [biomes, stats] = await Promise.all([
      fetch('/api/biomes').then(r => r.json()),
      fetch('/api/stats').then(r => r.json())
    ]);
    state.biomes = biomes.biomes;
    populateBiomes();
    populateStats(stats);
  } catch (e) {
    console.error(e);
    els.stats.textContent = 'failed to load reference data';
  }
}

function populateBiomes() {
  els.biome.innerHTML = state.biomes.map(b =>
    `<option value="${b.key}">${escapeHtml(b.label)}</option>`
  ).join('');
  updateBiomeDesc();
}

function populateStats(stats) {
  els.stats.textContent =
    `${stats.monsters} monsters \u2022 ${stats.items} items \u2022 ` +
    `${stats.species} species \u2022 ${stats.classes} classes \u2022 ` +
    `${stats.backgrounds} backgrounds`;
}

function updateBiomeDesc() {
  const b = state.biomes.find(x => x.key === els.biome.value);
  els.biomeDesc.textContent = b ? b.description : '';
}

els.biome.addEventListener('change', updateBiomeDesc);

els.newSeed.addEventListener('click', () => {
  els.seed.value = makeSeed();
});

function makeSeed() {
  const words = ['shadow','ember','moon','iron','stone','wolf','crow','vale','reach',
                 'spire','marrow','silver','rune','tide','thorn','dusk','dawn','ash'];
  return words[Math.floor(Math.random()*words.length)] + '-' +
         words[Math.floor(Math.random()*words.length)] + '-' +
         Math.floor(Math.random()*1000);
}

// ============ Generate ============
els.generate.addEventListener('click', async () => {
  await generate();
});

async function generate() {
  showLoading(true);
  try {
    const opts = collectOpts();
    if (!opts.seed) {
      opts.seed = makeSeed();
      els.seed.value = opts.seed;
    }
    const res = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts)
    });
    if (!res.ok) throw new Error(await res.text());
    const map = await res.json();
    state.map = map;
    // For big maps, pick a smaller starting zoom so the whole thing fits and
    // renders in reasonable time (and so decorations are skipped — see
    // mapDraw.decorateTile). User can still zoom in.
    state.tileSize = pickInitialTileSize(map);
    renderMap();
    renderRefs();
    enableExports(true);
  } catch (e) {
    console.error(e);
    alert('Generation failed: ' + e.message);
  } finally {
    showLoading(false);
  }
}

function collectOpts() {
  return {
    biome:        els.biome.value,
    width:        parseInt(els.width.value, 10) || 40,
    height:       parseInt(els.height.value, 10) || 30,
    seed:         els.seed.value.trim(),
    partyLevel:   parseInt(els.partyLevel.value, 10) || 3,
    monsterCount: parseInt(els.monsterCount.value, 10) || 0,
    itemCount:    parseInt(els.itemCount.value, 10) || 0,
    npcCount:     parseInt(els.npcCount.value, 10) || 0,
    name:         els.name.value.trim() || null
  };
}

function showLoading(on) {
  els.loading.hidden = !on;
}

// Choose an initial tile size based on map dimensions:
//  - small/medium maps (<= ~80 tiles): tile=24, decorations visible
//  - large maps (~80..200): tile=16, decorations still visible
//  - huge maps (200+): tile=8, decorations skipped (see decorateTile)
// Canvas stays under ~3500px on the longest side so the browser doesn't choke.
function pickInitialTileSize(m) {
  const longest = Math.max(m.width, m.height);
  if (longest <= 80)  return 24;
  if (longest <= 160) return 16;
  if (longest <= 250) return 12;
  return 8;
}

function enableExports(on) {
  els.exports.forEach(b => { b.disabled = !on; });
}
enableExports(false);

// ============ Render map to canvas ============
// All rendering is delegated to MapDraw (shared with the PNG/PDF exporters).
// This function just sets up the canvas, calls renderFullMap, and updates
// the title strip + tooltip hover.
function renderMap() {
  if (!state.map) return;
  const m = state.map;
  const c = els.canvas;
  const ts = state.tileSize;
  c.width  = m.width  * ts;
  c.height = m.height * ts;

  const ctx = c.getContext('2d');
  const numbered = MapDraw.renderFullMap(ctx, m, ts);

  els.mapTitle.textContent = m.name;
  els.mapSub.textContent =
    `${m.biomeLabel} \u2022 ${m.width}\u00d7${m.height} \u2022 seed: ${m.seed} \u2022 ` +
    `party lv ${m.partyLevel} \u2022 ${m.entities.monsters.length}M / ${m.entities.npcs.length}N / ${m.entities.items.length}I` +
    (m.entities.pois ? ` \u2022 ${m.entities.pois.length} POI` : '');

  attachCanvasHover(numbered, ts);
}


function attachCanvasHover(numbered, ts) {
  const c = els.canvas;
  const pois = (state.map && state.map.entities.pois) || [];
  c.onmousemove = (ev) => {
    const rect = c.getBoundingClientRect();
    const sx = c.width  / rect.width;   // accounts for CSS scaling
    const sy = c.height / rect.height;
    const px = (ev.clientX - rect.left) * sx;
    const py = (ev.clientY - rect.top)  * sy;
    const tx = Math.floor(px / ts);
    const ty = Math.floor(py / ts);
    // entity hit first (small, more specific)
    const hit = numbered.find(e => e.x === tx && e.y === ty);
    if (hit) { showTooltip(hit, ev.clientX, ev.clientY); return; }
    // then POI footprint hit
    const poi = pois.find(p => tx >= p.x && tx < p.x + p.w && ty >= p.y && ty < p.y + p.h);
    if (poi) { showTooltip({ ...poi, kind: 'poi' }, ev.clientX, ev.clientY); return; }
    hideTooltip();
  };
  c.onmouseleave = hideTooltip;
}

function showTooltip(e, mx, my) {
  const t = els.tooltip;
  t.innerHTML = tooltipHtml(e);
  t.hidden = false;
  const rect = els.canvas.parentElement.getBoundingClientRect();
  t.style.left = Math.min(mx - rect.left + 14, rect.width - 300) + 'px';
  t.style.top  = Math.min(my - rect.top  + 14, rect.height - 160) + 'px';
}
function hideTooltip() { els.tooltip.hidden = true; }

function tooltipHtml(e) {
  if (e.kind === 'monster') {
    return `<strong>M${e._n} \u2014 ${escapeHtml(e.ref.name)}</strong>
            ${escapeHtml(capitalize(e.ref.size))} ${escapeHtml(e.ref.type)} \u2014 CR ${formatCR(e.ref.cr)}${e.group>1?` \u00d7${e.group}`:''}
            <em>${escapeHtml(truncate(e.ref.description || '', 200))}</em>`;
  }
  if (e.kind === 'item') {
    return `<strong>I${e._n} \u2014 ${escapeHtml(e.ref.name)}</strong>
            ${escapeHtml(capitalize(e.ref.itemType || ''))} [${escapeHtml(e.ref.rarity)}]
            <em>${escapeHtml(truncate(e.ref.description || '', 200))}</em>`;
  }
  if (e.kind === 'npc') {
    return `<strong>N${e._n} \u2014 ${escapeHtml(e.ref.name)}</strong>
            Lv ${e.ref.level} ${escapeHtml(e.ref.species)} ${escapeHtml(e.ref.class)}
            \u2014 ${escapeHtml(e.ref.background)}
            <em>Disposition: ${escapeHtml(e.ref.disposition)}</em>`;
  }
  if (e.kind === 'poi') {
    return `<strong>\u25C6 ${escapeHtml(e.label)}</strong>
            ${escapeHtml(capitalize(e.poiKind))} \u2014 ${e.w}\u00d7${e.h} tiles
            <em>(${e.x},${e.y})</em>`;
  }
  return '';
}

// Short text badge used in the references panel.
function tagFor(e) {
  if (e.kind === 'monster') return 'M' + e._n;
  if (e.kind === 'item')    return 'I' + e._n;
  if (e.kind === 'npc')     return 'N' + e._n;
  if (e.kind === 'poi')     return 'P' + e._n;
  return '?';
}

// ============ References panel ============
els.tabs.forEach(t => t.addEventListener('click', () => {
  els.tabs.forEach(x => x.classList.remove('active'));
  t.classList.add('active');
  state.activeTab = t.dataset.tab;
  renderRefs();
}));

function renderRefs() {
  if (!state.map) { els.refsList.innerHTML = '<p class="empty">No map yet. The vellum waits.</p>'; return; }
  const m = state.map;
  let list = [];
  if (state.activeTab === 'monsters') list = m.entities.monsters.map((e, i) => ({ ...e, _n: i+1 }));
  if (state.activeTab === 'npcs')     list = m.entities.npcs.map((e, i) => ({ ...e, _n: i+1 }));
  if (state.activeTab === 'items')    list = m.entities.items.map((e, i) => ({ ...e, _n: i+1 }));
  if (state.activeTab === 'pois')     list = (m.entities.pois || []).map((e, i) => ({ ...e, _n: i+1, kind: 'poi' }));
  if (list.length === 0) { els.refsList.innerHTML = '<p class="empty">None placed.</p>'; return; }
  els.refsList.innerHTML = list.map(refCard).join('');
  // expand description on click
  els.refsList.querySelectorAll('.ref-card').forEach(card => {
    card.addEventListener('click', () => {
      const d = card.querySelector('.ref-desc');
      if (d) d.classList.toggle('expanded');
    });
  });
}

function refCard(e) {
  const tag = tagFor(e);
  if (e.kind === 'monster') {
    return `<div class="ref-card">
      <span class="ref-coord">(${e.x},${e.y})</span>
      <span class="ref-tag">${tag}</span>
      <span class="ref-name">${escapeHtml(e.ref.name)}</span>
      <div class="ref-meta">${escapeHtml(capitalize(e.ref.size))} ${escapeHtml(e.ref.type)} \u2014 CR ${formatCR(e.ref.cr)}${e.group>1?` (group of ${e.group})`:''}</div>
      <div class="ref-desc">${escapeHtml(e.ref.description || '')}</div>
    </div>`;
  }
  if (e.kind === 'item') {
    return `<div class="ref-card">
      <span class="ref-coord">(${e.x},${e.y})</span>
      <span class="ref-tag">${tag}</span>
      <span class="ref-name">${escapeHtml(e.ref.name)}</span>
      <div class="ref-meta">${escapeHtml(capitalize(e.ref.itemType || 'item'))} \u2014 ${escapeHtml(e.ref.rarity)}</div>
      <div class="ref-desc">${escapeHtml(e.ref.description || '')}</div>
    </div>`;
  }
  if (e.kind === 'npc') {
    return `<div class="ref-card">
      <span class="ref-coord">(${e.x},${e.y})</span>
      <span class="ref-tag">${tag}</span>
      <span class="ref-name">${escapeHtml(e.ref.name)}</span>
      <div class="ref-meta">Level ${e.ref.level} ${escapeHtml(e.ref.species)} ${escapeHtml(e.ref.class)} \u2014 ${escapeHtml(e.ref.background)}</div>
      <div class="ref-desc"><em>Disposition: ${escapeHtml(e.ref.disposition)}.</em> ${escapeHtml(npcBlurb(e.ref))}</div>
    </div>`;
  }
  if (e.kind === 'poi') {
    return `<div class="ref-card">
      <span class="ref-coord">(${e.x},${e.y})</span>
      <span class="ref-tag">${tag}</span>
      <span class="ref-name">${escapeHtml(e.label)}</span>
      <div class="ref-meta">${escapeHtml(capitalize(e.poiKind))} \u2014 ${e.w}\u00d7${e.h} tiles</div>
    </div>`;
  }
  return '';
}

function npcBlurb(npc) {
  const parts = [];
  if (npc.speciesRef && npc.speciesRef.description)   parts.push('Species: ' + truncate(npc.speciesRef.description, 240));
  if (npc.classRef && npc.classRef.description)       parts.push('Class: '   + truncate(npc.classRef.description, 240));
  if (npc.backgroundRef && npc.backgroundRef.description) parts.push('Background: ' + truncate(npc.backgroundRef.description, 240));
  return parts.join(' \u2014 ');
}

// ============ Zoom ============
els.zoomIn.addEventListener('click',  () => { state.tileSize = Math.min(64, state.tileSize + 4); renderMap(); });
els.zoomOut.addEventListener('click', () => { state.tileSize = Math.max(8,  state.tileSize - 4); renderMap(); });

// ============ Exports ============
els.exports.forEach(btn => btn.addEventListener('click', async () => {
  if (!state.map) return;
  const format = btn.dataset.format;
  try {
    let blob;
    let ext;

    if (format === 'json') {
      // JSON export is purely client-side — the browser already has the full
      // map object, so there's no reason to POST it back through Express's
      // body parser (which would fail on big maps as "Payload Too Large").
      const text = JSON.stringify(state.map, null, 2);
      blob = new Blob([text], { type: 'application/json' });
      ext = 'json';
    } else {
      // PNG / PDF still need server-side rendering via node-canvas + PDFKit.
      const res = await fetch(`/api/export/${format}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ map: state.map })
      });
      if (!res.ok) throw new Error(await res.text());
      blob = await res.blob();
      ext = (format === 'image' ? 'png' : format);
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = state.map.name.replace(/[^a-z0-9-_]+/gi, '_') + '.' + ext;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (e) {
    console.error(e);
    alert('Export failed: ' + e.message);
  }
}));

// ============ Utilities ============
function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
function truncate(s, n) {
  s = String(s || '');
  return s.length > n ? s.slice(0, n-1) + '\u2026' : s;
}
function capitalize(s) {
  s = String(s || '');
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}
function formatCR(cr) {
  if (cr == null) return '?';
  if (cr === 0)     return '0';
  if (cr === 0.125) return '1/8';
  if (cr === 0.25)  return '1/4';
  if (cr === 0.5)   return '1/2';
  return String(cr);
}

boot();
