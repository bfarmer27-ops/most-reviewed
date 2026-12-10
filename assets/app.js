// Most Reviewed: the list, the pins, the camera and the phone sheet.
import { buildStyle } from './map-style.js';

const root = document.documentElement;
const $ = (id) => document.getElementById(id);
const el = {
  map: $('map'), far: $('far'), halo: $('halo'), panel: $('panel'), grab: $('grab'),
  segView: $('segView'), segFilter: $('segFilter'), scroller: $('scroller'),
  title: $('title'), dek: $('dek'), list: $('list'), status: $('status'), readDate: $('readDate'),
  aboutBtn: $('aboutBtn'), about: $('about'), aboutBody: $('aboutBody'), themeBtn: $('themeBtn'),
  zoomIn: $('zoomIn'), zoomOut: $('zoomOut'), resetView: $('resetView'),
  backBtn: $('backBtn'), prevBtn: $('prevBtn'), nextBtn: $('nextBtn'), placeCount: $('placeCount'),
};

const RAD = Math.PI / 180;
const fmt = new Intl.NumberFormat('en-US');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mqPhone = window.matchMedia('(max-width: 899.98px)');
const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
const isPhone = () => mqPhone.matches;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.1 6.6 20l1-6.1L3.2 9.6l6.1-.9z"/></svg>';
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M8.5 7H17v8.5"/></svg>';
const VIEWS = { earth: { html: 'on <em>Earth</em>', plain: 'on Earth' }, dallas: { html: 'in <em>Dallas</em>', plain: 'in Dallas' } };
const NOUNS = { all: 'places', restaurants: 'restaurants' };
const THEME_COLOR = { day: '#efe8da', night: '#070b10' };

const state = {
  view: 'earth',
  filter: 'all',
  rank: null,
  sheet: 'list',
  sheetH: 0,
  data: null,
  map: null,
  mapLoaded: false,
  pins: [],
  hot: null,
  safeT: 0,
  safeB: 0,
  lastW: window.innerWidth,
  lastH: window.innerHeight,
};

/* ---------------------------------------------------------------- data */
const key = () => state.view + '/' + state.filter;
const items = () => (state.data && state.data.lists[key()]) || [];
const itemAt = (rank) => items().find((p) => p.rank === rank) || null;

function longDate(iso) {
  const d = new Date(iso + 'T12:00:00Z');
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function showStatus(text) {
  el.status.textContent = text;
  el.status.hidden = !text;
}

/* ---------------------------------------------------------------- address bar */
function readUrl() {
  const m = /^#\/(earth|dallas)\/(all|restaurants)(?:\/(\d{1,2}))?$/.exec(location.hash || '');
  if (!m) return { view: 'earth', filter: 'all', rank: null };
  const rank = m[3] ? Number(m[3]) : null;
  return { view: m[1], filter: m[2], rank: rank >= 1 && rank <= 10 ? rank : null };
}

function writeUrl(push) {
  const hash = '#/' + state.view + '/' + state.filter + (state.rank ? '/' + state.rank : '');
  if (hash === location.hash) return;
  try {
    if (push) history.pushState(null, '', hash);
    else history.replaceState(null, '', hash);
  } catch (_) { /* file:// and some embedded browsers refuse; the page still works */ }
}

/* ---------------------------------------------------------------- header + list */
function renderHead() {
  const noun = NOUNS[state.filter];
  el.title.innerHTML = 'The ten <span class="nowrap">most-reviewed</span> <em>' + noun + '</em> ' + VIEWS[state.view].html;
  document.title = 'Most Reviewed: the ten most-reviewed ' + noun + ' ' + VIEWS[state.view].plain;
  const date = state.data ? longDate(state.data.readDate) : '';
  el.dek.textContent = 'Ranked by the number of reviews on Google Maps' + (date ? ', read on ' + date + '.' : '.');
  el.readDate.textContent = date ? 'Counts read ' + date : '';
  for (const b of el.segView.querySelectorAll('.seg__btn')) b.setAttribute('aria-pressed', String(b.dataset.view === state.view));
  for (const b of el.segFilter.querySelectorAll('.seg__btn')) b.setAttribute('aria-pressed', String(b.dataset.filter === state.filter));
  el.segView.dataset.index = state.view === 'earth' ? '0' : '1';
  el.segFilter.dataset.index = state.filter === 'all' ? '0' : '1';
}

function metaLine(p) {
  return state.view === 'earth' ? p.place : p.kind;
}

function rowHtml(p, i, top) {
  const share = top ? Math.max(0.04, p.reviews / top) : 0;
  const rating = p.rating != null ? p.rating.toFixed(1) : null;
  const label = 'Number ' + p.rank + ': ' + p.name + ', ' + metaLine(p) + '. ' + fmt.format(p.reviews) + ' Google reviews' + (rating ? ', rated ' + rating + ' out of 5' : '') + '.';
  return (
    '<li class="row" data-rank="' + p.rank + '" style="--i:' + i + ';--share:' + share.toFixed(4) + '">' +
      '<button class="row__hit" type="button" aria-expanded="false" aria-controls="more-' + p.rank + '" aria-label="' + esc(label) + '">' +
        '<span class="row__rank" aria-hidden="true">' + p.rank + '</span>' +
        '<span class="row__main"><span class="row__name">' + esc(p.name) + '</span><span class="row__meta">' + esc(metaLine(p)) + '</span></span>' +
        '<span class="row__num"><span class="row__count">' + fmt.format(p.reviews) + '</span>' +
          (rating ? '<span class="row__rating">' + STAR + rating + '</span>' : '') +
        '</span>' +
      '</button>' +
      '<span class="row__bar" aria-hidden="true"><span></span></span>' +
      '<div class="row__more" id="more-' + p.rank + '" inert><div>' +
        '<dl class="facts">' +
          (state.view === 'earth' ? '<div><dt>Kind of place</dt><dd>' + esc(p.kind) + '</dd></div>' : '') +
          '<div><dt>Average rating</dt><dd>' + (rating ? rating + ' out of 5' : 'Not shown') + '</dd></div>' +
          '<div class="wide"><dt>Where</dt><dd>' + esc(p.address || p.place) + '</dd></div>' +
        '</dl>' +
        '<div class="row__actions">' +
          '<a class="btn" href="' + esc(p.url) + '" target="_blank" rel="noopener">Open in Google Maps' + ARROW + '</a>' +
          '<button class="link-btn row__back" type="button"><span>Back to all ten</span></button>' +
        '</div>' +
      '</div></div>' +
    '</li>'
  );
}

function renderList() {
  const list = items();
  const top = list.length ? list[0].reviews : 0;
  el.list.innerHTML = list.map((p, i) => rowHtml(p, i, top)).join('');
  el.scroller.scrollTop = 0;
  if (state.data && !list.length) showStatus('This list is empty.');
  else if (state.data) showStatus('');
}

function rowOf(rank) {
  return el.list.querySelector('.row[data-rank="' + rank + '"]');
}

function syncSelection() {
  for (const row of el.list.querySelectorAll('.row')) {
    const on = Number(row.dataset.rank) === state.rank;
    row.classList.toggle('is-active', on);
    row.querySelector('.row__hit').setAttribute('aria-expanded', String(on));
    row.querySelector('.row__more').toggleAttribute('inert', !on);
  }
  for (const pin of state.pins) {
    pin.el.classList.toggle('is-active', pin.rank === state.rank);
    pin.farEl.classList.toggle('is-active', pin.rank === state.rank);
  }
  const n = items().length || 10;
  el.placeCount.textContent = state.rank ? state.rank + ' of ' + n : '';
  el.resetView.disabled = false;
}

function revealRow(rank) {
  if (isPhone()) { el.scroller.scrollTop = 0; return; }
  const row = rowOf(rank);
  if (!row) return;
  const go = () => {
    const r = row.getBoundingClientRect();
    const s = el.scroller.getBoundingClientRect();
    if (r.top < s.top + 8) el.scroller.scrollBy({ top: r.top - s.top - 8, behavior: mqReduce.matches ? 'auto' : 'smooth' });
    else if (r.bottom > s.bottom - 8) el.scroller.scrollBy({ top: Math.min(r.top - s.top - 8, r.bottom - s.bottom + 12), behavior: mqReduce.matches ? 'auto' : 'smooth' });
  };
  setTimeout(go, 60);
  setTimeout(go, 520);
  setTimeout(go, 1000);
}

/* ---------------------------------------------------------------- hover link between rows and pins */
function setHot(rank) {
  if (state.hot === rank) return;
  state.hot = rank;
  for (const row of el.list.querySelectorAll('.row')) row.classList.toggle('is-hot', rank != null && Number(row.dataset.rank) === rank);
  for (const pin of state.pins) {
    pin.el.classList.toggle('is-hot', pin.rank === rank);
    pin.farEl.classList.toggle('is-hot', pin.rank === rank);
  }
}

/* ---------------------------------------------------------------- phone sheet */
function readSafeArea() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  state.safeT = parseFloat(cs.paddingTop) || 0;
  state.safeB = parseFloat(cs.paddingBottom) || 0;
  probe.remove();
}

function sheetStops() {
  const vh = window.innerHeight;
  const full = Math.max(240, vh - state.safeT - 64);
  const peek = 88 + state.safeB;
  const list = clamp(Math.round(vh * 0.46), Math.min(300, full), full);
  return { peek, list, full };
}

function measurePlaceSheet() {
  const before = root.style.getPropertyValue('--sheet-h');
  el.panel.classList.add('is-dragging');
  root.style.setProperty('--sheet-h', 'auto');
  const h = Math.ceil(el.panel.getBoundingClientRect().height);
  root.style.setProperty('--sheet-h', before || '0px');
  void el.panel.offsetHeight;
  el.panel.classList.remove('is-dragging');
  return Math.min(h, sheetStops().full);
}

function setSheet(name) {
  state.sheet = name;
  el.panel.dataset.sheet = name;
  if (!isPhone()) {
    state.sheetH = 0;
    root.style.setProperty('--sheet-h', '0px');
    return;
  }
  const stops = sheetStops();
  const h = name === 'place' ? measurePlaceSheet() : stops[name];
  state.sheetH = h;
  root.style.setProperty('--sheet-h', h + 'px');
  const tall = name === 'full';
  el.grab.setAttribute('aria-expanded', String(tall));
  el.grab.setAttribute('aria-label', name === 'place' ? 'Show the whole list' : tall ? 'Make the list shorter' : 'Make the list taller');
  queuePins(); // the free part of the map changed height, so the nudged pins are placed again
}

function cycleSheet() {
  if (state.sheet === 'place') { select(null, { push: true }); return; }
  setSheet(state.sheet === 'peek' ? 'list' : state.sheet === 'list' ? 'full' : 'list');
  refit(520);
}

function bindSheet() {
  let drag = null;
  el.grab.addEventListener('pointerdown', (e) => {
    if (!isPhone()) return;
    drag = { y: e.clientY, h: state.sheetH, moved: false, last: state.sheetH };
    try { el.grab.setPointerCapture(e.pointerId); } catch (_) {}
  });
  el.grab.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.abs(dy) < 5) return;
    if (!drag.moved) { drag.moved = true; el.panel.classList.add('is-dragging'); }
    const stops = sheetStops();
    drag.last = clamp(drag.h - dy, stops.peek - 12, stops.full);
    root.style.setProperty('--sheet-h', drag.last + 'px');
  });
  const end = () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    el.panel.classList.remove('is-dragging');
    if (!d.moved) { cycleSheet(); return; }
    const stops = sheetStops();
    if (state.sheet === 'place') {
      if (d.last > d.h + 40) { select(null, { push: true }); setSheet('full'); refit(520); }
      else if (d.last < d.h - 40) select(null, { push: true });
      else setSheet('place');
      return;
    }
    let best = 'list';
    let gap = Infinity;
    for (const name of ['peek', 'list', 'full']) {
      const g = Math.abs(stops[name] - d.last);
      if (g < gap) { gap = g; best = name; }
    }
    setSheet(best);
    refit(520);
  };
  el.grab.addEventListener('pointerup', end);
  el.grab.addEventListener('pointercancel', end);
  el.grab.addEventListener('click', (e) => { if (e.detail === 0) cycleSheet(); });

  // In place mode a sideways swipe on the sheet steps to the next or the previous place.
  let sw = null;
  el.scroller.addEventListener('touchstart', (e) => {
    sw = state.sheet === 'place' && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  el.scroller.addEventListener('touchend', (e) => {
    if (!sw || !e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - sw.x;
    const dy = e.changedTouches[0].clientY - sw.y;
    sw = null;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.8) step(dx < 0 ? 1 : -1);
  }, { passive: true });
}

/* ---------------------------------------------------------------- camera maths */
function pad() {
  if (isPhone()) return { top: Math.round(state.safeT + 64), bottom: Math.round(state.sheetH), left: 0, right: 0 };
  const r = el.panel.getBoundingClientRect();
  return { top: 0, bottom: 0, left: Math.round(r.right), right: 0 };
}

function freeArea(p) {
  return { w: Math.max(120, window.innerWidth - p.left - p.right), h: Math.max(120, window.innerHeight - p.top - p.bottom) };
}

const vec = (lat, lng) => [Math.cos(lat * RAD) * Math.cos(lng * RAD), Math.cos(lat * RAD) * Math.sin(lng * RAD), Math.sin(lat * RAD)];

// The side of the globe that shows the most of the ten places at once.
function globeCentre(list) {
  const pts = list.map((p) => vec(p.lat, p.lng));
  let best = { lat: 24, lng: 20, score: -Infinity };
  for (let lat = -28; lat <= 44; lat += 4) {
    for (let lng = -180; lng < 180; lng += 4) {
      const v = vec(lat, lng);
      let seen = 0;
      let sum = 0;
      for (const q of pts) {
        const a = Math.acos(clamp(v[0] * q[0] + v[1] * q[1] + v[2] * q[2], -1, 1));
        if (a < 1.12) seen++;
        sum += a;
      }
      const score = seen * 10 - sum - Math.abs(lat - 22) * 0.012;
      if (score > best.score) best = { lat, lng, score };
    }
  }
  return best;
}

const mercX = (lng) => (lng + 180) / 360;
const mercY = (lat) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / Math.PI) / 2;
const unmercY = (y) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD);

function fitCamera(list, p, margin, maxZoom) {
  const area = freeArea(p);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const q of list) {
    const x = mercX(q.lng);
    const y = mercY(q.lat);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const w = Math.max(40, area.w - margin * 2);
  const h = Math.max(40, area.h - margin * 2);
  const zx = Math.log2(w / (512 * Math.max(1e-9, x1 - x0)));
  const zy = Math.log2(h / (512 * Math.max(1e-9, y1 - y0)));
  return {
    center: [((x0 + x1) / 2) * 360 - 180, unmercY((y0 + y1) / 2)],
    zoom: Math.min(zx, zy, maxZoom),
    pitch: 0,
    bearing: 0,
    padding: p,
  };
}

function overviewCamera() {
  const list = items();
  const p = pad();
  if (state.view === 'earth' || !list.length) {
    const c = list.length ? globeCentre(list) : { lat: 24, lng: 20 };
    const area = freeArea(p);
    const r = Math.max(70, Math.min(area.w, area.h) * (isPhone() ? 0.44 : 0.43));
    const d = 1.5 * window.innerHeight;
    const R = (r * r + r * Math.sqrt(r * r + d * d)) / d;
    const zoom = Math.log2((R * 2 * Math.PI * Math.cos(c.lat * RAD)) / 512);
    return { center: [c.lng, c.lat], zoom, pitch: 0, bearing: 0, padding: p };
  }
  return fitCamera(list, p, isPhone() ? 44 : 84, 13.4);
}

function placeZoom(p) {
  if (typeof p.zoom === 'number') return p.zoom;
  const k = (p.kind || '').toLowerCase();
  if (/park|zoo|garden|airport|theme|amusement|fair|lake|resort|trail|stadium|arena/.test(k)) return 14.6;
  if (/mall|museum|plaza|square|market|aquarium|mosque|palace|basilica|convention|hotel/.test(k)) return 15.7;
  return 16.4;
}

function placeCamera(p) {
  return {
    center: [p.lng, p.lat],
    zoom: placeZoom(p),
    pitch: 52,
    bearing: ((p.rank * 47) % 60) - 30,
    padding: pad(),
  };
}

function km(a, b) {
  const dLat = (b[1] - a[1]) * RAD;
  const dLng = (b[0] - a[0]) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function go(cam, ms) {
  const map = state.map;
  if (!map) return;
  const from = map.getCenter();
  const far = km([from.lng, from.lat], cam.center);
  const dz = Math.abs(map.getZoom() - cam.zoom);
  if (ms === 0) { map.jumpTo(cam); return; }
  if (map.getZoom() < 4.2 && cam.zoom < 4.2) {
    map.easeTo({ ...cam, duration: ms || 1500 });
    return;
  }
  let dur = 900 + dz * 250 + Math.log2(1 + far / 20) * 170;
  if (far > 1500) dur = Math.max(dur, 3400);
  else if (far > 250) dur = Math.max(dur, 2400);
  map.flyTo({ ...cam, duration: ms || clamp(dur, 1100, 4800), curve: 1.5 });
}

function refit(ms) {
  const p = state.rank ? itemAt(state.rank) : null;
  if (!state.map) return;
  if (p) state.map.easeTo({ ...placeCamera(p), duration: ms == null ? 600 : ms });
  else if (ms === 0) state.map.jumpTo(overviewCamera());
  else state.map.easeTo({ ...overviewCamera(), duration: ms == null ? 600 : ms });
}

/* ---------------------------------------------------------------- pins */
function clearPins() {
  for (const pin of state.pins) { pin.marker.remove(); pin.farEl.remove(); }
  state.pins = [];
}

const PIN_HTML = '<span class="pin__stem"></span><span class="pin__body"><span class="pin__dot"></span><span class="pin__tag"></span></span>';

function makePin(p, i, far) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = far ? 'pin pin--far' : 'pin';
  b.tabIndex = -1;
  b.style.setProperty('--i', String(i));
  b.dataset.rank = String(p.rank);
  b.innerHTML = PIN_HTML;
  b.querySelector('.pin__dot').textContent = String(p.rank);
  b.querySelector('.pin__tag').innerHTML = esc(p.name) + '<small>' + (far ? 'On the far side of the globe' : fmt.format(p.reviews) + ' reviews') + '</small>';
  b.setAttribute('aria-label', 'Number ' + p.rank + ': ' + p.name + (far ? ', on the far side of the globe' : ''));
  b.addEventListener('click', (e) => { e.stopPropagation(); select(p.rank, { push: true }); });
  b.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') setHot(p.rank); });
  b.addEventListener('pointerleave', () => setHot(null));
  return b;
}

function renderPins() {
  clearPins();
  if (!state.map || !window.maplibregl) return;
  for (const [i, p] of items().entries()) {
    const b = makePin(p, i, false);
    const f = makePin(p, i, true);
    f.hidden = true;
    el.far.appendChild(f);
    const pin = { rank: p.rank, item: p, el: b, farEl: f, stem: b.firstChild, lngLat: [p.lng, p.lat], marker: null };
    pin.marker = new window.maplibregl.Marker({ element: b, anchor: 'center', opacityWhenCovered: '0' }).setLngLat(pin.lngLat).addTo(state.map);
    state.pins.push(pin);
  }
  layoutPins();
  syncSelection();
}

// The circle the globe draws on the screen, or null once the camera is close to the ground.
function globeDisc() {
  const map = state.map;
  const z = map.getZoom();
  if (z > 4.9) return null;
  const c = map.getCenter();
  const s = map.project(c);
  const d = (map.transform && map.transform.cameraToCenterDistance) || 1.5 * map.getCanvas().clientHeight;
  const R = (512 * Math.pow(2, z)) / (2 * Math.PI * Math.cos(c.lat * RAD));
  return { x: s.x, y: s.y, r: (d * R) / Math.sqrt(d * d + 2 * d * R), lat: c.lat, lng: c.lng, z };
}

// Pins that would sit on top of each other are nudged apart, each on a thin stem back to its true spot.
// A place on the far side of the globe gets a hollow pin on the globe's rim, in the direction it lies.
let pinFrame = 0;
function layoutPins() {
  pinFrame = 0;
  const map = state.map;
  if (!map || !state.pins.length) return;
  const w = window.innerWidth;
  const tr = map.transform;
  const disc = globeDisc();
  const rim = disc && disc.z < 4.3 ? disc : null;
  const turn = map.getBearing() * RAD;
  const live = [];
  for (const pin of state.pins) {
    let hidden = false;
    try { hidden = !!(tr && tr.isLocationOccluded && tr.isLocationOccluded(new window.maplibregl.LngLat(pin.lngLat[0], pin.lngLat[1]))); } catch (_) {}
    const s = map.project(pin.lngLat);
    pin.ax = s.x;
    pin.ay = s.y;
    pin.far = false;
    pin.gone = false;
    if (hidden) {
      if (!rim) { pin.gone = true; pin.farEl.hidden = true; continue; }
      const dLng = (pin.lngLat[0] - rim.lng) * RAD;
      const la = rim.lat * RAD;
      const lb = pin.lngLat[1] * RAD;
      const th = Math.atan2(Math.sin(dLng) * Math.cos(lb), Math.cos(la) * Math.sin(lb) - Math.sin(la) * Math.cos(lb) * Math.cos(dLng)) - turn;
      pin.ax = rim.x + rim.r * Math.sin(th);
      pin.ay = rim.y - rim.r * Math.cos(th);
      pin.far = true;
    }
    pin.x = pin.ax;
    pin.y = pin.ay;
    live.push(pin);
  }
  // A nudged pin stays in the free part of the map: not under the list, and on a phone not in the
  // 18px strip above the list where the handle takes the touches (.grab::before in app.css).
  // A pin is never held back from its own true spot, so the map can still be moved freely.
  const free = pad();
  const air = 17;
  const minX = free.left + air;
  const maxX = w - free.right - air;
  const minY = free.top + air;
  const maxY = window.innerHeight - free.bottom - (isPhone() ? 18 : 0) - air;
  for (let k = 0; k < 48; k++) {
    let moved = false;
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i];
        const b = live[j];
        const gap = a.rank === state.rank || b.rank === state.rank ? 37 : 31;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d >= gap - 0.25) continue;
        if (d < 0.5) { const t = (i * 7 + j * 3) * 0.9; dx = Math.cos(t); dy = Math.sin(t); d = 1; }
        const push = (gap - d) / 2;
        a.x -= (dx / d) * push; a.y -= (dy / d) * push;
        b.x += (dx / d) * push; b.y += (dy / d) * push;
        moved = true;
      }
    }
    if (!moved) break;
    for (const pin of live) {
      pin.x = clamp(pin.x, Math.min(minX, pin.ax), Math.max(maxX, pin.ax));
      pin.y = clamp(pin.y, Math.min(minY, pin.ay), Math.max(maxY, pin.ay));
    }
  }
  for (const pin of state.pins) {
    if (pin.gone) continue;
    const dx = pin.x - pin.ax;
    const dy = pin.y - pin.ay;
    pin.farEl.hidden = !pin.far;
    if (pin.far) {
      pin.farEl.style.transform = 'translate(' + pin.x.toFixed(1) + 'px,' + pin.y.toFixed(1) + 'px)';
      pin.farEl.classList.toggle('pin--flip', pin.x > w - 250);
      continue;
    }
    const len = Math.hypot(dx, dy);
    pin.el.style.setProperty('--dx', dx.toFixed(1) + 'px');
    pin.el.style.setProperty('--dy', dy.toFixed(1) + 'px');
    pin.el.classList.toggle('pin--moved', len > 21);
    pin.stem.style.width = len.toFixed(1) + 'px';
    pin.stem.style.transform = 'rotate(' + Math.atan2(dy, dx).toFixed(4) + 'rad)';
    pin.el.classList.toggle('pin--flip', pin.x > w - 250);
  }
}

function queuePins() {
  if (!pinFrame) pinFrame = requestAnimationFrame(layoutPins);
}

/* ---------------------------------------------------------------- the glow behind the globe */
function updateHalo() {
  const map = state.map;
  if (!map) return;
  const z = map.getZoom();
  const o = clamp((4.9 - z) / 1.3, 0, 1);
  el.halo.style.setProperty('--halo-o', o.toFixed(3));
  if (o <= 0) return;
  const c = map.getCenter();
  const s = map.project(c);
  const d = (map.transform && map.transform.cameraToCenterDistance) || 1.5 * map.getCanvas().clientHeight;
  const R = (512 * Math.pow(2, z)) / (2 * Math.PI * Math.cos(c.lat * RAD));
  const r = (d * R) / Math.sqrt(d * d + 2 * d * R);
  el.halo.style.setProperty('--gx', s.x.toFixed(1) + 'px');
  el.halo.style.setProperty('--gy', s.y.toFixed(1) + 'px');
  el.halo.style.setProperty('--gr', r.toFixed(1) + 'px');
}

/* ---------------------------------------------------------------- actions */
function select(rank, opts) {
  const o = opts || {};
  const was = state.rank;
  const p = rank ? itemAt(rank) : null;
  state.rank = p ? p.rank : null;
  syncSelection();
  if (p) {
    if (isPhone()) setSheet('place');
    else el.panel.dataset.sheet = 'place';
    revealRow(p.rank);
    writeUrl(!!o.push && !was);
    if (!o.still) go(placeCamera(p), o.ms);
  } else {
    if (isPhone()) { if (state.sheet === 'place' || !o.keepSheet) setSheet(state.sheet === 'place' ? 'list' : state.sheet); }
    else el.panel.dataset.sheet = 'list';
    writeUrl(!!o.push && !!was);
    if (!o.still) go(overviewCamera(), o.ms);
    if (was && o.focus) {
      const row = rowOf(was);
      if (row) row.querySelector('.row__hit').focus({ preventScroll: true });
    }
  }
  layoutPins();
}

function step(dir) {
  const n = items().length;
  if (!n || !state.rank) return;
  select(((state.rank - 1 + dir + n) % n) + 1, {});
}

function setList(view, filter, opts) {
  const o = opts || {};
  state.view = view;
  state.filter = filter;
  state.rank = null;
  state.hot = null;
  renderHead();
  renderList();
  renderPins();
  if (isPhone()) setSheet(state.sheet === 'place' ? 'list' : state.sheet);
  else el.panel.dataset.sheet = 'list';
  syncSelection();
  if (!o.quiet) writeUrl(false);
  if (!o.still) go(overviewCamera(), o.ms);
}

function applyUrl() {
  const u = readUrl();
  if (u.view !== state.view || u.filter !== state.filter) setList(u.view, u.filter, { quiet: true, still: !!u.rank });
  if (u.rank !== state.rank) select(u.rank, {});
}

function setTheme(theme, save) {
  root.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLOR[theme]);
  el.themeBtn.setAttribute('aria-label', theme === 'day' ? 'Switch to the night look' : 'Switch to the day look');
  if (save) { try { localStorage.setItem('mr-theme', theme); } catch (_) {} }
  if (state.map) state.map.setStyle(buildStyle(theme));
}

function aboutHtml() {
  const d = state.data;
  if (!d) return '<p>The list has not loaded yet.</p>';
  const c = d.checked || {};
  const n = (k) => (c[k] ? fmt.format(c[k]) : 'many');
  return (
    '<h3>The numbers</h3>' +
    '<p>Each number is the count of reviews that Google Maps showed for that place on ' + esc(longDate(d.readDate)) + '. People add reviews every day, so the number on Google is a little higher by now.</p>' +
    '<h3>How the ten were picked</h3>' +
    '<p>Google does not publish a list of its most-reviewed places. So this page started from a long list of likely places, read the live count for every one of them from Google, and kept the ten highest.</p>' +
    '<p>Place pages read from Google: ' + n('world') + ' around the world and ' + n('dallas') + ' in and around Dallas. Some places were read more than once. Restaurants are picked from these by Google’s own category label. A place that was never read cannot show up here. A whole neighborhood or waterfront, such as the Bishop Arts District in Dallas or the Jeddah Corniche, has no single review count on Google, so only the single places inside it can be ranked.</p>' +
    '<h3>What counts as a restaurant</h3>' +
    '<p>' + esc(d.restaurantRule || 'A place counts as a restaurant when Google’s own label for it is a kind of restaurant.') + '</p>' +
    '<h3>What counts as Dallas</h3>' +
    '<p>' + esc(d.dallasRule || 'A place counts as Dallas when the address Google shows for it says Dallas, TX.') + '</p>' +
    '<h3>Credits</h3>' +
    '<p class="small">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors. Map tiles by <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> in the <a href="https://openmaptiles.org" target="_blank" rel="noopener">OpenMapTiles</a> layout. Land shading from <a href="https://www.naturalearthdata.com" target="_blank" rel="noopener">Natural Earth</a>. The map is drawn with <a href="https://maplibre.org" target="_blank" rel="noopener">MapLibre</a>.</p>' +
    '<p class="small">This page is not connected to Google. Google Maps is a trademark of Google LLC.</p>'
  );
}

/* ---------------------------------------------------------------- wiring */
function bind() {
  el.segView.addEventListener('click', (e) => {
    const b = e.target.closest('.seg__btn');
    if (b && b.dataset.view !== state.view) setList(b.dataset.view, state.filter, {});
  });
  el.segFilter.addEventListener('click', (e) => {
    const b = e.target.closest('.seg__btn');
    if (b && b.dataset.filter !== state.filter) setList(state.view, b.dataset.filter, {});
  });

  el.list.addEventListener('click', (e) => {
    if (e.target.closest('.row__back')) { select(null, { push: true, focus: true }); return; }
    const hit = e.target.closest('.row__hit');
    if (!hit) return;
    const rank = Number(hit.closest('.row').dataset.rank);
    if (rank === state.rank) select(null, { push: true });
    else select(rank, { push: true });
  });
  el.list.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const row = e.target.closest('.row');
    setHot(row ? Number(row.dataset.rank) : null);
  });
  el.list.addEventListener('pointerleave', () => setHot(null));
  el.list.addEventListener('focusin', (e) => {
    const row = e.target.closest('.row');
    if (row) setHot(Number(row.dataset.rank));
  });
  el.list.addEventListener('focusout', () => setHot(null));
  el.list.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const hit = e.target.closest('.row__hit');
    if (!hit) return;
    const all = [...el.list.querySelectorAll('.row__hit')];
    const next = all[all.indexOf(hit) + (e.key === 'ArrowDown' ? 1 : -1)];
    if (next) { e.preventDefault(); next.focus(); }
  });

  el.backBtn.addEventListener('click', () => select(null, { push: true }));
  el.prevBtn.addEventListener('click', () => step(-1));
  el.nextBtn.addEventListener('click', () => step(1));
  el.resetView.addEventListener('click', () => {
    if (state.rank) select(null, { push: true });
    else go(overviewCamera());
  });
  el.zoomIn.addEventListener('click', () => state.map && state.map.zoomIn({ duration: 350 }));
  el.zoomOut.addEventListener('click', () => state.map && state.map.zoomOut({ duration: 350 }));

  el.themeBtn.addEventListener('click', () => setTheme(root.dataset.theme === 'night' ? 'day' : 'night', true));
  el.aboutBtn.addEventListener('click', () => {
    el.aboutBody.innerHTML = aboutHtml();
    if (typeof el.about.showModal === 'function') el.about.showModal();
    else el.about.setAttribute('open', '');
  });
  el.about.addEventListener('click', (e) => { if (e.target === el.about) el.about.close(); });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.rank && !el.about.open) select(null, { push: true, focus: true });
  });
  window.addEventListener('popstate', applyUrl);

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      readSafeArea();
      const big = Math.abs(window.innerWidth - state.lastW) > 8 || Math.abs(window.innerHeight - state.lastH) > 130;
      state.lastW = window.innerWidth;
      state.lastH = window.innerHeight;
      setSheet(state.rank && isPhone() ? 'place' : state.sheet === 'place' ? 'list' : state.sheet);
      if (!isPhone()) el.panel.dataset.sheet = state.rank ? 'place' : 'list';
      if (big) refit(0);
      queuePins();
      updateHalo();
    }, 140);
  });
  bindSheet();
}

/* ---------------------------------------------------------------- map */
function startMap() {
  if (!window.maplibregl) {
    showStatus('The map could not start, but the list still works.');
    return;
  }
  let map;
  try {
    const cam = overviewCamera();
    map = new window.maplibregl.Map({
      container: 'map',
      style: buildStyle(root.dataset.theme === 'night' ? 'night' : 'day'),
      center: cam.center,
      zoom: cam.zoom,
      minZoom: 0.4,
      maxZoom: 18.5,
      maxPitch: 70,
      attributionControl: false,
      fadeDuration: 180,
      canvasContextAttributes: { antialias: true },
    });
  } catch (err) {
    showStatus('The map could not start on this device, but the list still works.');
    return;
  }
  state.map = map;
  map.addControl(new window.maplibregl.AttributionControl({ compact: true }), 'bottom-right');
  const foldCredit = () => {
    const a = isPhone() && el.map.querySelector('.maplibregl-ctrl-attrib');
    if (a) { a.classList.remove('maplibregl-compact-show'); a.removeAttribute('open'); }
  };
  foldCredit();
  map.once('load', foldCredit);
  if (map.touchZoomRotate && map.touchZoomRotate.disableRotation) map.touchZoomRotate.disableRotation();
  if (map.touchPitch && map.touchPitch.disable) map.touchPitch.disable();

  const first = overviewCamera();
  const picked = state.rank ? itemAt(state.rank) : null;
  const intro = !mqReduce.matches && !picked;
  map.jumpTo(intro ? { ...first, zoom: first.zoom - (state.view === 'earth' ? 0.55 : 1.1), center: [first.center[0] - (state.view === 'earth' ? 38 : 0), first.center[1]] } : picked ? placeCamera(picked) : first);

  map.on('move', () => { queuePins(); updateHalo(); });
  map.on('resize', () => { queuePins(); updateHalo(); });
  map.on('error', () => { /* a missing tile must not stop the page */ });

  const slow = setTimeout(() => { if (!state.mapLoaded) showStatus('The map is taking a while to load. The list already works.'); }, 14000);
  map.on('load', () => {
    state.mapLoaded = true;
    clearTimeout(slow);
    if (el.status.textContent.indexOf('The map is taking') === 0) showStatus('');
    root.classList.add('is-map-ready');
    updateHalo();
    layoutPins();
    if (intro) map.easeTo({ ...overviewCamera(), duration: 2600, easing: (t) => 1 - Math.pow(1 - t, 3) });
  });
  renderPins();
  updateHalo();
}

async function init() {
  readSafeArea();
  const u = readUrl();
  state.view = u.view;
  state.filter = u.filter;
  state.sheet = 'list';
  setTheme(root.dataset.theme === 'night' ? 'night' : 'day', false);
  renderHead();
  bind();
  setSheet('list');
  try {
    const res = await fetch('data/places.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    state.data = await res.json();
  } catch (err) {
    showStatus('The list did not load. Check the connection, then reload the page.');
    startMap();
    return;
  }
  renderHead();
  renderList();
  if (u.rank && itemAt(u.rank)) state.rank = u.rank;
  syncSelection();
  if (state.rank) {
    if (isPhone()) setSheet('place');
    else el.panel.dataset.sheet = 'place';
  }
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => { if (isPhone() && state.sheet === 'place') { setSheet('place'); refit(0); } });
  }
  startMap();
  if (state.rank) revealRow(state.rank);
}

init();
