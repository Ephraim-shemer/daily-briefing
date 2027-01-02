"use client";

import { useEffect, useMemo, useState } from "react";
import { EARLY, groupEntries } from "./alerts";
import { TZ } from "./format";
import useAlerts from "./useAlerts";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
const MAP_HEIGHT = 269; // of a 100-wide map, see public/places.json

const clock = (t) => new Date(t).toLocaleTimeString("he-IL", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const inPlaces = (n) => (n === 1 ? "ביישוב אחד" : `ב-${n} יישובים`);

function headline(status, sirens, early) {
  if (status === "nokey") return "האזעקות עוד לא מחוברות";
  if (status === "denied") return "שירות האזעקות דחה את החיבור";
  if (status === "connecting") return "מתחבר לאזעקות…";
  if (status === "offline") return "אין חיבור לאזעקות";
  if (sirens) return `אזעקות ${inPlaces(sirens)}`;
  if (early) return `התרעה מוקדמת ${inPlaces(early)}`;
  return "אין אזעקות פעילות";
}

function detail(status, lastSync) {
  if (status === "nokey") return "חסר מפתח לשירות ההתרעות, אז אי אפשר לדעת מכאן אם יש אזעקה.";
  if (status === "connecting") return "עוד לא ידוע אם יש אזעקות.";
  if (status === "live") return lastSync ? `מחובר. נבדק ב-${clock(lastSync)}` : "";
  const last = lastSync ? ` המידע האחרון הוא מ-${clock(lastSync)}.` : "";
  return `ייתכן שיש אזעקות שלא מופיעות כאן.${last}`;
}

// Every alert area in the country is a dot, so the dots themselves draw the map.
function Country({ places, entries }) {
  const base = useMemo(() => places.map(([, , x, y]) => `M${x} ${y}h0`).join(""), [places]);
  const lit = useMemo(() => {
    const at = new Map(places.map(([name, , x, y]) => [name, [x, y]]));
    const path = (test) => [...entries.values()].filter((e) => test(e.type) && at.has(e.city))
      .map((e) => `M${at.get(e.city).join(" ")}h0`).join("");
    return { sirens: path((t) => t !== EARLY), early: path((t) => t === EARLY) };
  }, [places, entries]);
  return (
    <svg className="country" viewBox={`0 0 100 ${MAP_HEIGHT}`} aria-hidden="true">
      <path className="dots" d={base} />
      {lit.early && <path className="lit early" d={lit.early} />}
      {lit.sirens && <path className="lit" d={lit.sirens} />}
    </svg>
  );
}

export default function AlertsPanel({ demo }) {
  const { entries, history, status, lastSync } = useAlerts({ enabled: true, demo });
  const [geo, setGeo] = useState(null);
  const [open, setOpen] = useState(false); // small screens only

  useEffect(() => {
    fetch(`${BASE}/places.json`).then((r) => r.json()).then(setGeo).catch(() => {});
  }, []);

  const zoneOf = useMemo(() => {
    const zones = new Map((geo?.places || []).map(([name, z]) => [name, geo.zones[z]]));
    return (city) => zones.get(city);
  }, [geo]);

  const groups = useMemo(() => groupEntries(entries, zoneOf), [entries, zoneOf]);
  const count = (test) => new Set([...entries.values()].filter((e) => test(e.type)).map((e) => e.city)).size;
  const sirens = count((t) => t !== EARLY), early = count((t) => t === EARLY);
  const live = status === "live";
  const tone = !live ? "unknown" : sirens ? "siren" : early ? "early" : "quiet";

  return (
    <aside className={`alerts ${tone}${open ? " open" : ""}`} aria-label="אזעקות בזמן אמת">
      <div className="alerts-head">
        <div role="status">
          {demo && <p className="demo">הדגמה, אלה לא אזעקות אמיתיות</p>}
          <h2>{headline(status, sirens, early)}</h2>
          <p>{detail(status, lastSync)}</p>
        </div>
        <button type="button" className="alerts-toggle" aria-expanded={open} aria-controls="alerts-body"
          onClick={() => setOpen(!open)}>{open ? "סגור" : "פרטים"}</button>
      </div>

      <div className="alerts-body" id="alerts-body">
        <div className="alerts-now">
          {geo && <Country places={geo.places} entries={entries} />}
          <div className="alerts-list">
            {groups.map((g) => (
              <section key={g.type} className={g.type === EARLY ? "early" : ""}>
                <h3>{g.label}</h3>
                {g.at && <p className="at">{clock(g.at)}</p>}
                <dl>
                  {g.zones.map((z) => (
                    <div key={z.zone}><dt>{z.zone}</dt><dd>{z.cities.map((c, i) => [i ? " " : "", <span key={c}>{c}{i < z.cities.length - 1 ? "," : ""}</span>])}</dd></div>
                  ))}
                </dl>
              </section>
            ))}
            {!groups.length && live && <p className="calm">כשתהיה אזעקה, היישובים יופיעו כאן ויידלקו במפה.</p>}
          </div>
        </div>

        {history && history.length > 0 && (
          <section className="alerts-past">
            <h3>ב-24 השעות האחרונות</h3>
            <ul>
              {history.slice(0, 12).map((h) => (
                <li key={h.type + h.at}>
                  <time>{clock(h.at)}</time>
                  <div><b>{h.label}</b>
                    <p>{h.zones.slice(0, 4).join(", ")}{h.zones.length > 4 ? ` ועוד ${h.zones.length - 4} אזורים` : ""}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="alerts-note">
          הלוח הזה הוא לא תחליף להתרעות הרשמיות, ויכול לאחר או לפספס. השאר את אפליקציית פיקוד העורף פעילה.{" "}
          <a href="https://www.oref.org.il/" target="_blank" rel="noopener noreferrer">לאתר פיקוד העורף</a>
        </p>
        <p className="alerts-note">המידע מגיע מ-<a href="https://docs.siren.co.il/" target="_blank" rel="noopener noreferrer">Siren</a>, שירות עצמאי ולא רשמי.</p>
      </div>
    </aside>
  );
}
