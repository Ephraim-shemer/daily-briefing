"use client";

import { useEffect, useMemo, useState } from "react";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
const LAST_VISIT = "last_visit";
// The reference point for "new" stays fixed for the whole browser session, so a
// refresh doesn't wipe the "new" tags. A new session moves it forward.
const SESSION_REF = "briefing_session_ref";
const TZ = "Asia/Jerusalem";

const ts = (s) => {
  const t = Date.parse(s);
  return isNaN(t) ? 0 : t;
};

function fmtDateTime(iso) {
  const t = ts(iso);
  if (!t) return "";
  return new Date(t).toLocaleString("he-IL", {
    timeZone: TZ, weekday: "long", day: "numeric", month: "long",
    hour: "2-digit", minute: "2-digit",
  });
}

function fmtShortDate(ymd) {
  const t = ts(ymd + "T12:00:00Z");
  return t ? new Date(t).toLocaleDateString("he-IL", { day: "numeric", month: "numeric" }) : ymd;
}

const fmtRate = (r) => "₪" + Number(r).toFixed(3);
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

function Sparkline({ history }) {
  if (history.length < 2) return null;
  const w = 320, h = 80, pad = 6;
  const rates = history.map((x) => x.rate);
  const min = Math.min(...rates), max = Math.max(...rates), span = max - min || 1;
  // Time runs left to right, as in any financial chart, even on an RTL page.
  const pts = history.map((x, i) => [
    pad + (i / (history.length - 1)) * (w - 2 * pad),
    h - pad - ((x.rate - min) / span) * (h - 2 * pad),
  ]);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const [lx, ly] = pts[pts.length - 1];
  return (
    <div className="spark" dir="ltr">
      <svg viewBox={`0 0 ${w} ${h}`} role="img"
        aria-label={`שער הדולר מ-${fmtShortDate(history[0].date)} עד ${fmtShortDate(history[history.length - 1].date)}`}>
        <path d={d} />
        <circle cx={lx} cy={ly} r="3.5" />
      </svg>
      <div className="spark-axis">
        <span>{fmtShortDate(history[0].date)}</span>
        <span>{fmtShortDate(history[history.length - 1].date)}</span>
      </div>
    </div>
  );
}

function Change({ pct }) {
  if (pct == null || !isFinite(pct)) return null;
  // For a shekel-holder, a rising dollar is "up"; colored neutrally by direction.
  const cls = pct > 0 ? "up" : pct < 0 ? "down" : "";
  return <span className={`chg ${cls}`} dir="ltr">{(pct > 0 ? "▲ " : pct < 0 ? "▼ " : "") + fmtPct(pct)}</span>;
}

// Article image, linked to the article. Hidden entirely if missing or broken.
function Thumb({ src, href }) {
  const [failed, setFailed] = useState(false);
  const url = safeUrl(src);
  if (!url || failed) return null;
  const img = (
    <img className="thumb" src={url} alt="" loading="lazy" decoding="async"
      referrerPolicy="no-referrer" onError={() => setFailed(true)} />
  );
  return href ? (
    <a className="thumb-link" href={href} target="_blank" rel="noopener noreferrer" tabIndex={-1} aria-hidden="true">{img}</a>
  ) : img;
}

function NewsList({ title, items, isNew }) {
  if (!items.length) return null;
  return (
    <section className="card">
      <h2>{title}</h2>
      <ul className="items">
        {items.map((it, i) => {
          const url = safeUrl(it.url);
          return (
            <li key={(it.url || it.title) + i}>
              <Thumb src={it.image} href={url} />
              <div className="item-body">
                <h3>
                  {url ? <a href={url} target="_blank" rel="noopener noreferrer">{it.title}</a> : it.title}
                  {isNew(it.added_at) && <span className="badge">חדש</span>}
                </h3>
                {it.summary && <p>{it.summary}</p>}
                <div className="src">
                  {[it.source, fmtDateTime(it.added_at)].filter(Boolean).join(" · ")}
                </div>
              </div>
            </li>
          );
        })}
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

  return (
    <>
      <header className="top">
        <div className="wrap">
          <h1>התדריך היומי</h1>
          <p className="meta">
            {data ? `עודכן ${fmtDateTime(data.last_updated)}` : error ? "" : "טוען…"}
          </p>
        </div>
      </header>

      <main className="wrap">
        {error && <p className="error">לא הצלחתי לטעון את התדריך ({error}).</p>}

        {banner && !banner.nothing && (
          <section className="banner">
            {banner.first ? (
              <p>ברוך הבא! מהביקור הבא אסכם כאן מה השתנה מאז שהיית כאן לאחרונה.</p>
            ) : (
              <>
                <div>
                  <strong>מאז הביקור הקודם שלך: </strong>
                  <span>
                    {[
                      banner.newItems ? (banner.newItems === 1 ? "נוספה כתבה חדשה אחת" : `נוספו ${banner.newItems} כתבות חדשות`) : "אין כתבות חדשות",
                      banner.fxPct != null
                        ? `הדולר ${banner.fxPct > 0 ? "עלה" : "ירד"} ב-${Math.abs(banner.fxPct).toFixed(2)}% (מ-${fmtRate(banner.then.rate)} ל-${fmtRate(view.latest.rate)})`
                        : null,
                      banner.newNotes ? "קלוד השאיר לך הערה" : null,
                    ].filter(Boolean).join(" · ")}
                  </span>
                </div>
                {(banner.newItems > 0 || banner.newNotes > 0) && (
                  <button type="button" onClick={markAllRead}>סמן הכל כנקרא</button>
                )}
              </>
            )}
          </section>
        )}

        {view && view.notes.length > 0 && (
          <section className="card notes">
            <h2>הערות מקלוד</h2>
            <ul>
              {view.notes.map((n, i) => (
                <li key={i}>
                  <p>
                    {n.text}
                    {isNew(n.added_at) && <span className="badge">חדש</span>}
                  </p>
                  <div className="src">
                    {[n.reason ? `למה: ${n.reason}` : null, fmtDateTime(n.added_at)].filter(Boolean).join(" · ")}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {view && view.latest && (
          <section className="card fx">
            <div className="fx-main">
              <div className="label">דולר / שקל</div>
              <div className="rate" dir="ltr">{fmtRate(view.latest.rate)}</div>
              <div className="fx-changes">
                {view.dayPct != null && <span>יומי <Change pct={view.dayPct} /></span>}
                {view.periodPct != null && (
                  <span>מאז {fmtShortDate(view.history[0].date)} <Change pct={view.periodPct} /></span>
                )}
              </div>
              <div className="label">נכון ל-{fmtShortDate(view.latest.date)}</div>
            </div>
            <Sparkline history={view.history} />
          </section>
        )}

        {feed && feed.mode === "fallback" && (
          <p className="feed-note">אין כתבות חדשות מאז הביקור הקודם, אז הנה הכתבות האחרונות.</p>
        )}
        {feed && <NewsList title="טכנולוגיה" items={feed.tech} isNew={isNew} />}
        {feed && <NewsList title="מהעולם בקטנה" items={feed.world} isNew={isNew} />}
        {feed && feed.mode === "new" && feed.seenCount > 0 && (
          <button type="button" className="show-seen" onClick={() => setShowSeen(true)}>
            {feed.seenCount === 1 ? "הצג גם כתבה אחת שכבר ראית" : `הצג גם ${feed.seenCount} כתבות שכבר ראית`}
          </button>
        )}
      </main>

      <footer className="wrap foot">מתעדכן אוטומטית בבוקר, בצהריים ובערב</footer>
    </>
  );
}
