'use strict';

// UMD module: works as <script> in the browser (exports window.MapDraw) and as
// require('./mapDraw') in Node (used by the PNG/PDF exporters via node-canvas).
// Both paths share the SAME rendering code, so PNG exports look identical to
// the web canvas.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MapDraw = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {


// ---- Deterministic per-tile hash ----
// Stable across renders — same seed + same coords always yields same jitter.
function tileHash(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + (salt|0) * 1274126177) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function adjustColor(hex, dL) {
  // dL in roughly -0.12 .. +0.12 — brightness offset
  if (!hex || hex[0] !== '#') return hex;
  const r = parseInt(hex.slice(1,3), 16);
  const g = parseInt(hex.slice(3,5), 16);
  const b = parseInt(hex.slice(5,7), 16);
  const f = 1 + dL;
  const cl = v => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${cl(r)},${cl(g)},${cl(b)})`;
}

function drawTile(ctx, tile, x, y, ts, m) {
  const base = (m.palette && m.palette[tile]) || '#4a4036';
  // Per-tile jitter: -0.08 .. +0.08 brightness, deterministic per (x,y).
  const j = (tileHash(x, y, m.seedHash ^ 0xa1b2) - 0.5) * 0.16;
  ctx.fillStyle = adjustColor(base, j);
  ctx.fillRect(x * ts, y * ts, ts, ts);
}

// ---- Per-tile decoration -------------------------------------------------
// Each function takes (ctx, px, py, ts, hash01) where px,py is top-left of tile
// and hash01 is a deterministic 0..1 value for variation. Density is gated by
// the hash so decorations only appear on some tiles (sparse, not on every one).

function decorateTile(ctx, tile, x, y, ts, m) {
  // Below ~12px per tile the procedural decorations are illegible and the
  // per-tile path cost dominates render time. On big maps (400x400+) skipping
  // decorations turns a 15-second render into ~200ms with no visual loss.
  if (ts < 12) return;
  const px = x * ts, py = y * ts;
  const h = tileHash(x, y, (m.seedHash ^ 0x7c1d) >>> 0);
  const dec = DECORATORS[tile];
  if (dec) dec(ctx, px, py, ts, h);
}

const DECORATORS = {
  grass:        decoGrass,
  clearing:     decoGrass,
  meadow:       decoGrass,
  plains:       decoGrass,
  tall_grass:   decoGrassDense,
  tree:         decoTree,
  dense_tree:   decoTreeDense,
  bush:         decoBush,
  flowers:      decoFlowers,
  path:         decoPath,
  rock_path:    decoPath,
  rock:         decoRock,
  cliff:        decoRock,
  rubble:       decoRubble,
  water:        decoRipple,
  shallow:      decoRipple,
  deep_water:   decoRippleDeep,
  stream:       decoStream,
  oasis:        decoRipple,
  sand:         decoStipple,
  dune:         decoStipple,
  sand_dark:    decoStipple,
  snow:         decoSparkle,
  ice:          decoSparkle,
  tundra:       decoSparkle,
  mud:          decoBlob,
  swamp:        decoBlob,
  reed:         decoReed,
  driftwood:    decoDriftwood,
  wall:         decoBrick,
  floor:        decoFloor,
  corridor:     decoFloor,
  door:         decoDoor,
  pillar:       decoPillar,
  altar:        decoAltar,
  pit:          decoPit,
  lava:         decoLava,
  magma:        decoLava,
  ash:          decoAsh,
  obsidian:     decoObsidian,
  moss:         decoMoss,
  fungus:       decoFungus,
  glow:         decoGlow,
  crystal:      decoCrystal,
  spore:        decoFungus,
  cave:         decoRock,
  palm:         decoPalm,
  cactus:       decoCactus,
  bones:        decoBones,
  frozen_water: decoSparkle,
  building:     decoBuilding,   // urban biome's vanilla buildings
  // 'structure' is rendered by the POI overlay; leave the underlying color alone
};

// All decorators use the same dark-line aesthetic with sparse density.
const INK = 'rgba(20,15,10,0.55)';
const HIGHLIGHT = 'rgba(255,236,196,0.18)';

function decoGrass(ctx, px, py, ts, h) {
  if (h > 0.35) return;
  ctx.strokeStyle = 'rgba(30,55,30,0.65)';
  ctx.lineWidth = Math.max(1, ts * 0.045);
  for (let i = 0; i < 3; i++) {
    const ox = px + ts * (0.2 + (h * 13 + i * 0.31) % 0.6);
    const oy = py + ts * (0.65 + ((h * 7 + i * 0.19) % 0.25));
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + (i - 1) * ts * 0.08, oy - ts * 0.18);
    ctx.stroke();
  }
}
function decoGrassDense(ctx, px, py, ts, h) {
  ctx.strokeStyle = 'rgba(40,70,35,0.6)';
  ctx.lineWidth = Math.max(1, ts * 0.05);
  for (let i = 0; i < 5; i++) {
    const t = (h * 17 + i * 0.13) % 1;
    const ox = px + ts * (0.1 + t * 0.8);
    const oy = py + ts * (0.55 + ((h * 11 + i * 0.27) % 0.4));
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + (i - 2) * ts * 0.06, oy - ts * 0.25);
    ctx.stroke();
  }
}
function decoTree(ctx, px, py, ts, h) {
  // triangle canopy + tiny trunk
  const cx = px + ts * (0.35 + (h % 0.3));
  const cy = py + ts * (0.5  + ((h * 3) % 0.2));
  const r  = ts * (0.32 + (h % 0.1));
  ctx.fillStyle = 'rgba(22,42,22,0.85)';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.78, cy + r * 0.6);
  ctx.lineTo(cx - r * 0.78, cy + r * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(60,42,22,0.9)';
  ctx.fillRect(cx - ts*0.04, cy + r*0.55, ts*0.08, ts*0.18);
}
function decoTreeDense(ctx, px, py, ts, h) {
  // two overlapping triangles for a thick canopy
  decoTree(ctx, px - ts*0.1, py - ts*0.05, ts*1.05, h);
  decoTree(ctx, px + ts*0.05, py + ts*0.05, ts*0.85, (h * 1.37) % 1);
}
function decoBush(ctx, px, py, ts, h) {
  const cx = px + ts/2, cy = py + ts * 0.6;
  ctx.fillStyle = 'rgba(35,60,30,0.75)';
  ctx.beginPath();
  ctx.arc(cx - ts*0.15, cy, ts*0.18, 0, Math.PI*2); ctx.fill();
  ctx.beginPath();
  ctx.arc(cx + ts*0.12, cy + ts*0.05, ts*0.16, 0, Math.PI*2); ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy - ts*0.05, ts*0.2, 0, Math.PI*2); ctx.fill();
}
function decoFlowers(ctx, px, py, ts, h) {
  const colors = ['#d4a838','#bf4a4a','#c7c0e3','#e08850'];
  for (let i = 0; i < 4; i++) {
    const t = (h * 11 + i * 0.21) % 1;
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.arc(px + ts*(0.2 + (t*0.6)), py + ts*(0.3 + ((h*5+i*0.3)%0.5)), ts*0.06, 0, Math.PI*2);
    ctx.fill();
  }
}
function decoPath(ctx, px, py, ts, h) {
  ctx.fillStyle = 'rgba(80,60,30,0.18)';
  for (let i = 0; i < 5; i++) {
    const t = (h * 13 + i * 0.19) % 1;
    ctx.fillRect(px + ts*t, py + ts*((h*7+i*0.13)%1), ts*0.06, ts*0.06);
  }
}
function decoRock(ctx, px, py, ts, h) {
  ctx.fillStyle = 'rgba(60,55,45,0.6)';
  ctx.beginPath();
  ctx.moveTo(px + ts*0.2, py + ts*0.75);
  ctx.lineTo(px + ts*0.35, py + ts*0.4);
  ctx.lineTo(px + ts*0.6,  py + ts*0.3);
  ctx.lineTo(px + ts*0.85, py + ts*0.55);
  ctx.lineTo(px + ts*0.75, py + ts*0.85);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = Math.max(1, ts*0.04);
  ctx.stroke();
}
function decoRubble(ctx, px, py, ts, h) {
  ctx.fillStyle = 'rgba(50,42,32,0.7)';
  for (let i = 0; i < 4; i++) {
    const t = (h*17 + i*0.23) % 1;
    const r = ts * (0.06 + (t*0.06));
    ctx.beginPath();
    ctx.arc(px + ts*(0.15 + (h*9+i*0.21)%0.7), py + ts*(0.2 + (h*5+i*0.31)%0.7), r, 0, Math.PI*2);
    ctx.fill();
  }
}
function decoRipple(ctx, px, py, ts, h) {
  ctx.strokeStyle = 'rgba(220,235,255,0.25)';
  ctx.lineWidth = Math.max(1, ts*0.04);
  const y = py + ts * (0.35 + (h*0.3));
  ctx.beginPath();
  ctx.moveTo(px + ts*0.15, y);
  ctx.quadraticCurveTo(px + ts*0.35, y - ts*0.07, px + ts*0.55, y);
  ctx.quadraticCurveTo(px + ts*0.75, y + ts*0.07, px + ts*0.9,  y);
  ctx.stroke();
}
function decoRippleDeep(ctx, px, py, ts, h) {
  if (h > 0.4) return;
  decoRipple(ctx, px, py, ts, h);
}
function decoStream(ctx, px, py, ts, h) {
  ctx.strokeStyle = 'rgba(220,235,255,0.35)';
  ctx.lineWidth = Math.max(1, ts*0.05);
  ctx.beginPath();
  ctx.moveTo(px, py + ts * (0.3 + (h*0.4)));
  ctx.quadraticCurveTo(px + ts*0.5, py + ts*0.5, px + ts, py + ts*(0.4 + ((h*1.7)%0.3)));
  ctx.stroke();
}
function decoStipple(ctx, px, py, ts, h) {
  ctx.fillStyle = 'rgba(120,90,40,0.25)';
  for (let i = 0; i < 8; i++) {
    const t = (h * 19 + i * 0.17) % 1;
    ctx.fillRect(px + ts*t, py + ts*((h*7+i*0.13)%1), 1.5, 1.5);
  }
}
function decoSparkle(ctx, px, py, ts, h) {
  if (h > 0.45) return;
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  for (let i = 0; i < 2; i++) {
    const cx = px + ts*(0.2 + (h*0.6));
    const cy = py + ts*(0.2 + ((h*3+i)%0.6));
    ctx.beginPath();
    ctx.moveTo(cx, cy - ts*0.08);
    ctx.lineTo(cx + ts*0.04, cy);
    ctx.lineTo(cx, cy + ts*0.08);
    ctx.lineTo(cx - ts*0.04, cy);
    ctx.closePath();
    ctx.fill();
  }
}
function decoBlob(ctx, px, py, ts, h) {
  ctx.fillStyle = 'rgba(40,30,20,0.45)';
  ctx.beginPath();
  ctx.ellipse(px + ts*(0.3 + h*0.4), py + ts*(0.4 + (h*1.7)%0.3), ts*0.18, ts*0.1, h*Math.PI, 0, Math.PI*2);
  ctx.fill();
}
function decoReed(ctx, px, py, ts, h) {
  ctx.strokeStyle = 'rgba(40,60,30,0.7)';
  ctx.lineWidth = Math.max(1, ts*0.05);
  for (let i = 0; i < 4; i++) {
    const ox = px + ts*(0.15 + i*0.22);
    ctx.beginPath();
    ctx.moveTo(ox, py + ts*0.85);
    ctx.lineTo(ox + (i-1)*ts*0.04, py + ts*0.25);
    ctx.stroke();
  }
}
function decoDriftwood(ctx, px, py, ts, h) {
  ctx.fillStyle = 'rgba(70,50,30,0.9)';
  ctx.save();
  ctx.translate(px + ts/2, py + ts/2);
  ctx.rotate((h - 0.5) * Math.PI);
  ctx.fillRect(-ts*0.35, -ts*0.06, ts*0.7, ts*0.12);
  ctx.restore();
}
function decoBrick(ctx, px, py, ts, h) {
  ctx.strokeStyle = 'rgba(255,236,196,0.07)';
  ctx.lineWidth = Math.max(1, ts*0.03);
  const offset = (Math.floor((py / ts) % 2)) ? ts * 0.5 : 0;
  ctx.beginPath();
  ctx.moveTo(px + offset, py + ts*0.5);
  ctx.lineTo(px + offset + ts, py + ts*0.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(px + offset, py);
  ctx.lineTo(px + offset, py + ts*0.5);
  ctx.moveTo(px + offset + ts*0.5, py + ts*0.5);
  ctx.lineTo(px + offset + ts*0.5, py + ts);
  ctx.stroke();
}
function decoFloor(ctx, px, py, ts, h) {
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 1;
  // Subtle diamond / tile seam
  ctx.beginPath();
  ctx.moveTo(px + ts*0.5, py + ts*0.5);
  ctx.lineTo(px + ts*0.5, py + ts*0.5); // dot
  ctx.stroke();
  if (h < 0.15) {
    ctx.fillStyle = 'rgba(0,0,0,0.1)';
    ctx.beginPath();
    ctx.arc(px + ts*0.5, py + ts*0.5, ts*0.04, 0, Math.PI*2);
    ctx.fill();
  }
}
function decoDoor(ctx, px, py, ts, h) {
  ctx.fillStyle = 'rgba(120,80,40,0.9)';
  ctx.fillRect(px + ts*0.2, py + ts*0.2, ts*0.6, ts*0.6);
  ctx.strokeStyle = 'rgba(20,15,10,0.9)';
  ctx.lineWidth = Math.max(1, ts*0.05);
  ctx.strokeRect(px + ts*0.2, py + ts*0.2, ts*0.6, ts*0.6);
  ctx.beginPath();
  ctx.arc(px + ts*0.7, py + ts*0.5, ts*0.05, 0, Math.PI*2);
  ctx.fillStyle = '#d4a838';
  ctx.fill();
}
function decoPillar(ctx, px, py, ts, h) {
  ctx.fillStyle = 'rgba(220,205,170,0.85)';
  ctx.beginPath();
  ctx.arc(px + ts*0.5, py + ts*0.5, ts*0.25, 0, Math.PI*2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,15,10,0.7)';
  ctx.lineWidth = Math.max(1, ts*0.04);
  ctx.stroke();
}
function decoAltar(ctx, px, py, ts, h) {
  ctx.fillStyle = 'rgba(180,140,80,0.9)';
  ctx.fillRect(px + ts*0.2, py + ts*0.35, ts*0.6, ts*0.3);
  ctx.fillStyle = '#d4a838';
  ctx.beginPath();
  ctx.arc(px + ts*0.5, py + ts*0.3, ts*0.08, 0, Math.PI*2);
  ctx.fill();
}
function decoPit(ctx, px, py, ts, h) {
  const grad = ctx.createRadialGradient(px+ts/2, py+ts/2, 0, px+ts/2, py+ts/2, ts*0.45);
  grad.addColorStop(0, 'rgba(0,0,0,0.9)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(px, py, ts, ts);
}
function decoLava(ctx, px, py, ts, h) {
  ctx.fillStyle = 'rgba(255,160,30,0.45)';
  ctx.beginPath();
  ctx.arc(px + ts*(0.3 + h*0.4), py + ts*(0.3 + (h*1.7)%0.4), ts*0.1, 0, Math.PI*2);
  ctx.fill();
}
function decoAsh(ctx, px, py, ts, h) {
  ctx.fillStyle = 'rgba(180,170,160,0.18)';
  for (let i = 0; i < 5; i++) {
    const t = (h*23 + i*0.17) % 1;
    ctx.fillRect(px + ts*t, py + ts*((h*11+i*0.19)%1), 1, 1);
  }
}
function decoObsidian(ctx, px, py, ts, h) {
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.beginPath();
  ctx.moveTo(px + ts*0.3, py + ts*0.3);
  ctx.lineTo(px + ts*0.7, py + ts*0.5);
  ctx.lineTo(px + ts*0.4, py + ts*0.8);
  ctx.closePath();
  ctx.fill();
}
function decoMoss(ctx, px, py, ts, h) {
  ctx.fillStyle = 'rgba(60,90,40,0.5)';
  for (let i = 0; i < 6; i++) {
    const t = (h * 19 + i * 0.17) % 1;
    ctx.beginPath();
    ctx.arc(px + ts*(0.1 + t*0.8), py + ts*((h*7+i*0.13)%0.9 + 0.05), ts*0.04, 0, Math.PI*2);
    ctx.fill();
  }
}
function decoFungus(ctx, px, py, ts, h) {
  // mushroom: stem + cap
  ctx.fillStyle = 'rgba(220,200,160,0.9)';
  ctx.fillRect(px + ts*0.45, py + ts*0.5, ts*0.1, ts*0.25);
  ctx.fillStyle = 'rgba(160,90,90,0.9)';
  ctx.beginPath();
  ctx.arc(px + ts*0.5, py + ts*0.5, ts*0.2, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(240,220,180,0.7)';
  ctx.beginPath();
  ctx.arc(px + ts*0.44, py + ts*0.45, ts*0.04, 0, Math.PI*2);
  ctx.fill();
}
function decoGlow(ctx, px, py, ts, h) {
  const grad = ctx.createRadialGradient(px+ts/2, py+ts/2, 0, px+ts/2, py+ts/2, ts*0.5);
  grad.addColorStop(0, 'rgba(180,255,220,0.55)');
  grad.addColorStop(1, 'rgba(180,255,220,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(px, py, ts, ts);
}
function decoCrystal(ctx, px, py, ts, h) {
  ctx.fillStyle = 'rgba(160,200,255,0.7)';
  ctx.beginPath();
  ctx.moveTo(px + ts*0.5, py + ts*0.2);
  ctx.lineTo(px + ts*0.7, py + ts*0.5);
  ctx.lineTo(px + ts*0.5, py + ts*0.8);
  ctx.lineTo(px + ts*0.3, py + ts*0.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(220,240,255,0.9)';
  ctx.lineWidth = Math.max(1, ts*0.04);
  ctx.stroke();
}
function decoPalm(ctx, px, py, ts, h) {
  ctx.strokeStyle = 'rgba(80,55,30,0.95)';
  ctx.lineWidth = Math.max(1, ts*0.06);
  ctx.beginPath();
  ctx.moveTo(px + ts*0.5, py + ts*0.85);
  ctx.lineTo(px + ts*0.5, py + ts*0.35);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(60,100,40,0.95)';
  ctx.lineWidth = Math.max(1, ts*0.05);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI/2 + (i - 2) * 0.5;
    ctx.beginPath();
    ctx.moveTo(px + ts*0.5, py + ts*0.35);
    ctx.lineTo(px + ts*0.5 + Math.cos(a)*ts*0.35, py + ts*0.35 + Math.sin(a)*ts*0.35);
    ctx.stroke();
  }
}
function decoCactus(ctx, px, py, ts, h) {
  ctx.fillStyle = 'rgba(60,110,55,0.95)';
  ctx.fillRect(px + ts*0.45, py + ts*0.3, ts*0.1, ts*0.5);
  ctx.fillRect(px + ts*0.3,  py + ts*0.5, ts*0.1, ts*0.2);
  ctx.fillRect(px + ts*0.6,  py + ts*0.45, ts*0.1, ts*0.25);
}
function decoBones(ctx, px, py, ts, h) {
  ctx.strokeStyle = 'rgba(230,225,205,0.95)';
  ctx.lineWidth = Math.max(1, ts*0.06);
  ctx.beginPath();
  ctx.moveTo(px + ts*0.25, py + ts*0.4);
  ctx.lineTo(px + ts*0.75, py + ts*0.6);
  ctx.stroke();
  ctx.fillStyle = 'rgba(230,225,205,0.95)';
  ctx.beginPath(); ctx.arc(px + ts*0.25, py + ts*0.4, ts*0.06, 0, Math.PI*2); ctx.fill();
  ctx.beginPath(); ctx.arc(px + ts*0.75, py + ts*0.6, ts*0.06, 0, Math.PI*2); ctx.fill();
}
function decoBuilding(ctx, px, py, ts, h) {
  // urban vanilla building: roof line
  ctx.fillStyle = 'rgba(60,50,40,0.9)';
  ctx.fillRect(px + ts*0.15, py + ts*0.5, ts*0.7, ts*0.4);
  ctx.fillStyle = 'rgba(90,60,40,0.95)';
  ctx.beginPath();
  ctx.moveTo(px + ts*0.1,  py + ts*0.5);
  ctx.lineTo(px + ts*0.5,  py + ts*0.18);
  ctx.lineTo(px + ts*0.9,  py + ts*0.5);
  ctx.closePath();
  ctx.fill();
}

// ============ POIs ============
function drawPoi(ctx, p, ts) {
  const px = p.x * ts;
  const py = p.y * ts;
  const W  = p.w * ts;
  const H  = p.h * ts;

  // shaded base for the footprint
  ctx.fillStyle = 'rgba(22,18,14,0.7)';
  ctx.fillRect(px, py, W, H);

  // structure-specific icon
  const fn = POI_DRAWERS[p.render] || POI_DRAWERS.ruin;
  fn(ctx, px, py, W, H);

  // label ribbon — small, glows lightly so it reads on dark and light tiles
  drawPoiLabel(ctx, p.label, px + W/2, py - 4, ts);
}

function drawPoiLabel(ctx, text, cx, cy, ts) {
  if (ts < 14) return; // skip labels at very small zoom
  const fontPx = Math.max(9, Math.floor(ts * 0.42));
  ctx.font = `${fontPx}px Cinzel, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  const w = ctx.measureText(text).width;
  ctx.fillStyle = 'rgba(14,11,8,0.88)';
  ctx.fillRect(cx - w/2 - 6, cy - fontPx - 2, w + 12, fontPx + 6);
  ctx.fillStyle = '#e6c876';
  ctx.fillText(text, cx, cy);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
}

const POI_DRAWERS = {
  village(ctx, px, py, W, H) {
    // 3-4 small houses clustered
    drawHouse(ctx, px + W*0.10, py + H*0.50, W*0.30, H*0.40);
    drawHouse(ctx, px + W*0.45, py + H*0.20, W*0.32, H*0.40);
    drawHouse(ctx, px + W*0.55, py + H*0.55, W*0.35, H*0.40);
    drawHouse(ctx, px + W*0.20, py + H*0.12, W*0.25, H*0.30);
  },
  tavern(ctx, px, py, W, H) {
    drawHouse(ctx, px + W*0.10, py + H*0.20, W*0.80, H*0.75);
    // chimney smoke
    ctx.fillStyle = 'rgba(50,45,38,0.9)';
    ctx.fillRect(px + W*0.72, py + H*0.05, W*0.10, H*0.25);
    ctx.fillStyle = 'rgba(200,180,150,0.5)';
    ctx.beginPath();
    ctx.arc(px + W*0.78, py - H*0.05, W*0.10, 0, Math.PI*2);
    ctx.fill();
    // sign
    ctx.fillStyle = '#d4a838';
    ctx.fillRect(px + W*0.05, py + H*0.55, W*0.12, H*0.10);
  },
  cave(ctx, px, py, W, H) {
    // dark archway
    ctx.fillStyle = 'rgba(60,55,48,0.95)';
    ctx.beginPath();
    ctx.moveTo(px + W*0.1,  py + H*0.95);
    ctx.lineTo(px + W*0.1,  py + H*0.55);
    ctx.quadraticCurveTo(px + W*0.5, py + H*0.05, px + W*0.9, py + H*0.55);
    ctx.lineTo(px + W*0.9,  py + H*0.95);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.95)';
    ctx.beginPath();
    ctx.moveTo(px + W*0.25, py + H*0.95);
    ctx.lineTo(px + W*0.25, py + H*0.62);
    ctx.quadraticCurveTo(px + W*0.5, py + H*0.25, px + W*0.75, py + H*0.62);
    ctx.lineTo(px + W*0.75, py + H*0.95);
    ctx.closePath();
    ctx.fill();
  },
  tower(ctx, px, py, W, H) {
    ctx.fillStyle = 'rgba(80,75,68,0.95)';
    ctx.fillRect(px + W*0.30, py + H*0.20, W*0.40, H*0.75);
    // crenellations
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(px + W*0.30 + i*W*0.10, py + H*0.10, W*0.06, H*0.12);
    }
    // window
    ctx.fillStyle = '#d4a838';
    ctx.fillRect(px + W*0.45, py + H*0.45, W*0.10, H*0.15);
  },
  shrine(ctx, px, py, W, H) {
    // platform
    ctx.fillStyle = 'rgba(140,120,90,0.95)';
    ctx.fillRect(px + W*0.15, py + H*0.70, W*0.70, H*0.18);
    // 2 pillars
    ctx.fillStyle = 'rgba(190,170,130,0.95)';
    ctx.fillRect(px + W*0.25, py + H*0.30, W*0.10, H*0.45);
    ctx.fillRect(px + W*0.65, py + H*0.30, W*0.10, H*0.45);
    // lintel
    ctx.fillRect(px + W*0.20, py + H*0.20, W*0.60, H*0.12);
  },
  ruin(ctx, px, py, W, H) {
    // broken walls
    ctx.fillStyle = 'rgba(95,82,65,0.95)';
    ctx.fillRect(px + W*0.10, py + H*0.55, W*0.30, H*0.40);
    ctx.fillRect(px + W*0.10, py + H*0.45, W*0.10, H*0.50);
    ctx.fillRect(px + W*0.55, py + H*0.65, W*0.20, H*0.30);
    ctx.fillRect(px + W*0.55, py + H*0.45, W*0.07, H*0.50);
    ctx.fillRect(px + W*0.78, py + H*0.75, W*0.15, H*0.20);
  },
  camp(ctx, px, py, W, H) {
    // tent triangle
    ctx.fillStyle = 'rgba(140,90,55,0.95)';
    ctx.beginPath();
    ctx.moveTo(px + W*0.20, py + H*0.85);
    ctx.lineTo(px + W*0.50, py + H*0.30);
    ctx.lineTo(px + W*0.80, py + H*0.85);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,30,20,0.9)';
    ctx.lineWidth = Math.max(1, W*0.02);
    ctx.beginPath();
    ctx.moveTo(px + W*0.50, py + H*0.30);
    ctx.lineTo(px + W*0.50, py + H*0.85);
    ctx.stroke();
    // small fire next to it
    ctx.fillStyle = '#e08838';
    ctx.beginPath();
    ctx.arc(px + W*0.85, py + H*0.85, W*0.05, 0, Math.PI*2);
    ctx.fill();
  },
  farm(ctx, px, py, W, H) {
    // field rectangle with cross + small house corner
    ctx.fillStyle = 'rgba(140,110,55,0.6)';
    ctx.fillRect(px + W*0.10, py + H*0.30, W*0.80, H*0.60);
    ctx.strokeStyle = 'rgba(60,40,20,0.9)';
    ctx.lineWidth = Math.max(1, W*0.015);
    ctx.beginPath();
    ctx.moveTo(px + W*0.10, py + H*0.60); ctx.lineTo(px + W*0.90, py + H*0.60);
    ctx.moveTo(px + W*0.50, py + H*0.30); ctx.lineTo(px + W*0.50, py + H*0.90);
    ctx.stroke();
    drawHouse(ctx, px + W*0.10, py + H*0.08, W*0.30, H*0.25);
  },
  dock(ctx, px, py, W, H) {
    ctx.fillStyle = 'rgba(110,80,45,0.95)';
    ctx.fillRect(px + W*0.10, py + H*0.40, W*0.80, H*0.20);
    // planks
    ctx.strokeStyle = 'rgba(40,25,15,0.9)';
    ctx.lineWidth = Math.max(1, W*0.02);
    for (let i = 1; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(px + W*0.10 + i*W*0.16, py + H*0.40);
      ctx.lineTo(px + W*0.10 + i*W*0.16, py + H*0.60);
      ctx.stroke();
    }
    // posts
    ctx.fillStyle = 'rgba(60,40,25,0.9)';
    ctx.fillRect(px + W*0.20, py + H*0.55, W*0.04, H*0.20);
    ctx.fillRect(px + W*0.80, py + H*0.55, W*0.04, H*0.20);
  },
  lighthouse(ctx, px, py, W, H) {
    ctx.fillStyle = 'rgba(220,210,190,0.95)';
    ctx.fillRect(px + W*0.35, py + H*0.30, W*0.30, H*0.65);
    ctx.fillStyle = 'rgba(120,40,40,0.95)';
    ctx.fillRect(px + W*0.30, py + H*0.20, W*0.40, H*0.10);
    // light
    const grad = ctx.createRadialGradient(px + W/2, py + H*0.18, 0, px + W/2, py + H*0.18, W*0.6);
    grad.addColorStop(0, 'rgba(255,220,140,0.85)');
    grad.addColorStop(1, 'rgba(255,220,140,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(px - W*0.2, py - H*0.2, W*1.4, H*0.6);
  },
  wreck(ctx, px, py, W, H) {
    // angled broken hull
    ctx.fillStyle = 'rgba(60,40,25,0.95)';
    ctx.save();
    ctx.translate(px + W/2, py + H/2);
    ctx.rotate(-0.2);
    ctx.beginPath();
    ctx.moveTo(-W*0.4, 0);
    ctx.quadraticCurveTo(-W*0.2, H*0.35, W*0.2, H*0.3);
    ctx.lineTo(W*0.4, 0);
    ctx.lineTo(W*0.3, -H*0.05);
    ctx.lineTo(-W*0.3, -H*0.05);
    ctx.closePath();
    ctx.fill();
    // broken mast
    ctx.strokeStyle = 'rgba(60,40,25,0.95)';
    ctx.lineWidth = Math.max(1, W*0.04);
    ctx.beginPath();
    ctx.moveTo(0, -H*0.05);
    ctx.lineTo(W*0.15, -H*0.45);
    ctx.stroke();
    ctx.restore();
  },
  monolith(ctx, px, py, W, H) {
    ctx.fillStyle = 'rgba(80,75,70,0.95)';
    ctx.beginPath();
    ctx.moveTo(px + W*0.35, py + H*0.95);
    ctx.lineTo(px + W*0.30, py + H*0.20);
    ctx.lineTo(px + W*0.55, py + H*0.05);
    ctx.lineTo(px + W*0.70, py + H*0.20);
    ctx.lineTo(px + W*0.65, py + H*0.95);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = Math.max(1, W*0.025);
    ctx.stroke();
  },
  oasis(ctx, px, py, W, H) {
    ctx.fillStyle = 'rgba(60,140,160,0.85)';
    ctx.beginPath();
    ctx.ellipse(px + W/2, py + H*0.65, W*0.40, H*0.25, 0, 0, Math.PI*2);
    ctx.fill();
    // palms
    for (let i = 0; i < 3; i++) {
      const ox = px + W*(0.2 + i*0.3);
      const oy = py + H*0.45;
      ctx.strokeStyle = 'rgba(60,40,20,0.95)';
      ctx.lineWidth = Math.max(1, W*0.03);
      ctx.beginPath(); ctx.moveTo(ox, oy + H*0.15); ctx.lineTo(ox, oy); ctx.stroke();
      ctx.strokeStyle = 'rgba(70,130,55,0.95)';
      for (let j = 0; j < 4; j++) {
        const a = -Math.PI/2 + (j - 1.5) * 0.6;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(ox + Math.cos(a)*W*0.10, oy + Math.sin(a)*H*0.10);
        ctx.stroke();
      }
    }
  },
  forge(ctx, px, py, W, H) {
    drawHouse(ctx, px + W*0.10, py + H*0.30, W*0.80, H*0.65);
    // smokestack with smoke
    ctx.fillStyle = 'rgba(50,45,38,0.95)';
    ctx.fillRect(px + W*0.65, py + H*0.05, W*0.12, H*0.30);
    const grad = ctx.createRadialGradient(px + W*0.7, py + H*0.0, 0, px + W*0.7, py + H*0.0, W*0.4);
    grad.addColorStop(0, 'rgba(200,80,30,0.7)');
    grad.addColorStop(1, 'rgba(200,80,30,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(px + W*0.3, py - H*0.3, W*0.8, H*0.6);
  },
  mine(ctx, px, py, W, H) {
    // cave mouth + cart tracks
    POI_DRAWERS.cave(ctx, px, py, W*0.7, H);
    ctx.strokeStyle = 'rgba(60,40,25,0.9)';
    ctx.lineWidth = Math.max(1, W*0.015);
    ctx.beginPath();
    ctx.moveTo(px + W*0.7, py + H*0.80);
    ctx.lineTo(px + W*0.95, py + H*0.80);
    ctx.moveTo(px + W*0.7, py + H*0.88);
    ctx.lineTo(px + W*0.95, py + H*0.88);
    ctx.stroke();
  },
  market(ctx, px, py, W, H) {
    // 4 stalls (small awnings)
    for (let i = 0; i < 4; i++) {
      const ox = px + W*(0.1 + (i%2)*0.45);
      const oy = py + H*(0.15 + Math.floor(i/2)*0.42);
      ctx.fillStyle = ['#bd5a3a','#3a7ac8','#5a8a4a','#c89a3a'][i];
      ctx.beginPath();
      ctx.moveTo(ox, oy + H*0.15);
      ctx.lineTo(ox + W*0.18, oy);
      ctx.lineTo(ox + W*0.36, oy + H*0.15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(60,45,30,0.8)';
      ctx.fillRect(ox + W*0.04, oy + H*0.15, W*0.28, H*0.18);
    }
  },
  temple(ctx, px, py, W, H) {
    // pediment + columns
    ctx.fillStyle = 'rgba(190,170,130,0.95)';
    ctx.beginPath();
    ctx.moveTo(px + W*0.10, py + H*0.40);
    ctx.lineTo(px + W*0.50, py + H*0.12);
    ctx.lineTo(px + W*0.90, py + H*0.40);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(150,130,95,0.95)';
    ctx.fillRect(px + W*0.10, py + H*0.40, W*0.80, H*0.50);
    // columns
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = 'rgba(220,205,170,0.95)';
      ctx.fillRect(px + W*(0.15 + i*0.20), py + H*0.45, W*0.08, H*0.45);
    }
  },
  witch_hut(ctx, px, py, W, H) {
    // crooked house
    ctx.save();
    ctx.translate(px + W/2, py + H*0.6);
    ctx.rotate(-0.08);
    ctx.fillStyle = 'rgba(60,45,30,0.95)';
    ctx.fillRect(-W*0.30, -H*0.20, W*0.6, H*0.5);
    ctx.fillStyle = 'rgba(40,30,20,0.95)';
    ctx.beginPath();
    ctx.moveTo(-W*0.35, -H*0.20);
    ctx.lineTo(0,        -H*0.55);
    ctx.lineTo(W*0.35,  -H*0.20);
    ctx.closePath();
    ctx.fill();
    // glowing window
    ctx.fillStyle = '#a8d038';
    ctx.fillRect(-W*0.08, -H*0.05, W*0.16, H*0.15);
    ctx.restore();
  }
};

function drawHouse(ctx, x, y, w, h) {
  // simple house: walls + triangular roof
  ctx.fillStyle = 'rgba(80,60,42,0.95)';
  ctx.fillRect(x, y + h*0.40, w, h*0.60);
  ctx.fillStyle = 'rgba(120,75,45,0.95)';
  ctx.beginPath();
  ctx.moveTo(x,          y + h*0.45);
  ctx.lineTo(x + w*0.5,  y + h*0.05);
  ctx.lineTo(x + w,      y + h*0.45);
  ctx.closePath();
  ctx.fill();
  // window
  ctx.fillStyle = '#d4a838';
  ctx.fillRect(x + w*0.40, y + h*0.55, w*0.20, h*0.20);
}

// ============ Entities ============
function numberEntities(m) {
  const c = { monster: 0, item: 0, npc: 0 };
  const all = [
    ...m.entities.monsters,
    ...m.entities.items,
    ...m.entities.npcs
  ];
  return all.map(e => {
    c[e.kind] = (c[e.kind] || 0) + 1;
    return { ...e, _n: c[e.kind] };
  });
}

function entityStyle(e) {
  if (e.kind === 'monster') return { shape: 'fang',  bg: '#b03a3a', fg: '#fff' };
  if (e.kind === 'item')    return { shape: 'chest', bg: '#c89a3a', fg: '#1a1714' };
  if (e.kind === 'npc')     return { shape: 'head',  bg: '#3a7ac8', fg: '#fff' };
  return { shape: 'dot', bg: '#888', fg: '#fff' };
}

function drawEntity(ctx, e, ts) {
  const cx = e.x * ts + ts / 2;
  const cy = e.y * ts + ts / 2;
  const r  = ts * 0.40;
  const st = entityStyle(e);

  // soft drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(cx + 1, cy + r*0.55, r*0.9, r*0.35, 0, 0, Math.PI*2);
  ctx.fill();

  // disc backing
  ctx.fillStyle = st.bg;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1a1714';
  ctx.lineWidth = Math.max(1.5, ts*0.07);
  ctx.stroke();

  // shape glyph
  ctx.fillStyle = st.fg;
  if (st.shape === 'fang') {
    // jagged fang
    ctx.beginPath();
    ctx.moveTo(cx - r*0.45, cy - r*0.2);
    ctx.lineTo(cx - r*0.15, cy + r*0.45);
    ctx.lineTo(cx,          cy + r*0.1);
    ctx.lineTo(cx + r*0.15, cy + r*0.45);
    ctx.lineTo(cx + r*0.45, cy - r*0.2);
    ctx.closePath();
    ctx.fill();
  } else if (st.shape === 'chest') {
    // treasure chest
    ctx.fillRect(cx - r*0.45, cy - r*0.15, r*0.9, r*0.5);
    ctx.beginPath();
    ctx.arc(cx, cy - r*0.15, r*0.45, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = 'rgba(20,15,10,0.9)';
    ctx.fillRect(cx - r*0.08, cy - r*0.05, r*0.16, r*0.2);
  } else if (st.shape === 'head') {
    // head + shoulders silhouette
    ctx.beginPath();
    ctx.arc(cx, cy - r*0.2, r*0.32, 0, Math.PI*2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx - r*0.5, cy + r*0.5);
    ctx.quadraticCurveTo(cx, cy + r*0.05, cx + r*0.5, cy + r*0.5);
    ctx.lineTo(cx + r*0.5, cy + r*0.55);
    ctx.lineTo(cx - r*0.5, cy + r*0.55);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, r*0.3, 0, Math.PI*2);
    ctx.fill();
  }

  // tiny number badge bottom-right
  if (ts >= 16) {
    const bx = cx + r*0.65;
    const by = cy + r*0.55;
    ctx.fillStyle = '#1a1714';
    ctx.beginPath();
    ctx.arc(bx, by, r*0.35, 0, Math.PI*2);
    ctx.fill();
    ctx.fillStyle = '#e6c876';
    ctx.font = `bold ${Math.floor(ts*0.30)}px JetBrains Mono, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(e._n), bx, by);
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
  }
}

// ============ High-level orchestration ============

function drawBackground(ctx, w, h) {
  ctx.fillStyle = '#1a1612';
  ctx.fillRect(0, 0, w, h);
}

function drawTiles(ctx, m, ts) {
  for (let y = 0; y < m.height; y++) {
    for (let x = 0; x < m.width; x++) {
      const tile = m.grid[y][x];
      drawTile(ctx, tile, x, y, ts, m);
      decorateTile(ctx, tile, x, y, ts, m);
    }
  }
}

function drawPois(ctx, m, ts) {
  if (!m.entities.pois) return;
  for (const p of m.entities.pois) drawPoi(ctx, p, ts);
}

function drawEntities(ctx, m, ts, numbered) {
  for (const e of (numbered || numberEntities(m))) drawEntity(ctx, e, ts);
}

function drawVignette(ctx, w, h) {
  const grad = ctx.createRadialGradient(w/2, h/2, Math.min(w, h)*0.35,
                                        w/2, h/2, Math.max(w, h)*0.7);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(20,15,8,0.35)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

// One-call full map render. Browser passes the visible canvas's 2D context;
// PNG export passes a fresh node-canvas context of the same dimensions.
function renderFullMap(ctx, m, ts) {
  const w = m.width * ts;
  const h = m.height * ts;
  drawBackground(ctx, w, h);
  drawTiles(ctx, m, ts);
  drawPois(ctx, m, ts);
  const numbered = numberEntities(m);
  drawEntities(ctx, m, ts, numbered);
  drawVignette(ctx, w, h);
  return numbered;
}

  return {
    // primitives
    tileHash, adjustColor, drawTile, decorateTile, drawPoi, drawPoiLabel,
    drawEntity, drawHouse, numberEntities, entityStyle,
    POI_DRAWERS, DECORATORS,
    // orchestrators
    drawBackground, drawTiles, drawPois, drawEntities, drawVignette,
    renderFullMap
  };
}));
