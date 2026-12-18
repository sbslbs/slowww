{
/* ---------- basics ---------- */
let S = null, busy = {}, subs = null, promptText = '', resortText = '', onConfirm = null;
let lTheme = '', lGenre = '', fSrc = '', fTheme = '', fGenre = '', searchOpen = false, searchQ = '', found = null; // Discover filters and search
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// A day runs from the hour in Settings → Limits (midnight by default) to the same hour the next morning,
// so watching at 1 am still counts for the evening before when the new day starts at 3
const dayNow = () => new Date(Date.now() - ((S && S.settings && +S.settings.dayStart) || 0) * 3600e3);
const today = () => dayNow().toLocaleDateString('sv-SE');
const day = d => (S.days && S.days[d]) || {w: 0, l: 0};
const mins = s => Math.round(s / 60);
const clock = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const ago = iso => { const d = (Date.now() - new Date(iso)) / 864e5, m = Math.floor(d / 30.44);
  if (d < 1) return 'today'; if (d < 2) return 'yesterday'; if (d < 60) return Math.floor(d) + ' days ago'; if (m < 12) return m + ' months ago';
  return plural(Math.floor(m / 12), 'year') + (m % 12 ? ' ' + plural(m % 12, 'month') : '') + ' ago'; };
const sinceS = at => { const h = (Date.now() / 1000 - at) / 3600; return !at ? 'never' : h < 1 ? 'just now' : h < 36 ? Math.round(h) + ' h ago' : Math.round(h / 24) + ' days ago'; };
const thumb = v => `https://i.ytimg.com/vi/${encodeURIComponent(v)}/mqdefault.jpg`;
const toast = (t, undo = '') => { const e = $('#toast'); e.innerHTML = esc(t) + (undo ? `<button data-undo="${esc(undo)}">Undo</button>` : ''); e.classList.toggle('undo', !!undo); e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), undo ? LEAVE_MS : 3200); };
const untoast = () => { const e = $('#toast'); e.classList.remove('on'); clearTimeout(e._t); };
const has = k => S.has && S.has[k];
const isWatched = v => !!(S.watched && S.watched[v]);
const isDismissed = v => !!(S.dismissed && S.dismissed[v]);
const voteOf = v => (S.votes && S.votes[v] && S.votes[v].v) || 0;
const following = cid => S.channels.some(c => c.id === cid);
const lookup = v => (found || []).find(x => x.vid === v) || S.discover.items.find(x => x.vid === v) || S.feed.items.find(x => x.vid === v) || S.watchlist.find(x => x.vid === v) || (S.started && S.started[v]) || S.history.find(x => x.vid === v) || ratedVideo(v);
const ratedVideo = vid => { const r = (S.ratings || []).find(x => x.vid === vid); return r ? {vid, title: r.t, channel: r.c} : undefined; };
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
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  undo: '<path d="M3 4.5v5h5"/><path d="M4.6 14.5A8 8 0 1 0 6.3 6.4L3 9.5"/>',
  share: '<path d="M12 3.5v11"/><path d="M7.8 7.7 12 3.5l4.2 4.2"/><path d="M6 11.5v8h12v-8"/>',
  voice: '<circle cx="12" cy="12" r="8.5"/><path d="M6.5 12c1-2.5 2-2.5 3 0s2 2.5 3 0 2-2.5 3 0 1.5 1.5 2 0"/>',
  minus: '<circle cx="12" cy="12" r="8.5"/><path d="M8.2 12h7.6"/>',
  flag: '<path d="M6.5 21V3"/><path class="disc" d="M6.5 4 18 7.8 6.5 11.6z"/>', // the little flag on a first bike: a channel you're trying
  refresh: '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4.5V9h-4.5"/>',
  bookmark: '<path d="M7 3.5h10a1 1 0 0 1 1 1v16l-6-4-6 4v-16a1 1 0 0 1 1-1z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
  tune: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  unsave: '<path d="M7 3.5h10a1 1 0 0 1 1 1v16l-6-4-6 4v-16a1 1 0 0 1 1-1z"/><path d="m4 3 16 18"/>',
  more: '<circle cx="5.5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18.5" cy="12" r="1.3" fill="currentColor"/>',
};
// rounded thumbs: a fist with the thumb up; down is the same shape turned around
const THUMB = 'M6.5 11C8 10 9.4 8.6 9.9 6.6C10.3 4.9 10.9 3.6 12.2 3.6C13.7 3.6 14.1 5.1 13.7 6.9L13.3 9H17.6C19.1 9 19.7 10.6 18.7 11.6C19.9 12.3 19.9 14 18.7 14.6C19.7 15.4 19.5 17 18.3 17.4C19.1 18.3 18.5 20 17.1 20H10.2C8.1 20 6.5 18.9 6.5 17.4Z';
const thumbSvg = up => `<svg viewBox="0 0 24 24" aria-hidden="true"${up ? '' : ' style="transform:rotate(180deg)"'}><path d="${THUMB}" transform="translate(-1.05 .2)"/></svg>`; // shifted so the shape sits in the middle, turned or not
// two thumbs for "really good": a second one behind, up and to the right
const loveSvg = () => `<svg class="two" viewBox="4.05 -.05 26 24" aria-hidden="true"><path d="${THUMB}" transform="translate(7 -1.2)"/><path class="front" d="${THUMB}" transform="translate(1 1.5)"/></svg>`;
// "okay": the same thumb turned on its side
const midSvg = () => `<svg viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(90deg)"><path d="${THUMB}" transform="translate(-1.05 .2)"/></svg>`;
const RATE = [[-1, 'Not worth it', thumbSvg(false), ' down'], [0.5, 'Okay', midSvg(), ' mid'], [1, 'Worth it', thumbSvg(true), ''], [2, 'Really good', loveSvg(), ' love']]; // from worst to best
// one rounded control with three parts
const rateBar = attr => `<span class="rate" role="group" aria-label="Was it worth it?">${RATE.map(([n, label, svg, cls]) => `<button class="vote${cls}" ${attr(n)} aria-label="${label}" title="${label}">${svg}</button>`).join('')}</span>`;
const voteBtns = v => { const cur = voteOf(v.vid); return rateBar(n => `data-vote="${n}" data-vid="${esc(v.vid)}" aria-pressed="${cur === n}"`); };

/* ---------- cards ---------- */
// A video that was just saved, unsaved or hidden with a button on its card stays a few seconds: that button turns active and a
// thin line runs out under it (tap again to undo), then the card fades out. Actions from the ⋯ menu fade the card out at once
// and show a short note with Undo; nothing is sent until that note is gone.
const leaving = {};
const curView = () => { const h = location.hash.slice(1) || 'feed'; return ['list', 'later'].includes(h) ? 'list' : ['feed', 'discover', 'picks', ''].includes(h) ? 'feed' : h; };
const here = lv => lv && lv.where === curView(); // the line and the fade show only in the list where you tapped
let rating = '';
const savePend = {}; // Continue watching: vid → {to: save or not, start, timer} // the Continue watching video whose thumbs are open
const LEAVE_MS = 3000;
const inList = v => S.watchlist.some(x => x.vid === v);
const visible = v => leaving[v.vid] || (!isWatched(v.vid) && !isDismissed(v.vid) && voteOf(v.vid) >= 0);
const cardDot = v => { const T = S.taste, gs = genresOf(v).map(id => T.genres.find(g => g.id === id)).filter(Boolean); if (!gs.length) return '<span class="cdot" title="newcomer: not sorted into your taste yet"><i class="gdot" style="background:var(--unsorted)"></i></span>'; // grey, like unsorted time in the bars
  const thById = Object.fromEntries(T.themes.map(t => [t.id, t])); return `<span class="cdot" title="${esc(gs.map(g => g.label).join(', '))}">${genreDot(gs[0], thById)}</span>`; };
const card = (v, extra = '', why = '', label = 'Watch') => {
  const lv = leaving[v.vid]; if (lv && lv.gone && lv.kind !== 'unstart') return '';
  const d = durOf(v), p = S.pos[v.vid] || 0, pc = pct(v);
  return `<article class="card${why ? ' hasnote' : ''}${lv && lv.fade && here(lv) ? ' fadeout' : ''}" data-vid="${esc(v.vid)}">
  <button class="thumb" data-play="${esc(v.vid)}" aria-label="${label} ${esc(v.title)}"><img src="${thumb(v.vid)}" alt="" loading="lazy">${why ? '<span class="qmark" aria-hidden="true">“</span>' : ''}${d ? `<span class="dur">${clock(d)}</span>` : ''}${pc ? `<i class="prog" style="width:${pc.toFixed(1)}%"></i>` : ''}</button>
  <div><h3>${esc(v.title)}</h3><p>${cardDot(v)}${esc(v.channel || '')}${flagMark(v)}${v.published ? ' · ' + ago(v.published) : ''}${p && d ? ' · ' + Math.max(1, mins(d - p)) + ' min left' : p ? ' · resume at ' + clock(p) : ''}</p>
  <div class="acts"><button class="primary" data-play="${esc(v.vid)}">${label}</button>${extra}</div>${why ? `<p class="why">${esc(why)}</p>` : ''}</div></article>`;
};
const onSaved = () => location.hash.startsWith('#list');
const pendBar = (lv = {}) => `<i class="countdown" style="animation-duration:${LEAVE_MS}ms;animation-delay:-${Math.min(LEAVE_MS, Date.now() - (lv.start || Date.now()))}ms"></i>`; // picks up where it was after a re-render
// Save (in Discover) and Saved (in Saved) keep their words; the bookmark shows the state and hovering shows what a tap does.
// The tapped button turns active with a thin line under it (tap again to undo); the other buttons stay as they are.
// In Saved the button says Remove (the filled bookmark shows it's saved); in Continue watching it's a plain Save toggle.
const laterBtn = (v, src = '') => {
  const lv = leaving[v.vid], vid = esc(v.vid);
  if (src === 'cont') { const p = savePend[v.vid]; // Continue watching: the video stays, so after the line the button just switches
    if (p) return `<button class="act active${p.to ? ' on' : ''} pending" data-savecancel="${vid}" title="Undo">${ico(I.bookmark)}<span>${p.to ? 'Save' : 'Remove'}</span>${pendBar(p)}</button>`;
    return inList(v.vid) ? `<button class="act on" data-savetoggle="${vid}" title="Remove from Saved">${ico(I.bookmark)}<span>Remove</span></button>`
      : `<button class="act" data-savetoggle="${vid}" title="Save for later">${ico(I.bookmark)}<span>Save</span></button>`; }
  if (lv && lv.kind === 'unlater' && !here(lv)) return `<button class="act" data-later="${vid}" data-src="${src}" title="Save for later">${ico(I.bookmark)}<span>Save</span></button>`; // already back in Discover
  if (lv && lv.kind === 'unlater') return `<button class="act active pending" data-undo="${vid}" title="Undo">${ico(I.bookmark)}<span>Remove</span>${pendBar(lv)}</button>`;
  if (lv && lv.kind === 'later' && here(lv)) return `<button class="act active on pending" data-undo="${vid}" title="Undo">${ico(I.bookmark)}<span>Save</span>${pendBar(lv)}</button>`;
  if (inList(v.vid)) return `<button class="act on" data-unsave="${vid}" data-src="${src}" title="Remove from Saved">${ico(I.bookmark)}<span>${src === 'list' ? 'Remove' : 'Saved'}</span></button>`;
  return `<button class="act" data-later="${vid}" data-src="${src}" title="Save for later">${ico(I.bookmark)}<span>Save</span></button>`;
};
const xBtn = (v, src) => leaving[v.vid] && leaving[v.vid].kind === 'hidden'
  ? `<button class="act active pending" data-undo="${esc(v.vid)}" title="Undo">${ico(I.x)}<span>Not interested</span>${pendBar(leaving[v.vid])}</button>`
  : `<button class="act" data-hide="${esc(v.vid)}" data-src="${src}" title="Not interested">${ico(I.x)}<span>Not interested</span></button>`;
// ⋯ on a card: try the channel, and depending on the list: rate, save, remove, not interested. No menu when it would be empty
// Share: the phone's share sheet where there is one, otherwise the link is copied
function shareVideo(vid) { const v = lookup(vid) || {vid}, url = 'https://www.youtube.com/watch?v=' + vid;
  if (navigator.share) navigator.share({title: v.title || 'A video', url}).catch(() => {});
  else navigator.clipboard.writeText(url).then(() => toast('Link copied'), () => toast(url)); }
const shareItem = v => mi(ico(I.share), 'Share', `data-share="${esc(v.vid)}"`);
// Rate (in every list): the thumbs take the place of the buttons, a round arrow closes them. It only rates: the video stays where it is
const rateItem = v => mi(thumbSvg(true), 'Rate', `data-rateopen="${esc(v.vid)}"`);
const rateRow = v => `${voteBtns(v)}<button class="act icononly rateback" data-ratedone="1" aria-label="Done" title="Done">${ico(I.undo)}</button>`;
// Language filter (Discover and Saved): a small round chip with a voice wave; pick a language from its menu to narrow the list.
// A video's language comes from YouTube or its title; when neither says, the language its channel's other videos are in.
let langF = {feed: '', list: ''}; try { langF = {...langF, ...JSON.parse(localStorage.getItem('slowww.lang') || '{}')}; } catch (e) {}
const langName = c => { try { return new Intl.DisplayNames(['en'], {type: 'language'}).of(c).toLowerCase(); } catch (e) { return c; } }; // lowercase, like the theme chips
// The filter row: the language chip sits before the scrolling chips, so its menu isn't clipped by the scroller on phones
const filterRow = (lchip, chips) => lchip || chips ? `<div class="frow">${lchip}${chips ? `<div class="filters" role="group" aria-label="Filter">${chips}</div>` : ''}</div>` : '';
function chanLangs() { const cnt = {}; [...S.feed.items, ...(S.discover.items || []), ...S.watchlist, ...Object.values(S.started || {})].forEach(v => { if (v.lang && v.channelId) { const c = cnt[v.channelId] = cnt[v.channelId] || {}; c[v.lang] = (c[v.lang] || 0) + 1; } });
  return Object.fromEntries(Object.entries(cnt).map(([k, c]) => [k, Object.entries(c).sort((a, b) => b[1] - a[1])[0][0]])); }
let chanLangMap = {};
const langOf = v => v.lang || chanLangMap[v.channelId] || '';
const byLang = (list, view) => langF[view] ? list.filter(v => langOf(v) === langF[view]) : list;
function langChip(items, view) {
  const n = {}; items.forEach(v => { const l = langOf(v); if (l) n[l] = (n[l] || 0) + 1; });
  const langs = Object.keys(n).sort((a, b) => n[b] - n[a]), cur = langF[view];
  if (langs.length < 2 && !cur) return '';
  return `<div class="more lmore"><button class="chip lchip" data-menu="1" aria-haspopup="true" aria-expanded="false" aria-pressed="${!!cur}" aria-label="Language${cur ? ': ' + langName(cur) : ''}" title="Language">${ico(I.voice)}${cur ? `<span>${esc(langName(cur))}</span>` : ''}</button>
    <div class="menu" role="menu"><button role="menuitem" class="mi${cur ? '' : ' cur'}" data-lang="" data-lv="${view}"><span>all languages</span></button>${langs.map(l => `<button role="menuitem" class="mi${cur === l ? ' cur' : ''}" data-lang="${esc(l)}" data-lv="${view}"><span>${esc(langName(l))}</span><span class="cnt">${n[l]}</span></button>`).join('')}</div></div>`;
}
const mi = (icon, label, attrs) => `<button role="menuitem" class="mi" ${attrs}>${icon}<span>${label}</span></button>`; // a menu item with its symbol
// Try channel: a button for channels you don't follow. The tapped button gets the line (tap again to undo); then the button
// goes and a small flag sits after the channel's name for as long as you're trying it. Stop trying from ⋯ or Manage channels.
const tryPend = {}; // channel id → {vid, title, start, timer}, until the line has run out
const trying = v => { const c = v.channelId && S.channels.find(x => x.id === v.channelId); return !!(c && c.trial); };
const flagMark = v => { if (!trying(v)) return ''; const c = S.channels.find(x => x.id === v.channelId), left = Math.max(1, Math.ceil(21 - (Date.now() / 1000 - c.trial) / 86400));
  return `<span class="tflag" title="Trying this channel · ${left} day${left === 1 ? '' : 's'} left" aria-label="Trying this channel">${ico(I.flag)}</span>`; };
const tryBtn = v => { const p = v.channelId && tryPend[v.channelId];
  if (p) return `<button class="act active on pending" data-trycancel="${esc(v.channelId)}" title="Undo">${ico(I.flag)}<span>Try channel</span>${pendBar(p)}</button>`;
  return !v.channelId || following(v.channelId) ? '' : `<button class="act" data-follow="${esc(v.vid)}" data-btn="1" title="Follow for three weeks, then decide">${ico(I.flag)}<span>Try channel</span></button>`; };
function startTry(v, quiet) {
  const cid = v.channelId; if (!cid || tryPend[cid]) return;
  const p = tryPend[cid] = {vid: v.vid, title: v.channel || 'this channel', start: Date.now(), timer: setTimeout(() => {
    if (tryPend[cid] !== p) return; delete tryPend[cid];
    const b = document.querySelector('.done [data-trycancel]'); if (b) b.remove(); // the end screen isn't redrawn
    if (!following(cid)) S.channels.push({id: cid, title: v.channel || '', trial: Math.round(Date.now() / 1000)});
    render(); act('channelAdd', {id: cid, title: v.channel, trial: 1}, {quiet: true, noRender: true});
  }, LEAVE_MS)};
  if (quiet) toast(`Trying ${p.title} for three weeks`, 'try:' + cid);
  const b = document.querySelector(`.done [data-follow="${CSS.escape(v.vid)}"]`);
  if (b) b.outerHTML = tryBtn(v); else render();
}
function cancelTry(cid) { const p = tryPend[cid]; if (!p) return; clearTimeout(p.timer); delete tryPend[cid];
  const b = document.querySelector('.done [data-trycancel]'); if (b) b.outerHTML = tryBtn(lookup(p.vid) || cur || {vid: p.vid, channelId: cid}); else render(); untoast(); }
function moreMenu(v, items = [], withTry = true) {
  const list = [...items]; if (withTry && v.channelId && !following(v.channelId) && !tryPend[v.channelId]) list.unshift(mi(ico(I.flag), 'Try channel', `data-follow="${esc(v.vid)}"`));
  if (trying(v)) list.push(mi(ico(I.flag), 'Stop trying', `data-untry="${esc(v.channelId)}"`));
  return list.length ? `<div class="more"><button class="act icononly" data-menu="1" aria-haspopup="true" aria-expanded="false" aria-label="More" title="More">${ico(I.more)}</button><div class="menu" role="menu">${list.join('')}</div></div>` : '';
};
const discoverActs = (v, src) => rating === v.vid ? rateRow(v) : laterBtn(v, src) + xBtn(v, src) + moreMenu(v, [rateItem(v), shareItem(v)]);

/* Discover: channel videos and picks in one list, ordered by when they arrived.
 * Channel videos arrive when they're published; picks arrive with their round and are spread over
 * the following week (strongest first), so they mix in with new uploads instead of piling up on top. */
// a video's micro-genres, the same way everywhere (cards, bars, lists, the sheet): the genre it was found for,
// the genre Claude filed the video itself under, the genre of the same video in Discover, then its channel's genres
function genresOf(v) {
  const G = S.taste.genres, ok = id => id && G.some(g => g.id === id);
  if (ok(v.g)) return [v.g];
  const byVid = v.vid ? G.filter(g => (g.vids || []).includes(v.vid)) : [];
  if (byVid.length) return byVid.map(g => g.id);
  const d = v.vid && S.discover.items.find(x => x.vid === v.vid && ok(x.g));
  if (d) return [d.g];
  const cid = v.channelId || cidOf({cid: v.cid, channel: v.channel});
  return cid ? G.filter(g => (g.cids || []).includes(cid)).map(g => g.id) : [];
}
const tagThemes = v => { const gs = genresOf(v); return {...v, _g: gs, _t: [...new Set(gs.flatMap(id => (S.taste.genres.find(g => g.id === id) || {themes: []}).themes))]}; };
// theme chips, then micro-genre chips once a theme is picked; a picked chip hides its siblings until it's tapped again
function themeChips(list, theme, genre, fT, fG) {
  const T = S.taste, thById = Object.fromEntries(T.themes.map(t => [t.id, t])), gById = Object.fromEntries(T.genres.map(g => [g.id, g]));
  const themes = T.themes.filter(t => list.some(v => v._t.includes(t.id)));
  const inTheme = theme ? list.filter(v => v._t.includes(theme)) : list;
  const genres = theme ? T.genres.filter(g => g.themes.includes(theme) && inTheme.some(v => v._g.includes(g.id))) : [];
  const chip = (f, id, label, dot, on) => `<button class="chip fchip" data-f="${f}" data-v="${esc(id)}" aria-pressed="${on}">${dot}${esc(label)}</button>`;
  const tdot = t => `<i class="gdot" style="background:${themeCol(t.color)}"></i>`;
  return [
    ...(theme && thById[theme] ? [chip(fT, theme, thById[theme].label, tdot(thById[theme]), true)] : themes.length > 1 ? themes.map(t => chip(fT, t.id, t.label, tdot(t), false)) : []),
    ...(genre && gById[genre] ? [chip(fG, genre, gById[genre].label, genreDot(gById[genre], thById), true)] : genres.length > 1 ? genres.map(g => chip(fG, g.id, g.label, genreDot(g, thById), false)) : []),
  ];
}
const applyThemeFilter = (list, theme, genre) => list.filter(v => (!theme || v._t.includes(theme)) && (!genre || v._g.includes(genre)));
function discoverItems() {
  const T = S.taste, byCid = {}, gThemes = Object.fromEntries(T.genres.map(g => [g.id, g.themes]));
  T.genres.forEach(g => (g.cids || []).forEach(c => (byCid[c] = byCid[c] || []).push(g.id)));
  const shown = v => { const lv = leaving[v.vid]; return visible(v) && (!inList(v.vid) || (lv && (lv.where === 'feed' || lv.kind === 'unlater'))); };
  const tag = (v, src, key, gs) => ({...v, _src: src, _key: key, _g: gs, _t: [...new Set(gs.flatMap(g => gThemes[g] || []))]});
  const ch = S.feed.items.filter(shown).slice(0, S.settings.feedSize).map(v => tag(v, 'ch', Date.parse(v.published) / 1000 || 0, byCid[v.channelId] || []));
  const P = S.discover.items, gap = Math.min(86400, 7 * 86400 / Math.max(1, P.length));
  const picks = P.map((v, i) => [v, i]).filter(([v]) => shown(v)).map(([v, i]) => tag(v, 'pick', S.discover.at - i * gap, v.g && gThemes[v.g] ? [v.g] : (byCid[v.channelId] || [])));
  return [...ch, ...picks].sort((a, b) => b._key - a._key);
}
// channels you haven't watched in three months (or never, since they were added three months ago)
function quietChannels() {
  const now = Date.now() / 1000, last = {}, seen = S.chanSeen && !Array.isArray(S.chanSeen) ? S.chanSeen : {};
  S.history.forEach(h => { const t = Date.parse(h.date + 'T12:00') / 1000 || 0; [h.cid, 'n:' + (h.channel || '').toLowerCase()].forEach(k => { if (k) last[k] = Math.max(last[k] || 0, t); }); });
  return S.channels.filter(c => !c.trial && !c.missing).map(c => [c, Math.max(seen[c.id] || 0, last[c.id] || 0, last['n:' + (c.title || '').toLowerCase()] || 0)])
    .filter(([c, w]) => Math.max(w, c.kept || 0, c.added || now) < now - 90 * 86400).sort((a, b) => a[1] - b[1]);
}
const trialDue = () => S.channels.filter(c => c.trial && Date.now() / 1000 - c.trial > 21 * 86400);
/* ---------- taste map ----------
 * Theme areas are metaball shapes around their micro-genres; genres in two themes sit in the overlap
 * as yin-yang bubbles. Colors come from the chosen colorway; micro-genres share their theme's color. */
// readable text on a color: white where it holds up, dark on light colors
const lumOf = h => { const f = c => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }; const n = parseInt(h.slice(1), 16); return .2126 * f(n >> 16 & 255) + .7152 * f(n >> 8 & 255) + .0722 * f(n & 255); };
const textOn = (...hex) => hex.every(h => 1.05 / (lumOf(h) + .05) >= 2.6) ? '#fff' : '#16171a';
const themeCol = hex => hex; // themes already carry their colorway's color
const genreCol = themeCol; // micro-genres share their theme's color and brightness
// shapes: a circle is a micro-genre, a diamond is a channel, both in the micro-genre's colors (the dots in Why you watched are taps, so they stay round)
const chanMark = (g, thById) => { if (!g) return '<i class="cdia" style="background:var(--unsorted)"></i>'; const c = g.themes.map(t => genreCol(thById[t].color)); return `<i class="cdia" style="background:${c[1] ? `linear-gradient(45deg,${c[0]} 50%,${c[1]} 50%)` : c[0]}"></i>`; };
const diaBg = t => !t ? 'var(--unsorted)' : t.includes('+') ? `linear-gradient(45deg,${t.split('+').slice(0, 2).map(x => themeColor(x)).join(' 50%,')} 50%)` : themeColor(t);
const genreDot = (g, thById) => { const c = g.themes.map(t => genreCol(thById[t].color)); return `<i class="gdot" style="background:${c[1] ? `conic-gradient(${c[1]} 0 50%,${c[0]} 0 100%)` : c[0]}"></i>`; };
let tmapNodes = [];
// theme outline sits TPAD outside its bubbles; bubbles keep 3 × TPAD apart, so between two themes bubble, outline, outline, bubble are evenly spaced
const TPAD = 10;
// Order the themes around the circle so themes that share micro-genres sit next to each other: fewer long bridges between areas
function themeOrder(G, keys) {
  if (keys.length < 4) return keys;
  const pairs = G.filter(g => g.themes.length === 2).map(g => [keys.indexOf(g.themes[0]), keys.indexOf(g.themes[1])]).filter(([a, b]) => a >= 0 && b >= 0);
  if (!pairs.length) return keys;
  const n = keys.length, pos = new Array(n); let best = null, bestCost = Infinity;
  const perm = (arr, k) => { if (k === n) { arr.forEach((t, i) => pos[t] = i); let c = 0; for (const [a, b] of pairs) { const d = Math.abs(pos[a] - pos[b]); c += Math.min(d, n - d) ** 2; } if (c < bestCost) { bestCost = c; best = arr.slice(); } return; }
    for (let i = k; i < n; i++) { [arr[k], arr[i]] = [arr[i], arr[k]]; perm(arr, k + 1); [arr[k], arr[i]] = [arr[i], arr[k]]; } };
  perm([...Array(n).keys()], 1); // the first theme stays put; the rest are tried in every order
  return best.map(i => keys[i]);
}
function tasteLayout(G, keys, narrow) {
  keys = themeOrder(G, keys);
  const cx = 340, cy = 240, th = {};
  keys.forEach((k, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / keys.length; th[k] = {x: cx + Math.cos(a) * 160, y: cy + Math.sin(a) * 160}; }); // one layout for phone and computer: the picture just scales
  const N = G.map((g, i) => ({...g, x: g.themes.reduce((s, k) => s + th[k].x, 0) / g.themes.length + Math.cos(i * 2.4) * 18, y: g.themes.reduce((s, k) => s + th[k].y, 0) / g.themes.length + Math.sin(i * 2.4) * 18, r: minRadius(g.label, 17 + g.strength * 5.5)}));
  const IT = 700;
  for (let it = 0; it < IT; it++) { const a = 1 - it / IT;
    keys.forEach(k => { const m = N.filter(n => n.themes.includes(k)); if (!m.length) return; th[k].x = m.reduce((s, n) => s + n.x, 0) / m.length; th[k].y = m.reduce((s, n) => s + n.y, 0) / m.length; });
    if (it > IT * 0.3) keys.forEach(k => { // keep each theme in one piece: pull the closest pairs of its bubbles together until they touch
      const m = N.filter(n => n.themes.includes(k)); if (m.length < 2) return; const inT = [m[0]];
      while (inT.length < m.length) { let best = null; for (const p of inT) for (const q of m) { if (inT.includes(q)) continue; const d = Math.hypot(q.x - p.x, q.y - p.y) - p.r - q.r; if (!best || d < best[2]) best = [p, q, d]; }
        const [p, q, gap] = best; inT.push(q); const want = 3 * TPAD - 2; if (gap > want) { const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1, f = (gap - want) * 0.06; p.x += dx / d * f; p.y += dy / d * f; q.x -= dx / d * f; q.y -= dy / d * f; } }
    });
    N.forEach(n => { const tx = n.themes.reduce((s, k) => s + th[k].x, 0) / n.themes.length, ty = n.themes.reduce((s, k) => s + th[k].y, 0) / n.themes.length, k2 = .05 * a * (.6 + n.strength * .12); n.x += (tx - n.x) * k2; n.y += (ty - n.y) * k2; n.x += (cx - n.x) * (narrow ? .0018 : .0025); n.y += (cy - n.y) * (narrow ? .0025 : .0018); });
    for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) { const p = N[i], q = N[j], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1, m = p.r + q.r + 3 * TPAD - d; if (m > 0) { const ux = dx / d * m / 2, uy = dy / d * m / 2; p.x -= ux; p.y -= uy; q.x += ux; q.y += uy; } } }
  return N;
}
function tasteBlobs(N, keys, box) {
  const PAD = TPAD, S2 = 4, [x0, y0, w, h] = box, nx = Math.ceil(w / S2) + 1, ny = Math.ceil(h / S2) + 1, out = {};
  for (const k of keys) {
    const m = N.filter(n => n.themes.includes(k)).map(n => ({x: n.x, y: n.y, R: n.r + PAD})), f = new Float32Array(nx * ny);
    // A theme is one area. Like Bubble Sets (Collins, Collins & Carpendale, 2009): join its bubbles along a spanning tree that avoids
    // other bubbles, and where a link would still cross one, bend it around that bubble. The links become thin necks of the area.
    const others = N.filter(n => !n.themes.includes(k));
    const hit = (ax, ay, bx, by) => { let o = null, od = Infinity; for (const n of others) { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((n.x - ax) * dx + (n.y - ay) * dy) / (dx * dx + dy * dy || 1))), px = ax + t * dx, py = ay + t * dy;
      if (Math.hypot(n.x - px, n.y - py) < n.r + PAD * 1.6 && t > 0.02 && t < 0.98) { const d = Math.hypot(px - ax, py - ay); if (d < od) { od = d; o = {n, px, py}; } } } return o; };
    const route = (ax, ay, bx, by, depth = 0) => { const o = depth < 3 && hit(ax, ay, bx, by); if (!o) return [[ax, ay, bx, by]];
      let ux = o.px - o.n.x, uy = o.py - o.n.y, l = Math.hypot(ux, uy); if (l < 1) { ux = -(by - ay); uy = bx - ax; l = Math.hypot(ux, uy) || 1; }
      const wx = o.n.x + ux / l * (o.n.r + PAD * 2.6), wy = o.n.y + uy / l * (o.n.r + PAD * 2.6); return [...route(ax, ay, wx, wy, depth + 1), ...route(wx, wy, bx, by, depth + 1)]; };
    const cost = (a, b) => Math.hypot(b.x - a.x, b.y - a.y) + (hit(a.x, a.y, b.x, b.y) ? 260 : 0); // prefer links that cross nothing
    const necks = [], inT = [0]; while (m.length && inT.length < m.length) { let best = null;
      inT.forEach(a => m.forEach((c, b) => { if (inT.includes(b)) return; const d = cost(m[a], c); if (!best || d < best[2]) best = [a, b, d]; }));
      inT.push(best[1]); const A = m[best[0]], Bc = m[best[1]];
      if (Math.hypot(Bc.x - A.x, Bc.y - A.y) > A.R + Bc.R - PAD) route(A.x, A.y, Bc.x, Bc.y).forEach(([ax, ay, bx, by]) => necks.push({ax, ay, bx, by, R: Math.min(A.R, Bc.R) * .42})); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const px = x0 + i * S2, py = y0 + j * S2; let v = 0; for (const c of m) { const q = ((px - c.x) ** 2 + (py - c.y) ** 2) / (c.R * c.R * 2.4); if (q < 1) v += (1 - q) ** 2; }
      for (const n of necks) { const dx = n.bx - n.ax, dy = n.by - n.ay, t = Math.max(0, Math.min(1, ((px - n.ax) * dx + (py - n.ay) * dy) / (dx * dx + dy * dy))), q = ((px - n.ax - t * dx) ** 2 + (py - n.ay - t * dy) ** 2) / (n.R * n.R * 2.4); if (q < 1) v = Math.max(v, (1 - q) ** 2); }
      f[j * nx + i] = v; }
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
  const narrow = false, PAD = TPAD, N = tasteLayout(T.genres, keys, narrow);
  tmapNodes = N;
  // working area for the outlines; the final view is cropped to what's drawn
  const mx = 40, my = 40;
  const x0 = Math.min(...N.map(n => n.x - n.r)) - mx, x1 = Math.max(...N.map(n => n.x + n.r)) + mx;
  const y0 = Math.min(...N.map(n => n.y - n.r)) - my, y1 = Math.max(...N.map(n => n.y + n.r)) + my;
  const box = [x0, y0, x1 - x0, y1 - y0], B = tasteBlobs(N, keys, box), gx = N.reduce((s, n) => s + n.x, 0) / N.length, gy = N.reduce((s, n) => s + n.y, 0) / N.length;
  let o = '';
  const ext = [Infinity, Infinity, -Infinity, -Infinity], grow = (a, b, c, d) => { ext[0] = Math.min(ext[0], a); ext[1] = Math.min(ext[1], b); ext[2] = Math.max(ext[2], c); ext[3] = Math.max(ext[3], d); };
  for (const k of keys) { const loops = B[k]; if (!loops.length) continue; const tc = themeCol(thById[k].color);
    const d = loops.map(p => 'M' + p.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join('L') + 'Z').join('');
    o += `<g class="th" data-t="${esc(k)}"><path d="${d}" fill="${tc}" fill-opacity=".12" stroke="${tc}" stroke-opacity=".75" stroke-width="1.3" stroke-linejoin="round"/></g>`;
    loops.flat().forEach(p => grow(p[0], p[1], p[0], p[1]));
  }
  N.forEach((n, i) => { const c1 = genreCol(thById[n.themes[0]].color), c2 = n.themes[1] ? genreCol(thById[n.themes[1]].color) : null, x = n.x, y = n.y, r = n.r, h = r / 2;
    const shape = c2 ? `<circle cx="${x}" cy="${y}" r="${r}" fill="${c2}"/><path d="M${x},${y - r}A${r},${r} 0 0 0 ${x},${y + r}A${h},${h} 0 0 0 ${x},${y}A${h},${h} 0 0 1 ${x},${y - r}Z" fill="${c1}"/>` : `<circle cx="${x}" cy="${y}" r="${r}" fill="${c1}"/>`;
    const ring = n.status === 'new' ? `<circle cx="${x}" cy="${y}" r="${r + 4}" fill="none" stroke="currentColor" stroke-opacity=".8" stroke-width="1.4" stroke-dasharray="3 3"/>` : '';
    const {lines, fs} = fitLabel(n.label, r), lh = fs * 1.15, tc = textOn(thById[n.themes[0]].color, ...(n.themes[1] ? [thById[n.themes[1]].color] : []));
    o += `<g class="b" data-i="${i}" tabindex="0" role="button" aria-label="${esc(n.label)}" opacity="${n.status === 'dormant' ? .42 : 1}">${ring}${shape}${lines.map((ln, j) => `<text x="${x}" y="${(y + (j - (lines.length - 1) / 2) * lh + fs * .35).toFixed(1)}" text-anchor="middle" font-size="${fs}" font-weight="500" fill="${tc}">${esc(ln)}</text>`).join('')}</g>`; });
  const m = 10;
  svg.setAttribute('viewBox', [ext[0] - m, ext[1] - m, ext[2] - ext[0] + 2 * m, ext[3] - ext[1] + 2 * m].map(v => v.toFixed(1)).join(' '));
  svg.innerHTML = o;
}
let tOpen = '', tOpenT = ''; // the micro-genre whose details are open in the list, and under which theme
// an open micro-genre: when it started and how it's going, then its channels
function genreDetail(n) {
  const chans = [...(n.channels || [])].sort((a, b) => a.localeCompare(b, undefined, {sensitivity: 'base'})), mark = chanMark(n, Object.fromEntries(S.taste.themes.map(t => [t.id, t])));
  return `<div class="tdetail"><p>${n.status === 'new' ? 'new' : 'since ' + esc(n.since)} · ${n.nc} channel${n.nc === 1 ? '' : 's'} · ${esc(n.status === 'dormant' ? 'dormant' : n.trend)}${n.w ? ` · you asked for ${wLabel[n.w]}` : ''}</p>${chans.length ? `<ul class="tchans">${chans.map(c => `<li title="${esc(c)}">${mark}<span>${esc(c)}</span></li>`).join('')}</ul>` : ''}</div>`;
}
function tasteList() {
  const T = S.taste, thById = Object.fromEntries(T.themes.map(t => [t.id, t]));
  return T.themes.map(t => { const gs = T.genres.filter(g => g.themes.includes(t.id)).sort((a, b) => b.strength - a.strength); if (!gs.length) return '';
    return `<div class="tgroup"><h5><i style="background:${themeCol(t.color)}"></i>${esc(t.label)}</h5>${gs.map(g => { const open = tOpen === g.id && tOpenT === t.id; return `<button class="trow${open ? ' open' : ''}" data-gopen="${esc(g.id)}" data-gt="${esc(t.id)}" aria-expanded="${open}">${genreDot(g, thById)}<span>${esc(g.label)}</span>${g.status === 'new' || g.status === 'dormant' ? `<em>${g.status}</em>` : ''}</button>${open ? genreDetail(g) : ''}`; }).join('')}</div>`; }).join('');
}
// highlight a micro-genre on the map: it and its themes stay bright, the rest fades
function markGenre(id) {
  const svg = document.getElementById('tmap'); if (!svg) return;
  svg.querySelectorAll('.hot').forEach(e => e.classList.remove('hot'));
  const i = tmapNodes.findIndex(m => m.id === id), n = tmapNodes[i];
  svg.classList.toggle('dim', !!n); if (!n) return;
  svg.querySelector(`.b[data-i="${i}"]`).classList.add('hot');
  n.themes.forEach(k => svg.querySelectorAll(`.th[data-t="${CSS.escape(k)}"]`).forEach(e => e.classList.add('hot')));
}
function openGenre(id, fromMap, theme = '') {
  const g = S.taste.genres.find(x => x.id === id), t = theme || (g ? g.themes[0] : '');
  if (!fromMap && tOpen === id && tOpenT === t) { tOpen = ''; tOpenT = ''; } else { tOpen = g ? id : ''; tOpenT = g ? t : ''; }
  const list = $('#tlist'); if (list) list.innerHTML = tasteList();
  markGenre(tOpen);
  if (fromMap) { const row = document.querySelector(`.trow[data-gopen="${CSS.escape(id)}"][data-gt="${CSS.escape(tOpenT)}"]`); if (row) { const r = row.getBoundingClientRect(); if (window.innerWidth < 1140 || r.top < 60 || r.bottom > window.innerHeight - 20) row.scrollIntoView({behavior: 'smooth', block: 'center'}); } }
}

/* end of the day: once today's budget is used up, Discover rests until tomorrow (unless asked) */
const moreKey = 'slowww.more';
const moreToday = () => { try { return localStorage.getItem(moreKey) === today(); } catch { return false; } };
const dayEnd = () => `<div class="dayend"><b>That's it for today</b><p>${mins(day(today()).w)} min of ${S.settings.budget} min watched. New videos will be here tomorrow.</p><button class="ghost" data-act="moreToday">Show the list anyway</button></div>`;
const views = {
feed() {
  const d = S.discover, run = busy.discoverRun || busy.discoverManual, due = trialDue();
  const working = busy.refresh || run;
  const head = `<div class="headrow"><h2>Discover</h2><div class="tools">
    <button class="iconbtn" data-act="searchToggle" title="Search for a video" aria-label="Search for a video" aria-expanded="${searchOpen}">${ico(I.search)}</button>
    <div class="more"><button class="iconbtn" data-menu="1" aria-haspopup="true" aria-expanded="false" title="Refresh" aria-label="Refresh" ${working ? 'disabled' : ''}>${working ? '<span class="busy"></span>' : ico(I.refresh)}</button>
     <div class="menu stack" role="menu"><button role="menuitem" data-act="refresh">Check your channels<span>checked ${sinceS(S.feed.at)}</span></button><button role="menuitem" data-act="picksDialog">New picks from Claude<span>${d.at ? 'last round ' + sinceS(d.at) + ' · ' : ''}${needTag(picksNeed(), has('claude'))}</span></button></div></div></div></div>`;
  const search = searchOpen ? `<form id="searchForm" class="row two searchrow"><input name="q" type="search" enterkeyhint="search" placeholder="Search for a specific video" value="${esc(searchQ)}" aria-label="Search for a specific video"><button class="primary" ${busy.search ? 'disabled' : ''}>${busy.search ? '<span class="busy"></span>' : 'Search'}</button></form>` : '';
  if (found) return `${head}${search}<div class="bar" style="justify-content:space-between;margin:6px 0 10px"><h4 style="margin:0">${found.length} result${found.length === 1 ? '' : 's'} for “${esc(searchQ)}”</h4><button class="ghost" data-act="searchClose">Back to Discover</button></div>
    <div class="list">${found.filter(visible).map(v => card(v, discoverActs(v, 'search'))).join('') || '<div class="empty"><b>Nothing found</b>Try other words.</div>'}</div>`;
  if (!has('yt') || !S.channels.length) return `${head}
    <div class="empty"><b>Set up first</b>Add your YouTube API key in <a href="#settings">Settings</a>, then your channels under <a href="#channels">Manage channels</a>.</div>`;
  if (day(today()).w >= S.settings.budget * 60 && !moreToday()) return `${head}${search}${dayEnd()}`;
  const all = discoverItems(), T = S.taste, thById = Object.fromEntries(T.themes.map(t => [t.id, t])), gById = Object.fromEntries(T.genres.map(g => [g.id, g]));
  // filters: picking a chip hides its siblings and shows the next level, until it's picked again.
  // A chip only shows if picking it, together with the other filters already on, leaves at least one video.
  chanLangMap = chanLangs();
  const sOK = v => !fSrc || v._src === fSrc, tOK = v => !fTheme || v._t.includes(fTheme), gOK = v => !fGenre || v._g.includes(fGenre), lOK = v => !langF.feed || langOf(v) === langF.feed;
  const srcs = ['ch', 'pick'].filter(k => all.some(v => v._src === k && tOK(v) && gOK(v) && lOK(v)));
  const themes = T.themes.filter(t => all.some(v => v._t.includes(t.id) && sOK(v) && lOK(v)));
  const genres = fTheme ? T.genres.filter(g => g.themes.includes(fTheme) && all.some(v => v._g.includes(g.id) && sOK(v) && tOK(v) && lOK(v))) : [];
  let list = all.filter(v => sOK(v) && tOK(v) && gOK(v));
  const lchip = langChip(list, 'feed'); list = byLang(list, 'feed');
  const chip = (f, v, label, dot = '') => `<button class="chip fchip" data-f="${f}" data-v="${esc(v)}" aria-pressed="${(f === 'src' ? fSrc : f === 'theme' ? fTheme : fGenre) === v}">${dot}${esc(label)}</button>`;
  const srcLabel = {ch: 'Channels', pick: 'Picks'};
  const chips = [
    ...(fSrc ? [chip('src', fSrc, srcLabel[fSrc])] : srcs.length > 1 ? srcs.map(k => chip('src', k, srcLabel[k])) : []),
    ...(fTheme && thById[fTheme] ? [chip('theme', fTheme, thById[fTheme].label, `<i class="gdot" style="background:${themeCol(thById[fTheme].color)}"></i>`)] : themes.length > 1 ? themes.map(t => chip('theme', t.id, t.label, `<i class="gdot" style="background:${themeCol(t.color)}"></i>`)) : []),
    ...(fGenre && gById[fGenre] ? [chip('genre', fGenre, gById[fGenre].label, genreDot(gById[fGenre], thById))] : genres.length > 1 ? genres.map(g => chip('genre', g.id, g.label, genreDot(g, thById))) : []),
  ];
  return `${head}${search}
  ${due.map(c => `<div class="note">You've been trying <b>${esc(c.title)}</b> for three weeks. Keep it?<div class="acts"><button data-keep="${esc(c.id)}">Keep</button><button class="ghost" data-unchan="${esc(c.id)}">Remove</button></div></div>`).join('')}
  ${run ? '<div class="note"><span class="busy"></span>Claude is updating your taste map and searching for new picks. This takes about 30 seconds.</div>' : ''}
  ${filterRow(lchip, chips.length > 1 || fSrc || fTheme ? chips.join('') : '')}
  <div class="list">${list.map(v => v._src === 'pick'
      ? card(v, discoverActs(v, 'picks'), v.why)
      : card(v, discoverActs(v, 'feed'))).join('')
    || `<div class="empty"><b>${all.length ? 'Nothing for this filter' : 'Nothing new'}</b>${all.length ? 'Tap the selected filter again to see everything.' : 'No unwatched videos right now. Good moment for something else.'}</div>`}</div>
  ${list.length ? '<div class="end">That\'s the whole list. No more scrolling.</div>' : ''}`;
},
taste() {
  const T = S.taste, sc = {};
  Object.values(S.votes || {}).forEach(v => { if (v.q && (v.v >= 1 || v.v < 0)) { sc[v.q] = sc[v.q] || [0, 0]; sc[v.q][v.v > 0 ? 0 : 1]++; } });
  const gById = Object.fromEntries(T.genres.map(g => [g.id, g])), thById = Object.fromEntries(T.themes.map(t => [t.id, t]));
  const qs = S.discover.queries || [];
  const crun = busy.discoverRun || busy.discoverManual || busy.resortRun || busy.resortManual, lastRs = Math.max(0, ...(T.log || []).filter(l => l.kind === 'resort').map(l => l.at || 0)), pn = picksNeed(), rn = resortNeed();
  return `<div class="headrow"><h2>Taste</h2><div class="tools"><div class="more"><button class="iconbtn${!crun && (pn.lvl === 2 || rn.lvl === 2) ? ' due' : ''}" data-menu="1" aria-haspopup="true" aria-expanded="false" title="Claude" aria-label="Claude: new picks or re-sort my genres" ${crun ? 'disabled' : ''}>${crun ? '<span class="busy"></span>' : ico(I.refresh)}</button>
   <div class="menu stack" role="menu"><button role="menuitem" data-act="picksDialog">New picks from Claude<span>${S.discover.at ? 'last round ' + sinceS(S.discover.at) + ' · ' : ''}${needTag(pn, has('claude'))}</span></button>${T.genres.length ? `<button role="menuitem" data-act="resortDialog">Re-sort my genres<span>${lastRs ? 'last re-sort ' + sinceS(lastRs) : 'not re-sorted yet'} · ${needTag(rn)}</span></button>` : ''}</div></div></div></div>
  ${T.genres.length ? `<div class="tgrid"><div class="tmap"><svg id="tmap" role="img" aria-label="Map of your themes and micro-genres"></svg></div>
   <div id="tlist" class="tlist">${tasteList()}</div></div>`
   : `<div class="empty"><b>Your taste map starts with the first round</b>Tap refresh to let Claude sort what you watch into themes and micro-genres.</div>`}
  ${T.genres.length ? timelineBox() : ''}
  <section class="box"><h4>Your searches</h4>
   <p class="lede">Claude's weekly searches for your picks. Rating a pick counts for its search.</p>
   ${qs.length ? `<div class="queries">${qs.map(q => { const x = sc[q.q] || [0, 0], g = gById[q.g]; return `<div class="q"><b>${esc(q.q)}</b><em><span class="kind ${esc(q.kind)}">${esc(q.kind)}</span>${x[0] + x[1] ? ` · ${x[0]} up / ${x[1]} down` : ''}</em><span>${g ? `${genreDot(g, thById)} ${esc(g.label)} · ` : ''}${esc(q.why)}</span></div>`; }).join('')}</div>` : '<p class="lede">No searches yet.</p>'}</section>`;
},
stats() {
  const last = [...Array(14)].map((_, i) => dayOffset(i)), b = S.settings.budget * 60;
  const wk = last.slice(0, 7).reduce((a, k) => a + day(k).w, 0), prev = last.slice(7).reduce((a, k) => a + day(k).w, 0);
  const max = Math.max(b, ...last.map(k => day(k).w));
  const top = {}, topCid = {}; S.history.filter(h => last.slice(0, 7).includes(h.date)).forEach(h => { top[h.channel] = (top[h.channel] || 0) + h.secs; topCid[h.channel] = topCid[h.channel] || cidOf(h); });
  const thById = Object.fromEntries(S.taste.themes.map(t => [t.id, t])), chanDot = c => { const g = S.taste.genres.find(x => (x.cids || []).includes(topCid[c])); return chanMark(g, thById); };
  const topL = Object.entries(top).sort((a, c) => c[1] - a[1]).slice(0, 5);
  const tw = {}; last.slice(0, 7).forEach(k => themeSplit(k).forEach(([t, secs]) => { const parts = t.split('+'); parts.forEach(p => tw[p] = (tw[p] || 0) + secs / parts.length); })); // a mix counts half for each
  const twL = Object.entries(tw).filter(([, v]) => v >= 30).sort((a, c) => c[1] - a[1]), twSum = twL.reduce((a, [, v]) => a + v, 0) || 1;
  return `<div class="headrow"><h2>Stats</h2></div>
  <div class="stats">
   <div class="stat"><b>${mins(day(today()).w)} min</b><span>watched today</span></div>
   <div class="stat"><b>${mins(wk)} min</b><span>last 7 days${prev ? ` · ${wk >= prev ? '+' : '−'}${Math.abs(Math.round((wk - prev) / Math.max(prev, 1) * 100))}%` : ''}</span></div>
   <div class="stat"><b>${mins(wk / 7)} min</b><span>a day on average</span></div>
   <div class="stat"><b>${last.slice(0, 7).filter(k => day(k).w <= b).length}/7</b><span>days within budget</span></div>
  </div>
  ${twL.length ? `<h4>By theme, last 7 days</h4><div class="shares">${twL.map(([t, v]) => `<div class="share"><span><i style="background:${themeColor(t)}"></i>${esc(themeName(t))}</span><div class="sbar"><i style="width:${v / twL[0][1] * 100}%;background:${themeColor(t)}"></i></div><em>${mins(v)} min · ${Math.round(v / twSum * 100)}%</em></div>`).join('')}</div>` : ''}
  <h4>Last 14 days</h4>
  <div class="days">${last.map(k => { const x = day(k), lbl = new Date(k + 'T12:00').toLocaleDateString('en-GB', {weekday: 'short', day: 'numeric'});
    return `<div class="day"><span>${lbl}</span><div class="bars">${daySegments(k).map(([t, secs, title, ch]) => `<i style="width:${secs / max * 100}%;background:${themeColor(t)}" ${segTip(t, secs, title, ch)}></i>`).join('')}${x.w > b ? `<b class="ov" style="left:${b / max * 100}%;width:${(x.w - b) / max * 100}%"></b>` : ''}<s style="left:${b / max * 100}%"></s></div><em>${mins(x.w)} min</em></div>`; }).join('')}</div>
  <div class="legend"><span><i class="overkey"></i>over budget</span><span><i style="border-left:1px dashed var(--mute);width:1px"></i>budget</span></div>
  ${whyBox(last)}
  ${topL.length ? `<section class="box"><h4>Most watched channels, 7 days</h4>${topL.map(([c, v]) => `<div class="chan"><span class="cdot">${chanDot(c)}${esc(c)}</span><span class="info">${mins(v)} min</span></div>`).join('')}</section>` : ''}
  ${S.history.length ? `<section class="box recent"><h4>Recently watched</h4>${recentHtml(4)}
   <a class="srow" href="#history"><span><b>Watch history</b><small>every video you watched or rated, by day, and the ones you passed on</small></span>${ico(I.chev)}</a></section>` : ''}`;
},
list() {
  const cont = startedList().filter(v => !(leaving[v.vid] && leaving[v.vid].kind === 'unstart')), all = S.watchlist.filter(v => visible(v) && !cont.some(c => c.vid === v.vid)).map(tagThemes), themed = applyThemeFilter(all, lTheme, lGenre);
  chanLangMap = chanLangs(); const chips = themeChips(byLang(all, 'list'), lTheme, lGenre, 'ltheme', 'lgenre'), lchip = langChip(themed, 'list'), saved = byLang(themed, 'list');
  return `<div class="headrow"><h2>Saved</h2><div class="tools"><button class="iconbtn" data-act="addLater" title="Add a video by link" aria-label="Add a video by link">${ico(I.plus)}</button></div></div>
  ${cont.length ? `<h4>Continue watching</h4>
  <div class="list">${cont.map(v => card(v, rating === v.vid ? rateRow(v)
    : laterBtn(v, 'cont') + tryBtn(v) + moreMenu(v, [rateItem(v), mi(ico(I.minus), 'Stop watching', `data-unstart="${esc(v.vid)}"`), shareItem(v)], false), '', 'Resume')).join('')}</div>` : ''}
  <section${cont.length ? ' class="box"' : ''}><h4>Saved for later</h4>
  ${filterRow(lchip, chips.length > 1 || lTheme ? chips.join('') : '')}
  <div class="list">${saved.map(v => card(v, (rating === v.vid ? rateRow(v) : laterBtn(v, 'list') + tryBtn(v) + moreMenu(v, [rateItem(v), mi(ico(I.x), 'Not interested', `data-hidesaved="${esc(v.vid)}"`), shareItem(v)], false)), v.why || '')).join('') || '<p class="lede">Tap Save on any video to keep it here.</p>'}</div></section>`;
},
channels() {
  const st = S.settings;
  return `<a href="#settings" class="back">← Settings</a><h2>Manage channels</h2>
   <form class="row two" id="chanForm"><input name="c" placeholder="@handle, channel link or UC… id" required><button class="primary" ${busy.channelAdd ? 'disabled' : ''}>Add channel</button></form>
   <div class="grid2" style="margin-bottom:16px">
    <label><span>Your own channel, to check your subscriptions</span><input data-set="myChannel" placeholder="@yourhandle" value="${esc(st.myChannel)}"></label>
    <div class="acts" style="align-self:end;margin:0"><button data-act="subsCheck" ${busy.subsCheck ? 'disabled' : ''}>${busy.subsCheck ? 'Checking…' : 'Check subscriptions'}</button>
     <label class="filebtn"><input type="file" id="csv" accept=".csv,text/csv" hidden><span>Import CSV</span></label></div>
   </div>
   ${subs ? `<div class="note"><b>${subs.length ? `${subs.length} subscriptions aren't in your list yet` : 'No new subscriptions.'}</b>${subs.map(c => `<div class="chan"><span>${esc(c.title)}</span><span class="acts"><button data-addsub="${esc(c.id)}">Add</button><button class="ghost" data-ignoresub="${esc(c.id)}">Ignore</button></span></div>`).join('')}</div>` : ''}
   ${(m => m.length ? `<section class="box"><h4>Not found on YouTube</h4><p class="lede">slowww couldn't load these channels at the last check. They were probably deleted, or have no public videos anymore.</p>
    ${m.map(c => `<div class="chan"><span>${esc(c.title || c.id)}<br><small>since ${new Date(c.missing * 1000).toLocaleDateString('en-GB', {day: 'numeric', month: 'short'})}</small></span><span class="acts"><button class="ghost" data-unchan="${esc(c.id)}">Remove</button></span></div>`).join('')}</section>` : '')(S.channels.filter(c => c.missing))}
   ${(q => q.length ? `<section class="box"><h4>Quiet lately</h4><p class="lede">You haven't watched these in three months. Keep them, or let them go to keep Discover small.</p>
    ${q.map(([c, w]) => `<div class="chan"><span>${esc(c.title || c.id)}<br><small>${w ? 'last watched ' + new Date(w * 1000).toLocaleDateString('en-GB', {month: 'long', year: 'numeric'}) : 'not watched since you added it'}</small></span><span class="acts"><button data-keep="${esc(c.id)}">Keep</button><button class="ghost" data-unchan="${esc(c.id)}">Remove</button></span></div>`).join('')}</section>` : '')(quietChannels())}
   <section class="box"><div class="bar" style="justify-content:space-between"><h4 style="margin:0">Following ${S.channels.length}</h4>${S.channels.length > 8 ? '<input id="chanSearch" type="search" placeholder="Search channels" style="max-width:260px">' : ''}</div>
   ${S.channels.map(c => `<div class="chan" data-name="${esc((c.title || '').toLowerCase())}"><span>${esc(c.title || c.id)}${c.missing ? `<br><small>not found on YouTube</small>` : c.trial ? `<br><small>trying since ${new Date(c.trial * 1000).toLocaleDateString('en-GB')}</small>` : ''}</span><span class="acts">${c.trial ? `<button data-keep="${esc(c.id)}">Keep</button>` : ''}<button class="ghost" data-unchan="${esc(c.id)}">Remove</button></span></div>`).join('') || '<p class="lede">No channels yet. Add one above, check your subscriptions, or import your subscriptions.csv from Google Takeout.</p>'}
   </section>`;
},
settings() {
  const st = S.settings, u = S.update.latest, nb = S.backups.length;
  const row = (href, title, sub, hot = false) => `<a class="srow" href="#${href}"><span><b${hot ? ' class="dot"' : ''}>${title}</b><small${hot ? ' class="hot"' : ''}>${sub}</small></span>${ico(I.chev)}</a>`;
  return `<div class="headrow"><h2>Settings</h2><div class="tools"><button class="${has('yt') ? '' : 'primary'}" data-act="guide">Setup guide</button></div></div>
  <div class="srows">
   ${row('channels', 'Channels', `You follow ${S.channels.length} channel${S.channels.length === 1 ? '' : 's'}`)}
   ${row('limits', 'Limits and lists', `${st.budget} min a day${+st.dayStart ? ` (from 0${+st.dayStart}:00)` : ''} · ${st.feedSize} channel videos · ${st.discoverSize} picks`)}
   ${row('keys', 'Keys', `YouTube ${has('yt') ? 'saved' : 'missing'} · Claude ${has('claude') ? 'saved' : 'not set'}`, !has('yt'))}
  </div>
  <div class="srows">
   ${row('updates', 'Updates', u && u.newer ? `v${esc(u.version)} is available` : `You're on v${esc(S.version)}`, !!(u && u.newer))}
   ${row('backups', 'Backups', `Your data${nb ? ` · ${nb} earlier version${nb === 1 ? '' : 's'}` : ''}`)}
   ${row('schedule', 'Scheduled refresh', 'Checks your channels in the background')}
   ${row('colors', 'Colors', `${(S.palettes[S.settings.palette] || S.palettes.ultramarine).name} · ${{auto: 'light or dark like your device', light: 'always light', dark: 'always dark'}[S.settings.appearance || 'auto']}`)}
  </div>
  <p class="lede" style="margin-top:22px">slowww v${esc(S.version)} · <a href="./?logout" style="color:var(--mute)">Log out on this device</a></p>`;
},
keys() {
  return `${subHead('Keys')}
  ${keyForm('yt', 'YouTube Data API key', '')}
  ${keyForm('claude', 'Claude API key (optional)', `<label style="max-width:360px;margin:-8px 0 20px"><span>Claude model</span><input data-set="model" value="${esc(S.settings.model)}"></label>`)}
  ${keyForm('gh', 'GitHub token (only for a private repository)', '<p class="lede" style="margin:-8px 0 0">A fine-grained token with read access to “Contents” of that repository only.</p>')}`;
},
limits() {
  const st = S.settings;
  return `${subHead('Limits and lists')}<div class="grid2">
   <label><span>Daily budget (minutes)</span><input data-set="budget" type="number" min="5" step="5" value="${st.budget}"></label>
   <label><span>A new day starts at</span><select data-set="dayStart">${[0, 1, 2, 3, 4, 5, 6].map(h => `<option value="${h}"${(+st.dayStart || 0) === h ? ' selected' : ''}>${h ? `0${h}:00 (+${h})` : '00:00 (midnight)'}</option>`).join('')}</select></label>
   <label><span>Hide videos shorter than (minutes)</span><input data-set="minDur" type="number" min="0" value="${st.minDur}"></label>
   <label><span>Pick up new channel videos from the last (days)</span><input data-set="maxAge" type="number" min="1" value="${st.maxAge}"></label>
   <label><span>Videos in the channel list</span><input data-set="feedSize" type="number" min="3" max="50" value="${st.feedSize}"></label>
   <label><span>Picks per Discover round</span><input data-set="discoverSize" type="number" min="4" max="30" value="${st.discoverSize}"></label>
   <label><span>Timezone</span>${tzSelect(st.timezone || '')}</label>
   <label style="align-self:end;display:flex;gap:10px;align-items:center;min-height:42px"><input data-set="hardStop" type="checkbox" style="width:22px;min-height:22px" ${st.hardStop ? 'checked' : ''}> Pause video at budget</label>
  </div>`;
},
updates() { return `${subHead('Updates')}${updatesSection()}`; },
backups() {
  const working = busy.updateInstall || busy.updateRestore;
  return `${subHead('Backups')}
  <section class="box"><h4>Your data</h4><p class="lede">Channels, lists, ratings, history and your taste map in one file. Everything lives on your server; download a copy now and then anyway.</p>
   <div class="bar"><a class="btnlink" href="api.php?a=export">Download data</a><label class="filebtn"><input type="file" id="imp" accept=".json" hidden><span>Restore from a file</span></label></div></section>
  <section class="box"><h4>Earlier versions</h4><p class="lede">Before every update, the version you had is saved here (the newest five), so you can go back. Your data isn't part of these.</p>
   ${nbList(working)}</section>`;
},
history() {
  loadArchive();
  return `<a href="#stats" class="back">← Stats</a><h2>Watch history</h2>
   <div class="mode htabs" role="tablist"><button role="tab" data-htab="watched" aria-pressed="${histTab === 'watched'}">Watched &amp; rated</button><button role="tab" data-htab="skipped" aria-pressed="${histTab === 'skipped'}">Not interested</button></div>
   <input type="search" id="histQ" class="histq" placeholder="Search titles and channels" value="${esc(histQ)}" autocomplete="off">
   <section class="recent" id="histList">${histTab === 'skipped' ? skipHtml() : histList()}</section>`;
},
colors() {
  const cur = S.settings.palette in S.palettes ? S.settings.palette : 'ultramarine';
  const mode = S.settings.appearance || 'auto';
  return `${subHead('Colors')}<h4>Light or dark</h4>
   <div class="mode" role="group" aria-label="Light or dark">${[['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => `<button data-mode="${k}" aria-pressed="${mode === k}">${l}</button>`).join('')}</div>
   <h4>Colorway</h4><p class="lede">Each theme on your taste map takes one position; its micro-genres share the color. The first color is also the app's main color.</p>
   ${Object.entries(S.palettes).map(([id, p]) => `<button class="cway${id === cur ? ' on' : ''}" data-palette="${id}" aria-pressed="${id === cur}"><span class="cwname">${esc(p.name)}${id === 'ultramarine' ? ' <small>standard</small>' : ''}</span>
     <span class="cwrow"><span class="cwmain" style="--m:light-dark(${p.hl[0]},${p.hl[1]})" title="Main color: buttons, links, app icon"></span><span class="cwbar">${p.colors.map(c => `<i style="background:${c}"></i>`).join('')}</span></span>
     <span class="cwkey"><span>main</span><span>theme colors</span></span></button>`).join('')}`;
},
schedule() {
  return `${subHead('Scheduled refresh')}<p class="lede">Have your host call this address every few hours (a cron job). It checks your channels and, with a Claude key, makes new picks once a week. Without it, this happens when you open the page.</p>
   <code>${esc(S.cronUrl)}</code>`;
}
};

const subHead = t => `<a href="#settings" class="back">← Settings</a><h2>${t}</h2>`;
const keyForm = (k, label, extra) => `<form class="row two" data-secret="${k}"><label><span>${label} ${has(k) ? `· saved (${esc(S.has[k + 'Hint'])})` : '· not set'}</span><input name="v" type="password" autocomplete="off" ${has(k) ? ' placeholder="Paste a new key to replace"' : ''}></label><div class="acts" style="align-self:end;margin:0"><button>Save</button>${has(k) ? `<button type="button" class="ghost" data-clear="${k}">Remove</button>` : ''}</div></form>${extra}`;
function nbList(working) {
  if (!S.backups.length) return '<p class="lede">None yet. The first one is saved with your next update.</p>';
  return S.backups.map(b => `<div class="chan"><span>v${esc(b.version)}<br><small>saved ${fmtDate(b.at)}${b.size ? ' · ' + (b.size / 1048576).toFixed(1) + ' MB' : ''}</small></span><span class="acts" style="margin:0"><button class="ghost" data-restore="${esc(b.name)}" data-ver="${esc(b.version)}" ${working ? 'disabled' : ''}>Go back</button><button class="ghost icon" data-delbackup="${esc(b.name)}" data-ver="${esc(b.version)}" aria-label="Delete v${esc(b.version)}">${closeSvg}</button></span></div>`).join('')
    + (S.backups.length > 1 ? `<div class="bar" style="margin-top:10px"><button class="ghost" data-act="delbackups">Delete all earlier versions</button></div>` : '');
}
function tzSelect(cur) {
  let zones = []; try { zones = Intl.supportedValuesOf('timeZone'); } catch (e) {}
  if (cur && !zones.includes(cur)) zones.push(cur);
  const dev = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return ''; } })();
  const groups = {}; zones.forEach(z => { const g = z.includes('/') ? z.split('/')[0] : 'Other'; (groups[g] = groups[g] || []).push(z); });
  return `<select data-set="timezone"><option value="">Server default</option>${dev ? `<option value="${esc(dev)}"${cur === dev ? ' selected' : ''}>This device: ${esc(dev.replace(/_/g, ' '))}</option>` : ''}${Object.keys(groups).sort().map(g => `<optgroup label="${esc(g)}">${groups[g].map(z => `<option value="${esc(z)}"${z === cur && z !== dev ? ' selected' : ''}>${esc(z.replace(/_/g, ' '))}</option>`).join('')}</optgroup>`).join('')}</select>`;
}
let replay = null; // strength per day, replayed from the whole history (loaded when the timeline is shown)
let replayKey = '';
function loadReplay() { const k = (S.taste.log || []).length + '|' + S.history.length; if (replay !== null && k === replayKey) return; replayKey = k; replay = replay || []; api('tasteReplay').then(j => { replay = j.snaps || []; if (curView() === 'taste') render(); }).catch(() => { replay = null; }); }
// The timeline: every micro-genre as a line from when it appeared to now (or to when it was merged), thicker when it was stronger
function timelineBox() {
  const T = S.taste, G = T.timeline || [], log = T.log || []; if (!G.length) return '';
  loadReplay();
  const now = Date.now() / 1000, t0 = Math.min(...G.map(g => g.first), ...log.map(l => l.at)) - 3600, span = Math.max(now - t0, 86400);
  const W = Math.max(320, Math.min(($('#main') || {}).clientWidth || 700, 1400)), pad = 6, cw = W - 2 * pad, rh = 18, top = 26, snaps = replay || [];
  const ti = Object.fromEntries((T.themes || []).map((t, i) => [t.id, i])), rows = [...G].sort((a, b) => (ti[a.themes[0]] ?? 99) - (ti[b.themes[0]] ?? 99) || a.first - b.first);
  const x = t => pad + (t - t0) / span * cw, H = top + rows.length * rh + 22;
  let marks = '', lastX = -99;
  [...log].reverse().forEach(l => { const xx = x(l.at), rs = l.kind === 'resort';
    marks += `<line x1="${xx}" x2="${xx}" y1="${top - 6}" y2="${H - 20}" class="tlm${rs ? ' rs' : ''}"/>`;
    if (xx - lastX > 24) { marks += `<text x="${xx}" y="${top - 10}" class="tll" text-anchor="middle">${rs ? '↻' : 'R' + l.round}</text>`; lastX = xx; } });
  const lanes = rows.map((g, i) => {
    const y = top + i * rh + rh / 2, end = g.until || now, cols = g.themes.length ? g.themes.map(t => themeColor(t)) : ['var(--unsorted)'];
    const pts = [g.first, ...snaps.map(sn => sn.at).filter(t => t > g.first && t < end), end];
    const w = t => { let v = 0; snaps.forEach(sn => { if (sn.at <= t + 1 && sn.g && sn.g[g.id]) v = sn.g[g.id]; }); return v ? 1.5 + v * 1.2 : 2.5; };
    let segs = '';
    for (let k = 0; k < pts.length - 1; k++) { const xa = x(pts[k]), xb = Math.max(xa + 0.5, x(pts[k + 1])), sw = g.seed ? 1.5 : w(pts[k]);
      if (cols[1] && !g.seed) cols.forEach((c, n) => { segs += `<line x1="${xa}" x2="${xb}" y1="${y + (n ? sw / 4 : -sw / 4)}" y2="${y + (n ? sw / 4 : -sw / 4)}" stroke="${c}" stroke-width="${sw / 2}"/>`; }); // two themes: two stripes
      else segs += `<line x1="${xa}" x2="${xb}" y1="${y}" y2="${y}" stroke="${cols[0]}" stroke-width="${sw}"${g.seed ? ' stroke-dasharray="3 4"' : ''}/>`; }
    const xs = x(g.first), right = xs > W * 0.6, name = `${g.label}${g.seed ? ' · seed' : ''}${g.until ? ` → merged into ${g.into || 'another micro-genre'}` : ''}`;
    const dot = cols[1] ? `<circle cx="${xs}" cy="${y}" r="3.2" fill="${cols[1]}"/><path d="M${xs},${y - 3.2}A3.2,3.2 0 0 0 ${xs},${y + 3.2}Z" fill="${cols[0]}"/>` : `<circle cx="${xs}" cy="${y}" r="3" fill="${cols[0]}"/>`;
    return `<g class="tln${g.until ? ' gone' : ''}${g.hidden ? ' hid' : ''}" data-tl="${i}" data-gid="${esc(g.id)}"><rect x="0" y="${y - rh / 2}" width="${W}" height="${rh}" fill="transparent"/>${segs}${dot}${g.until ? `<circle cx="${x(end)}" cy="${y}" r="3" class="tle" stroke="${cols[0]}"/>` : ''}
      <text x="${right ? x(end) : xs}" y="${y - 7}" class="tlt" text-anchor="${right ? 'end' : 'start'}">${esc(name)}</text></g>`;
  }).join('');
  const d = t => new Date(t * 1000).toLocaleDateString('en-GB', {day: 'numeric', month: 'short', ...(new Date(t * 1000).getFullYear() !== new Date().getFullYear() ? {year: 'numeric'} : {})});
  return `<section class="box"><h4>Taste evolution</h4>
   <svg class="tlsvg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Timeline of your micro-genres">${marks}${lanes}
    <text x="${pad}" y="${H - 4}" class="tll">${d(t0)}</text><text x="${W - pad}" y="${H - 4}" class="tll" text-anchor="end">today</text></svg>
   <details class="tldet"><summary>History (${log.length})</summary>${log.map(changeEntry).join('')}</details>
  </section>`;
}
// One entry in the History list: a header, then one compact row per change, with a small label on the left
// (new theme, new, split, merged, renamed, moved, loose fit, seed, grown) and the genres as chips in their colors
function changeEntry(l) {
  const T = S.taste, G = T.timeline || [], byId = Object.fromEntries(G.map(g => [g.id, g])), byLabel = Object.fromEntries(G.map(g => [g.label, g]));
  const d = new Date(l.at * 1000).toLocaleDateString('en-GB', {day: 'numeric', month: 'short'});
  const dot = g => { if (!g) return '<i class="gdot" style="background:var(--unsorted)"></i>'; const c = g.themes.map(t => themeColor(t)); return `<i class="gdot" style="background:${c[1] ? `conic-gradient(${c[1]} 0 50%,${c[0]} 0 100%)` : c[0] || 'var(--unsorted)'}"></i>`; };
  const live = id => id && S.taste.genres.some(x => x.id === id);
  const chip = g => live(g && g.id) ? `<button class="gchip jump" data-gjump="${esc(g.id)}" title="Show on the map">${dot(g)}${esc(g.label)}</button>` : `<span class="gchip">${dot(g)}${esc(g ? g.label : 'newcomer')}</span>`;
  // names as they were at the time, colors from the genre's id (an id never changes; older entries without ids go by name)
  const ng = (label, id) => { const g = byId[id] || byLabel[label]; return label ? {label, themes: g ? g.themes : [], id: g ? g.id : ''} : g || null; };
  const gl = x => ng(x);
  const ids = l.ids || {}, at = (k, i) => (ids[k] || [])[i] || '';
  const gsOf = (gids, labels) => { const ls = labels ? labels.split(' + ') : []; const gs = ls.length ? ls.map((x, i) => ng(x, (gids || [])[i])) : (gids || []).map(id => byId[id]).filter(Boolean); return gs.length ? gs : [null]; };
  const chips = (ids, labels) => gsOf(ids, labels).map(chip).join('');
  // from → to: the arrow sticks to the first target, so a narrow screen breaks the line before "→ to", never after the arrow
  const fromTo = (fs, ts) => `${fs.map(chip).join('')}<span class="to"><span class="nw"><span class="mva">→</span>${chip(ts[0])}</span>${ts.slice(1).map(chip).join('')}</span>`;
  const pair = (m, ia, ib) => { const [a, b] = m.split(' → '); const to = ng(b, ib); return fromTo([ia || byLabel[a] ? ng(a, ia) : {label: a, themes: to.themes}], [to]); };
  const rows = [];
  // three levels of lines: a day (solid), a kind of change within it (fainter, gs = group start), a channel within a kind (dotted, phones)
  const add = (k, items) => items.forEach((v, i) => rows.push(`<span class="hk${i ? '' : ' gs'}">${i ? '' : k}</span><span class="hv${i ? '' : ' gs'}">${v}</span>`)); // one row each
  const addAll = (k, items) => { if (items.length) rows.push(`<span class="hk gs">${k}</span><span class="hv gs">${items.join('')}</span>`); }; // all in one wrapping row
  addAll('new theme', (l.themes || []).map((t, i) => { const th = T.themes.find(x => x.id === at('themes', i)) || T.themes.find(x => x.label === t); return `<span class="gchip"><i class="gdot" style="background:${th ? themeColor(th.id) : 'var(--unsorted)'}"></i>${esc(t)}</span>`; }));
  // A micro-genre made in a re-sort came out of the ones its new members left: show it as split from those
  const moved = l.moved || [], splits = [], fresh = [];
  (l.new || []).forEach((n, i) => { const from = [...new Set(moved.filter(m => (m.to || '').split(' + ').includes(n)).flatMap(m => (m.from || '').split(' + ')).filter(x => x && x !== n))];
    if (l.kind === 'resort' && from.length) splits.push(fromTo(from.map(gl), [ng(n, at('new', i))])); else fresh.push(chip(ng(n, at('new', i)))); });
  addAll('new', fresh); add('split', splits);
  add('merged', (l.merged || []).map((m, i) => { const p = (ids.merged || [])[i] || []; return pair(m, p[0], p[1]); }));
  add('renamed', (l.renamed || []).map((m, i) => pair(m, at('renamed', i), at('renamed', i)))); // a rename keeps its id
  // moved and loose fits: a small list, each channel or video on one line with its genres (stacked on phones)
  const lst = (k, items) => { if (items.length) rows.push(`<span class="hk gs">${k}</span><div class="mvl gs">${items.join('')}</div>`); };
  const tdot = m => { if (m.kind === 'v') return ''; const g = gsOf(m.tg, m.to)[0]; return `<i class="cdia" style="background:${diaBg(g ? g.themes.slice(0, 2).join('+') : '')}"></i>`; };
  lst('moved', moved.map(m => `<div class="mvr"><span class="mvt" title="${esc(m.t)}">${tdot(m)}${esc(m.t)}</span><span class="mvc">${fromTo(gsOf(m.fg, m.from), gsOf(m.tg, m.to))}</span></div>`));
  lst('loose fit', (l.loose || []).map(m => `<div class="mvr"><span class="mvt" title="${esc(m.t)}">${esc(m.t)}</span><span class="mvc">${chips(m.g)}</span></div>`));
  addAll('seed', (l.seeds || []).map((x, i) => chip(ng(x, at('seeds', i))))); addAll('grown', (l.promoted || []).map((x, i) => chip(ng(x, at('promoted', i)))));
  return `<div class="tlev"><p class="tlh"><b>${l.kind === 'resort' ? 'Re-sort' : 'Round ' + l.round}</b> · ${d}</p>${rows.length ? `<div class="hrows">${rows.join('')}</div>` : '<p class="hnone">No changes</p>'}</div>`;
}
// is a new round or a re-sort worth it right now? A word next to "last …": not needed yet / could help / recommended, and why
function picksNeed() {
  const d = (Date.now() / 1000 - (S.discover.at || 0)) / 86400;
  if (!S.discover.at || d >= 7) return {lvl: 2, why: [S.discover.at ? 'a week or more since the last round' : 'no picks yet']};
  return {lvl: 0, why: [], next: Math.max(1, Math.ceil(7 - d))};
}
function resortNeed() {
  const T = S.taste, log = T.log || [], last = Math.max(0, ...log.filter(l => l.kind === 'resort').map(l => l.at || 0));
  const rounds = log.filter(l => l.kind !== 'resort' && (l.at || 0) > last), newG = rounds.reduce((n, l) => n + (l.new || []).length, 0);
  const sorted = new Set(T.genres.flatMap(g => g.cids || [])), newcomers = S.channels.filter(c => !sorted.has(c.id)).length, seeds = (T.seeds || []).length;
  const days = last ? (Date.now() / 1000 - last) / 86400 : 999;
  const why = [rounds.length && `${rounds.length} round${rounds.length === 1 ? '' : 's'} since the last re-sort`, newG && `${newG} new micro-genre${newG === 1 ? '' : 's'}`,
    newcomers && `${newcomers} channel${newcomers === 1 ? '' : 's'} not sorted yet`, seeds >= 3 && `${seeds} seeds waiting`].filter(Boolean);
  const lvl = !T.genres.length ? 0 : rounds.length >= 3 || newcomers >= 5 || newG >= 4 || (days >= 30 && rounds.length) || (!last && rounds.length >= 2) ? 2 : why.length ? 1 : 0;
  return {lvl, why};
}
const NEED = ['not needed yet', 'could help', 'recommended'];
const needTag = (n, auto) => `<b class="need n${n.lvl}">${n.lvl === 0 && auto && n.next ? `automatic in ${n.next} d` : NEED[n.lvl]}</b>`;
function openResort() {
  const rrun = busy.resortRun || busy.resortManual, seeds = S.taste.seeds || [];
  const need = resortNeed(), needP = `<p class="needp"><b class="need n${need.lvl}">${NEED[need.lvl][0].toUpperCase() + NEED[need.lvl].slice(1)}</b>${need.why.length ? ': ' + need.why.join(', ') + '.' : ': nothing new since the last re-sort.'}</p>`;
  const about = `${needP}<p>Claude looks at everything sorted so far and moves what fits better elsewhere (up to 30 at a time), and renames, merges or splits micro-genres where it helps. What changed shows under Taste evolution → History.${seeds.length ? ` ${seeds.length} seed${seeds.length === 1 ? ' is' : 's are'} waiting for a second video: ${seeds.map(g => esc(g.label)).join(', ')}.` : ''}</p>`;
  const manual = `<ol class="guide">
     <li><button data-act="resortPrompt">${resortText ? 'Copy prompt again' : 'Copy prompt'}</button> It holds your micro-genres and what's in them.</li>
     <li>Paste it into a new chat with Claude.</li>
     <li>Paste Claude's whole reply here:<textarea id="resortReply" rows="5" placeholder='{"moves": […], "summary": "…"}' style="margin-top:8px"></textarea>
      <div class="acts" style="justify-content:flex-start"><button class="primary" data-act="resortManual">Re-sort</button></div></li></ol>`;
  $('#dlgBody').innerHTML = `<div class="dlghead"><h3>Re-sort my genres</h3><button class="ghost icon" data-act="cancel" aria-label="Close">${closeSvg}</button></div>${about}
   ${rrun ? '<p><span class="busy"></span>Re-sorting…</p>' : has('claude')
     ? `<div class="acts" style="justify-content:flex-start"><button class="primary" data-act="resort">Re-sort now</button></div><details><summary>Or do it by hand</summary>${manual}</details>`
     : `<p>Without a Claude API key, you run the re-sort in a Claude chat. It takes a minute.</p>${manual}`}`;
  if (!dlg.open) dlg.showModal();
}
// what you'd like from the next round: more or less of a micro-genre (kept until you change it) and a wish in your own words (used once)
const W_NEXT = {0: 1, 1: -1, '-1': 0}, wLabel = {1: 'more', '-1': 'less'};
function wishBox() {
  const thById = Object.fromEntries(S.taste.themes.map(t => [t.id, t])), order = Object.fromEntries(S.taste.themes.map((t, i) => [t.id, i]));
  const gs = S.taste.genres.filter(g => g.status !== 'hidden').sort((a, b) => (order[a.themes[0]] ?? 99) - (order[b.themes[0]] ?? 99) || a.label.localeCompare(b.label));
  const chip = g => `<button class="chip wchip" data-gw="${esc(g.id)}" data-w="${g.w || 0}" aria-pressed="${g.w === 1}" title="Tap for more, again for less, a third time for as usual">${genreDot(g, thById)}<span>${esc(g.label)}</span>${g.w ? `<em>${wLabel[g.w]}</em>` : ''}</button>`;
  return `<div class="wish"><h4>More or less of a micro-genre</h4><p class="wnote">Tap once for more, again for less, a third time for as usual. It stays until you change it.</p>
   <div class="wchips">${gs.map(chip).join('')}</div>
   <h4>Anything else you'd like?</h4><textarea id="wish" rows="2" maxlength="500" placeholder="e.g. bread baking from scratch, Japanese architecture">${esc(S.taste.wish || '')}</textarea>
   <p class="wnote">Used once, in the next round (the weekly one too), and kept in the History. Something new can grow into a micro-genre of its own.</p></div>`;
}
function openPicks() {
  const run = busy.discoverRun || busy.discoverManual;
  const manual = `<ol class="guide">
     <li><button data-act="prompt">${promptText ? 'Copy prompt again' : 'Copy prompt'}</button> It holds your taste map, channels, recent views and ratings.</li>
     <li>Paste it into a new chat with Claude.</li>
     <li>Paste Claude's whole reply here:<textarea id="reply" rows="5" placeholder='{"persona": "…", "queries": […]}' style="margin-top:8px"></textarea>
      <div class="acts" style="justify-content:flex-start"><button class="primary" data-act="discoverManual">Make picks</button></div></li></ol>`;
  $('#dlgBody').innerHTML = `<div class="dlghead"><h3>New picks</h3><button class="ghost icon" data-act="cancel" aria-label="Close">${closeSvg}</button></div>
   ${run ? '' : (n => `<p class="needp"><b class="need n${n.lvl}">${n.lvl ? 'Recommended' : has('claude') ? 'Not needed yet' : 'Not needed yet'}</b>: ${n.lvl ? n.why.join(', ') + '.' : `the last round was ${sinceS(S.discover.at)}${has('claude') ? `, the next one runs on its own in ${n.next} d` : ''}.`}</p>`)(picksNeed()) + wishBox()}
   ${run ? '<p><span class="busy"></span>A round is already running.</p>' : has('claude')
     ? `<p>Claude updates your taste map from what you've watched and rated, then searches YouTube for new picks. Takes about 30 seconds and happens weekly on its own.</p><div class="acts" style="justify-content:flex-start"><button class="primary" data-act="discoverRun">Make new picks</button></div><details><summary>Or do it by hand</summary>${manual}</details>`
     : `<p>Without a Claude API key, you run the round in a Claude chat. It takes a minute.</p>${manual}`}`;
  if (!dlg.open) dlg.showModal();
}
function openAddLater() {
  $('#dlgBody').innerHTML = `<div class="dlghead"><h3>Add a video</h3><button class="ghost icon" data-act="cancel" aria-label="Close">${closeSvg}</button></div>
   <form id="laterForm" class="stackform"><label><span>YouTube link</span><input name="url" required inputmode="url" placeholder="https://youtube.com/watch?v=…"></label>
   <div class="acts"><button type="button" class="ghost" data-act="cancel">Cancel</button><button class="primary">Save</button></div></form>`;
  dlg.showModal(); setTimeout(() => { const i = $('#laterForm input'); if (i) i.focus(); }, 50);
}
function startLeaving(vid, label, kind = 'rate') {
  if (leaving[vid]) clearTimeout(leaving[vid].timer);
  leaving[vid] = {label, kind, where: curView(), start: Date.now(), timer: setTimeout(() => finishLeaving(vid), LEAVE_MS)};
  render();
}
// from the ⋯ menu: the card fades out now, a note offers Undo, and apply() runs once the note is gone
function startGone(vid, label, kind, apply) {
  if (leaving[vid]) clearTimeout(leaving[vid].timer);
  const lv = leaving[vid] = {label, kind, gone: true, timer: setTimeout(() => { if (leaving[vid] !== lv) return; delete leaving[vid]; apply(); render(); }, LEAVE_MS)};
  document.querySelectorAll(`.card[data-vid="${CSS.escape(vid)}"]`).forEach(c => c.classList.add('fadeout'));
  setTimeout(() => { if (leaving[vid] === lv) render(); }, 320);
  toast(label, vid);
}
function finishLeaving(vid) { // fade the card out, then do what was decided
  const lv = leaving[vid]; if (!lv) return;
  const fade = here(lv); if (fade) { lv.fade = true; document.querySelectorAll(`.card[data-vid="${CSS.escape(vid)}"]`).forEach(c => c.classList.add('fadeout')); }
  setTimeout(() => {
    if (leaving[vid] !== lv) return;
    delete leaving[vid];
    if (lv.kind === 'unlater') { S.watchlist = S.watchlist.filter(x => x.vid !== vid); act('laterRemove', {vid}, {quiet: true, noRender: true}); }
    render();
  }, fade ? 320 : 0);
}
function rate(vid, kind, src) {
  const v = lookup(vid) || {vid};
  const send = () => act('rate', {vid, kind, src, t: v.title || '', c: v.channel || '', cid: v.channelId || '', q: v.q || ''}, {quiet: true, noRender: true});
  S.dismissed[vid] = {t: v.title}; startLeaving(vid, 'Not interested', kind); send();
}
async function unrate(vid) {
  if (vid.startsWith('try:')) { cancelTry(vid.slice(4)); return; }
  const lv = leaving[vid], kind = lv && lv.kind;
  if (lv) { clearTimeout(lv.timer); delete leaving[vid]; }
  if (lv && lv.gone) { untoast(); render(); return; } // nothing was sent yet
  if (kind === 'later') { S.watchlist = S.watchlist.filter(x => x.vid !== vid); render(); await act('laterRemove', {vid}, {quiet: true}); return; }
  if (kind === 'unlater') { render(); return; } // nothing was sent yet
  delete S.dismissed[vid]; delete S.watched[vid]; if (S.votes) delete S.votes[vid];
  render();
  await act('unrate', {vid}, {quiet: true});
}
function openGuide() {
  $('#dlgBody').innerHTML = `<div class="dlghead"><h3>Setup guide</h3><button class="ghost icon" data-act="cancel" aria-label="Close">${closeSvg}</button></div><ol class="guide">
   <li><b>YouTube API key.</b> In the <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener">Google Cloud Console</a>, create a project, enable “YouTube Data API v3”, then Credentials → Create API key → restrict it to that API. Paste it under Settings → Keys. It stays on your server.</li>
   <li><b>Channels.</b> Under <a href="#channels" data-act="cancel">Manage channels</a>, enter your own channel and check your subscriptions (they must be public), or import <code>subscriptions.csv</code> from <a href="https://takeout.google.com" target="_blank" rel="noopener">Google Takeout</a>. Then remove what you don't really care about.</li>
   <li><b>Claude (optional).</b> With an API key from <a href="https://console.anthropic.com" target="_blank" rel="noopener">console.anthropic.com</a>, picks and your taste map update weekly on their own. Without one, use the refresh button in Discover → New picks from Claude.</li>
   <li><b>Your phone.</b> Open this page in Safari → Share → Add to Home Screen.</li>
   <li><b>Updates.</b> Enter the GitHub repository under Settings → Updates to install new versions with one tap.</li>
   <li><b>Keep YouTube itself closed (optional).</b> slowww plays videos through YouTube's privacy embed (youtube-nocookie.com), so you can block youtube.com everywhere else and slowww keeps working.
    <ul class="guidesub">
     <li><b>Computer:</b> install <a href="https://ublockorigin.com" target="_blank" rel="noopener">uBlock Origin</a>, open its dashboard → My filters, add <code>||youtube.com^$document,1p</code> and apply. This stops YouTube pages from opening, but leaves the embeds alone.</li>
     <li><b>iPhone and iPad:</b> delete the YouTube app. For Safari, use a content blocker that takes custom rules (such as AdGuard) and add the same rule. Avoid Screen Time's website limit for youtube.com: it may also block the script slowww's player loads from youtube.com.</li>
     <li><b>Android:</b> uninstall or disable the YouTube app. Browse with Firefox, which runs uBlock Origin, and add the same rule there.</li>
    </ul></li></ol>`;
  dlg.showModal();
}
const closeSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const fmtDate = t => new Date(typeof t === 'number' ? t * 1000 : t).toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'});
function updatesSection() {
  const u = S.update.latest, repo = S.settings.updateRepo || S.defaultRepo || '';
  const working = busy.updateInstall || busy.updateRestore;
  let status = '';
  if (u && u.newer) status = `<div class="note"><b>slowww v${esc(u.version)} is available</b>${u.published ? ' · released ' + fmtDate(u.published) : ''}
      ${u.notes ? `<div class="notes">${esc(u.notes)}</div>` : ''}
      <div class="acts"><button class="primary" data-act="updateInstall" ${working ? 'disabled' : ''}>${busy.updateInstall ? '<span class="busy"></span>Installing…' : 'Install v' + esc(u.version)}</button>${u.url ? `<a class="btnlink" href="${esc(u.url)}" target="_blank" rel="noopener">View on GitHub</a>` : ''}</div></div>`;
  else if (u) status = `<p class="lede">You're up to date${S.update.checkedAt ? ' · checked ' + sinceS(S.update.checkedAt) : ''}. <button class="ghost" data-act="updateInstall" ${working ? 'disabled' : ''}>${busy.updateInstall ? 'Reinstalling…' : 'Reinstall v' + esc(u.version)}</button></p>`;
  return `<section class="box" id="updates">
   <p class="lede">You're on <b>v${esc(S.version)}</b>. Updates come from GitHub releases; a backup is saved first, your data stays untouched.</p>
   <div class="grid2" style="margin-bottom:14px"><label><span>GitHub repository</span><input data-set="updateRepo" placeholder="${esc(S.defaultRepo || 'yourname/slowww')}" value="${esc(S.settings.updateRepo || '')}"></label>
    <div class="acts" style="align-self:end;margin:0"><button data-act="updateCheck" ${busy.updateCheck || !repo ? 'disabled' : ''}>${busy.updateCheck ? '<span class="busy"></span>Checking…' : 'Check for updates'}</button></div></div>
   ${status}
   <label class="switchrow"><input type="checkbox" data-set="autoUpdate" ${S.settings.autoUpdate ? 'checked' : ''}><span><b>Install updates automatically</b><small>Through the scheduled refresh, once a day. A backup is saved first, so you can always go back.${S.cronUrl ? '' : ''}</small></span></label>
   <p class="lede" style="margin-top:14px">Earlier versions are kept under <a href="#backups">Backups</a>.</p>
   <p class="lede">For a private repository, add a GitHub token under <a href="#keys">Keys</a>.</p>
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

const dayOffset = n => { const x = dayNow(); x.setDate(x.getDate() - n); return x.toLocaleDateString('sv-SE'); };
const dayName = d => d === today() ? 'today' : d === dayOffset(1) ? 'yesterday' : new Date(d + 'T12:00').toLocaleDateString('en-GB', {weekday: 'short', day: 'numeric', month: 'short'});

/* theme colors for watch time: each day's minutes split by the theme of what was watched */
const themeById = id => S.taste.themes.find(t => t.id === id);
const themeColor = (id, light = false) => {
  if (id.includes('+')) { const [a, b] = id.split('+').map(x => themeColor(x, light)); return `linear-gradient(${a} 50%,${b} 50%)`; } // two themes: top half and bottom half
  const t = themeById(id), c = t ? themeCol(t.color) : 'var(--unsorted)';
  return light ? `color-mix(in oklab,${c} 42%,#fff)` : c; // light: the color laid over white, the same in light and dark mode
};
const themeName = id => id.includes('+') ? id.split('+').map(themeName).join(' + ') : (themeById(id) || {label: 'newcomer'}).label;
function themeSplit(k) {
  const w = day(k).w, src = Object.entries((S.byTheme || {})[k] || {}).filter(([, v]) => v > 0), sum = src.reduce((a, [, v]) => a + v, 0);
  if (!w) return [];
  if (!sum) return [['', w]];
  // in the order you watched: history is newest first, the video playing right now comes last
  const order = [];
  S.history.filter(h => h.date === k).reverse().forEach(h => { const t = videoTheme({vid: h.vid, channelId: cidOf(h), g: h.g}); if (!order.includes(t)) order.push(t); });
  if (P && cur && k === today()) { const t = videoTheme(cur); if (!order.includes(t)) order.push(t); }
  const pos = t => { const i = order.indexOf(t); return i < 0 ? 99 : i; };
  return src.sort((a, c) => pos(a[0]) - pos(c[0]) || c[1] - a[1]).map(([t, v]) => [t, v / sum * w]); // scaled to the day's tracked total
}
// today's bar as the videos you watched, in order: one block per video (sessions of the same video in a row join up),
// a thin line between videos; days the history doesn't fully cover fall back to blocks per theme
// older history entries only have the channel's name; find its id through newer entries and your channels, so they keep their theme color
function cidOf(h) {
  if (h.cid) return h.cid;
  if (!cidOf.map || cidOf.n !== S.history.length) { cidOf.map = {}; cidOf.n = S.history.length; S.channels.forEach(c => { if (c.title) cidOf.map[c.title.toLowerCase()] = c.id; }); S.history.forEach(x => { if (x.cid && x.channel) cidOf.map[x.channel.toLowerCase()] = x.cid; }); }
  return cidOf.map[(h.channel || '').toLowerCase()] || '';
}
// recently watched, by day: all sessions of a video on one day become one entry (one rating), newest first; up to 15 entries
let histTab = 'watched', histQ = '', histLimit = 200, histArchive = null; // the Watch history page: search, how many videos are shown, and the older entries (loaded once)
const allHistory = () => histArchive ? S.history.concat(histArchive) : S.history;
function loadArchive() { if (histArchive !== null) return; histArchive = []; api('historyArchive').then(j => { histArchive = j.archive || []; if (curView() === 'history' && histArchive.length) { const l = $('#histList'); if (l) l.innerHTML = histList(); } }).catch(() => { histArchive = null; }); }
// the Not interested tab: videos you passed on, by day, in the same layout as the watched ones: the time after the
// channel; "…" brings one back
function skipHtml() {
  const q = histQ.trim().toLowerCase(), shift = (+S.settings.dayStart || 0) * 3600;
  const list = (S.ratings || []).filter(r => r.kind === 'hidden' && (!q || `${r.t} ${r.c}`.toLowerCase().includes(q))).sort((a, b) => (b.at || 0) - (a.at || 0));
  if (!list.length) return `<p class="lede">${q ? 'Nothing found.' : 'Nothing here yet. Videos you mark Not interested land here, so you can bring them back.'}</p>`;
  const chanG = c => { const g = S.taste.genres.find(x => (x.channels || []).includes(c)); return g ? g.themes.slice(0, 2).join('+') : ''; };
  const days = []; list.forEach(r => { const k = new Date(((r.at || 0) - shift) * 1000).toLocaleDateString('sv-SE'); (days.at(-1) && days.at(-1).k === k ? days.at(-1).items : (days.push({k, items: []}), days.at(-1).items)).push(r); });
  return days.map(d => `${dayHead(d.k)}${d.items.map(r => { const v = {vid: r.vid, title: r.t, channel: r.c};
    return `<div class="rw"><button class="rplay" data-play="${esc(r.vid)}" title="Watch"><span class="rt">${esc(r.t || 'Video')}</span>
      <span class="rc"><i class="cdia" style="background:${diaBg(chanG(r.c))}"></i><span>${esc(r.c || '')}</span><em>· ${hhmm(r.at || 0)}</em></span></button>
      <div class="ract"><div class="more"><button class="rerate" data-menu="1" aria-haspopup="true" aria-expanded="false" aria-label="More" title="More">${ico(I.more)}</button><div class="menu" role="menu">${mi(ico(I.undo), 'Interested after all', `data-unrate="${esc(r.vid)}"`)}${shareItem(v)}</div></div></div></div>`; }).join('')}`).join('');
}
function histList() {
  const html = recentHtml(histLimit, histQ, true), more = recentDays(histLimit + 1, histQ, true).reduce((n, d) => n + d.items.length, 0) > histLimit;
  return (html || '<p class="lede">Nothing found.</p>') + (more ? `<p class="center"><button class="ghost" data-histmore="1">Show more</button></p>` : '');
}
// rated without watching (from a card, or the old "Seen it"): shown among the watched ones, on the day of the rating
function ratedOnly() {
  const seen = new Set(allHistory().map(h => h.vid)), shift = (+S.settings.dayStart || 0) * 3600, byName = Object.fromEntries(S.channels.map(c => [c.title, c.id]));
  return (S.ratings || []).filter(r => r.kind !== 'hidden' && !seen.has(r.vid)).map(r => ({vid: r.vid, title: r.t, channel: r.c, cid: byName[r.c] || '', at: r.at || 0, secs: 0, dur: r.dur || 0, rateOnly: true, date: new Date(((r.at || 0) - shift) * 1000).toLocaleDateString('sv-SE')}));
}
function recentDays(limit = 15, q = '', withRated = false) {
  const days = [], all = {}; let n = 0; q = q.trim().toLowerCase();
  const src = withRated ? [...allHistory(), ...ratedOnly()].sort((a, b) => (b.at || 0) - (a.at || 0)) : allHistory();
  for (const h of src) {
    if (q && !((h.title || '') + ' ' + (h.channel || '')).toLowerCase().includes(q)) continue;
    let d = days.find(x => x.date === h.date);
    if (!d) { if (n >= limit) break; d = {date: h.date, items: []}; days.push(d); }
    const key = h.date + '|' + h.vid; let it = all[key];
    if (!it) { if (n >= limit) continue; it = all[key] = {vid: h.vid, title: h.title, channel: h.channel, cid: h.rateOnly ? h.cid : cidOf(h), g: h.g, secs: 0, sess: [], rateOnly: !!h.rateOnly, dur: h.dur || 0}; d.items.push(it); n++; }
    it.secs += h.secs;
    it.sess.push({at: h.at || 0, why: h.rateOnly ? 'not watched' : h.ix !== undefined ? nearestWord(h.ix, h.iy) : h.intent || ''});
  }
  days.sort((a, b) => a.date < b.date ? 1 : -1);
  days.forEach(d => d.items.forEach(it => { it.sess.reverse(); if (it.sess.every(x => x.at)) it.sess.sort((a, b) => a.at - b.at); })); // sessions in the order they happened
  return days;
}
// one line per session: its time and why
function sessLines(sess, hhmm) {
  return sess.map(x => [x.at ? hhmm(x.at) : '', esc(x.why)].filter(Boolean).join(' · ')).filter(Boolean).map(l => `<span class="rs">${l}</span>`).join('');
}
// once rated, Recently watched shows just your rating; "…" (or tapping it) brings back all four to change it
// a history entry's rating: once rated, a small thumb in a colored circle after the minutes. The bottom right corner holds
// "Rate" (until it's rated) and "…" (Rate again, Share); the four buttons open over the entry and close once you pick one
const rateMini = v => { const r = RATE.find(x => x[0] === voteOf(v.vid)); return r ? `<em class="rmini${r[3]}" title="${r[1]}" aria-label="Rated: ${r[1]}">${r[2]}</em>` : ''; };
function rateCell(v) {
  const rated = RATE.some(x => x[0] === voteOf(v.vid));
  return `<div class="ract">${rated ? '' : `<button class="rerate" data-hrate="${esc(v.vid)}" aria-label="Rate" title="Rate">${thumbSvg(true)}</button>`}<div class="more"><button class="rerate" data-menu="1" aria-haspopup="true" aria-expanded="false" aria-label="More" title="More">${ico(I.more)}</button><div class="menu" role="menu">${rated ? mi(thumbSvg(true), 'Rate again', `data-rerate="${esc(v.vid)}"`) : ''}${v.rateOnly ? mi(ico(I.undo), 'Remove rating', `data-unrate="${esc(v.vid)}"`) : ''}${shareItem(v)}</div></div></div>`;
}
// the four buttons with the same "go back" button as in Discover, in the corner where "…" was
function ratePop(vid, from) { const rw = from.closest('.rw'); if (!rw) return; closeMenus(); document.querySelectorAll('.rpop').forEach(x => x.remove()); rw.insertAdjacentHTML('beforeend', `<div class="rpop">${voteBtns(lookup(vid) || {vid})}<button class="rerate" data-hrateback="1" aria-label="Go back" title="Go back">${ico(I.undo)}</button></div>`); }
document.addEventListener('click', e => { if (!e.target.closest('.rpop, [data-hrate], [data-rerate]') || e.target.closest('[data-hrateback]')) document.querySelectorAll('.rpop').forEach(x => x.remove()); });
const hhmm = at => new Date(at * 1000).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'});
function dayHead(k) {
  const t0 = today(), t1 = dayOffset(1), fmt = k => { const x = new Date(k + 'T12:00'); return `${x.toLocaleDateString('en-GB', {weekday: 'short'})} ${x.getDate()} ${x.toLocaleDateString('en-GB', {month: 'short'})}`; };
  return `<div class="dayh"><b>${k === t0 ? 'Today' : k === t1 ? 'Yesterday' : fmt(k)}</b>${k === t0 || k === t1 ? `<span>${fmt(k)}</span>` : ''}</div>`;
}
function recentHtml(limit, q, withRated) {
  return recentDays(limit, q, withRated).map(d => `${dayHead(d.date)}
    ${d.items.map(it => `<div class="rw"><button class="rplay" data-play="${esc(it.vid)}" title="Watch again"><span class="rt">${esc(it.title)}</span>
      <span class="rc"><i class="cdia" style="background:${diaBg(videoTheme({vid: it.vid, channelId: it.cid || '', g: it.g}))}"></i><span>${esc(it.channel)}</span>${it.rateOnly ? (it.dur ? `<em>· ${Math.max(1, mins(it.dur))} min</em>` : '') : `<em>· ${Math.max(1, mins(it.secs))} min</em>`}${rateMini(it)}</span>
      ${sessLines(it.sess, hhmm)}</button>
      ${rateCell(it)}</div>`).join('')}`).join('');
}
// today's bar as the videos you watched, in order: one block per video (sessions of the same video in a row join up),
// a thin line between videos; days the history doesn't fully cover fall back to blocks per theme
// recently watched: sessions of the same video in a row become one entry with one rating
function recent() {
  const out = [];
  for (const h of S.history) {
    const why = h.ix !== undefined ? nearestWord(h.ix, h.iy) : h.intent || '', l = out[out.length - 1];
    if (l && l.vid === h.vid) { l.n++; l.secs += h.secs; if (why && !l.why.includes(why)) l.why.push(why); continue; }
    if (out.length === 15) break;
    out.push({vid: h.vid, title: h.title, channel: h.channel, date: h.date, secs: h.secs, n: 1, why: why ? [why] : []});
  }
  return out;
}
function daySegments(k) {
  const w = day(k).w; if (!w) return [];
  const hs = S.history.filter(h => h.date === k).reverse().map(h => ({vid: h.vid, title: h.title, ch: h.channel, t: videoTheme({vid: h.vid, channelId: cidOf(h), g: h.g}), secs: h.secs}));
  if (P && cur && pending && k === today()) hs.push({vid: cur.vid, title: cur.title, ch: cur.channel, t: videoTheme(cur), secs: pending});
  const sum = hs.reduce((a, h) => a + h.secs, 0);
  if (!sum || sum < w * 0.9) return themeSplit(k);
  const segs = []; hs.forEach(h => { const l = segs[segs.length - 1]; if (l && l.vid === h.vid) l.secs += h.secs; else segs.push({...h}); });
  return segs.map(x => [x.t, x.secs * w / sum, x.title, x.ch]);
}
// a small bubble over a bar segment or a map dot: which video it was, its channel and minutes (hover, or tap on a phone)
let tipEl = null;
const tipAttrs = (title, sub) => `data-tip="${esc(title)}" data-tsub="${esc(sub)}"`;
function tipShow(el) {
  let t = $('#tip'); if (!t) { t = document.createElement('div'); t.id = 'tip'; t.className = 'tip'; t.setAttribute('role', 'tooltip'); document.body.appendChild(t); }
  t.innerHTML = `<b>${esc(el.dataset.tip)}</b>${el.dataset.tsub ? `<span>${esc(el.dataset.tsub)}</span>` : ''}`; t.hidden = false;
  const r = el.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight;
  const x = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)), y = r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8;
  t.style.left = x + 'px'; t.style.top = y + 'px'; tipEl = el;
}
const tipHide = () => { const t = $('#tip'); if (t) t.hidden = true; tipEl = null; };
document.addEventListener('pointerover', e => { if (e.pointerType === 'touch') return; const el = e.target.closest('[data-tip]'); if (el) { if (el !== tipEl) tipShow(el); } else if (tipEl) tipHide(); });
document.addEventListener('click', e => { const el = e.target.closest('[data-tip]'); if (el) { if (tipEl === el && matchMedia('(hover:none)').matches) tipHide(); else tipShow(el); } else if (tipEl) tipHide(); });
window.addEventListener('scroll', () => tipEl && tipHide(), {passive: true});
const minTxt = secs => secs < 60 ? 'under a minute' : mins(secs) + ' min';
const segTip = (t, secs, title, ch) => tipAttrs(title || themeName(t), [ch, minTxt(secs)].filter(Boolean).join(' · '));
function meter() {
  const d = day(today()), b = S.settings.budget * 60, range = Math.max(b, d.w);
  $('#mToday').textContent = mins(d.w); $('#mBudget').textContent = S.settings.budget;
  $('#mScale').innerHTML = daySegments(today()).map(([t, secs, title, ch]) => `<i style="width:${secs / range * 100}%;background:${themeColor(t)}" ${segTip(t, secs, title, ch)}></i>`).join('')
    + (d.w > b ? `<b class="ov" style="left:${b / range * 100}%;width:${(d.w - b) / range * 100}%"></b>` : '');
  $('#dateline').textContent = dayNow().toLocaleDateString('en-GB', {weekday: 'long', day: 'numeric', month: 'long'});
}
// point each note's spike at the middle of its card's first button
function placeTails() { document.querySelectorAll('.card .why').forEach(w => { const b = w.parentElement.querySelector('.acts .primary'); if (b) w.style.setProperty('--tail', Math.max(8, b.offsetLeft - w.offsetLeft + b.offsetWidth / 2 - 6) + 'px'); }); }
window.addEventListener('resize', () => requestAnimationFrame(placeTails));
function applyPalette() {
  const id = S.settings.palette in S.palettes ? S.settings.palette : 'ultramarine', p = S.palettes[id];
  $('#palette').textContent = `:root{--hl:light-dark(${p.hl[0]},${p.hl[1]});--hl-ink:light-dark(${p.ink[0]},${p.ink[1]})}`;
  $('#favicon').href = `assets/icons/${id}.svg`; $('#touchicon').href = `assets/icons/${id}-180.png`;
}
// phones: one pill slides behind the selected tab, a little wider than the tab (like iOS), never past the bar's edge
function placePill() {
  const nav = $('#nav'), pill = nav && nav.querySelector('.pill'), a = nav && nav.querySelector('a[aria-current]');
  if (!pill || !a || !pill.offsetParent) return;
  const out = 8, gap = 4, l = Math.max(gap, a.offsetLeft - out), r = Math.min(nav.clientWidth - gap, a.offsetLeft + a.offsetWidth + out);
  pill.style.left = l + 'px'; pill.style.width = (r - l) + 'px';
  if (!pill.classList.contains('on')) requestAnimationFrame(() => pill.classList.add('on')); // no slide on the first placement
}
window.addEventListener('resize', () => placePill());
// Filter rows scroll sideways: fade the side with more chips, and let a mouse wheel scroll them (until the end, then the page scrolls)
const fEdges = f => { f.classList.toggle('fl', f.scrollLeft > 2); f.classList.toggle('fr', f.scrollLeft + f.clientWidth < f.scrollWidth - 2); };
document.addEventListener('scroll', e => { if (e.target.classList && e.target.classList.contains('filters')) fEdges(e.target); }, true);
document.addEventListener('wheel', e => { const f = e.target.closest && e.target.closest('.filters'); if (!f || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
  const max = f.scrollWidth - f.clientWidth; if ((e.deltaY > 0 && f.scrollLeft < max - 1) || (e.deltaY < 0 && f.scrollLeft > 0)) { f.scrollLeft += e.deltaY; e.preventDefault(); } }, {passive: false});
window.addEventListener('resize', () => document.querySelectorAll('.filters').forEach(fEdges));
function render() {
  if (!S) return;
  tipHide();
  let v = location.hash.slice(1) || 'feed'; if (v === 'later') v = 'list'; if (v === 'discover' || v === 'picks') v = 'feed'; if (v === 'you') v = 'taste';
  const view = views[v] ? v : 'feed', tab = ['channels', 'keys', 'limits', 'updates', 'backups', 'schedule', 'colors'].includes(view) ? 'settings' : view === 'history' ? 'stats' : view;
  document.querySelectorAll('#nav a').forEach(a => a.toggleAttribute('aria-current', a.hash === '#' + tab));
  placePill();
  const upd = $('#nav a[href="#settings"]'); if (upd) upd.classList.toggle('dot', !!(S.update.latest && S.update.latest.newer));
  // keep typed text in textareas across re-renders
  const keep = {}; [].forEach(id => { const e = document.getElementById(id); if (e && e.dataset.dirty) keep[id] = e.value; });
  const imgs = new Map(); $('#main').querySelectorAll('img').forEach(i => { if (i.complete && i.naturalWidth) imgs.set(i.src, i); });
  const fScroll = [...$('#main').querySelectorAll('.filters')].map(f => f.scrollLeft);
  $('#main').innerHTML = views[view]();
  $('#main').querySelectorAll('.filters').forEach((f, i) => { f.scrollLeft = fScroll[i] || 0; fEdges(f); });
  $('#main').querySelectorAll('img').forEach(n => { const o = imgs.get(n.src); if (o) { n.replaceWith(o); imgs.delete(n.src); } }); // reuse loaded thumbnails: no flicker on a redraw
  if (view === 'taste') { drawTaste(); markGenre(tOpen); }
  placeTails();
  Object.entries(keep).forEach(([id, val]) => { const e = document.getElementById(id); if (e) { e.value = val; e.dataset.dirty = 1; } });
  meter();
}

/* ---------- intention dialog ---------- */
const dlg = $('#dlg'); let intent = '', ixy = null;
/* Why are you watching: a field from relaxed to focused (x) and from feeling to mind (y).
 * The tap is saved as coordinates; the nearest word is only a label, so the words can change later. */
const ISLOTS = {relaxed_mind: [[24, 15], [31, 28], [20, 41]], focused_mind: [[76, 15], [69, 28], [80, 41]], relaxed_feeling: [[20, 59], [31, 72], [24, 85]], focused_feeling: [[80, 59], [69, 72], [76, 85]]};
const iwords = () => Object.entries(ISLOTS).flatMap(([k, pos]) => pos.map((p, i) => ({t: ((S.intentWords || {})[k] || [])[i] || '', x: (p[0] - 50) / 50, y: (50 - p[1]) / 50, px: p}))).filter(w => w.t);
const nearestWord = (x, y) => iwords().reduce((b, w) => { const d = Math.hypot(w.x - x, w.y - y); return !b || d < b.d ? {t: w.t, d} : b; }, null)?.t || '';
const intentPad = (dots = '') => `<div class="ipad${dots ? ' mini' : ''}" ${dots ? '' : 'id="ipad"'}><i class="ax v"></i><i class="ax h"></i>
  <span class="al t">mind</span><span class="al b">feeling</span><span class="al l">relaxed</span><span class="al r">focused</span>
  ${iwords().map(w => `<span class="w" data-w="${esc(w.t)}" style="left:${w.px[0]}%;top:${w.px[1]}%">${esc(w.t)}</span>`).join('')}${dots || '<b class="idot" hidden></b>'}</div>`;
function setIntent(e) {
  const pad = $('#ipad'), r = pad.getBoundingClientRect(), px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
  ixy = [Math.round((px * 2 - 1) * 100) / 100, Math.round((1 - py * 2) * 100) / 100]; intent = nearestWord(...ixy);
  const dot = pad.querySelector('.idot'); dot.hidden = false; dot.style.left = px * 100 + '%'; dot.style.top = py * 100 + '%';
  pad.querySelectorAll('.w').forEach(w => w.classList.toggle('on', w.dataset.w === intent));
  $('#iword').textContent = intent;
}
let padDown = false;
document.addEventListener('pointerdown', e => { if (e.target.closest('#ipad')) { padDown = true; e.target.closest('#ipad').setPointerCapture(e.pointerId); setIntent(e); } });
document.addEventListener('pointermove', e => { if (padDown && $('#ipad')) setIntent(e); });
document.addEventListener('pointerup', () => { padDown = false; });
function whyBox(last) {
  const recent = S.history.filter(h => last.slice(0, 7).includes(h.date)), by = {};
  recent.forEach(h => { const k = h.ix !== undefined ? nearestWord(h.ix, h.iy) : h.intent; if (k) by[k] = (by[k] || 0) + h.secs; });
  const pts = S.history.filter(h => h.ix !== undefined && h.date >= dayOffset(29)), maxS = Math.max(1, ...pts.map(h => h.secs));
  if (!pts.length && !Object.keys(by).length) return '';
  const dots = pts.map(h => { const r = 5 + 9 * Math.sqrt(h.secs / maxS), t = videoTheme({vid: h.vid, channelId: cidOf(h), g: h.g}); return `<b class="idot" style="left:${(h.ix + 1) * 50}%;top:${(1 - h.iy) * 50}%;width:${r * 2}px;height:${r * 2}px;background:${!t ? 'var(--unsorted)' : t.includes('+') ? `linear-gradient(90deg,${t.split('+').map(x => themeColor(x)).join(' 50%,')} 50%)` : themeColor(t)}" ${tipAttrs(h.title, [h.channel, minTxt(h.secs)].filter(Boolean).join(' · '))}></b>`; }).join('');
  return `<section class="box"><h4>Why you watched</h4><div class="whygrid">${pts.length ? `<div class="whypad">${intentPad(dots)}<p class="lede" style="margin:6px 0 0">Last 30 days; bigger dots are longer sessions, colors are themes.</p></div>` : ''}
   <div class="whylist">${Object.entries(by).sort((a, c) => c[1] - a[1]).map(([k, v]) => `<div class="chan"><span>${esc(k)}</span><span class="info">${mins(v)} min</span></div>`).join('')}</div></div></section>`;
}
// the theme a video belongs to, if the taste map knows it (a pick's micro-genre, or its channel)
const videoTheme = v => { const id = genresOf(v)[0], g = id && S.taste.genres.find(x => x.id === id); return g ? g.themes.slice(0, 2).join('+') : ''; };
// today's time by theme, then a video's minutes as a block that grows in (what it will add before, what it added after); the budget is marked on the bar
function budgetRead(base, add, vt) {
  const vc = vt ? themeColor(vt.split('+')[0]) : 'var(--mute)';
  return `<p class="aread">${base >= 30 || !add ? `<b>${mins(base)}</b>` : ''}${add ? `${base >= 30 ? ' + ' : ''}<b style="color:${vc}">${Math.max(1, mins(add))}</b>` : ''} min of ${S.settings.budget} min today</p>`;
}
function budgetBar(parts, base, add, vt) {
  const b = S.settings.budget * 60, range = Math.max(b, base + add) * 1.05;
  return `${budgetRead(base, add, vt)}
   <div class="abar">${parts.map(([t, secs]) => `<i style="width:${secs / range * 100}%;background:${themeColor(t)}"></i>`).join('')}${add ? `<i class="add" data-w="${add / range * 100}" style="width:0;background:${themeColor(vt)}"></i>` : ''}${base + add > b ? `<b class="ov" data-w="${(base + add - b) / range * 100}" style="left:${b / range * 100}%;width:${Math.max(0, base - b) / range * 100}%"></b>` : '<s style="left:' + b / range * 100 + '%"></s>'}</div>`;
}
// the video's minutes grow in slowly once the sheet is on screen
const growIn = root => setTimeout(() => document.querySelectorAll(`${root} .add, ${root} .ov[data-w]`).forEach(el => { void el.offsetWidth; el.style.width = el.dataset.w + '%'; }), 250);
function ask(vid) {
  const v = lookup(vid) || {vid, title: 'Video'}, d = day(today()), b = S.settings.budget * 60;
  const rem = Math.max(0, durOf(v) - (S.pos[vid] || 0)), range = Math.max(b, d.w + rem) * 1.05, over = d.w >= b; // only what's left of a started video counts
  intent = ''; ixy = null;
  // today's time by theme, then this video as a light block that grows in; the budget is marked under the bar
  $('#dlgBody').innerHTML = `${budgetBar(daySegments(today()), d.w, rem, videoTheme(v))}
   ${intentPad()}
   <div class="ipick"><span id="iword" class="sub">Why are you watching? Tap where it sits.</span><div class="acts" style="margin:0"><button class="ghost" data-act="cancel">Not now</button><button class="${over ? 'warn' : 'primary'}" data-go="${esc(vid)}">${over ? 'Watch anyway' : 'Watch'}</button></div></div>`;
  dlg.showModal();
  growIn('#dlgBody');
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
  api('watch', {vid: cur.vid, secs, d: today(), sid, t: cur.title, c: cur.channel || '', cid: cur.channelId || '', g: cur.g || '', dur: cur.dur || dur, intent, ...(ixy ? {ix: ixy[0], iy: ixy[1]} : {}), pos: curPos()}).catch(() => { pending += secs; });
  const he = S.history.slice(0, 30).find(h => h.sid === sid && h.date === today()); // the same entry the server keeps, so lists and bars don't wait for a reload
  if (he) he.secs += secs; else S.history.unshift({sid, vid: cur.vid, title: cur.title, channel: cur.channel || '', cid: cur.channelId || '', date: today(), at: Math.round(Date.now() / 1000), secs, intent, ...(cur.g ? {g: cur.g} : {}), ...(ixy ? {ix: ixy[0], iy: ixy[1]} : {})});
  if (!isWatched(cur.vid)) { S.started = S.started && !Array.isArray(S.started) ? S.started : {}; S.started[cur.vid] = {vid: cur.vid, title: cur.title, channel: cur.channel || '', channelId: cur.channelId || '', dur: cur.dur || dur, at: Date.now() / 1000}; }
}
let capsOff = false;
const noCaptions = p => { try { p.unloadModule('captions'); p.unloadModule('cc'); } catch (e) {} };
async function play(vid) {
  $('#pClose').hidden = false;
  capsOff = false;
  cur = lookup(vid) || {vid, title: 'Video', channel: ''}; sess = 0; pending = 0; sid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  $('#pTitle').textContent = cur.title; $('#player').classList.add('on'); $('#budgetHit').style.display = 'none';
  $('#stage').innerHTML = '<div class="frame"><div id="yt"></div></div>';
  await loadAPI();
  P = new YT.Player('yt', {host: 'https://www.youtube-nocookie.com', videoId: vid,
    playerVars: {autoplay: 1, rel: 0, modestbranding: 1, iv_load_policy: 3, playsinline: 1, cc_load_policy: 0, start: Math.floor(S.pos[vid] || 0), origin: location.origin},
    // captions start off: YouTube may switch them on by itself (e.g. when the video's language differs from the browser's); the CC button still works
    events: {onReady: e => noCaptions(e.target), onStateChange: e => { if (e.data === 1 && !capsOff) { capsOff = true; noCaptions(e.target); } if (e.data === 0) finish(true); }, onError: e => e.data === 100 ? gone(cur.vid) : toast('YouTube error ' + e.data + (e.data === 150 || e.data === 101 ? ': the creator disabled embedding for this video' : ''))}});
  clearInterval(timer); timer = setInterval(tick, 1000); info();
}
function tick() {
  if (!P || !P.getPlayerState || P.getPlayerState() !== 1) return;
  sess++; pending++;
  S.days[today()] = S.days[today()] || {w: 0, l: 0}; const d = S.days[today()]; d.w++;
  if (!S.byTheme || Array.isArray(S.byTheme)) S.byTheme = {}; // keep the colors of today's bar current while watching
  const bt = S.byTheme[today()] = S.byTheme[today()] && !Array.isArray(S.byTheme[today()]) ? S.byTheme[today()] : {}, vk = videoTheme(cur); bt[vk] = (bt[vk] || 0) + 1;
  const b = S.settings.budget * 60;
  if (d.w >= b) $('#budgetHit').style.display = 'block';
  if (d.w === b && S.settings.hardStop) { P.pauseVideo(); toast('Budget reached. Video paused.'); }
  if (pending >= 15) flush();
  info();
}
function info() { $('#pInfo').textContent = `${cur.channel || ''} · this session ${clock(sess)} · today ${mins(day(today()).w)} / ${S.settings.budget} min`; }
function finish(ended) {
  clearInterval(timer);
  // watched: it ran to the end, or was closed in its last 8 %, but at most the last 90 seconds (a long video's credits don't count)
  let left = Infinity, D = 0; try { D = P.getDuration(); left = D ? D - P.getCurrentTime() : Infinity; } catch (e) {}
  const done = ended || left <= Math.min(D * .08, 90);
  flush();
  api('pos', done ? {vid: cur.vid, done: 1} : {vid: cur.vid, t: curPos()}).catch(() => {});
  if (done) { S.watched[cur.vid] = true; if (S.started) delete S.started[cur.vid]; } else S.pos[cur.vid] = curPos();
  try { P.destroy(); } catch (e) {} P = null; // remove the player before YouTube's end screen can show suggestions
  if (done) { // ran to the end, or closed just before it: the same end screen with the rating either way
    $('#stage').innerHTML = `<div class="done"><h2>Done.</h2>${budgetRead(Math.max(0, day(today()).w - sess), sess, videoTheme(cur))}
     <p class="dq">Was it worth your time?</p><div class="acts" style="margin-top:16px">${voteBtns(cur)}</div>
     <div class="acts" style="margin-top:22px"><button class="primary" data-act="close">Go back</button>${tryBtn(cur)}</div></div>`;
    $('#pClose').hidden = true;
  } else closePlayer();
}
// a video that was deleted or made private: say so, and offer to clear it out of Saved and Continue watching
function gone(vid) {
  const kept = inList(vid) || (S.started && S.started[vid]);
  if (!kept) { toast('This video was removed or made private.'); return; }
  confirmBox('This video is gone', 'It was removed or made private on YouTube. Remove it from Saved?', 'Remove', () => {
    closePlayer();
    if (S.started && S.started[vid]) { delete S.started[vid]; act('startedRemove', {vid}, {quiet: true}); }
    if (inList(vid)) act('laterRemove', {vid});
  });
}
// YouTube answers a deleted video's thumbnail with a small grey placeholder (120×90), so such cards can say so before you tap them
document.addEventListener('load', e => { const i = e.target; if (i.tagName === 'IMG' && i.naturalWidth === 120 && i.naturalHeight === 90 && i.closest('.thumb')) i.closest('.card')?.classList.add('unavail'); }, true);
function closePlayer() { $('#pClose').hidden = false; $('#player').classList.remove('on'); $('#stage').innerHTML = ''; render(); setTimeout(() => freshen(0), 1500); } // fresh numbers once the last minutes are saved
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); else freshen(0); });
// keep the bar and lists current: when slowww comes back to the front (also as a home-screen app), when you switch tabs, and every few minutes
let lastFresh = Date.now();
function freshen(maxAge) { if (document.hidden || P || $('#dlg').open || Date.now() - lastFresh < maxAge) return; refreshState(); }
window.addEventListener('pageshow', e => { if (e.persisted) freshen(0); });
window.addEventListener('focus', () => freshen(30e3));
window.addEventListener('hashchange', () => freshen(60e3));
setInterval(() => { freshen(5 * 60e3); if (S && !P) meter(); }, 60e3); // the minute check also moves the bar to a new day after midnight

/* ---------- events ---------- */
document.addEventListener('change', e => { if (e.target.id === 'wish' && e.target.value !== (S.taste.wish || '')) { S.taste.wish = e.target.value; act('wish', {text: e.target.value}, {quiet: true, noRender: true}); } });
document.addEventListener('input', e => { if (e.target.id === 'histQ') { histQ = e.target.value; histLimit = 200; const l = $('#histList'); if (l) l.innerHTML = histTab === 'skipped' ? skipHtml() : histList(); } });
document.addEventListener('click', async e => {
  if (!e.target.closest('.more')) closeMenus();
  const bub = e.target.closest('#tmap .b'); if (bub) { const n = tmapNodes[+bub.dataset.i]; if (n) openGenre(n.id, true); return; }
  if (e.target.closest('#tmap')) { openGenre('', true); return; }
  const t = e.target.closest('button,a[data-act]'); if (!t) return; const ds = t.dataset;
  if (t.closest('.menu')) closeMenus();
  if (ds.gopen) { openGenre(ds.gopen, false, ds.gt); return; }
  if (ds.gjump) { jumpGenre(ds.gjump); return; }
  if (ds.play) { e.preventDefault(); ask(ds.play); }
  else if (ds.go) { dlg.close(); play(ds.go); }
  else if (ds.vote) {
    const v = lookup(ds.vid) || {vid: ds.vid}; const nv = voteOf(ds.vid) === +ds.vote ? 0 : +ds.vote;
    S.votes = S.votes && !Array.isArray(S.votes) ? S.votes : {};
    if (nv) S.votes[ds.vid] = {v: nv, q: v.q || ''}; else delete S.votes[ds.vid];
    document.querySelectorAll('.vote[data-vote]').forEach(b => { if (b.dataset.vid === ds.vid) b.setAttribute('aria-pressed', voteOf(ds.vid) === +b.dataset.vote); }); // every place the video shows up
    act('vote', {vid: ds.vid, v: nv, t: v.title || '', c: v.channel || '', cid: v.channelId || '', q: v.q || '', dur: durOf(v) || v.dur || 0}, {quiet: true, noRender: true});
    if (rating === ds.vid && nv) setTimeout(() => { if (rating === ds.vid) { rating = ''; render(); } }, 600);
    if (nv < 0 && !$('#player').classList.contains('on')) toast('Noted. Fewer like this.');
    if (t.getAttribute('role') === 'menuitem') render();
    if (t.closest('.rpop')) setTimeout(() => { const l = $('#histList'); if (l) l.innerHTML = histTab === 'skipped' ? skipHtml() : histList(); else render(); }, 350); // picked in the pop-over: show the thumb
  }
  else if (ds.act === 'cancel') dlg.close();
  else if (ds.act === 'confirmOk') { dlg.close(); const f = onConfirm; onConfirm = null; if (f) f(); }
  else if (ds.act === 'updateCheck') act('updateCheck').then(() => { const u = S.update.latest; if (u) toast(u.newer ? `v${u.version} is available` : 'You\'re up to date'); });
  else if (ds.act === 'updateInstall') { const u = S.update.latest; confirmBox(`Install v${u.version}?`, `A backup of v${esc(S.version)} is saved first, so you can go back anytime. Your data stays as it is. The page reloads when it's done.`, 'Install', () => runUpdate('updateInstall', {})); }
  else if (ds.delbackup) confirmBox(`Delete v${ds.ver}?`, 'You can no longer go back to this version. Your data stays as it is.', 'Delete', () => act('backupDelete', {name: ds.delbackup}));
  else if (ds.act === 'delbackups') confirmBox('Delete all earlier versions?', 'You can no longer go back to them. Your data stays as it is.', 'Delete all', () => act('backupDelete', {all: 1}));
  else if (ds.restore) confirmBox(`Go back to v${ds.ver}?`, `The current version v${esc(S.version)} is saved as a backup first. Your data stays as it is.`, 'Restore', () => runUpdate('updateRestore', {name: ds.restore}));
  else if (ds.act === 'close') closePlayer();
  else if (ds.act === 'refresh') act('refresh');
  else if (ds.mode) { S.settings.appearance = ds.mode; if (ds.mode === 'auto') delete document.documentElement.dataset.mode; else document.documentElement.dataset.mode = ds.mode; act('settings', {settings: {appearance: ds.mode}}); }
  else if (ds.act === 'moreToday') { try { localStorage.setItem(moreKey, today()); } catch {} render(); }
  else if (ds.gw) { // more → less → as usual
    const g = S.taste.genres.find(x => x.id === ds.gw); if (!g) return; g.w = W_NEXT[g.w || 0];
    t.dataset.w = g.w; t.setAttribute('aria-pressed', g.w === 1); const em = t.querySelector('em'); if (em) em.remove(); if (g.w) t.insertAdjacentHTML('beforeend', `<em>${wLabel[g.w]}</em>`);
    act('genreWeight', {id: g.id, w: g.w}, {quiet: true, noRender: true});
  }
  else if (ds.act === 'discoverRun') { const w = $('#wish'); const wish = w ? w.value : undefined; if (w) S.taste.wish = wish; dlg.close(); location.hash = 'feed'; fSrc = ''; act('discoverRun', wish === undefined ? {} : {wish}); }
  else if (ds.act === 'picksDialog') openPicks();
  else if (ds.act === 'resortDialog') openResort();
  else if (ds.act === 'resort') { if (has('claude')) { dlg.close(); location.hash = 'taste'; toast('Re-sorting your genres…'); act('resortRun'); } else openResort(); }
  else if (ds.act === 'resortPrompt') {
    t.textContent = 'Preparing…';
    try { resortText = (await api('resortPrompt')).prompt; await navigator.clipboard.writeText(resortText); t.textContent = 'Copied'; toast('Prompt copied. Paste it into a chat with Claude.'); }
    catch (err) { t.textContent = 'Copy prompt'; toast('Copying failed. Try again, or allow clipboard access.'); }
  }
  else if (ds.act === 'resortManual') { const r = $('#resortReply').value.trim(); if (!r) { toast('Paste Claude\'s reply first'); return; } dlg.close(); const j = await act('resortManual', {reply: r}); if (j) resortText = ''; }
  else if (ds.act === 'addLater') openAddLater();
  else if (ds.act === 'prompt') {
    t.textContent = 'Preparing…';
    try { const w = $('#wish'); if (w) S.taste.wish = w.value; promptText = (await api('prompt', w ? {wish: w.value} : {})).prompt; await navigator.clipboard.writeText(promptText); t.textContent = 'Copied'; toast('Prompt copied. Paste it into a chat with Claude.'); }
    catch (err) { t.textContent = 'Copy prompt'; toast('Copying failed. Try again, or allow clipboard access.'); }
  }
  else if (ds.act === 'discoverManual') { const r = $('#reply').value.trim(); if (!r) { toast('Paste Claude\'s reply first'); return; } dlg.close(); location.hash = 'feed'; fSrc = ''; const j = await act('discoverManual', {reply: r}); if (j) promptText = ''; }
  else if (ds.act === 'subsCheck') { busy.subsCheck = true; render(); try { subs = (await api('subsCheck')).subs; } catch (err) { toast(err.message); } busy.subsCheck = false; render(); }
  else if (ds.addsub) { const c = subs.find(x => x.id === ds.addsub); subs = subs.filter(x => x.id !== ds.addsub); act('channelAdd', {id: c.id, title: c.title}); }
  else if (ds.ignoresub) { subs = subs.filter(x => x.id !== ds.ignoresub); act('subsIgnore', {id: ds.ignoresub}, {quiet: true}); }
  else if (ds.clear) act('secrets', {[ds.clear]: ''});
  else if (ds.menu) { const m = t.parentElement, open = !m.classList.contains('open'); closeMenus(); m.classList.toggle('open', open); t.setAttribute('aria-expanded', open); }
  else if (ds.lv) { langF[ds.lv] = ds.lang || ''; try { localStorage.setItem('slowww.lang', JSON.stringify(langF)); } catch (e) {} render(); }
  else if (ds.share) shareVideo(ds.share);
  else if (ds.htab) { histTab = ds.htab; render(); }
  else if (ds.histmore) { histLimit += 200; const l = $('#histList'); if (l) l.innerHTML = histList(); }
  else if (ds.rateopen) { rating = ds.rateopen; render(); }
  else if (ds.ratedone) { rating = ''; render(); }
  else if (ds.savetoggle) { const vid = ds.savetoggle, to = !inList(vid), p = savePend[vid] = {to, start: Date.now(), timer: setTimeout(() => {
      if (savePend[vid] !== p) return; delete savePend[vid];
      if (!to) { S.watchlist = S.watchlist.filter(x => x.vid !== vid); act('laterRemove', {vid}, {quiet: true, noRender: true}); }
      else { const v = lookup(vid); if (v) { const item = {...v}; Object.keys(item).forEach(k => { if (k[0] === '_') delete item[k]; }); S.watchlist.unshift(item); act('laterAdd', {item}, {quiet: true, noRender: true}); } }
      render(); }, LEAVE_MS)};
    render(); }
  else if (ds.savecancel) { const p = savePend[ds.savecancel]; if (p) { clearTimeout(p.timer); delete savePend[ds.savecancel]; render(); } }
  else if (ds.untry) { const c = S.channels.find(x => x.id === ds.untry); act('channelRemove', {id: ds.untry}); toast(`Stopped trying ${c ? c.title : 'this channel'}`); }
  else if (ds.hide) rate(ds.hide, 'hidden', ds.src || '');
  else if (ds.undo) unrate(ds.undo);
  else if (ds.unrate) unrate(ds.unrate);
  else if (ds.gotolist !== undefined) location.hash = 'list';
  else if (ds.palette) { S.settings.palette = ds.palette; applyPalette(); act('settings', {settings: {palette: ds.palette}}); }
  else if (ds.unstart) { const vid = ds.unstart; startGone(vid, 'Removed from Continue watching', 'unstart', () => { if (S.started) delete S.started[vid]; delete S.pos[vid]; act('startedRemove', {vid}, {quiet: true, noRender: true}); }); }
  else if (ds.act === 'guide') openGuide();
  else if (ds.later && leaving[ds.later] && leaving[ds.later].kind === 'unlater') unrate(ds.later); // still saved: just keep it
  else if (ds.later) { const v = lookup(ds.later); if (v) { const item = {...v}; Object.keys(item).forEach(k => { if (k[0] === '_') delete item[k]; }); S.watchlist.unshift(item);
    if (ds.src === 'feed' || ds.src === 'picks' || ds.src === 'search') startLeaving(v.vid, 'Saved', 'later'); else { render(); toast('Saved'); }
    act('laterAdd', {item}, {quiet: true, noRender: true}); } }
  else if (ds.f) { const cur = {src: fSrc, theme: fTheme, genre: fGenre, ltheme: lTheme, lgenre: lGenre}[ds.f], nv = cur === ds.v ? '' : ds.v;
    if (ds.f === 'src') fSrc = nv; else if (ds.f === 'theme') { fTheme = nv; fGenre = ''; } else if (ds.f === 'genre') fGenre = nv; else if (ds.f === 'ltheme') { lTheme = nv; lGenre = ''; } else lGenre = nv; render(); }
  else if (ds.act === 'searchToggle') { searchOpen = !searchOpen; if (!searchOpen) found = null; render(); if (searchOpen) { const i = $('#searchForm input'); if (i) i.focus(); } }
  else if (ds.act === 'searchClose') { found = null; render(); }
  else if (ds.follow) { const v = lookup(ds.follow) || (cur && cur.vid === ds.follow ? cur : null); if (v) startTry(v, !ds.btn); }
  else if (ds.trycancel) cancelTry(ds.trycancel);
  else if (ds.dismiss) { const v = lookup(ds.dismiss) || {}; S.dismissed[ds.dismiss] = {t: v.title}; render(); act('dismiss', {vid: ds.dismiss, t: v.title || '', c: v.channel || ''}, {quiet: true}); }
  else if (ds.unsave) { if (ds.src === 'list') startLeaving(ds.unsave, 'Removed', 'unlater'); else { S.watchlist = S.watchlist.filter(x => x.vid !== ds.unsave); render(); toast('Removed from Saved'); act('laterRemove', {vid: ds.unsave}, {quiet: true, noRender: true}); } }
  else if (ds.hidesaved) { const vid = ds.hidesaved, v = lookup(vid) || {vid}; startGone(vid, 'Not interested', 'hiddenSaved', () => { S.dismissed[vid] = {t: v.title}; S.watchlist = S.watchlist.filter(x => x.vid !== vid); act('laterRemove', {vid}, {quiet: true, noRender: true}); act('rate', {vid, kind: 'hidden', src: 'list', t: v.title || '', c: v.channel || '', cid: v.channelId || '', q: v.q || ''}, {quiet: true, noRender: true}); }); }
  else if (ds.rerate || ds.hrate) ratePop(ds.rerate || ds.hrate, t);
  else if (ds.unchan) act('channelRemove', {id: ds.unchan});
  else if (ds.keep) act('channelKeep', {id: ds.keep});
});
// timeline: tap a line to show its name (pointing at it does the same on a computer)
document.addEventListener('click', e => { const g = e.target.closest('.tln'); document.querySelectorAll('.tln.on').forEach(x => { if (x !== g) x.classList.remove('on'); }); if (g) { g.classList.toggle('on'); jumpGenre(g.dataset.gid); } });
// from the timeline or the History: open that micro-genre in the list above and scroll to it (if it still exists)
function jumpGenre(id) { const g = id && S.taste.genres.find(x => x.id === id); if (!g) return; if (tOpen !== id) openGenre(id, true); else { const row = document.querySelector(`.trow[data-gopen="${CSS.escape(id)}"]`); if (row) row.scrollIntoView({behavior: 'smooth', block: 'center'}); } }
// tapping the tab you're already on scrolls back to the top
$('#nav').addEventListener('click', e => { const a = e.target.closest('a'); if (a && a.hash === (location.hash || '#feed')) { e.preventDefault(); window.scrollTo({top: 0, behavior: 'smooth'}); } });
$('#pClose').onclick = () => P ? finish(false) : closePlayer();
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#player').classList.contains('on') && !dlg.open) P ? finish(false) : closePlayer(); });
document.addEventListener('mouseover', e => { const r = e.target.closest('.trow'); if (r) markGenre(r.dataset.gopen); });
document.addEventListener('mouseout', e => { const r = e.target.closest('.trow'); if (r && !r.contains(e.relatedTarget)) markGenre(tOpen); });
document.addEventListener('input', e => {
  if (['persona', 'interests', 'reply'].includes(e.target.id)) e.target.dataset.dirty = 1;
  if (e.target.id === 'chanSearch') { const q = e.target.value.trim().toLowerCase(); document.querySelectorAll('.chan[data-name]').forEach(r => { r.hidden = !!q && !r.dataset.name.includes(q); }); }
});
function closeMenus() { document.querySelectorAll('.more.open').forEach(m => { m.classList.remove('open'); const b = m.querySelector('[data-menu]'); if (b) b.setAttribute('aria-expanded', 'false'); }); }
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(); const b = e.target.closest && e.target.closest('#tmap .b'); if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); const n = tmapNodes[+b.dataset.i]; if (n) openGenre(n.id, true); } });

document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, fd = new FormData(f);
  if (f.id === 'searchForm') { const q = String(fd.get('q')).trim(); if (!q) return; searchQ = q; busy.search = true; render();
    api('search', {q}).then(j => { found = j.items; }).catch(err => toast(err.message)).finally(() => { busy.search = false; render(); }); return; }
  if (f.id === 'laterForm') { dlg.close(); act('laterAdd', {url: fd.get('url')}); }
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
window.addEventListener('hashchange', () => { window.scrollTo(0, 0); render(); }); // a new page starts at the top
let resizeT; window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (document.getElementById('tmap')) drawTaste(); }, 200); });

/* ---------- start ---------- */
async function refreshState() { lastFresh = Date.now(); try { S = (await api('state')).state; render(); } catch (e) { toast(e.message); } }
(async () => {
  await refreshState(); if (!S) return;
  const now = Date.now() / 1000;
  if (has('yt') && S.channels.length && now - S.feed.at > 3 * 3600) await act('refresh', {}, {quiet: true});
  if (has('yt') && [...S.feed.items, ...(S.discover.items || []), ...S.watchlist, ...Object.values(S.started || {})].some(v => !('lang' in v)) || (S.ratings || []).some(r => r.kind !== 'hidden' && !('dur' in r))) { try { const j = await api('langFill'); if (j.state) { S = j.state; render(); } } catch (e) { /* tried again next time */ } }
  if (has('yt') && has('claude') && now - S.discover.at > 7 * 86400) { toast('Making this week\'s picks…'); await act('discoverRun'); }
  if ((S.settings.updateRepo || S.defaultRepo) && now - S.update.checkedAt > 86400) { try { S = (await api('updateCheck')).state; render(); } catch (e) { /* silent: shown when checking by hand */ } }
})();
}
