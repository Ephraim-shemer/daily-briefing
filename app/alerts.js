// Pure state logic for live alerts. An entry is one alert type in one place.

export const TYPES = {
  missiles: "ירי רקטות וטילים",
  aircraft: "חדירת כלי טיס עוין",
  infiltration: "חדירת מחבלים",
  siren: "אזעקה",
  early: "התרעה מוקדמת",
};
export const EARLY = "early";

// The feed lists a place only briefly while its siren is on, so a place stays
// on the board for this long after it was last listed.
export const KEEP_MS = 10 * 60e3;

// The feed has no type field, only the official instruction text. Anything not
// recognized counts as a siren: over-reporting is the safe direction.
export function classify(text) {
  if (/תרגיל/.test(text)) return null;
  if (/האירוע הסתיים|הסתיים האירוע|ניתן לצאת|חזרה לשגרה/.test(text)) return "end";
  if (/בדקות הקרובות|צפויות להתקבל|התרעה מוקדמת|מבזק|לשפר את המיקום|בסמיכות/.test(text)) return EARLY;
  if (/כלי טיס|כטב/.test(text)) return "aircraft";
  if (/מחבלים|נעלו/.test(text)) return "infiltration";
  if (/רקטות|טילים/.test(text)) return "missiles";
  return "siren";
}

// Reads the feed: { alerts: { items: [{ item: { title, description } }] } }.
// Returns null when the answer is not in that shape, so that an unexpected
// answer is never read as "no alerts".
export function readFeed(data) {
  const items = data?.alerts?.items;
  if (!Array.isArray(items)) return null;
  const out = [];
  for (const row of items) {
    const it = row?.item || row;
    if (typeof it?.title !== "string" || !it.title.trim()) return null;
    const text = typeof it.description === "string" ? it.description.trim() : "";
    const type = classify(`${it.title} ${text}`);
    if (type) out.push({ city: it.title.trim(), type, text });
  }
  return out;
}

export function applyFeed(entries, items, now) {
  const next = new Map([...entries].filter(([, e]) => now - e.seen < KEEP_MS));
  for (const { city, type, text } of items) {
    if (type === "end") continue;
    const key = `${type}|${city}`;
    next.set(key, { city, type, text, at: next.get(key)?.at ?? now, seen: now });
  }
  for (const { city, type } of items) {
    if (type !== "end") continue;
    for (const [key, e] of next) if (e.city === city) next.delete(key);
  }
  return next;
}

const order = Object.keys(TYPES);

// [{ type, label, text, at, zones: [{ zone, cities }] }], most urgent type first.
export function groupEntries(entries, zoneOf) {
  return order.flatMap((type) => {
    const list = [...entries.values()].filter((e) => e.type === type);
    if (!list.length) return [];
    const zones = new Map();
    for (const e of list) {
      const zone = zoneOf(e.city) || "אזור לא ידוע";
      zones.set(zone, [...(zones.get(zone) || []), e.city]);
    }
    const latest = list.reduce((a, e) => (e.at > a.at ? e : a));
    return [{
      type,
      label: TYPES[type],
      text: latest.text,
      at: latest.at,
      zones: [...zones].map(([zone, cities]) => ({ zone, cities: cities.sort((a, b) => a.localeCompare(b, "he")) }))
        .sort((a, b) => b.cities.length - a.cities.length || a.zone.localeCompare(b.zone, "he")),
    }];
  });
}
