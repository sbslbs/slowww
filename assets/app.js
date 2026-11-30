{
/* ---------- basics ---------- */
let S = null, busy = {}, subs = null, promptText = '', onConfirm = null, logOpen = '';
let fSrc = '', fTheme = '', fGenre = '', searchOpen = false, searchQ = '', found = null; // Discover filters and search
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today = () => new Date().toLocaleDateString('sv-SE');
const day = d => (S.days && S.days[d]) || {w: 0, l: 0};
const mins = s => Math.round(s / 60);
const clock = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const ago = iso => { const d = (Date.now() - new Date(iso)) / 864e5, m = Math.floor(d / 30.44);
  if (d < 1) return 'today'; if (d < 2) return 'yesterday'; if (d < 60) return Math.floor(d) + ' days ago'; if (m < 12) return m + ' months ago';
  return plural(Math.floor(m / 12), 'year') + (m % 12 ? ' ' + plural(m % 12, 'month') : '') + ' ago'; };
const sinceS = at => { const h = (Date.now() / 1000 - at) / 3600; return !at ? 'never' : h < 1 ? 'just now' : h < 36 ? Math.round(h) + ' h ago' : Math.round(h / 24) + ' days ago'; };
const thumb = v => `https://i.ytimg.com/vi/${encodeURIComponent(v)}/mqdefault.jpg`;
const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), 3200); };
const has = k => S.has && S.has[k];
const isWatched = v => !!(S.watched && S.watched[v]);
const isDismissed = v => !!(S.dismissed && S.dismissed[v]);
const voteOf = v => (S.votes && S.votes[v] && S.votes[v].v) || 0;
const following = cid => S.channels.some(c => c.id === cid);
const lookup = v => (found || []).find(x => x.vid === v) || S.discover.items.find(x => x.vid === v) || S.feed.items.find(x => x.vid === v) || S.watchlist.find(x => x.vid === v) || (S.started && S.started[v]) || S.history.find(x => x.vid === v);
const startedList = () => Object.values(S.started || {}).filter(v => !isWatched(v.vid)).sort((a, b) => b.at - a.at);
const durOf = v => v.dur || (S.started && S.started[v.vid] && S.started[v.vid].dur) || 0;
const pct = v => { const d = durOf(v), p = S.pos[v.vid] || 0; return d && p ? Math.min(100, p / d * 100) : 0; };

async function api(a, data = {}) {
  const r = await fetch('api.php', {method: 'POST', headers: {'Content-Type': 'application/json', 'X-DL': '1'}, body: JSON.stringify({a, ...data}), credentials: 'same-origin'});
  if (r.status === 401) { location.reload(); throw new Error('Logged out'); }
  const j = await r.json().catch(() => ({error: 'Server error (' + r.status + ')'}));
  if (!r.ok || j.error) throw new Error(j.error || 'Error ' + r.status);
  return j;
}
async function act(a, data, {quiet = false, key = a, noRender = false} = {}) {
  busy[key] = true; if (!quiet && !noRender) render();
  try { const j = await api(a, data); if (j.state) S = j.state; if (j.msg && !quiet) toast(j.msg); return j; }
  catch (e) { toast(e.message); }
  finally { busy[key] = false; if (!noRender) render(); else meter(); }
}

/* ---------- icons ---------- */
const ico = d => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4.5V9h-4.5"/>',
  bookmark: '<path d="M7 3.5h10a1 1 0 0 1 1 1v16l-6-4-6 4v-16a1 1 0 0 1 1-1z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  tune: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
};
const thumbSvg = up => `<svg viewBox="0 0 24 24" aria-hidden="true"${up ? '' : ' style="transform:rotate(180deg)"'}><path d="M7 10v11H3V10h4zm0 0 4-8c1.7 0 3 1.3 3 3v4h5.5c1.2 0 2.1 1.1 1.9 2.3l-1.4 8A2 2 0 0 1 18 21H7"/></svg>`;
const voteBtns = v => { const cur = voteOf(v.vid); return `<button class="vote" data-vote="1" data-vid="${esc(v.vid)}" aria-pressed="${cur > 0}" aria-label="Worth it" title="Worth it">${thumbSvg(true)}</button><button class="vote down" data-vote="-1" data-vid="${esc(v.vid)}" aria-pressed="${cur < 0}" aria-label="Not worth it" title="Not worth it">${thumbSvg(false)}</button>`; };

/* ---------- cards ---------- */
// Videos that were just rated stay visible for a few seconds with an Undo button.
const leaving = {};
const LEAVE_MS = 5000;
const inList = v => S.watchlist.some(x => x.vid === v);
const visible = v => leaving[v.vid] || (!isWatched(v.vid) && !isDismissed(v.vid) && voteOf(v.vid) >= 0);
const card = (v, extra = '', why = '', label = 'Watch') => {
  if (leaving[v.vid]) return `<article class="card gone" data-vid="${esc(v.vid)}"><div class="gonebar"><span>${esc(leaving[v.vid].label)}</span><span class="gtitle">${esc(v.title)}</span><button data-undo="${esc(v.vid)}">Undo</button><i class="countdown" style="animation-duration:${LEAVE_MS}ms"></i></div></article>`;
  const d = durOf(v), p = S.pos[v.vid] || 0, pc = pct(v);
  return `<article class="card" data-vid="${esc(v.vid)}">
  <button class="thumb" data-play="${esc(v.vid)}" aria-label="${label} ${esc(v.title)}"><img src="${thumb(v.vid)}" alt="" loading="lazy">${d ? `<span class="dur">${clock(d)}</span>` : ''}${pc ? `<i class="prog" style="width:${pc.toFixed(1)}%"></i>` : ''}</button>
  <div><h3>${esc(v.title)}</h3><p>${esc(v.channel || '')}${v.published ? ' · ' + ago(v.published) : ''}${p && d ? ' · ' + Math.max(1, mins(d - p)) + ' min left' : p ? ' · resume at ' + clock(p) : ''}</p>
  ${why}<div class="acts"><button class="primary" data-play="${esc(v.vid)}">${label}</button>${extra}</div></div></article>`;
};
const laterBtn = (v, src = '') => inList(v.vid) ? `<button class="act saved" data-gotolist aria-label="Saved in My list">${ico(I.check)}<span>Saved</span></button>` : `<button class="act" data-later="${esc(v.vid)}" data-src="${src}">${ico(I.bookmark)}<span>Later</span></button>`;
const rateBtns = (v, src) => `<button class="act" data-seen="${esc(v.vid)}" data-src="${src}" title="I've seen this">${ico(I.eye)}<span>Seen</span></button><button class="act icononly" data-hide="${esc(v.vid)}" data-src="${src}" aria-label="Not interested" title="Not interested">${ico(I.x)}<span>Hide</span></button>`;

/* Discover: channel videos and picks in one list, ordered by when they arrived.
 * Channel videos arrive when they're published; picks arrive with their round and are spread over
 * the following week (strongest first), so they mix in with new uploads instead of piling up on top. */
function discoverItems() {
  const T = S.taste, byCid = {}, gThemes = Object.fromEntries(T.genres.map(g => [g.id, g.themes]));
  T.genres.forEach(g => (g.cids || []).forEach(c => (byCid[c] = byCid[c] || []).push(g.id)));
  const shown = v => visible(v) && (!inList(v.vid) || leaving[v.vid]);
  const tag = (v, src, key, gs) => ({...v, _src: src, _key: key, _g: gs, _t: [...new Set(gs.flatMap(g => gThemes[g] || []))]});
  const ch = S.feed.items.filter(shown).slice(0, S.settings.feedSize).map(v => tag(v, 'ch', Date.parse(v.published) / 1000 || 0, byCid[v.channelId] || []));
  const P = S.discover.items, gap = Math.min(86400, 7 * 86400 / Math.max(1, P.length));
  const picks = P.map((v, i) => [v, i]).filter(([v]) => shown(v)).map(([v, i]) => tag(v, 'pick', S.discover.at - i * gap, v.g && gThemes[v.g] ? [v.g] : (byCid[v.channelId] || [])));
  return [...ch, ...picks].sort((a, b) => b._key - a._key);
}
const trialDue = () => S.channels.filter(c => c.trial && Date.now() / 1000 - c.trial > 21 * 86400);
/* ---------- taste map ----------
 * Theme areas are metaball shapes around their micro-genres; genres in two themes sit in the overlap
 * as yin-yang bubbles. Theme color is lighter, micro-genre color darker, same hue (OKLCH). */
const hueOf = h => { const f = c => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }; const r = f(parseInt(h.slice(1, 3), 16)), g = f(parseInt(h.slice(3, 5), 16)), b = f(parseInt(h.slice(5, 7), 16));
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), q = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return (Math.atan2(.0259040371 * l + .7827717662 * m - .8086757660 * q, 1.9779984951 * l - 2.4285922050 * m + .4505937099 * q) * 180 / Math.PI + 360) % 360; };
const themeCol = hex => `oklch(.74 .13 ${hueOf(hex).toFixed(1)})`;
const genreCol = hex => `oklch(.5 .15 ${hueOf(hex).toFixed(1)})`;
const genreDot = (g, thById) => { const c = g.themes.map(t => genreCol(thById[t].color)); return `<i class="gdot" style="background:${c[1] ? `conic-gradient(${c[1]} 0 50%,${c[0]} 0 100%)` : c[0]}"></i>`; };
let tmapNodes = [];
// theme outline sits TPAD outside its bubbles; bubbles keep 3 × TPAD apart, so between two themes bubble, outline, outline, bubble are evenly spaced
const TPAD = 10;
function tasteLayout(G, keys, narrow) {
  const cx = 340, cy = 240, th = {};
  keys.forEach((k, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / keys.length; th[k] = {x: cx + Math.cos(a) * (narrow ? 110 : 200), y: cy + Math.sin(a) * (narrow ? 210 : 120)}; });
  const N = G.map((g, i) => ({...g, x: g.themes.reduce((s, k) => s + th[k].x, 0) / g.themes.length + Math.cos(i * 2.4) * 18, y: g.themes.reduce((s, k) => s + th[k].y, 0) / g.themes.length + Math.sin(i * 2.4) * 18, r: minRadius(g.label, 17 + g.strength * 5.5)}));
  const IT = 700;
  for (let it = 0; it < IT; it++) { const a = 1 - it / IT;
    keys.forEach(k => { const m = N.filter(n => n.themes.includes(k)); if (!m.length) return; th[k].x = m.reduce((s, n) => s + n.x, 0) / m.length; th[k].y = m.reduce((s, n) => s + n.y, 0) / m.length; });
    N.forEach(n => { const tx = n.themes.reduce((s, k) => s + th[k].x, 0) / n.themes.length, ty = n.themes.reduce((s, k) => s + th[k].y, 0) / n.themes.length, k2 = .05 * a * (.6 + n.strength * .12); n.x += (tx - n.x) * k2; n.y += (ty - n.y) * k2; n.x += (cx - n.x) * (narrow ? .0018 : .0025); n.y += (cy - n.y) * (narrow ? .0025 : .0018); });
    for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) { const p = N[i], q = N[j], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1, m = p.r + q.r + 3 * TPAD - d; if (m > 0) { const ux = dx / d * m / 2, uy = dy / d * m / 2; p.x -= ux; p.y -= uy; q.x += ux; q.y += uy; } } }
  return N;
}
function tasteBlobs(N, keys, box) {
  const PAD = TPAD, S2 = 4, [x0, y0, w, h] = box, nx = Math.ceil(w / S2) + 1, ny = Math.ceil(h / S2) + 1, out = {};
  for (const k of keys) {
    const m = N.filter(n => n.themes.includes(k)).map(n => ({x: n.x, y: n.y, R: n.r + PAD})), f = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const px = x0 + i * S2, py = y0 + j * S2; let v = 0; for (const c of m) { const q = ((px - c.x) ** 2 + (py - c.y) ** 2) / (c.R * c.R * 2.4); if (q < 1) v += (1 - q) ** 2; } f[j * nx + i] = v; }
    const T0 = (1 - 1 / 2.4) ** 2, seg = [], P = (i, j) => f[j * nx + i], lerp = (a, b) => (T0 - a) / (b - a);
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1), idx = (a > T0) | (b > T0) << 1 | (c > T0) << 2 | (d > T0) << 3; if (idx === 0 || idx === 15) continue;
      const X = x0 + i * S2, Y = y0 + j * S2, top = [X + lerp(a, b) * S2, Y], right = [X + S2, Y + lerp(b, c) * S2], bot = [X + lerp(d, c) * S2, Y + S2], left = [X, Y + lerp(a, d) * S2];
      ({1: [[left, top]], 2: [[top, right]], 3: [[left, right]], 4: [[right, bot]], 5: [[left, top], [right, bot]], 6: [[top, bot]], 7: [[left, bot]], 8: [[bot, left]], 9: [[bot, top]], 10: [[top, right], [bot, left]], 11: [[bot, right]], 12: [[right, left]], 13: [[right, top]], 14: [[top, left]]})[idx].forEach(sg => seg.push(sg)); }
    const key = p => Math.round(p[0] * 10) + ',' + Math.round(p[1] * 10), adj = new Map();
    seg.forEach((sg, i) => sg.forEach(p => { const kk = key(p); if (!adj.has(kk)) adj.set(kk, []); adj.get(kk).push(i); }));
    const used = new Set(), loops = [];
    seg.forEach((sg, i) => { if (used.has(i)) return; used.add(i); const loop = [sg[0], sg[1]]; let ck = key(sg[1]);
      for (;;) { const nxt = (adj.get(ck) || []).find(n => !used.has(n)); if (nxt === undefined) break; used.add(nxt); const ns = seg[nxt], np = key(ns[0]) === ck ? ns[1] : ns[0]; loop.push(np); ck = key(np); }
      if (loop.length > 8 && key(loop[loop.length - 1]) === key(loop[0])) loops.push(loop.slice(0, -1)); });
    // drop holes: small gaps between three bubbles would read as cut-outs
    out[k] = loops.filter(l => !loops.some(o => o !== l && insidePoly(l[0], o))).map(pts => { for (let r = 0; r < 2; r++) { const q = []; for (let i = 0; i < pts.length; i++) { const p = pts[i], n = pts[(i + 1) % pts.length]; q.push([p[0] * .75 + n[0] * .25, p[1] * .75 + n[1] * .25], [p[0] * .25 + n[0] * .75, p[1] * .25 + n[1] * .75]); } pts = q; } return pts; });
  }
  return out;
}
const measCtx = document.createElement('canvas').getContext('2d');
// Break a label into 1–4 lines at spaces or after hyphens; returns the largest font that fits inside radius r.
// Words split at spaces first; breaking after a hyphen ("evidence-|based") only when that's needed to stay readable.
function lineSplits(tok, maxLines) {
  const out = [], n = tok.length, join = a => a.reduce((s, t, i) => s + (i && !a[i - 1].endsWith('-') ? ' ' : '') + t, '');
  const rec = (start, lines) => { if (start === n) { out.push(lines); return; } if (lines.length >= maxLines) return; for (let e = start + 1; e <= n; e++) rec(e, [...lines, join(tok.slice(start, e))]); };
  rec(0, []); return out.sort((a, b) => a.length - b.length);
}
const LABEL_MIN = 7.5;
function fitLabel(label, r, minFs = LABEL_MIN) {
  const words = label.split(' '), passes = [[lineSplits(words, 4), 9], [lineSplits(words.flatMap(w => w.split(/(?<=-)/)), 4), minFs]];
  for (const [splits, lo] of passes) for (let fs = 13; fs >= lo; fs -= .5) { measCtx.font = `500 ${fs}px "Roboto Flex", system-ui, sans-serif`; const lh = fs * 1.15;
    const ok = splits.find(lines => lines.every((ln, k) => { const y = Math.abs((k - (lines.length - 1) / 2) * lh) + fs * .5; return y < r && measCtx.measureText(ln).width <= 2 * Math.sqrt(r * r - y * y) * .86; }));
    if (ok) return {lines: ok, fs}; }
  return {lines: [], fs: 0};
}
// smallest radius at which the label still fits at a readable size
const minRadius = (label, r) => { while (r < 90 && !fitLabel(label, r).lines.length) r += 1; return r; };
const insidePoly = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c; } return c; };
function drawTaste() {
  const svg = document.getElementById('tmap'); if (!svg) return;
  const T = S.taste, thById = Object.fromEntries(T.themes.map(t => [t.id, t])), keys = T.themes.map(t => t.id).filter(k => T.genres.some(g => g.themes.includes(k)));
  const narrow = svg.parentElement.clientWidth < 560, PAD = TPAD, N = tasteLayout(T.genres, keys, narrow);
  tmapNodes = N;
  // generous working area; the final view is cropped to what's drawn
  const mx = narrow ? 60 : 170, my = 60;
  const x0 = Math.min(...N.map(n => n.x - n.r)) - mx, x1 = Math.max(...N.map(n => n.x + n.r)) + mx;
  const y0 = Math.min(...N.map(n => n.y - n.r)) - my, y1 = Math.max(...N.map(n => n.y + n.r)) + my;
  const box = [x0, y0, x1 - x0, y1 - y0], B = tasteBlobs(N, keys, box), gx = N.reduce((s, n) => s + n.x, 0) / N.length, gy = N.reduce((s, n) => s + n.y, 0) / N.length;
  let o = '', tl = '';
  const placed = [], ext = [Infinity, Infinity, -Infinity, -Infinity], grow = (a, b, c, d) => { ext[0] = Math.min(ext[0], a); ext[1] = Math.min(ext[1], b); ext[2] = Math.max(ext[2], c); ext[3] = Math.max(ext[3], d); };
  measCtx.font = '600 13px "Roboto Flex", system-ui, sans-serif';
  for (const k of keys) { const loops = B[k]; if (!loops.length) continue; const tc = themeCol(thById[k].color);
    const d = loops.map(p => 'M' + p.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join('L') + 'Z').join('');
    o += `<g class="th" data-t="${esc(k)}"><path d="${d}" fill="${tc}" fill-opacity=".12" stroke="${tc}" stroke-opacity=".75" stroke-width="1.3" stroke-linejoin="round"/></g>`;
    loops.flat().forEach(p => grow(p[0], p[1], p[0], p[1]));
  }
  // theme labels: try spots right outside the outline, all the way round; take the one that's free and faces outwards
  for (const k of keys) { const loops = B[k]; if (!loops.length) continue; const tc = themeCol(thById[k].color), lw = measCtx.measureText(thById[k].label).width;
    const others = keys.filter(o2 => o2 !== k).flatMap(o2 => B[o2] || []);
    let best = null;
    loops.forEach(loop => { const L = loop.length, step = Math.max(1, Math.floor(L / 72));
      for (let i = 0; i < L; i += step) { const p = loop[i], a = loop[(i - 3 + L) % L], b = loop[(i + 3) % L];
        let nx = b[1] - a[1], ny = a[0] - b[0]; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
        if (insidePoly([p[0] + nx * 4, p[1] + ny * 4], loop)) { nx = -nx; ny = -ny; } // make the normal point outwards
        let l, y; // y is the text baseline; the text box spans y-10 … y+3
        if (Math.abs(nx) > .7) { l = nx > 0 ? p[0] + 7 : p[0] - 7 - lw; y = p[1] + 4; } else { l = p[0] - lw / 2; y = ny < 0 ? p[1] - 7 : p[1] + 16; }
        const cl = Math.min(Math.max(l, x0 + 4), x1 - 4 - lw), cy = Math.min(Math.max(y, y0 + 14), y1 - 4);
        let sc = Math.hypot(cl - l, cy - y) * 4;
        const rect = [cl, cy - 10, cl + lw, cy + 3], cxr = (rect[0] + rect[2]) / 2, cyr = (rect[1] + rect[3]) / 2;
        N.forEach(n => { const qx = Math.max(rect[0], Math.min(n.x, rect[2])), qy = Math.max(rect[1], Math.min(n.y, rect[3])); if (Math.hypot(n.x - qx, n.y - qy) < n.r + 4) sc += 1000; });
        placed.forEach(r => { if (rect[0] < r[2] + 6 && r[0] < rect[2] + 6 && rect[1] < r[3] + 4 && r[1] < rect[3] + 4) sc += 1000; });
        const probes = [[rect[0], rect[1]], [rect[2], rect[1]], [rect[0], rect[3]], [rect[2], rect[3]], [cxr, cyr]];
        probes.forEach(q => { if (loops.some(lp => insidePoly(q, lp))) sc += 120; if (others.some(lp => insidePoly(q, lp))) sc += 60; });
        const ox = cxr - gx, oy = cyr - gy, ol = Math.hypot(ox, oy) || 1; sc += 30 * (1 - (nx * ox + ny * oy) / ol);
        if (!best || sc < best.sc) best = {sc, l: cl, y: cy, rect}; } });
    if (!best) continue;
    placed.push(best.rect); grow(...best.rect);
    tl += `<g class="th" data-t="${esc(k)}"><text x="${best.l.toFixed(1)}" y="${best.y.toFixed(1)}" text-anchor="start" font-size="13" font-weight="600" fill="${tc}" class="tlabel">${esc(thById[k].label)}</text></g>`; }
  N.forEach((n, i) => { const c1 = genreCol(thById[n.themes[0]].color), c2 = n.themes[1] ? genreCol(thById[n.themes[1]].color) : null, x = n.x, y = n.y, r = n.r, h = r / 2;
    const shape = c2 ? `<circle cx="${x}" cy="${y}" r="${r}" fill="${c2}"/><path d="M${x},${y - r}A${r},${r} 0 0 0 ${x},${y + r}A${h},${h} 0 0 0 ${x},${y}A${h},${h} 0 0 1 ${x},${y - r}Z" fill="${c1}"/>` : `<circle cx="${x}" cy="${y}" r="${r}" fill="${c1}"/>`;
    const ring = n.status === 'new' ? `<circle cx="${x}" cy="${y}" r="${r + 4}" fill="none" stroke="currentColor" stroke-opacity=".8" stroke-width="1.4" stroke-dasharray="3 3"/>` : '';
    const {lines, fs} = fitLabel(n.label, r), lh = fs * 1.15;
    o += `<g class="b" data-i="${i}" tabindex="0" role="button" aria-label="${esc(n.label)}" opacity="${n.status === 'dormant' ? .42 : 1}">${ring}${shape}${lines.map((ln, j) => `<text x="${x}" y="${(y + (j - (lines.length - 1) / 2) * lh + fs * .35).toFixed(1)}" text-anchor="middle" font-size="${fs}" font-weight="500" fill="#fff">${esc(ln)}</text>`).join('')}</g>`; });
  const m = 10;
  svg.setAttribute('viewBox', [ext[0] - m, ext[1] - m, ext[2] - ext[0] + 2 * m, ext[3] - ext[1] + 2 * m].map(v => v.toFixed(1)).join(' '));
  svg.innerHTML = o + tl;
}
function showGenre(i) {
  const n = tmapNodes[i], svg = document.getElementById('tmap'); if (!n || !svg) return;
  const T = S.taste, thById = Object.fromEntries(T.themes.map(t => [t.id, t]));
  svg.classList.add('dim'); svg.querySelectorAll('.hot').forEach(e => e.classList.remove('hot'));
  svg.querySelector(`.b[data-i="${i}"]`).classList.add('hot');
  n.themes.forEach(k => svg.querySelectorAll(`.th[data-t="${CSS.escape(k)}"]`).forEach(e => e.classList.add('hot')));
  tmapNodes.forEach((m, j) => { if (j !== i && m.themes.some(k => n.themes.includes(k))) svg.querySelector(`.b[data-i="${j}"]`).classList.add('hot'); });
  const life = n.status === 'new' ? 'new this round' : n.status === 'dormant' ? `known since ${n.since} · dormant` : `known since ${n.since} · in ${n.rounds} round${n.rounds === 1 ? '' : 's'} · ${n.trend}`;
  $('#tpanel').innerHTML = `<div class="crumb">${n.themes.map(k => `<span><i style="background:${themeCol(thById[k].color)}"></i>${esc(thById[k].label)}</span>`).join('<span class="sep">+</span>')}<span class="sep">›</span><span>${genreDot(n, thById)}${esc(n.label)}</span></div>
   <p>${esc(life)} · ${n.nc} channel${n.nc === 1 ? '' : 's'}, ${n.nv} video${n.nv === 1 ? '' : 's'}</p>
   ${n.why ? `<p>${esc(n.why)}</p>` : ''}
   ${n.channels.length ? `<p>Channels: ${n.channels.map(esc).join(', ')}</p>` : ''}
   ${n.queries.length ? `<p>Searches: ${n.queries.map(q => `“${esc(q.q)}”${q.up + q.down ? ` (${q.up} up / ${q.down} down)` : ''}`).join(', ')}</p>` : ''}`;
}

const views = {
feed() {
  const d = S.discover, run = busy.discoverRun || busy.discoverManual, due = trialDue();
  const head = `<div class="headrow"><h2>Discover</h2><div class="tools">
    <button class="iconbtn" data-act="searchToggle" title="Search for a video" aria-label="Search for a video" aria-expanded="${searchOpen}">${ico(I.search)}</button>
    <a class="btnlink iconbtn" href="#channels" title="Manage channels" aria-label="Manage channels">${ico(I.tune)}</a>
    <button class="iconbtn" data-act="refresh" title="Check channels for new videos" aria-label="Check channels for new videos" ${busy.refresh ? 'disabled' : ''}>${busy.refresh ? '<span class="busy"></span>' : ico(I.refresh)}</button></div></div>`;
  const search = searchOpen ? `<form id="searchForm" class="row two searchrow"><input name="q" type="search" enterkeyhint="search" placeholder="Search for a specific video" value="${esc(searchQ)}" aria-label="Search for a specific video"><button class="primary" ${busy.search ? 'disabled' : ''}>${busy.search ? '<span class="busy"></span>' : 'Search'}</button></form>` : '';
  if (found) return `${head}${search}<div class="bar" style="justify-content:space-between;margin:6px 0 10px"><h4 style="margin:0">${found.length} result${found.length === 1 ? '' : 's'} for “${esc(searchQ)}”</h4><button class="ghost" data-act="searchClose">Back to Discover</button></div>
    <p class="lede">Longer videos only, in YouTube's order.</p>
    <div class="list">${found.filter(visible).map(v => card(v, laterBtn(v) + rateBtns(v, 'search'))).join('') || '<div class="empty"><b>Nothing found</b>Try other words.</div>'}</div>`;
  if (!has('yt') || !S.channels.length) return `${head}<p class="lede">New long-form videos from channels you picked, plus a few picks from channels you don't follow yet. No Shorts, no recommendations.</p>
    <div class="empty"><b>Set up first</b>Add your YouTube API key in <a href="#settings">Settings</a>, then your channels under <a href="#channels">Manage channels</a>.</div>`;
  const all = discoverItems(), T = S.taste, thById = Object.fromEntries(T.themes.map(t => [t.id, t])), gById = Object.fromEntries(T.genres.map(g => [g.id, g]));
  // filters: picking a chip hides its siblings and shows the next level, until it's picked again
  let list = fSrc ? all.filter(v => v._src === fSrc) : all;
  const themes = T.themes.filter(t => list.some(v => v._t.includes(t.id)));
  if (fTheme) list = list.filter(v => v._t.includes(fTheme));
  const genres = fTheme ? T.genres.filter(g => g.themes.includes(fTheme) && list.some(v => v._g.includes(g.id))) : [];
  if (fGenre) list = list.filter(v => v._g.includes(fGenre));
  const chip = (f, v, label, dot = '') => `<button class="chip fchip" data-f="${f}" data-v="${esc(v)}" aria-pressed="${(f === 'src' ? fSrc : f === 'theme' ? fTheme : fGenre) === v}">${dot}${esc(label)}</button>`;
  const srcLabel = {ch: 'Channels', pick: 'Picks'};
  const chips = [
    ...(fSrc ? [chip('src', fSrc, srcLabel[fSrc])] : ['ch', 'pick'].filter(k => all.some(v => v._src === k)).map(k => chip('src', k, srcLabel[k]))),
    ...(fTheme && thById[fTheme] ? [chip('theme', fTheme, thById[fTheme].label, `<i class="gdot" style="background:${themeCol(thById[fTheme].color)}"></i>`)] : themes.length > 1 ? themes.map(t => chip('theme', t.id, t.label, `<i class="gdot" style="background:${themeCol(t.color)}"></i>`)) : []),
    ...(fGenre && gById[fGenre] ? [chip('genre', fGenre, gById[fGenre].label, genreDot(gById[fGenre], thById))] : genres.length > 1 ? genres.map(g => chip('genre', g.id, g.label, genreDot(g, thById))) : []),
  ];
  return `${head}${search}<p class="lede">New videos from your channels and a few picks from channels you don't follow yet · channels checked ${sinceS(S.feed.at)}${d.at ? ` · picks ${sinceS(d.at)}` : ''}.</p>
  ${due.map(c => `<div class="note">You've been trying <b>${esc(c.title)}</b> for three weeks. Keep it?<div class="acts"><button data-keep="${esc(c.id)}">Keep</button><button class="ghost" data-unchan="${esc(c.id)}">Remove</button></div></div>`).join('')}
  ${run ? '<div class="note"><span class="busy"></span>Claude is updating your taste map and searching for new picks. This takes about 30 seconds.</div>' : ''}
  ${chips.length > 1 || fSrc || fTheme ? `<div class="filters" role="group" aria-label="Filter">${chips.join('')}</div>` : ''}
  <div class="list">${list.map(v => v._src === 'pick'
      ? card(v, laterBtn(v, 'picks') + (following(v.channelId) ? '' : `<button class="act" data-follow="${esc(v.vid)}">${ico(I.plus)}<span>Try channel</span></button>`) + rateBtns(v, 'picks'), `<p class="why"><b>Pick</b> · ${esc(v.why)}${v.q ? `<em>“${esc(v.q)}”</em>` : ''}</p>`)
      : card(v, laterBtn(v, 'feed') + rateBtns(v, 'feed'))).join('')
    || `<div class="empty"><b>${all.length ? 'Nothing for this filter' : 'Nothing new'}</b>${all.length ? 'Tap the selected filter again to see everything.' : 'No unwatched videos right now. Good moment for <a href="#learn">something else</a>.'}</div>`}</div>
  <div class="end">${list.length ? 'That\'s the whole list. No more scrolling.<br>' : ''}New picks come weekly. <button class="linkish" data-act="picksDialog">Get new picks now</button></div>`;
},
taste() {
  const T = S.taste, sc = {};
  Object.values(S.votes || {}).forEach(v => { if (v.q) { sc[v.q] = sc[v.q] || [0, 0]; sc[v.q][v.v > 0 ? 0 : 1]++; } });
  const kinds = {hidden: 'Not interested', seen: 'Seen', 'seen-up': 'Seen · worth it', 'seen-down': 'Seen · not worth it', up: 'Worth it', down: 'Not worth it'};
  const gById = Object.fromEntries(T.genres.map(g => [g.id, g])), thById = Object.fromEntries(T.themes.map(t => [t.id, t]));
  const qs = S.discover.queries || [];
  return `<div class="headrow"><h2>Your taste</h2><div class="tools"><button class="iconbtn" data-act="picksDialog" title="New round" aria-label="New round">${ico(I.refresh)}</button></div></div>
  <p class="lede">Your interests as themes and micro-genres, built up round by round from what you watch, follow and rate.${T.round ? ` Round ${T.round} · ${sinceS(T.roundAt)}.` : ''}</p>
  ${T.genres.length ? `<div class="tlegend">${T.themes.map(t => `<span><i style="background:${themeCol(t.color)}"></i>${esc(t.label)}</span>`).join('')}<span><i class="newkey"></i>new</span><span><i class="dormkey"></i>dormant</span></div>
   <div class="tmap"><svg id="tmap" role="img" aria-label="Map of your themes and micro-genres"></svg></div>
   <div id="tpanel" class="tpanel"><p class="lede" style="margin:0">Tap a bubble to see why it's there, the channels behind it and the searches it uses.</p></div>`
   : `<div class="empty"><b>Your taste map starts with the first round</b>Tap refresh to let Claude sort what you watch into themes and micro-genres.</div>`}
  <section class="box"><h4>How your picks are found</h4>
   <p class="lede">Every round, Claude turns your micro-genres into searches: five for your strongest ones, two neighbouring ones and one wildcard. slowww runs them on YouTube, keeps longer videos from channels you don't follow yet, and shows up to two per search. Ratings count toward the search that found a pick; searches that do well stay.</p>
   ${qs.length ? `<div class="queries">${qs.map(q => { const x = sc[q.q] || [0, 0], g = gById[q.g]; return `<div class="q"><b>${esc(q.q)}</b><em><span class="kind ${esc(q.kind)}">${esc(q.kind)}</span>${x[0] + x[1] ? ` · ${x[0]} up / ${x[1]} down` : ''}</em><span>${g ? `${genreDot(g, thById)} ${esc(g.label)} · ` : ''}${esc(q.why)}</span></div>`; }).join('')}</div>` : '<p class="lede">No searches yet.</p>'}</section>
  <section class="box"><h4>Your ratings</h4><p class="lede">Everything you've rated, newest first. Undo anything you rated by accident.</p>
   ${(S.ratings || []).slice(0, 40).map(r => `<div class="chan"><span>${esc(r.t || 'Video')}<br><small>${esc(kinds[r.kind] || r.kind)} · ${esc(r.c || '')} · ${sinceS(r.at)}</small></span><button class="ghost" data-unrate="${esc(r.vid)}">Undo</button></div>`).join('') || '<p class="lede">Nothing rated yet.</p>'}</section>`;
},
list() {
  const cont = startedList(), saved = S.watchlist.filter(visible);
  return `<div class="headrow"><h2>My list</h2><div class="tools"><button class="iconbtn" data-act="addLater" title="Add a video by link" aria-label="Add a video by link">${ico(I.plus)}</button></div></div>
  <p class="lede">What you've started, and what you saved for later.</p>
  <h4>Continue watching</h4>
  <div class="list">${cont.map(v => card(v, rateBtns(v, 'list') + `<button class="ghost" data-unstart="${esc(v.vid)}">Remove</button>`, '', 'Resume')).join('') || '<p class="lede">Videos you start show up here until you finish them.</p>'}</div>
  <section class="box"><h4>Saved for later</h4>
  <div class="list">${saved.map(v => card(v, rateBtns(v, 'list') + `<button class="ghost" data-unlater="${esc(v.vid)}">Remove</button>`, v.why ? `<p class="why">“${esc(v.why)}”</p>` : '')).join('') || '<p class="lede">Tap Later on any video to save it here.</p>'}</div></section>`;
},
channels() {
  const st = S.settings;
  return `<a href="#feed" class="back">← Discover</a><h2>Manage channels</h2><p class="lede">The channels your list is made of. Fewer, better channels make a calmer list.</p>
   <form class="row two" id="chanForm"><input name="c" placeholder="@handle, channel link or UC… id" required><button class="primary" ${busy.channelAdd ? 'disabled' : ''}>Add channel</button></form>
   <div class="grid2" style="margin-bottom:16px">
    <label><span>Your own channel, to check your subscriptions</span><input data-set="myChannel" placeholder="@yourhandle" value="${esc(st.myChannel)}"></label>
    <div class="acts" style="align-self:end;margin:0"><button data-act="subsCheck" ${busy.subsCheck ? 'disabled' : ''}>${busy.subsCheck ? 'Checking…' : 'Check subscriptions'}</button>
     <label class="filebtn"><input type="file" id="csv" accept=".csv,text/csv" hidden><span>Import CSV</span></label></div>
   </div>
   ${subs ? `<div class="note"><b>${subs.length ? `${subs.length} subscriptions aren't in your list yet` : 'No new subscriptions.'}</b>${subs.map(c => `<div class="chan"><span>${esc(c.title)}</span><span class="acts"><button data-addsub="${esc(c.id)}">Add</button><button class="ghost" data-ignoresub="${esc(c.id)}">Ignore</button></span></div>`).join('')}</div>` : ''}
   <section class="box"><div class="bar" style="justify-content:space-between"><h4 style="margin:0">Following ${S.channels.length}</h4>${S.channels.length > 8 ? '<input id="chanSearch" type="search" placeholder="Search channels" style="max-width:260px">' : ''}</div>
   ${S.channels.map(c => `<div class="chan" data-name="${esc((c.title || '').toLowerCase())}"><span>${esc(c.title || c.id)}${c.trial ? `<br><small>trying since ${new Date(c.trial * 1000).toLocaleDateString('en-GB')}</small>` : ''}</span><span class="acts">${c.trial ? `<button data-keep="${esc(c.id)}">Keep</button>` : ''}<button class="ghost" data-unchan="${esc(c.id)}">Remove</button></span></div>`).join('') || '<p class="lede">No channels yet. Add one above, check your subscriptions, or import your subscriptions.csv from Google Takeout.</p>'}
   </section>`;
},
learn() {
  return `<div class="headrow"><h2>Learn instead</h2><div class="tools"><button class="iconbtn" data-act="addLearn" title="Add something to learn" aria-label="Add something to learn">${ico(I.plus)}</button></div></div>
  <p class="lede">What you'd rather spend the time on: courses, a language app, a book. Links open outside this page. Log the time afterwards so it shows up next to your watch time.</p>
  ${learnList(false)}
  ${recentLog()}`;
},
stats() {
  const last = [...Array(14)].map((_, i) => { const x = new Date(); x.setDate(x.getDate() - i); return x.toLocaleDateString('sv-SE'); });
  const sum = (ks, f) => ks.reduce((a, k) => a + (day(k)[f] || 0), 0);
  const wk = sum(last.slice(0, 7), 'w'), wl = sum(last.slice(0, 7), 'l'), prev = sum(last.slice(7), 'w'), b = S.settings.budget * 60;
  const max = Math.max(b, ...last.map(k => day(k).w + day(k).l));
  const top = {}; S.history.filter(h => last.slice(0, 7).includes(h.date)).forEach(h => top[h.channel] = (top[h.channel] || 0) + h.secs);
  const topL = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const ints = {}; S.history.filter(h => last.slice(0, 7).includes(h.date) && h.intent).forEach(h => ints[h.intent] = (ints[h.intent] || 0) + h.secs);
  return `<h2>How you've been watching</h2><p class="lede">Counted only while a video is actually playing here, on any of your devices.</p>
  <div class="stats">
   <div class="stat"><b>${mins(day(today()).w)} min</b><span>watched today</span></div>
   <div class="stat"><b>${mins(wk)} min</b><span>watched, last 7 days${prev ? ` · ${wk >= prev ? '+' : '−'}${Math.abs(mins(wk - prev))} vs week before` : ''}</span></div>
   <div class="stat"><b>${mins(wl)} min</b><span>learned, last 7 days</span></div>
   <div class="stat"><b>${last.slice(0, 7).filter(k => day(k).w <= b).length}/7</b><span>days within budget</span></div>
  </div>
  <h4>Last 14 days</h4>
  <div class="days">${last.map(k => { const x = day(k); const lbl = new Date(k + 'T12:00').toLocaleDateString('en-GB', {weekday: 'short', day: 'numeric'});
    return `<div class="day"><span>${lbl}</span><div class="bars" title="${mins(x.w)} min watched, ${mins(x.l)} min learned"><i class="${x.w > b ? 'over' : ''}" style="width:${x.w / max * 100}%"></i><u style="width:${x.l / max * 100}%"></u><s style="left:${b / max * 100}%"></s></div><em>${mins(x.w + x.l)} min</em></div>`; }).join('')}</div>
  <div class="legend"><span><i style="background:var(--hl)"></i>watched</span><span><i style="background:var(--learn)"></i>learned</span><span><i class="overkey"></i>over budget</span><span><i style="border-left:1px dashed var(--mute);width:1px"></i>budget (watching only)</span></div>
  ${Object.keys(ints).length ? `<section class="box"><h4>Why you watched, 7 days</h4>${Object.entries(ints).sort((a, b) => b[1] - a[1]).map(([k, s]) => `<div class="chan"><span>${esc(k)}</span><span>${mins(s)} min</span></div>`).join('')}</section>` : ''}
  ${topL.length ? `<section class="box"><h4>Most watched channels, 7 days</h4>${topL.map(([c, s]) => `<div class="chan"><span>${esc(c)}</span><span>${mins(s)} min</span></div>`).join('')}</section>` : ''}
  ${S.history.length ? `<section class="box"><h4>Recently watched</h4>${S.history.slice(0, 15).map(h => `<div class="chan"><span>${esc(h.title)}<br><small>${esc(h.channel)} · ${esc(h.date)}${h.intent ? ' · ' + esc(h.intent) : ''} · ${mins(h.secs)} min</small></span><span class="acts">${voteBtns(h)}</span></div>`).join('')}</section>` : ''}`;
},
settings() {
  const st = S.settings;
  const keyForm = (k, label, hint, help) => `<form class="row two" data-secret="${k}"><label><span>${label} ${has(k) ? `· saved (${esc(S.has[k + 'Hint'])})` : '· not set'}</span><input name="v" type="password" autocomplete="off" ${has(k) ? ' placeholder="Paste a new key to replace"' : ''}></label><div class="acts" style="align-self:end;margin:0"><button class="primary">Save</button>${has(k) ? `<button type="button" class="ghost" data-clear="${k}">Remove</button>` : ''}</div></form>${help}`;
  return `<div class="headrow"><h2>Settings</h2><div class="tools"><button class="${has('yt') ? '' : 'primary'}" data-act="guide">Setup guide</button></div></div>
  <h4 style="margin-top:18px">Keys</h4>
  ${keyForm('yt', 'YouTube Data API key', 'AIza…', '')}
  ${keyForm('claude', 'Claude API key (optional)', 'sk-ant-…', `<label style="max-width:360px;margin:-8px 0 20px"><span>Claude model</span><input data-set="model" value="${esc(st.model)}"></label>`)}
  <section class="box"><h4>Limits and lists</h4><div class="grid2">
   <label><span>Daily budget (minutes)</span><input data-set="budget" type="number" min="5" step="5" value="${st.budget}"></label>
   <label><span>Hide videos shorter than (minutes)</span><input data-set="minDur" type="number" min="0" value="${st.minDur}"></label>
   <label><span>Channel videos from the last (days)</span><input data-set="maxAge" type="number" min="1" value="${st.maxAge}"></label>
   <label><span>Videos in the channel list</span><input data-set="feedSize" type="number" min="3" max="50" value="${st.feedSize}"></label>
   <label><span>Picks per Discover round</span><input data-set="discoverSize" type="number" min="4" max="30" value="${st.discoverSize}"></label>
   <label><span>Timezone</span>${tzSelect(st.timezone || '')}</label>
   <label style="align-self:end;display:flex;gap:10px;align-items:center;min-height:42px"><input data-set="hardStop" type="checkbox" style="width:22px;min-height:22px" ${st.hardStop ? 'checked' : ''}> Pause video at budget</label>
  </div></section>
  <section class="box"><h4>Channels</h4><div class="bar" style="margin:0"><span class="info" style="font-size:16px;color:var(--ink)">You follow ${S.channels.length} channels.</span><a class="btnlink" href="#channels">Manage channels</a></div></section>
  <section class="box"><h4>Notes for Claude</h4><p class="lede">What the taste map can't show: languages you watch in, formats and lengths you like, things to avoid. Claude reads this every round but never changes it.</p>
   ${S.persona.text && !S.persona.own ? '<div class="note">This is still the summary Claude wrote in earlier versions. Trim it to what matters to you, or clear it. Your topics now live in the taste map.</div>' : ''}
   <textarea id="persona" rows="6" placeholder="e.g. English and German are both fine. Prefer calm, longer videos. No reaction videos.">${esc(S.persona.text)}</textarea>
   <div class="bar" style="margin-top:8px"><button data-act="persona">Save notes</button>${S.persona.own && S.persona.at ? `<span class="info">saved ${sinceS(S.persona.at)}</span>` : ''}</div></section>
  ${updatesSection(keyForm)}
  <section class="box"><h4>Automatic updates</h4><p class="lede">Ask your host to call this address every few hours (a “cron job”). It refreshes your channels and, with a Claude key, makes new picks once a week. Without it, both happen when you open the page.</p>
   <code>${esc(S.cronUrl)}</code></section>
  <section class="box"><h4>Backup</h4><p class="lede">Everything is stored on your server. Export now and then anyway. Older backups from the single-file version can be imported too.</p>
   <div class="bar"><a class="btnlink" href="api.php?a=export">Export backup</a><label class="filebtn"><input type="file" id="imp" accept=".json" hidden><span>Import backup</span></label><a href="./?logout" class="ghost" style="margin-left:auto;color:var(--mute)">Log out on this device</a></div></section>
  <p class="lede" style="margin-top:28px">slowww v${esc(S.version)}</p>`;
}};

function tzSelect(cur) {
  let zones = []; try { zones = Intl.supportedValuesOf('timeZone'); } catch (e) {}
  if (cur && !zones.includes(cur)) zones.push(cur);
  const dev = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return ''; } })();
  const groups = {}; zones.forEach(z => { const g = z.includes('/') ? z.split('/')[0] : 'Other'; (groups[g] = groups[g] || []).push(z); });
  return `<select data-set="timezone"><option value="">Server default</option>${dev ? `<option value="${esc(dev)}"${cur === dev ? ' selected' : ''}>This device: ${esc(dev.replace(/_/g, ' '))}</option>` : ''}${Object.keys(groups).sort().map(g => `<optgroup label="${esc(g)}">${groups[g].map(z => `<option value="${esc(z)}"${z === cur && z !== dev ? ' selected' : ''}>${esc(z.replace(/_/g, ' '))}</option>`).join('')}</optgroup>`).join('')}</select>`;
}
function openPicks() {
  const run = busy.discoverRun || busy.discoverManual;
  const manual = `<ol class="guide">
     <li><button data-act="prompt">${promptText ? 'Copy prompt again' : 'Copy prompt'}</button> It holds your taste map, notes, channels, recent views and ratings.</li>
     <li>Paste it into a new chat with Claude.</li>
     <li>Paste Claude's whole reply here:<textarea id="reply" rows="5" placeholder='{"persona": "…", "queries": […]}' style="margin-top:8px"></textarea>
      <div class="acts" style="justify-content:flex-start"><button class="primary" data-act="discoverManual">Make picks</button></div></li></ol>`;
  $('#dlgBody').innerHTML = `<div class="dlghead"><h3>New picks</h3><button class="ghost icon" data-act="cancel" aria-label="Close">${closeSvg}</button></div>
   ${run ? '<p><span class="busy"></span>A round is already running.</p>' : has('claude')
     ? `<p>Claude updates your taste map from what you've watched and rated, then searches YouTube for new picks. Takes about 30 seconds and happens weekly on its own.</p><div class="acts" style="justify-content:flex-start"><button class="primary" data-act="discoverRun">Make new picks</button></div><details><summary>Or do it by hand</summary>${manual}</details>`
     : `<p>Without a Claude API key, you run the round in a Claude chat. It takes a minute.</p>${manual}`}`;
  if (!dlg.open) dlg.showModal();
}
function openAddLater() {
  $('#dlgBody').innerHTML = `<div class="dlghead"><h3>Add a video</h3><button class="ghost icon" data-act="cancel" aria-label="Close">${closeSvg}</button></div>
   <form id="laterForm" class="stackform"><label><span>YouTube link</span><input name="url" required inputmode="url" placeholder="https://youtube.com/watch?v=…"></label>
   <label><span>Why do you want to watch it? (optional)</span><input name="why" placeholder="A note for future you"></label>
   <div class="acts"><button type="button" class="ghost" data-act="cancel">Cancel</button><button class="primary">Save to My list</button></div></form>`;
  dlg.showModal(); setTimeout(() => { const i = $('#laterForm input'); if (i) i.focus(); }, 50);
}
function openAddLearn() {
  $('#dlgBody').innerHTML = `<div class="dlghead"><h3>Add something to learn</h3><button class="ghost icon" data-act="cancel" aria-label="Close">${closeSvg}</button></div>
   <form id="learnForm" class="stackform"><label><span>What is it?</span><input name="title" required placeholder="Online course, chapter 4"></label>
   <label><span>Link (optional)</span><input name="url" inputmode="url" placeholder="https://…"></label>
   <div class="acts"><button type="button" class="ghost" data-act="cancel">Cancel</button><button class="primary">Add</button></div></form>`;
  dlg.showModal(); setTimeout(() => { const i = $('#learnForm input'); if (i) i.focus(); }, 50);
}
function startLeaving(vid, label, kind = 'rate') {
  if (leaving[vid]) clearTimeout(leaving[vid].timer);
  leaving[vid] = {label, kind, timer: setTimeout(() => { delete leaving[vid]; render(); }, LEAVE_MS)};
  render();
}
function rate(vid, kind, src) {
  const v = lookup(vid) || {vid};
  if (kind === 'hidden') S.dismissed[vid] = {t: v.title};
  else { S.watched[vid] = true; if (S.started) delete S.started[vid]; }
  if (kind === 'seen-up' || kind === 'seen-down') { S.votes = S.votes && !Array.isArray(S.votes) ? S.votes : {}; S.votes[vid] = {v: kind === 'seen-up' ? 1 : -1, q: v.q || ''}; }
  startLeaving(vid, {hidden: 'Hidden', seen: 'Marked as seen', 'seen-up': 'Seen · worth it', 'seen-down': 'Seen · not worth it'}[kind]);
  act('rate', {vid, kind, src, t: v.title || '', c: v.channel || '', cid: v.channelId || '', q: v.q || ''}, {quiet: true, noRender: true});
}
async function unrate(vid) {
  const kind = leaving[vid] && leaving[vid].kind;
  if (leaving[vid]) { clearTimeout(leaving[vid].timer); delete leaving[vid]; }
  if (kind === 'later') { S.watchlist = S.watchlist.filter(x => x.vid !== vid); render(); await act('laterRemove', {vid}, {quiet: true}); return; }
  delete S.dismissed[vid]; delete S.watched[vid]; if (S.votes) delete S.votes[vid];
  render();
  await act('unrate', {vid}, {quiet: true});
}
function openGuide() {
  $('#dlgBody').innerHTML = `<div class="dlghead"><h3>Setup guide</h3><button class="ghost icon" data-act="cancel" aria-label="Close">${closeSvg}</button></div><ol class="guide">
   <li><b>YouTube API key.</b> In the <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener">Google Cloud Console</a>, create a project, enable “YouTube Data API v3”, then Credentials → Create API key → restrict it to that API. Paste it under Settings → Keys. It stays on your server.</li>
   <li><b>Channels.</b> Under <a href="#channels" data-act="cancel">Manage channels</a>, enter your own channel and check your subscriptions (they must be public), or import <code>subscriptions.csv</code> from <a href="https://takeout.google.com" target="_blank" rel="noopener">Google Takeout</a>. Then remove what you don't really care about.</li>
   <li><b>Claude (optional).</b> With an API key from <a href="https://console.anthropic.com" target="_blank" rel="noopener">console.anthropic.com</a>, picks and your taste map update weekly on their own. Without one, use the by-hand flow in Discover.</li>
   <li><b>Your phone.</b> Open this page in Safari → Share → Add to Home Screen.</li>
   <li><b>Updates.</b> Enter the GitHub repository under Settings → Updates to install new versions with one tap.</li></ol>`;
  dlg.showModal();
}
const closeSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const fmtDate = t => new Date(typeof t === 'number' ? t * 1000 : t).toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'});
function updatesSection(keyForm) {
  const u = S.update.latest, repo = S.settings.updateRepo || S.defaultRepo || '';
  const working = busy.updateInstall || busy.updateRestore;
  let status = '';
  if (u && u.newer) status = `<div class="note"><b>slowww v${esc(u.version)} is available</b>${u.published ? ' · released ' + fmtDate(u.published) : ''}
      ${u.notes ? `<div class="notes">${esc(u.notes)}</div>` : ''}
      <div class="acts"><button class="primary" data-act="updateInstall" ${working ? 'disabled' : ''}>${busy.updateInstall ? '<span class="busy"></span>Installing…' : 'Install v' + esc(u.version)}</button>${u.url ? `<a class="btnlink" href="${esc(u.url)}" target="_blank" rel="noopener">View on GitHub</a>` : ''}</div></div>`;
  else if (u) status = `<p class="lede">You're up to date${S.update.checkedAt ? ' · checked ' + sinceS(S.update.checkedAt) : ''}. <button class="ghost" data-act="updateInstall" ${working ? 'disabled' : ''}>${busy.updateInstall ? 'Reinstalling…' : 'Reinstall v' + esc(u.version)}</button></p>`;
  return `<section class="box" id="updates"><h4>Updates</h4>
   <p class="lede">You're on <b>v${esc(S.version)}</b>. New versions come from the releases of a GitHub repository. Before every update, the current version is saved as a backup. Your data stays untouched.</p>
   <div class="grid2" style="margin-bottom:14px"><label><span>GitHub repository</span><input data-set="updateRepo" placeholder="${esc(S.defaultRepo || 'yourname/slowww')}" value="${esc(S.settings.updateRepo || '')}"></label>
    <div class="acts" style="align-self:end;margin:0"><button data-act="updateCheck" ${busy.updateCheck || !repo ? 'disabled' : ''}>${busy.updateCheck ? '<span class="busy"></span>Checking…' : 'Check for updates'}</button></div></div>
   ${status}
   ${S.backups.length ? `<h4 style="margin-top:18px">Earlier versions</h4>${S.backups.map(b => `<div class="chan"><span>v${esc(b.version)}<br><small>saved ${fmtDate(b.at)}</small></span><button class="ghost" data-restore="${esc(b.name)}" data-ver="${esc(b.version)}" ${working ? 'disabled' : ''}>Restore</button></div>`).join('')}` : ''}
   <details><summary>Private repository?</summary><p class="lede" style="margin-top:8px">Public repositories need nothing else. For a private one, create a fine-grained token on GitHub with read access to “Contents” of that repository only, and save it here.</p>${keyForm('gh', 'GitHub token', 'github_pat_…', '')}</details>
  </section>`;
}
function confirmBox(title, text, ok, fn) {
  onConfirm = fn;
  $('#dlgBody').innerHTML = `<h3>${esc(title)}</h3><p>${text}</p><div class="acts"><button class="ghost" data-act="cancel">Cancel</button><button class="primary" data-act="confirmOk">${esc(ok)}</button></div>`;
  dlg.showModal();
}
async function runUpdate(a, data) {
  busy[a] = true; render();
  try { const j = await api(a, data); toast(j.msg || 'Done. Reloading…'); setTimeout(() => location.reload(), 1400); }
  catch (e) { toast(e.message); busy[a] = false; render(); }
}

const dayOffset = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.toLocaleDateString('sv-SE'); };
const dayName = d => d === today() ? 'today' : d === dayOffset(1) ? 'yesterday' : new Date(d + 'T12:00').toLocaleDateString('en-GB', {weekday: 'short', day: 'numeric', month: 'short'});
function learnList(compact) {
  if (!S.learn.length) return compact ? '' : '<div class="empty"><b>Nothing here yet</b>Tap + to add a course or anything else you want to do instead.</div>';
  return S.learn.map(l => { const id = esc(l.id), open = !compact && logOpen === l.id;
    return `<div class="learn"><div><h3>${l.url ? `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.title)} ↗</a>` : esc(l.title)}</h3>${l.note ? `<p>${esc(l.note)}</p>` : ''}</div>
   <div class="acts" style="margin:0"><button data-log="15" data-lid="${id}">+15 min</button><button data-log="30" data-lid="${id}">+30 min</button>${compact ? '' : `<button data-logopen="${id}" aria-expanded="${open}">Log time</button><button class="ghost" data-unlearn="${id}">Remove</button>`}</div>
   ${open ? `<form class="logform" data-lid="${id}"><label><span>Minutes</span><input name="min" type="number" min="1" max="600" step="1" value="20" required inputmode="numeric"></label>
     <label><span>Day</span><select name="d"><option value="${dayOffset(0)}">Today</option><option value="${dayOffset(1)}">Yesterday</option><option value="${dayOffset(2)}">${esc(dayName(dayOffset(2)))}</option></select></label>
     <div class="acts" style="align-self:end;margin:0"><button class="primary">Log</button><button type="button" class="ghost" data-logopen="">Cancel</button></div></form>` : ''}</div>`; }).join('');
}
function recentLog() {
  const since = dayOffset(6), list = (S.learnLog || []).filter(e => e.date >= since);
  if (!list.length) return '';
  return `<section class="box"><h4>Logged recently</h4>${list.map(e => `<div class="chan"><span>${esc(e.title || 'Learning')}<br><small>${esc(dayName(e.date))} · ${e.min} min</small></span><button class="ghost icon" data-unlog="${esc(e.id)}" aria-label="Remove ${e.min} min of ${esc(e.title || 'learning')}">${closeSvg}</button></div>`).join('')}</section>`;
}

function meter() {
  const d = day(today()), b = S.settings.budget * 60;
  $('#mToday').textContent = mins(d.w); $('#mBudget').textContent = S.settings.budget;
  $('#mLearn').textContent = d.l ? `+${mins(d.l)} min learned` : '';
  const bar = $('#mBar'); bar.style.width = Math.min(100, d.w / b * 100) + '%'; bar.classList.toggle('over', d.w > b);
  $('#mLearnBar').style.width = Math.min(100, d.l / b * 100) + '%';
  $('#dateline').textContent = new Date().toLocaleDateString('en-GB', {weekday: 'long', day: 'numeric', month: 'long'});
}
function render() {
  if (!S) return;
  let v = location.hash.slice(1) || 'feed'; if (v === 'later') v = 'list'; if (v === 'discover' || v === 'picks') v = 'feed';
  const view = views[v] ? v : 'feed', tab = view === 'channels' ? 'feed' : view;
  document.querySelectorAll('#nav a').forEach(a => a.toggleAttribute('aria-current', a.hash === '#' + tab));
  const upd = $('#nav a[href="#settings"]'); if (upd) upd.classList.toggle('dot', !!(S.update.latest && S.update.latest.newer));
  // keep typed text in textareas across re-renders
  const keep = {}; ['persona'].forEach(id => { const e = document.getElementById(id); if (e && e.dataset.dirty) keep[id] = e.value; });
  $('#main').innerHTML = views[view]();
  if (view === 'taste') drawTaste();
  Object.entries(keep).forEach(([id, val]) => { const e = document.getElementById(id); if (e) { e.value = val; e.dataset.dirty = 1; } });
  meter();
}

/* ---------- intention dialog ---------- */
const dlg = $('#dlg'); let intent = '';
function ask(vid) {
  const v = lookup(vid) || {vid, title: 'Video'}; const d = day(today()), b = S.settings.budget * 60;
  const after = d.w + (v.dur ? Math.max(0, v.dur - (S.pos[vid] || 0)) : 0), over = d.w >= b, willOver = !over && after > b;
  intent = '';
  $('#dlgBody').innerHTML = `<h3>${esc(v.title)}</h3><p class="sub">${esc(v.channel || '')}${v.dur ? ' · ' + clock(v.dur) : ''}</p>
   ${over ? `<div class="note alert">You've watched ${mins(d.w)} min today; your budget is ${S.settings.budget}. Maybe something from your learning list instead?</div>${learnList(true)}`
     : `<p>Today so far: <b>${mins(d.w)} of ${S.settings.budget} min.</b>${v.dur ? ` After this: about ${mins(after)} min.` : ''}</p>${willOver ? '<div class="note alert">This one takes you over your budget.</div>' : ''}`}
   ${v.why ? `<p class="why">${v.q ? 'Suggested because: ' : 'You saved it because: '}“${esc(v.why)}”</p>` : ''}
   <p class="sub" style="margin:14px 0 0">Why are you watching this? (optional)</p>
   <div class="intents">${['To learn', 'To relax, on purpose', 'Creator I follow', 'Curious about a pick', 'Just bored'].map(t => `<button class="chip" aria-pressed="false" data-intent="${t}">${t}</button>`).join('')}</div>
   <div class="acts"><button class="ghost" data-act="cancel">Not now</button><button class="${over ? 'warn' : 'primary'}" data-go="${esc(vid)}">${over ? 'Watch anyway' : 'Watch'}</button></div>`;
  dlg.showModal();
}

/* ---------- player + tracking ---------- */
let P = null, cur = null, sess = 0, pending = 0, timer = null, apiReady, sid = '';
const loadAPI = () => apiReady || (apiReady = new Promise(res => { window.onYouTubeIframeAPIReady = res; const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s); }));
const curPos = () => { try { return Math.floor(P.getCurrentTime()); } catch (e) { return 0; } };
function flush() {
  if (!pending || !cur) return;
  const secs = pending; pending = 0;
  let dur = 0; try { dur = Math.round(P.getDuration()) || 0; } catch (e) {}
  if (dur && !cur.dur) cur.dur = dur;
  api('watch', {vid: cur.vid, secs, d: today(), sid, t: cur.title, c: cur.channel || '', cid: cur.channelId || '', dur: cur.dur || dur, intent, pos: curPos()}).catch(() => { pending += secs; });
  if (!isWatched(cur.vid)) { S.started = S.started && !Array.isArray(S.started) ? S.started : {}; S.started[cur.vid] = {vid: cur.vid, title: cur.title, channel: cur.channel || '', channelId: cur.channelId || '', dur: cur.dur || dur, at: Date.now() / 1000}; }
}
async function play(vid) {
  cur = lookup(vid) || {vid, title: 'Video', channel: ''}; sess = 0; pending = 0; sid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  $('#pTitle').textContent = cur.title; $('#player').classList.add('on'); $('#budgetHit').style.display = 'none';
  $('#stage').innerHTML = '<div class="frame"><div id="yt"></div></div>';
  await loadAPI();
  P = new YT.Player('yt', {host: 'https://www.youtube-nocookie.com', videoId: vid,
    playerVars: {autoplay: 1, rel: 0, modestbranding: 1, iv_load_policy: 3, playsinline: 1, start: Math.floor(S.pos[vid] || 0), origin: location.origin},
    events: {onStateChange: e => { if (e.data === 0) finish(true); }, onError: e => toast('YouTube error ' + e.data + (e.data === 150 || e.data === 101 ? ': the creator disabled embedding for this video' : ''))}});
  clearInterval(timer); timer = setInterval(tick, 1000); info();
}
function tick() {
  if (!P || !P.getPlayerState || P.getPlayerState() !== 1) return;
  sess++; pending++;
  S.days[today()] = S.days[today()] || {w: 0, l: 0}; const d = S.days[today()]; d.w++;
  const b = S.settings.budget * 60;
  if (d.w >= b) $('#budgetHit').style.display = 'block';
  if (d.w === b && S.settings.hardStop) { P.pauseVideo(); toast('Budget reached. Video paused.'); }
  if (pending >= 15) flush();
  info();
}
function info() { $('#pInfo').textContent = `${cur.channel || ''} · this session ${clock(sess)} · today ${mins(day(today()).w)} / ${S.settings.budget} min`; }
function finish(ended) {
  clearInterval(timer);
  let pct = 0; try { const D = P.getDuration(); pct = D ? P.getCurrentTime() / D : 0; } catch (e) {}
  const done = ended || pct > .92;
  flush();
  api('pos', done ? {vid: cur.vid, done: 1} : {vid: cur.vid, t: curPos()}).catch(() => {});
  if (done) { S.watched[cur.vid] = true; if (S.started) delete S.started[cur.vid]; } else S.pos[cur.vid] = curPos();
  if (sess > 5) S.history.unshift({sid, vid: cur.vid, title: cur.title, channel: cur.channel || '', date: today(), secs: sess, intent});
  try { P.destroy(); } catch (e) {} P = null; // remove the player before YouTube's end screen can show suggestions
  if (ended) {
    $('#stage').innerHTML = `<div class="done"><h2>Done.</h2><p>That was ${mins(sess)} min. Today: ${mins(day(today()).w)} of ${S.settings.budget} min.</p>
     <p style="color:#eee;margin-top:22px">Was it worth your time?</p><div class="acts">${voteBtns(cur)}</div>
     ${S.learn.length ? `<p style="margin-top:28px">Something to do next instead of another video:</p>${learnList(true)}` : ''}
     <div class="acts" style="margin-top:22px"><button class="primary" data-act="close">Back to the list</button></div></div>`;
  } else closePlayer();
}
function closePlayer() { $('#player').classList.remove('on'); $('#stage').innerHTML = ''; render(); }
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); else if (!P) refreshState(); });

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  if (!e.target.closest('.more')) closeMenus();
  const bub = e.target.closest('#tmap .b'); if (bub) { showGenre(+bub.dataset.i); return; }
  if (e.target.closest('#tmap')) { const sv = $('#tmap'); sv.classList.remove('dim'); sv.querySelectorAll('.hot').forEach(x => x.classList.remove('hot')); return; }
  const t = e.target.closest('button,a[data-act]'); if (!t) return; const ds = t.dataset;
  if (t.closest('.menu')) closeMenus();
  if (ds.play) { e.preventDefault(); ask(ds.play); }
  else if (ds.go) { dlg.close(); play(ds.go); }
  else if (ds.intent !== undefined) { intent = ds.intent; t.parentElement.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === t)); }
  else if (ds.vote) {
    const v = lookup(ds.vid) || {vid: ds.vid}; const nv = voteOf(ds.vid) === +ds.vote ? 0 : +ds.vote;
    S.votes = S.votes && !Array.isArray(S.votes) ? S.votes : {};
    if (nv) S.votes[ds.vid] = {v: nv, q: v.q || ''}; else delete S.votes[ds.vid];
    t.parentElement.querySelectorAll('.vote').forEach(b => b.setAttribute('aria-pressed', voteOf(ds.vid) === +b.dataset.vote));
    act('vote', {vid: ds.vid, v: nv, t: v.title || '', c: v.channel || '', cid: v.channelId || '', q: v.q || ''}, {quiet: true, noRender: true});
    if (nv < 0 && !$('#player').classList.contains('on')) toast('Noted. Fewer like this.');
    if (t.getAttribute('role') === 'menuitem') render();
  }
  else if (ds.act === 'cancel') dlg.close();
  else if (ds.act === 'confirmOk') { dlg.close(); const f = onConfirm; onConfirm = null; if (f) f(); }
  else if (ds.act === 'updateCheck') act('updateCheck').then(() => { const u = S.update.latest; if (u) toast(u.newer ? `v${u.version} is available` : 'You\'re up to date'); });
  else if (ds.act === 'updateInstall') { const u = S.update.latest; confirmBox(`Install v${u.version}?`, `A backup of v${esc(S.version)} is saved first, so you can go back anytime. Your data stays as it is. The page reloads when it's done.`, 'Install', () => runUpdate('updateInstall', {})); }
  else if (ds.restore) confirmBox(`Go back to v${ds.ver}?`, `The current version v${esc(S.version)} is saved as a backup first. Your data stays as it is.`, 'Restore', () => runUpdate('updateRestore', {name: ds.restore}));
  else if (ds.act === 'close') closePlayer();
  else if (ds.act === 'refresh') act('refresh');
  else if (ds.act === 'discoverRun') { dlg.close(); location.hash = 'feed'; fSrc = ''; act('discoverRun'); }
  else if (ds.act === 'picksDialog') openPicks();
  else if (ds.act === 'addLater') openAddLater();
  else if (ds.act === 'addLearn') openAddLearn();
  else if (ds.act === 'prompt') {
    t.textContent = 'Preparing…';
    try { promptText = (await api('prompt')).prompt; await navigator.clipboard.writeText(promptText); t.textContent = 'Copied'; toast('Prompt copied. Paste it into a chat with Claude.'); }
    catch (err) { t.textContent = 'Copy prompt'; toast('Copying failed. Try again, or allow clipboard access.'); }
  }
  else if (ds.act === 'discoverManual') { const r = $('#reply').value.trim(); if (!r) { toast('Paste Claude\'s reply first'); return; } dlg.close(); location.hash = 'feed'; fSrc = ''; const j = await act('discoverManual', {reply: r}); if (j) promptText = ''; }
  else if (ds.act === 'persona') { const j = await act('persona', {text: $('#persona').value}); }
  else if (ds.act === 'subsCheck') { busy.subsCheck = true; render(); try { subs = (await api('subsCheck')).subs; } catch (err) { toast(err.message); } busy.subsCheck = false; render(); }
  else if (ds.addsub) { const c = subs.find(x => x.id === ds.addsub); subs = subs.filter(x => x.id !== ds.addsub); act('channelAdd', {id: c.id, title: c.title}); }
  else if (ds.ignoresub) { subs = subs.filter(x => x.id !== ds.ignoresub); act('subsIgnore', {id: ds.ignoresub}, {quiet: true}); }
  else if (ds.clear) act('secrets', {[ds.clear]: ''});
  else if (ds.menu) { const m = t.parentElement, open = !m.classList.contains('open'); closeMenus(); m.classList.toggle('open', open); t.setAttribute('aria-expanded', open); }
  else if (ds.seen) { const acts = t.closest('.acts'); acts.innerHTML = `<span class="ask">Seen it. Was it worth it?</span><button class="vote" data-seenrate="seen-up" data-vid="${esc(ds.seen)}" data-src="${esc(ds.src || '')}" aria-label="Worth it">${thumbSvg(true)}</button><button class="vote down" data-seenrate="seen-down" data-vid="${esc(ds.seen)}" data-src="${esc(ds.src || '')}" aria-label="Not worth it">${thumbSvg(false)}</button><button class="ghost" data-seenrate="seen" data-vid="${esc(ds.seen)}" data-src="${esc(ds.src || '')}">Skip</button>`; }
  else if (ds.seenrate) rate(ds.vid, ds.seenrate, ds.src || '');
  else if (ds.hide) rate(ds.hide, 'hidden', ds.src || '');
  else if (ds.undo) unrate(ds.undo);
  else if (ds.unrate) unrate(ds.unrate);
  else if (ds.gotolist !== undefined) location.hash = 'list';
  else if (ds.unstart) { if (S.started) delete S.started[ds.unstart]; delete S.pos[ds.unstart]; render(); act('startedRemove', {vid: ds.unstart}, {quiet: true}); }
  else if (ds.act === 'guide') openGuide();
  else if (ds.later) { const v = lookup(ds.later); if (v) { const item = {...v}; Object.keys(item).forEach(k => { if (k[0] === '_') delete item[k]; }); S.watchlist.unshift(item);
    if (ds.src === 'feed' || ds.src === 'picks') startLeaving(v.vid, 'Saved to My list', 'later'); else { t.outerHTML = laterBtn(v); toast('Saved to My list'); }
    act('laterAdd', {item}, {quiet: true, noRender: true}); } }
  else if (ds.f) { const cur = ds.f === 'src' ? fSrc : ds.f === 'theme' ? fTheme : fGenre, nv = cur === ds.v ? '' : ds.v;
    if (ds.f === 'src') fSrc = nv; else if (ds.f === 'theme') { fTheme = nv; fGenre = ''; } else fGenre = nv; render(); }
  else if (ds.act === 'searchToggle') { searchOpen = !searchOpen; if (!searchOpen) found = null; render(); if (searchOpen) { const i = $('#searchForm input'); if (i) i.focus(); } }
  else if (ds.act === 'searchClose') { found = null; render(); }
  else if (ds.follow) { const v = lookup(ds.follow); if (v) act('channelAdd', {id: v.channelId, title: v.channel, trial: 1}); }
  else if (ds.dismiss) { const v = lookup(ds.dismiss) || {}; S.dismissed[ds.dismiss] = {t: v.title}; render(); act('dismiss', {vid: ds.dismiss, t: v.title || '', c: v.channel || ''}, {quiet: true}); }
  else if (ds.unlater) act('laterRemove', {vid: ds.unlater});
  else if (ds.unchan) act('channelRemove', {id: ds.unchan});
  else if (ds.keep) act('channelKeep', {id: ds.keep});
  else if (ds.unlearn) act('learnRemove', {id: ds.unlearn});
  else if (ds.log) act('learnLog', {min: +ds.log, d: today(), id: ds.lid || ''});
  else if (ds.logopen !== undefined) { logOpen = ds.logopen; render(); const f = document.querySelector('.logform input'); if (f) f.focus(); }
  else if (ds.unlog) act('learnUnlog', {id: ds.unlog});
});
$('#pClose').onclick = () => P ? finish(false) : closePlayer();
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#player').classList.contains('on') && !dlg.open) P ? finish(false) : closePlayer(); });
document.addEventListener('input', e => {
  if (['persona', 'interests', 'reply'].includes(e.target.id)) e.target.dataset.dirty = 1;
  if (e.target.id === 'chanSearch') { const q = e.target.value.trim().toLowerCase(); document.querySelectorAll('.chan[data-name]').forEach(r => { r.hidden = !!q && !r.dataset.name.includes(q); }); }
});
function closeMenus() { document.querySelectorAll('.more.open').forEach(m => { m.classList.remove('open'); const b = m.querySelector('[data-menu]'); if (b) b.setAttribute('aria-expanded', 'false'); }); }
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(); const b = e.target.closest && e.target.closest('#tmap .b'); if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); showGenre(+b.dataset.i); } });

document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, fd = new FormData(f);
  if (f.id === 'searchForm') { const q = String(fd.get('q')).trim(); if (!q) return; searchQ = q; busy.search = true; render();
    api('search', {q}).then(j => { found = j.items; }).catch(err => toast(err.message)).finally(() => { busy.search = false; render(); }); return; }
  if (f.id === 'laterForm') { dlg.close(); act('laterAdd', {url: fd.get('url'), why: fd.get('why')}); }
  else if (f.id === 'learnForm') { dlg.close(); act('learnAdd', {title: fd.get('title'), url: fd.get('url')}); }
  else if (f.classList.contains('logform')) { const m = Math.round(+fd.get('min')); if (!(m >= 1 && m <= 600)) { toast('Enter between 1 and 600 minutes'); return; } logOpen = ''; act('learnLog', {min: m, d: fd.get('d'), id: f.dataset.lid}); }
  else if (f.id === 'chanForm') act('channelAdd', {q: fd.get('c')});
  else if (f.dataset.secret) { const v = String(fd.get('v')).trim(); if (v) act('secrets', {[f.dataset.secret]: v}).then(j => j && toast('Key saved')); }
});
document.addEventListener('change', async e => {
  const el = e.target;
  if (el.dataset.set) { const k = el.dataset.set; act('settings', {settings: {[k]: el.type === 'checkbox' ? el.checked : el.value}}, {quiet: true, noRender: true}); return; }
  const file = el.files && el.files[0]; if (!file) return; const txt = await file.text();
  if (el.id === 'csv') act('csv', {text: txt});
  if (el.id === 'imp') { try { act('import', {data: JSON.parse(txt)}); } catch (err) { toast('Not a valid backup file'); } }
});
window.addEventListener('hashchange', render);
let resizeT; window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (document.getElementById('tmap')) drawTaste(); }, 200); });

/* ---------- start ---------- */
async function refreshState() { try { S = (await api('state')).state; render(); } catch (e) { toast(e.message); } }
(async () => {
  await refreshState(); if (!S) return;
  const now = Date.now() / 1000;
  if (has('yt') && S.channels.length && now - S.feed.at > 3 * 3600) await act('refresh', {}, {quiet: true});
  if (has('yt') && has('claude') && now - S.discover.at > 7 * 86400) { toast('Making this week\'s picks…'); await act('discoverRun'); }
  if ((S.settings.updateRepo || S.defaultRepo) && now - S.update.checkedAt > 86400) { try { S = (await api('updateCheck')).state; render(); } catch (e) { /* silent: shown when checking by hand */ } }
})();
}
