"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import AlertsPanel from "./AlertsPanel";
import RateChart from "./RateChart";
import { TZ, fmtRate, fmtShortDate, ts } from "./format";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
const LAST_VISIT = "last_visit";
// The reference point for "new" stays fixed for the whole browser session, so a
// refresh doesn't wipe the "new" tags. A new session moves it forward.
const SESSION_REF = "briefing_session_ref";

// Remembers that the reader switched to emergency mode.
const MODE = "emergency_mode";

const fmt = (iso, opts) => {
  const t = ts(iso);
  return t ? new Date(t).toLocaleString("he-IL", { timeZone: TZ, ...opts }) : "";
};
const fmtDay = (iso) => fmt(iso, { weekday: "long", day: "numeric", month: "long" });
const fmtTime = (iso) => fmt(iso, { hour: "2-digit", minute: "2-digit" });
const dayKey = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: TZ });

// "היום ב-18:54", "אתמול ב-6:54", or a short date for anything older.
function fmtWhen(iso) {
  const t = ts(iso);
  if (!t) return "";
  const now = Date.now();
  if (dayKey(t) === dayKey(now)) return `היום ב-${fmtTime(iso)}`;
  if (dayKey(t) === dayKey(now - 864e5)) return `אתמול ב-${fmtTime(iso)}`;
  return `${fmt(iso, { day: "numeric", month: "long" })} ב-${fmtTime(iso)}`;
}

// The sky at the top follows the edition that is on screen.
const EDITIONS = {
  morning: "עדכון הבוקר",
  noon: "עדכון הצהריים",
  evening: "עדכון הערב",
};
function editionOf(iso) {
  const t = ts(iso);
  if (!t) return "noon";
  const h = Number(new Date(t).toLocaleString("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }));
  return h >= 4 && h < 11 ? "morning" : h >= 11 && h < 17 ? "noon" : "evening";
}

const fmtPct = (p) => (p > 0 ? "+" : "") + p.toFixed(2) + "%";
const safeUrl = (u) => (typeof u === "string" && /^https?:\/\//i.test(u) ? u : null);

function sortedHistory(h) {
  return (Array.isArray(h) ? h : [])
    .filter((x) => x && typeof x.rate === "number" && x.date)
    .sort((a, b) => a.date.localeCompare(b.date));
}

// Rate in effect at a given moment: the last entry dated on or before it.
function rateAt(history, time) {
  const day = new Date(time).toLocaleDateString("en-CA", { timeZone: TZ });
  let found = null;
  for (const h of history) if (h.date <= day) found = h;
  return found;
}

function Change({ pct }) {
  if (pct == null || !isFinite(pct)) return null;
  // For a shekel-holder, a rising dollar is "up"; colored neutrally by direction.
  const cls = pct > 0 ? "up" : pct < 0 ? "down" : "";
  return <span className={`chg ${cls}`} dir="ltr">{(pct > 0 ? "▲ " : pct < 0 ? "▼ " : "") + fmtPct(pct)}</span>;
}

// Article image. Hidden entirely if missing or broken.
function Thumb({ src, onMissing, eager }) {
  const el = useRef(null);
  // An image can fail before React attaches onError, so check once on mount too.
  useEffect(() => {
    const img = el.current;
    if (img && img.complete && !img.naturalWidth) onMissing();
  }, []);
  return (
    <div className="thumb">
      <img ref={el} src={src} alt="" loading={eager ? "eager" : "lazy"} decoding="async"
        referrerPolicy="no-referrer" onError={onMissing} />
    </div>
  );
}

function Story({ item, fresh, lead }) {
  const [failed, setFailed] = useState(false);
  const url = safeUrl(item.url);
  const image = failed ? null : safeUrl(item.image);
  return (
    <li className={`story${lead ? " lead" : ""}${image ? "" : " no-image"}`}>
      {image && <Thumb src={image} eager={lead} onMissing={() => setFailed(true)} />}
      <div className="story-body">
        <h3>
          {url ? <a href={url} target="_blank" rel="noopener noreferrer">{item.title}</a> : item.title}
        </h3>
        {item.summary && <p>{item.summary}</p>}
        <div className="src">
          {fresh && <span className="new">חדש</span>}
          {item.source && <b><bdi>{item.source}</bdi></b>}
          <span>{fmtWhen(item.added_at)}</span>
        </div>
      </div>
    </li>
  );
}

function NewsList({ title, items, isNew, kind }) {
  if (!items.length) return null;
  return (
    <section className={kind}>
      <h2>{title}</h2>
      <ul className="stories">
        {items.map((it, i) => (
          <Story key={it.url || it.title} item={it} fresh={isNew(it.added_at)}
            lead={kind === "tech" && i === 0} />
        ))}
      </ul>
    </section>
  );
}

export default function Briefing() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [ref, setRef] = useState(undefined); // undefined = not read yet, null = first visit
  const [showSeen, setShowSeen] = useState(false);

  useEffect(() => {
    let prev = sessionStorage.getItem(SESSION_REF);
    if (prev === null) {
      prev = localStorage.getItem(LAST_VISIT) || "";
      sessionStorage.setItem(SESSION_REF, prev);
    }
    localStorage.setItem(LAST_VISIT, new Date().toISOString());
    setRef(prev ? ts(prev) : null);

    fetch(`${BASE}/data/briefing.json?t=${Date.now()}`, { cache: "no-store" })
      .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  // Emergency mode is offered only while data/emergency.json says so. Adding
  // ?demo=alerts to the address shows it at any time, with made-up alerts.
  const [emergency, setEmergency] = useState({ available: false, on: false, demo: false });
  useEffect(() => {
    if (new URLSearchParams(location.search).get("demo") === "alerts") {
      setEmergency({ available: true, on: true, demo: true });
      return;
    }
    const wasOn = localStorage.getItem(MODE) === "on";
    fetch(`${BASE}/data/emergency.json?t=${Date.now()}`, { cache: "no-store" })
      .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then((e) => {
        const available = e.active === true;
        if (!available) localStorage.removeItem(MODE);
        setEmergency({ available, on: available && wasOn, reason: e.reason, demo: false });
      })
      // Unknown state: don't take the alerts away from someone already using them.
      .catch(() => setEmergency({ available: wasOn, on: wasOn, demo: false }));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (emergency.on) root.dataset.mode = "emergency"; else delete root.dataset.mode;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", emergency.on ? "#1a0407" : "#d3ebf8");
  }, [emergency.on]);

  const toggleEmergency = (ev) => {
    const on = !emergency.on;
    if (!emergency.demo) localStorage.setItem(MODE, on ? "on" : "off");
    const apply = () => flushSync(() => setEmergency({ ...emergency, on }));
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The new mode opens as a circle from the button that was pressed.
    const box = ev.currentTarget.getBoundingClientRect();
    document.documentElement.style.setProperty("--from", `${box.left + box.width / 2}px ${box.top + box.height / 2}px`);
    if (document.startViewTransition && !still) document.startViewTransition(apply); else apply();
  };

  const markAllRead = () => {
    // Also cover items stamped slightly in the future (clock skew in the agent).
    const stamps = data
      ? [...(data.tech_news || []), ...(data.world_news || []), ...(data.ai_notes || [])].map((x) => ts(x && x.added_at))
      : [];
    const now = new Date(Math.max(Date.now(), ...stamps)).toISOString();
    localStorage.setItem(LAST_VISIT, now);
    sessionStorage.setItem(SESSION_REF, now);
    setRef(ts(now));
    setShowSeen(false);
  };

  const view = useMemo(() => {
    if (!data) return null;
    const history = sortedHistory(data.usd_ils_history);
    const tech = Array.isArray(data.tech_news) ? data.tech_news : [];
    const world = Array.isArray(data.world_news) ? data.world_news : [];
    const notes = Array.isArray(data.ai_notes) ? data.ai_notes.filter((n) => n && n.text) : [];
    const latest = history[history.length - 1];
    const prevDay = history[history.length - 2];
    const first = history[0];
    const pct = (a, b) => (a && b ? ((a.rate - b.rate) / b.rate) * 100 : null);
    return {
      history, tech, world, notes, latest,
      dayPct: pct(latest, prevDay),
      periodPct: history.length > 2 ? pct(latest, first) : null,
    };
  }, [data]);

  const isNew = (addedAt) => ref != null && ts(addedAt) > ref;

  // Articles seen on an earlier visit are hidden. If nothing is new, the page
  // falls back to the latest articles so it is never empty.
  const feed = useMemo(() => {
    if (!view || ref === undefined) return null;
    const fresh = (list) => list.filter((x) => ref != null && ts(x.added_at) > ref);
    const tech = fresh(view.tech), world = fresh(view.world);
    const seenCount = view.tech.length + view.world.length - tech.length - world.length;
    if (ref === null || showSeen) return { tech: view.tech, world: view.world, mode: "all", seenCount };
    if (!tech.length && !world.length) return { tech: view.tech, world: view.world, mode: "fallback", seenCount };
    return { tech, world, mode: "new", seenCount };
  }, [view, ref, showSeen]);

  const banner = useMemo(() => {
    if (!view || ref === undefined) return null;
    if (ref === null) return { first: true };
    const newItems = [...view.tech, ...view.world].filter((x) => ts(x.added_at) > ref).length;
    const newNotes = view.notes.filter((n) => ts(n.added_at) > ref).length;
    const then = rateAt(view.history, ref);
    const fxPct = then && view.latest && then !== view.latest
      ? ((view.latest.rate - then.rate) / then.rate) * 100 : null;
    if (!newItems && !newNotes && (fxPct == null || Math.abs(fxPct) < 0.005)) return { nothing: true };
    return { newItems, newNotes, fxPct, then };
  }, [view, ref]);

  // "מצב חירום איראן", or just "מצב חירום" when there is no reason to name.
  const emergencyName = ["מצב חירום", emergency.reason].filter(Boolean).join(" ");
  const edition = editionOf(data && data.last_updated);

  return (
    <div className={emergency.on ? "page with-alerts" : "page"}>
      <div className="content">
      <header className={`hero ${data ? edition : "loading"}`}>
        <div className="sun" aria-hidden="true" />
        <div className="wrap hero-top">
          <div className="hero-text">
            <div className="top-row">
              <p className="brand">העדכון היומי</p>
              {emergency.available && (
                <button type="button" className="mode" onClick={toggleEmergency}>
                  {emergency.on ? "חזור למצב רגיל" : `עבור ל${emergencyName}`}
                </button>
              )}
            </div>
            <h1>{emergency.on ? emergencyName : data ? EDITIONS[edition] : error ? "העדכון לא נטען" : "טוען את העדכון…"}</h1>
            {data && <p className="date">{emergency.on && `${EDITIONS[edition]}, `}{fmtDay(data.last_updated)}, עודכן ב-{fmtTime(data.last_updated)}</p>}
            {error && <p className="since" role="alert">בדוק את החיבור לאינטרנט ורענן את הדף ({error}).</p>}

            {banner && !banner.nothing && (
              <div className="since">
                {banner.first ? (
                  <p>בביקור הבא תראה כאן מה השתנה מאז היום.</p>
                ) : (
                  <>
                    <p>
                      <strong>מאז הביקור הקודם: </strong>
                      {[
                        banner.newItems ? (banner.newItems === 1 ? "כתבה חדשה אחת" : `${banner.newItems} כתבות חדשות`) : "אין כתבות חדשות",
                        banner.fxPct != null
                          ? `הדולר ${banner.fxPct > 0 ? "עלה" : "ירד"} ב-${Math.abs(banner.fxPct).toFixed(2)}%`
                          : null,
                        banner.newNotes ? "קלוד השאיר לך הערה" : null,
                      ].filter(Boolean).join(", ")}.
                    </p>
                    {(banner.newItems > 0 || banner.newNotes > 0) && (
                      <button type="button" onClick={markAllRead}>סמן הכל כנקרא</button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {view && view.latest && (
            <section className="fx" aria-label="שער הדולר">
              <p className="fx-label">דולר יציג, {fmtShortDate(view.latest.date)}</p>
              <p className="rate" dir="ltr">{fmtRate(view.latest.rate)}</p>
              <dl>
                {view.dayPct != null && <div><dt>יומי</dt><dd><Change pct={view.dayPct} /></dd></div>}
                {view.periodPct != null && (
                  <div><dt>מאז {fmtShortDate(view.history[0].date)}</dt><dd><Change pct={view.periodPct} /></dd></div>
                )}
              </dl>
            </section>
          )}
        </div>
        {view && <RateChart history={view.history} />}
      </header>

      <main className="wrap">
        {view && view.notes.length > 0 && (
          <section className="notes">
            <h2>הערות מקלוד</h2>
            <ul>
              {view.notes.map((n) => (
                <li key={n.added_at + n.text}>
                  <p>{n.text}</p>
                  <div className="src">
                    {isNew(n.added_at) && <span className="new">חדש</span>}
                    {n.reason && <b>{n.reason}</b>}
                    <span>{fmtWhen(n.added_at)}</span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {feed && feed.mode === "fallback" && (
          <p className="feed-note">אין כתבות חדשות מאז הביקור הקודם, אז הנה הכתבות האחרונות.</p>
        )}
        {feed && (
          <div className={`news${feed.tech.length && feed.world.length ? " both" : ""}`}>
            <NewsList kind="tech" title="טכנולוגיה" items={feed.tech} isNew={isNew} />
            <NewsList kind="world" title="מהעולם בקטנה" items={feed.world} isNew={isNew} />
          </div>
        )}
        {feed && feed.mode === "new" && feed.seenCount > 0 && (
          <button type="button" className="show-seen" onClick={() => setShowSeen(true)}>
            {feed.seenCount === 1 ? "הצג גם כתבה אחת שכבר ראית" : `הצג גם ${feed.seenCount} כתבות שכבר ראית`}
          </button>
        )}
      </main>

      <footer className="wrap foot">מתעדכן אוטומטית בבוקר, בצהריים ובערב</footer>
      </div>
      {emergency.on && <AlertsPanel demo={emergency.demo} />}
    </div>
  );
}
