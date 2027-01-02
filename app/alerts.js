// Pure state logic for live alerts. An entry is one alert type in one place.

export const TYPES = {
  missiles: "ירי רקטות וטילים",
  hostileAircraftIntrusion: "חדירת כלי טיס עוין",
  terroristInfiltration: "חדירת מחבלים",
  general: "התרעה כללית",
  radiologicalEvent: "אירוע רדיולוגי",
  hazardousMaterials: "חומרים מסוכנים",
  earthQuake: "רעידת אדמה",
  tsunami: "צונאמי",
  newsFlash: "התרעה מוקדמת",
};
export const EARLY = "newsFlash";
const isDrill = (type) => /drill$/i.test(type);

export const emptyState = () => ({ entries: new Map(), ended: new Map() });

// Applies pushed events. `needsSync` is set when an event ended somewhere but
// named no places: what is still active must come from the server, not a guess.
export function applyEvents(state, alerts, now) {
  const entries = new Map(state.entries);
  const ended = new Map(state.ended);
  let needsSync = false;
  for (const a of Array.isArray(alerts) ? alerts : []) {
    if (!a || typeof a.type !== "string" || isDrill(a.type)) continue;
    const cities = Array.isArray(a.cities) ? a.cities : [];
    if (a.type === "endAlert") {
      if (!cities.length) needsSync = true;
      for (const city of cities) {
        ended.set(city, now);
        for (const [key, e] of entries) if (e.city === city) entries.delete(key);
      }
      continue;
    }
    for (const city of cities) {
      const key = `${a.type}|${city}`;
      const at = entries.get(key)?.at ?? (Date.parse(a.receivedAt) || now);
      entries.set(key, { city, type: a.type, at, seen: now, title: a.title || null });
      ended.delete(city);
    }
  }
  return { state: { entries, ended }, needsSync };
}

// Replaces the state with a full snapshot. Events that arrived after the
// snapshot was requested are newer than it, so they win.
export function applySnapshot(state, snapshot, requestedAt, now) {
  const entries = new Map();
  for (const [type, cities] of Object.entries(snapshot)) {
    if (type === "endAlert" || isDrill(type) || !Array.isArray(cities)) continue;
    for (const city of cities) {
      if (state.ended.get(city) >= requestedAt) continue;
      const key = `${type}|${city}`;
      const known = state.entries.get(key);
      entries.set(key, known || { city, type, at: null, seen: now, title: null });
    }
  }
  for (const [key, e] of state.entries) if (e.seen >= requestedAt) entries.set(key, e);
  const ended = new Map([...state.ended].filter(([, t]) => t >= requestedAt));
  return { entries, ended };
}

const order = Object.keys(TYPES);
const rank = (t) => (t === EARLY ? 99 : order.includes(t) ? order.indexOf(t) : 50);

// [{ type, label, at, zones: [{ zone, cities }] }], most urgent type first.
export function groupEntries(entries, zoneOf) {
  const byType = new Map();
  for (const e of entries.values()) {
    if (!byType.has(e.type)) byType.set(e.type, []);
    byType.get(e.type).push(e);
  }
  return [...byType].sort(([a], [b]) => rank(a) - rank(b)).map(([type, list]) => {
    const zones = new Map();
    for (const e of list) {
      const zone = zoneOf(e.city) || "אזור לא ידוע";
      zones.set(zone, [...(zones.get(zone) || []), e.city]);
    }
    const times = list.map((e) => e.at).filter(Boolean);
    return {
      type,
      label: TYPES[type] || list.find((e) => e.title)?.title || "התרעה",
      at: times.length ? Math.max(...times) : null,
      zones: [...zones].map(([zone, cities]) => ({ zone, cities: cities.sort((a, b) => a.localeCompare(b, "he")) }))
        .sort((a, b) => b.cities.length - a.cities.length || a.zone.localeCompare(b.zone, "he")),
    };
  });
}

// Rows for "the last 24 hours": real alerts only, newest first, with alerts of
// the same type within ten minutes merged into one row.
export function summarizeHistory(rows) {
  const out = [];
  const sorted = (Array.isArray(rows) ? rows : [])
    .filter((r) => r && r.type !== "endAlert" && r.type !== EARLY && !isDrill(r.type || "") && Date.parse(r.timestamp))
    .map((r) => ({ type: r.type, at: Date.parse(r.timestamp), cities: Array.isArray(r.cities) ? r.cities : [] }))
    .sort((a, b) => b.at - a.at);
  for (const r of sorted) {
    let row = out.find((o) => o.type === r.type && o.first - r.at < 6e5);
    if (!row) out.push((row = { type: r.type, at: r.at, first: r.at, zones: new Set(), cities: new Set() }));
    row.first = r.at;
    for (const c of r.cities) { row.cities.add(c.name); if (c.zone) row.zones.add(c.zone); }
  }
  return out.map((r) => ({ type: r.type, label: TYPES[r.type] || "התרעה", at: r.at, zones: [...r.zones], count: r.cities.size }));
}
