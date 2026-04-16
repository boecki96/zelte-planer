const STORAGE_KEY = 'leitstand-simple-online-v1';
const HOME = { name: 'Lager Haren', address: 'Hollandstraße 6, 49733 Haren (Erika)', lat: 52.8324, lng: 7.1506 };
const VEHICLES = [
  { id: 'daf', name: 'DAF', crane: true },
  { id: 'merc', name: 'Mercedes', crane: true },
  { id: 'lkw3', name: 'LKW 3', crane: false },
  { id: 'lkw4', name: 'LKW 4', crane: false },
  { id: 'spr1', name: 'Sprinter 1', crane: false },
  { id: 'spr2', name: 'Sprinter 2', crane: false },
];
const COLORS = { boden: 'boden', geruest: 'geruest', plane: 'plane', moebel: 'moebel', abbau: 'abbau', fahrt: 'fahrt' };
const CREW = { boden: 3, geruest: 5, plane: 4, moebel: 3, abbau: 4 };
const HOURS = [7,8,9,10,11,12,13,14,15,16,17];

const state = {
  events: [],
  plan: null,
  editingId: null,
  map: null,
  markers: [],
};

const els = {
  stats: document.getElementById('stats'),
  tabs: [...document.querySelectorAll('.tab')],
  panels: [...document.querySelectorAll('.panel')],
  eventForm: document.getElementById('eventForm'),
  tentRows: document.getElementById('tentRows'),
  addTentBtn: document.getElementById('addTentBtn'),
  eventsList: document.getElementById('eventsList'),
  searchBtn: document.getElementById('searchBtn'),
  searchResults: document.getElementById('searchResults'),
  addressInput: document.getElementById('addressInput'),
  planBtn: document.getElementById('planBtn'),
  demoBtn: document.getElementById('demoBtn'),
  planView: document.getElementById('planView'),
  weekView: document.getElementById('weekView'),
  resetBtn: document.getElementById('resetBtn'),
  editBadge: document.getElementById('editBadge'),
};

init();

function init() {
  bindUi();
  loadState();
  if (!state.events.length) {
    state.events = makeDemoEvents();
    saveState();
  }
  initMap();
  renderAll();
}

function bindUi() {
  els.tabs.forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
  els.addTentBtn.addEventListener('click', () => addTentRow());
  els.searchBtn.addEventListener('click', doAddressSearch);
  els.addressInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doAddressSearch(); }});
  els.eventForm.addEventListener('submit', onSaveEvent);
  els.planBtn.addEventListener('click', () => { state.plan = buildPlan(state.events); saveState(); renderAll(); switchTab('plan'); });
  els.demoBtn.addEventListener('click', () => {
    if (!confirm('Demo-Daten neu laden? Eigene Einträge werden überschrieben.')) return;
    state.events = makeDemoEvents();
    state.plan = buildPlan(state.events);
    state.editingId = null;
    saveState();
    resetForm();
    renderAll();
  });
  els.resetBtn.addEventListener('click', resetForm);
}

function switchTab(tab) {
  els.tabs.forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  els.panels.forEach(p => p.classList.toggle('active', p.id === `tab-${tab}`));
  if (tab === 'map' && state.map) setTimeout(() => state.map.invalidateSize(), 60);
}

function initMap() {
  state.map = L.map('map').setView([HOME.lat, HOME.lng], 9);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18,
    attribution: '&copy; OpenStreetMap-Mitwirkende'
  }).addTo(state.map);
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    state.events = Array.isArray(parsed.events) ? parsed.events : [];
    state.plan = parsed.plan || null;
  } catch (e) {
    console.warn('State konnte nicht geladen werden', e);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ events: state.events, plan: state.plan }));
}

function renderAll() {
  renderStats();
  renderEvents();
  renderPlan();
  renderWeek();
  renderMap();
  ensureTentRows();
}

function renderStats() {
  const plan = state.plan || buildPlan(state.events);
  const tasks = plan.tasks || [];
  const openIssues = plan.issues?.length || 0;
  const cranes = tasks.filter(t => t.requiresCrane).length;
  els.stats.innerHTML = `
    <div class="stat"><div class="value">${state.events.length}</div><div class="label">Events</div></div>
    <div class="stat"><div class="value">${tasks.length}</div><div class="label">Aufgaben</div></div>
    <div class="stat"><div class="value">${cranes}</div><div class="label">Kran-Aufgaben</div></div>
    <div class="stat"><div class="value">${openIssues}</div><div class="label">Hinweise</div></div>
  `;
}

function addTentRow(tent = { width: 15, length: 40, throne: false, throneSize: '' }) {
  const tpl = document.getElementById('tentRowTemplate');
  const node = tpl.content.firstElementChild.cloneNode(true);
  node.querySelector('[data-field="width"]').value = String(tent.width || 15);
  node.querySelector('[data-field="length"]').value = tent.length || 40;
  node.querySelector('[data-field="throne"]').checked = !!tent.throne;
  node.querySelector('[data-field="throneSize"]').value = tent.throneSize || '';
  node.querySelector('.remove-tent').addEventListener('click', () => {
    if (els.tentRows.children.length > 1) node.remove();
  });
  els.tentRows.appendChild(node);
}

function ensureTentRows() {
  if (!els.tentRows.children.length) addTentRow();
}

function collectTents() {
  return [...els.tentRows.querySelectorAll('.tent-row')].map(row => ({
    width: Number(row.querySelector('[data-field="width"]').value),
    length: Number(row.querySelector('[data-field="length"]').value),
    throne: row.querySelector('[data-field="throne"]').checked,
    throneSize: row.querySelector('[data-field="throneSize"]').value.trim(),
  }));
}

async function doAddressSearch() {
  const q = els.addressInput.value.trim();
  if (!q) return;
  els.searchResults.innerHTML = '<div class="muted">Suche…</div>';
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&addressdetails=1&q=${encodeURIComponent(q)}`;
    const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
    const data = await res.json();
    if (!Array.isArray(data) || !data.length) {
      els.searchResults.innerHTML = '<div class="muted">Keine Treffer gefunden.</div>';
      return;
    }
    els.searchResults.innerHTML = '';
    data.forEach(item => {
      const div = document.createElement('button');
      div.type = 'button';
      div.className = 'search-item';
      div.innerHTML = `<strong>${escapeHtml(item.display_name.split(',').slice(0,2).join(','))}</strong><div class="muted">${escapeHtml(item.display_name)}</div>`;
      div.addEventListener('click', () => applySearchResult(item));
      els.searchResults.appendChild(div);
    });
  } catch (e) {
    els.searchResults.innerHTML = '<div class="muted">Suche fehlgeschlagen. Bitte später nochmal versuchen.</div>';
  }
}

function applySearchResult(item) {
  els.eventForm.address.value = item.display_name;
  els.eventForm.lat.value = Number(item.lat).toFixed(6);
  els.eventForm.lng.value = Number(item.lon).toFixed(6);
  els.eventForm.distanceKm.value = haversine(HOME.lat, HOME.lng, Number(item.lat), Number(item.lon)).toFixed(1);
  els.searchResults.innerHTML = '<div class="muted">Adresse übernommen.</div>';
}

function onSaveEvent(e) {
  e.preventDefault();
  const form = new FormData(els.eventForm);
  const tents = collectTents();
  const event = {
    id: form.get('id') || crypto.randomUUID(),
    name: String(form.get('name')).trim(),
    type: String(form.get('type')).trim(),
    customer: String(form.get('customer')).trim(),
    customerTalk: Number(form.get('customerTalk') || 10),
    address: String(form.get('address')).trim(),
    lat: Number(form.get('lat') || 0),
    lng: Number(form.get('lng') || 0),
    distanceKm: Number(form.get('distanceKm') || 0),
    setupEarliest: form.get('setupEarliest'),
    setupLatest: form.get('setupLatest'),
    eventStart: form.get('eventStart'),
    eventEnd: form.get('eventEnd'),
    teardownEarliest: form.get('teardownEarliest'),
    teardownLatest: form.get('teardownLatest'),
    chairs: Number(form.get('chairs') || 0),
    tables: Number(form.get('tables') || 0),
    standingTables: Number(form.get('standingTables') || 0),
    bars: Number(form.get('bars') || 0),
    notes: String(form.get('notes') || ''),
    tents,
  };

  if (!event.lat || !event.lng) {
    alert('Bitte erst eine Adresse suchen und übernehmen.');
    return;
  }

  const ix = state.events.findIndex(x => x.id === event.id);
  if (ix >= 0) state.events[ix] = event; else state.events.unshift(event);
  state.plan = buildPlan(state.events);
  saveState();
  resetForm();
  renderAll();
}

function resetForm() {
  els.eventForm.reset();
  els.searchResults.innerHTML = '';
  els.tentRows.innerHTML = '';
  addTentRow();
  els.eventForm.id.value = '';
  state.editingId = null;
  els.editBadge.classList.add('hidden');
  applyDefaultDates();
}

function applyDefaultDates() {
  const nextMonday = getNextMonday();
  els.eventForm.setupEarliest.value = toDate(addDays(nextMonday, 0));
  els.eventForm.setupLatest.value = toDate(addDays(nextMonday, 2));
  els.eventForm.eventStart.value = toDate(addDays(nextMonday, 4));
  els.eventForm.eventEnd.value = toDate(addDays(nextMonday, 6));
  els.eventForm.teardownEarliest.value = toDate(addDays(nextMonday, 7));
  els.eventForm.teardownLatest.value = toDate(addDays(nextMonday, 8));
}
applyDefaultDates();

function renderEvents() {
  els.eventsList.innerHTML = '';
  const plan = state.plan || buildPlan(state.events);
  const tasksByEvent = groupBy(plan.tasks, 'eventId');
  const issuesByEvent = {};
  (plan.issues || []).forEach(issue => {
    issuesByEvent[issue.eventId] ??= [];
    issuesByEvent[issue.eventId].push(issue.message);
  });

  state.events.forEach(event => {
    const tasks = tasksByEvent[event.id] || [];
    const div = document.createElement('div');
    div.className = 'event-card';
    const status = calcStatus(event);
    div.innerHTML = `
      <h3>${escapeHtml(event.name)}</h3>
      <div class="muted">${escapeHtml(event.customer)} · ${escapeHtml(event.address)}</div>
      <div class="event-tags">
        <span class="tag">${escapeHtml(event.type)}</span>
        <span class="tag">${event.distanceKm.toFixed(1)} km</span>
        <span class="tag ${status.className}">${status.label}</span>
      </div>
      <div class="event-meta">
        ${event.tents.map(t => `<span class="tag">${t.width}×${t.length}m${t.throne ? ' + Thron' : ''}</span>`).join('')}
      </div>
      <div class="muted">${tasks.length} Aufgaben · Aufbau bis ${fmtDate(event.setupLatest)} · Abbau bis ${fmtDate(event.teardownLatest)}</div>
      ${issuesByEvent[event.id]?.length ? `<div class="event-tags">${issuesByEvent[event.id].map(m => `<span class="tag danger">${escapeHtml(m)}</span>`).join('')}</div>` : ''}
      <div class="event-actions">
        <button type="button" class="secondary" data-action="edit" data-id="${event.id}">Bearbeiten</button>
        <button type="button" class="secondary" data-action="nav" data-id="${event.id}">Navigation</button>
        <button type="button" class="danger" data-action="delete" data-id="${event.id}">Löschen</button>
      </div>
    `;
    els.eventsList.appendChild(div);
  });

  els.eventsList.querySelectorAll('button').forEach(btn => btn.addEventListener('click', onEventAction));
}

function onEventAction(e) {
  const action = e.currentTarget.dataset.action;
  const event = state.events.find(x => x.id === e.currentTarget.dataset.id);
  if (!event) return;
  if (action === 'delete') {
    if (!confirm(`Event löschen: ${event.name}?`)) return;
    state.events = state.events.filter(x => x.id !== event.id);
    state.plan = buildPlan(state.events);
    saveState();
    renderAll();
  }
  if (action === 'edit') loadEventToForm(event);
  if (action === 'nav') window.open(`https://www.google.com/maps/dir/?api=1&destination=${event.lat},${event.lng}`, '_blank');
}

function loadEventToForm(event) {
  state.editingId = event.id;
  els.editBadge.classList.remove('hidden');
  Object.entries({
    id: event.id, name: event.name, type: event.type, customer: event.customer,
    customerTalk: event.customerTalk, address: event.address, lat: event.lat, lng: event.lng,
    distanceKm: event.distanceKm, setupEarliest: event.setupEarliest, setupLatest: event.setupLatest,
    eventStart: event.eventStart, eventEnd: event.eventEnd, teardownEarliest: event.teardownEarliest,
    teardownLatest: event.teardownLatest, chairs: event.chairs, tables: event.tables,
    standingTables: event.standingTables, bars: event.bars, notes: event.notes,
  }).forEach(([key, val]) => { if (els.eventForm[key]) els.eventForm[key].value = val; });
  els.tentRows.innerHTML = '';
  event.tents.forEach(t => addTentRow(t));
  switchTab('events');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function buildPlan(events) {
  const tasks = [];
  const issues = [];
  const vehicleNext = Object.fromEntries(VEHICLES.map(v => [v.id, {}]));
  const sorted = [...events].sort((a,b) => new Date(a.setupLatest) - new Date(b.setupLatest) || a.distanceKm - b.distanceKm);

  sorted.forEach(event => {
    event.tents.forEach((tent, tentIndex) => {
      const tentLabel = `${tent.width}x${tent.length}`;
      const setupDays = getWorkingDays(event.setupEarliest, event.setupLatest);
      const teardownDays = getWorkingDays(event.teardownEarliest, event.teardownLatest);

      const buildTasks = estimateBuildTasks(event, tent, tentIndex);
      buildTasks.forEach((task, idx) => {
        const day = setupDays[Math.min(idx, setupDays.length - 1)];
        if (!day) {
          issues.push({ eventId: event.id, message: `Aufbau nicht ins Zeitfenster planbar (${tentLabel})` });
          return;
        }
        const assigned = assignVehicle(task, day, vehicleNext);
        tasks.push({ ...task, ...assigned, eventId: event.id, eventName: event.name, address: event.address, date: day, tentLabel, lat: event.lat, lng: event.lng });
      });

      const teardownTask = estimateTeardownTask(event, tent, tentIndex);
      const tdDay = teardownDays[0];
      if (!tdDay) {
        issues.push({ eventId: event.id, message: `Abbau nicht ins Zeitfenster planbar (${tentLabel})` });
      } else {
        const assigned = assignVehicle(teardownTask, tdDay, vehicleNext);
        tasks.push({ ...teardownTask, ...assigned, eventId: event.id, eventName: event.name, address: event.address, date: tdDay, tentLabel, lat: event.lat, lng: event.lng });
      }
    });
  });

  const byDay = groupBy(tasks, 'date');
  Object.entries(byDay).forEach(([date, dayTasks]) => {
    const hourly = computeHourlyCrew(dayTasks);
    Object.entries(hourly).forEach(([hour, crew]) => {
      if (crew > 15) issues.push({ eventId: dayTasks[0].eventId, message: `${fmtDate(date)} um ${hour}:00 braucht ${crew} Leute` });
    });
  });

  return { tasks, issues };
}

function estimateBuildTasks(event, tent, tentIndex) {
  const plateRows = Math.ceil(tent.length / 2.5);
  const craneNeeded = tent.width > 10;
  const bodenHours = tent.width === 10 ? 0 : Math.max(1, Math.ceil((plateRows * 2 + (tent.throne ? 2 : 0)) / 20));
  const geruestHours = tent.width === 10 ? 2.5 : tent.width >= 20 ? 2 : 1.5;
  const planeHours = tent.width === 10 ? 0 : 0.5;
  const moebelHours = tent.width === 10 ? 0.5 : 0.5;
  const tasks = [];
  if (tent.width > 10) tasks.push({ type: 'boden', durationH: bodenHours, requiresCrane: true });
  tasks.push({ type: 'geruest', durationH: geruestHours, requiresCrane: tent.width >= 20 });
  if (tent.width > 10) tasks.push({ type: 'plane', durationH: planeHours, requiresCrane: false });
  tasks.push({ type: 'moebel', durationH: moebelHours, requiresCrane: false });
  return tasks.map((t, i) => ({ id: `${event.id}-t${tentIndex}-${t.type}-${i}`, ...t, crew: CREW[t.type] || 3 }));
}

function estimateTeardownTask(event, tent, tentIndex) {
  return { id: `${event.id}-td-${tentIndex}`, type: 'abbau', durationH: tent.width === 10 ? 2 : 3, requiresCrane: tent.width >= 20, crew: CREW.abbau };
}

function assignVehicle(task, date, vehicleNext) {
  const candidates = VEHICLES.filter(v => task.requiresCrane ? v.crane : !v.crane || v.id.startsWith('spr'));
  const ordered = task.requiresCrane ? candidates : [...candidates.filter(v => v.id.startsWith('lkw') || v.id.startsWith('spr')), ...candidates.filter(v => v.crane)];
  let best = ordered[0];
  let bestStart = 7;
  ordered.forEach(v => {
    const start = vehicleNext[v.id][date] || 7;
    if (start < bestStart || (v.id === 'spr1' && best.id !== 'spr1')) {
      best = v;
      bestStart = start;
    }
  });
  const startHour = clampHour(bestStart);
  const endHour = clampHour(startHour + task.durationH + 0.5);
  vehicleNext[best.id][date] = endHour + 0.25;
  return { vehicleId: best.id, vehicleName: best.name, startHour, endHour };
}

function clampHour(value) { return Math.min(17.5, Math.max(7, Math.round(value * 4) / 4)); }

function renderPlan() {
  const plan = state.plan || buildPlan(state.events);
  const byDate = groupBy(plan.tasks, 'date');
  const dates = Object.keys(byDate).sort();
  if (!dates.length) {
    els.planView.innerHTML = '<div class="muted">Noch keine Aufgaben geplant.</div>';
    return;
  }
  els.planView.innerHTML = dates.map(date => renderDayTimeline(date, byDate[date])).join('');
}

function renderDayTimeline(date, tasks) {
  const grouped = groupBy(tasks, 'vehicleName');
  const rows = VEHICLES.map(v => {
    const rowTasks = (grouped[v.name] || []).sort((a,b) => a.startHour - b.startHour);
    const cells = HOURS.map(hour => {
      const slotTasks = rowTasks.filter(t => hour >= Math.floor(t.startHour) && hour < Math.ceil(t.endHour));
      if (!slotTasks.length) return '<div class="slot"></div>';
      const t = slotTasks[0];
      return `<div class="slot"><div class="block ${COLORS[t.type]}"><strong>${escapeHtml(t.eventName)}</strong><small>${t.type} · ${t.tentLabel}</small></div></div>`;
    }).join('');
    return `<div class="timeline-row"><div>${v.name}</div>${cells}</div>`;
  }).join('');

  const crew = computeHourlyCrew(tasks);
  const personCells = HOURS.map(h => {
    const count = crew[h] || 0;
    return `<div class="person-cell ${count > 15 ? 'over' : ''}"><strong>${count}</strong><br><span class="muted">${h}:00</span></div>`;
  }).join('');

  return `
    <div class="timeline-day">
      <h3>${fmtDate(date)}</h3>
      <div class="timeline-grid">
        <div class="timeline-header"><div>Fahrzeug</div>${HOURS.map(h => `<div>${String(h).padStart(2,'0')}:00</div>`).join('')}</div>
        ${rows}
      </div>
      <div class="person-bar-wrap">
        <div class="muted" style="margin-bottom:6px">Personal pro Stunde</div>
        <div class="person-bar">${personCells}</div>
      </div>
    </div>
  `;
}

function computeHourlyCrew(tasks) {
  const hourly = {};
  HOURS.forEach(h => hourly[h] = 0);
  tasks.forEach(task => {
    HOURS.forEach(hour => {
      if (hour >= Math.floor(task.startHour) && hour < Math.ceil(task.endHour)) hourly[hour] += task.crew;
    });
  });
  return hourly;
}

function renderWeek() {
  const plan = state.plan || buildPlan(state.events);
  const dates = [...new Set(plan.tasks.map(t => t.date))].sort();
  const tents = [];
  plan.tasks.forEach(t => { if (!tents.includes(t.tentLabel)) tents.push(t.tentLabel); });
  if (!dates.length) {
    els.weekView.innerHTML = '<div class="muted">Noch keine Wochenplanung vorhanden.</div>';
    return;
  }
  const body = tents.map(tent => {
    const cells = dates.map(date => {
      const tasks = plan.tasks.filter(t => t.tentLabel === tent && t.date === date);
      return `<td>${tasks.map(t => `<span class="week-chip ${COLORS[t.type]}">${t.type}</span>`).join('')}</td>`;
    }).join('');
    return `<tr><th>${tent}</th>${cells}</tr>`;
  }).join('');
  els.weekView.innerHTML = `<div class="week-table"><table><thead><tr><th>Zelt</th>${dates.map(d => `<th>${fmtDateShort(d)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function renderMap() {
  state.markers.forEach(m => state.map.removeLayer(m));
  state.markers = [];
  const homeMarker = L.marker([HOME.lat, HOME.lng]).bindPopup(`<strong>${HOME.name}</strong><br>${HOME.address}`);
  homeMarker.addTo(state.map); state.markers.push(homeMarker);
  state.events.forEach(event => {
    if (!event.lat || !event.lng) return;
    const marker = L.marker([event.lat, event.lng]).bindPopup(`
      <strong>${escapeHtml(event.name)}</strong><br>
      ${escapeHtml(event.address)}<br>
      <a href="https://www.google.com/maps/dir/?api=1&destination=${event.lat},${event.lng}" target="_blank">Navigation öffnen</a>
    `);
    marker.addTo(state.map); state.markers.push(marker);
  });
  if (state.events.length) {
    const pts = [[HOME.lat, HOME.lng], ...state.events.filter(e => e.lat && e.lng).map(e => [e.lat, e.lng])];
    state.map.fitBounds(pts, { padding: [30, 30] });
  }
}

function calcStatus(event) {
  const today = toDate(new Date());
  if (today < event.setupEarliest) return { label: 'geplant', className: '' };
  if (today >= event.setupEarliest && today <= event.setupLatest) return { label: 'montage', className: 'warning' };
  if (today >= event.eventStart && today <= event.eventEnd) return { label: 'aktiv', className: 'success' };
  if (today >= event.teardownEarliest && today <= event.teardownLatest) return { label: 'demontage', className: 'warning' };
  if (today > event.teardownLatest) return { label: 'fertig', className: 'success' };
  return { label: 'geplant', className: '' };
}

function makeDemoEvents() {
  const monday = getNextMonday();
  const base = [
    ['Schützenfest Lengerich','SV Lengerich','Schulzenstraße 21, 49838 Lengerich',52.5539,7.4916,25,80,true,'5x10'],
    ['Schützenfest Spelle','SV Spelle','Bernhard-Krone-Straße 15A, 48480 Spelle',52.3624,7.4689,25,80,false,''],
    ['Schützenfest Geeste','Gemeinde Geeste','Am Speicher, 49744 Geeste',52.5985,7.2685,20,60,false,''],
    ['Schützenfest Lathen','SV Lathen','Zum Schützenplatz, 49762 Lathen',52.8574,7.3145,20,50,false,''],
    ['Schützenfest Lorup','SV Lorup','Flasskamp, 26901 Lorup',52.9268,7.6432,15,50,false,''],
    ['Schützenfest Fresenburg','Gem. Fresenburg','Alte Dorfstraße 1, 49762 Fresenburg',52.8991,7.3040,15,40,false,''],
    ['Schützenfest Werlte','Gem. Werlte','Markt 11, 49757 Werlte',52.8474,7.6772,15,40,false,''],
    ['Schützenfest Sögel','SV Sögel','Am Schützenplatz 1, 49751 Sögel',52.8470,7.5414,10,30,false,''],
    ['Hochzeit Müller','Fam. Müller','Am Schützenplatz, 49716 Meppen',52.6910,7.2912,10,25,false,''],
    ['Firmenfest Röchling','Röchling','Röchlingstraße 1, 49733 Haren (Ems)',52.8355,7.1290,15,30,false,''],
  ];
  return base.map((x, i) => {
    const [name, customer, address, lat, lng, width, length, throne, throneSize] = x;
    const setupEarly = addDays(monday, i < 4 ? 0 : i < 8 ? 1 : 2);
    const setupLate = addDays(setupEarly, width > 20 ? 2 : 1);
    const eventStart = addDays(monday, 4);
    const eventEnd = addDays(monday, 6);
    const tdEarly = addDays(monday, 7);
    const tdLate = addDays(monday, 8);
    return {
      id: crypto.randomUUID(), name, customer, type: i < 8 ? 'Schützenfest' : (i === 8 ? 'Hochzeit' : 'Firmenfest'),
      customerTalk: i === 8 ? 20 : 10, address, lat, lng,
      distanceKm: haversine(HOME.lat, HOME.lng, lat, lng),
      setupEarliest: toDate(setupEarly), setupLatest: toDate(setupLate), eventStart: toDate(eventStart), eventEnd: toDate(eventEnd),
      teardownEarliest: toDate(tdEarly), teardownLatest: toDate(tdLate), chairs: width === 25 ? 600 : width === 20 ? 400 : width === 15 ? 300 : 150,
      tables: width === 25 ? 80 : width === 20 ? 50 : width === 15 ? 30 : 15,
      standingTables: width === 25 ? 30 : width === 20 ? 20 : width === 15 ? 10 : 6,
      bars: width === 25 ? 4 : width === 20 ? 2 : 1, notes: '', tents: [{ width, length, throne, throneSize }],
    };
  });
}

function groupBy(arr, key) { return arr.reduce((acc, item) => ((acc[item[key]] ??= []).push(item), acc), {}); }
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = deg2rad(lat2 - lat1), dLon = deg2rad(lon2 - lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(deg2rad(lat1))*Math.cos(deg2rad(lat2))*Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}
function deg2rad(d) { return d * Math.PI / 180; }
function fmtDate(d) { return new Date(d).toLocaleDateString('de-DE', { weekday:'short', day:'2-digit', month:'2-digit' }); }
function fmtDateShort(d) { return new Date(d).toLocaleDateString('de-DE', { day:'2-digit', month:'2-digit' }); }
function toDate(d) { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`; }
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function getNextMonday() {
  const now = new Date();
  const day = now.getDay();
  const delta = ((8 - day) % 7) || 7;
  const monday = addDays(new Date(now.getFullYear(), now.getMonth(), now.getDate()), delta);
  monday.setHours(0,0,0,0); return monday;
}
function getWorkingDays(start, end) {
  const out = [];
  let d = new Date(start);
  const endDate = new Date(end);
  while (d <= endDate) {
    const day = d.getDay();
    if (day !== 0 && day !== 6) out.push(toDate(d));
    d = addDays(d, 1);
  }
  return out;
}
function escapeHtml(str) { return String(str).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }
