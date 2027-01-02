"use client";

import { memo, useEffect, useMemo, useState } from "react";
import { EARLY, groupEntries } from "./alerts";
import { TZ } from "./format";
import useAlerts from "./useAlerts";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
// City names beside the map (coordinates as in public/places.json): over the sea
// on the left where there is room, otherwise to the east.
const LANDMARKS = [
  ["חיפה", 44, 36.8, -1], ["תל אביב", 33, 88, -1], ["ירושלים", 59.4, 109.4, 1],
  ["באר שבע", 34, 147, 1], ["אילת", 42.4, 268.4, -1],
];
const HOUR = 60;

const clock = (t) => new Date(t).toLocaleTimeString("he-IL", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const ago = (t, now) => {
  const min = Math.floor((now - t) / 6e4);
  return min < 1 ? "ממש עכשיו" : min === 1 ? "לפני דקה" : min === 2 ? "לפני שתי דקות" : `לפני ${min} דקות`;
};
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
const Country = memo(function Country({ places, entries }) {
  const base = useMemo(() => places.map(([, , x, y]) => `M${x} ${y}h0`).join(""), [places]);
  const lit = useMemo(() => {
    const at = new Map(places.map(([name, , x, y]) => [name, [x, y]]));
    const path = (test) => [...entries.values()].filter((e) => test(e.type) && at.has(e.city))
      .map((e) => `M${at.get(e.city).join(" ")}h0`).join("");
    return [["early", path((t) => t === EARLY)], ["siren", path((t) => t !== EARLY)]].filter(([, d]) => d);
  }, [places, entries]);
  return (
    <svg className="country" viewBox="-36 -4 164 281" aria-hidden="true">
      {LANDMARKS.map(([name, x, y, side]) => {
        const end = side < 0 ? 4 : 84;
        return (
          <g key={name} className="landmark">
            <path d={`M${x + side * 4} ${y}H${end}`} />
            <text x={end + side * 3} y={y + 2.8} textAnchor={side < 0 ? "end" : "start"}>{name}</text>
          </g>
        );
      })}
      <path className="dots" d={base} />
      {lit.map(([kind, d]) => (
        <g key={kind} className={`lit ${kind}`}><path className="glow" d={d} /><path className="core" d={d} /></g>
      ))}
    </svg>
  );
});

// How many places had a siren in each of the last 60 minutes. Minutes before
// the board was watching are hatched, so a gap never looks like quiet.
function LastHour({ log, since, now }) {
  const bars = Array(HOUR).fill(0);
  for (const { at, count } of log) {
    const i = HOUR - 1 - Math.floor((now - at) / 6e4);
    if (i >= 0 && i < HOUR) bars[i] += count;
  }
  const top = Math.max(...bars, 1);
  const total = bars.reduce((a, n) => a + n, 0);
  const blind = Math.min(100, Math.max(0, 100 - ((now - since) / 36e5) * 100));
  return (
    <section className="hour">
      <h3>השעה האחרונה</h3>
      <p>{total ? `${total} התרעות ביישובים` : "לא נקלטו אזעקות"}{blind > 2 && `, מאז ${clock(since)}`}</p>
      <div className="bars" dir="ltr" aria-hidden="true">
        <div className="blind" style={{ width: `${blind}%` }} />
        {bars.map((n, i) => <i key={i} style={{ height: n ? `${14 + 86 * (n / top)}%` : 0 }} />)}
      </div>
      <div className="hour-axis" dir="ltr" aria-hidden="true"><span>{clock(now - 36e5)}</span><span>{clock(now - 18e5)}</span><span>עכשיו</span></div>
    </section>
  );
}

export default function AlertsPanel({ demo }) {
  const { entries, log, status, since, lastSync } = useAlerts({ demo });
  const [geo, setGeo] = useState(null);
  const [open, setOpen] = useState(false); // small screens only

  useEffect(() => {
    fetch(`${BASE}/places.json`).then((r) => r.json()).then(setGeo).catch(() => {});
  }, []);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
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

  // The whole page picks up the state: the sky turns red during a siren.
  useEffect(() => {
    document.documentElement.dataset.alert = tone;
    return () => { delete document.documentElement.dataset.alert; };
  }, [tone]);

  return (
    <aside className={`alerts ${tone}${open ? " open" : ""}`} aria-label="אזעקות בזמן אמת">
      <div className="alerts-head">
        <div role="status">
          {demo && <p className="demo">הדגמה, אלה לא אזעקות אמיתיות</p>}
          <h2>{headline(status, sirens, early)}</h2>
          <p>{detail(status, since, lastSync, sirens + early > 0)}</p>
        </div>
        <time className="now" aria-hidden="true">
          {new Date(now).toLocaleTimeString("he-IL", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit" })}
        </time>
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
                <p className="at"><b>{ago(g.at, now)}</b>{g.text && ` ${g.text}`}</p>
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

        {since && <LastHour log={log} since={since} now={now} />}

        <p className="alerts-note">
          הלוח הזה הוא לא תחליף להתרעות הרשמיות, ויכול לאחר או לפספס. השאר את אפליקציית פיקוד העורף פעילה, וצא מהמרחב המוגן רק לפי ההנחיות שלהם.{" "}
          <a href="https://www.oref.org.il/" target="_blank" rel="noopener noreferrer">לאתר פיקוד העורף</a>
        </p>
        <p className="alerts-note">הלוח שקט: בזמן אזעקה הוא לא משמיע צליל ולא שולח התראה מהמחשב. המידע של פיקוד העורף מגיע דרך הפיד של ynet.</p>
      </div>
    </aside>
  );
}
