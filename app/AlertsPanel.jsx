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
  if (status === "connecting") return "מתחבר לאזעקות…";
  if (status === "offline") return "אין חיבור לאזעקות";
  if (sirens) return `אזעקות ${inPlaces(sirens)}`;
  if (early) return `התרעה מוקדמת ${inPlaces(early)}`;
  return "לא התקבלו אזעקות";
}

function detail(status, since, lastSync, active) {
  if (status === "connecting") return "עוד לא ידוע אם יש אזעקות.";
  if (status === "live") return active ? "ב-10 הדקות האחרונות" : `מחובר ועוקב מאז ${clock(since)}`;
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
  const { entries, status, since, lastSync } = useAlerts({ demo });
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
          <p>{detail(status, since, lastSync, sirens + early > 0)}</p>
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
                <p className="at">{clock(g.at)}{g.text && `, ${g.text}`}</p>
                <dl>
                  {g.zones.map((z) => (
                    <div key={z.zone}><dt>{z.zone}</dt><dd>{z.cities.map((c, i) => [i ? " " : "", <span key={c}>{c}{i < z.cities.length - 1 ? "," : ""}</span>])}</dd></div>
                  ))}
                </dl>
              </section>
            ))}
            {!groups.length && live && <p className="calm">כשתהיה אזעקה, היישובים יופיעו כאן ויידלקו במפה. אזעקות מלפני שפתחת את הלוח לא מופיעות.</p>}
          </div>
        </div>

        <p className="alerts-note">
          הלוח הזה הוא לא תחליף להתרעות הרשמיות, ויכול לאחר או לפספס. השאר את אפליקציית פיקוד העורף פעילה, וצא מהמרחב המוגן רק לפי ההנחיות שלהם.{" "}
          <a href="https://www.oref.org.il/" target="_blank" rel="noopener noreferrer">לאתר פיקוד העורף</a>
        </p>
        <p className="alerts-note">המידע של פיקוד העורף מגיע דרך הפיד של ynet.</p>
      </div>
    </aside>
  );
}
