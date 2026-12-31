"use client";

import { useMemo, useState } from "react";
import { fmtRate, fmtShortDate, ts } from "./format";

// Side margin and vertical band of the line, in percent of the chart box.
const PAD_X = 5, TOP = 24, BOTTOM = 62;

// The dollar rate, drawn as the skyline under the hero. Time runs left to
// right, as in any financial chart, even on an RTL page.
export default function RateChart({ history }) {
  const [active, setActive] = useState(null);

  const pts = useMemo(() => {
    if (history.length < 2) return [];
    const rates = history.map((h) => h.rate);
    const min = Math.min(...rates), span = Math.max(...rates) - min || 1;
    const t0 = ts(history[0].date), t1 = ts(history[history.length - 1].date);
    return history.map((h) => ({
      ...h,
      x: PAD_X + ((ts(h.date) - t0) / (t1 - t0 || 1)) * (100 - 2 * PAD_X),
      y: BOTTOM - ((h.rate - min) / span) * (BOTTOM - TOP),
    }));
  }, [history]);

  if (!pts.length) return null;

  const last = pts.length - 1;
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join("");
  const ground = `M0,${pts[0].y}L${line.slice(1)}L100,${pts[last].y}L100,100L0,100Z`;
  const high = pts.reduce((a, p) => (p.rate > a.rate ? p : a));
  const low = pts.reduce((a, p) => (p.rate < a.rate ? p : a));
  const sel = active == null ? null : pts[Math.min(active, last)];
  const dot = sel || pts[last];

  const pick = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 100;
    let best = 0;
    pts.forEach((p, i) => { if (Math.abs(p.x - x) < Math.abs(pts[best].x - x)) best = i; });
    setActive(best);
  };
  const onKeyDown = (e) => {
    const cur = active == null ? last : active;
    const next = { ArrowLeft: cur - 1, ArrowRight: cur + 1, Home: 0, End: last }[e.key];
    if (next == null) return;
    e.preventDefault();
    setActive(Math.max(0, Math.min(last, next)));
  };

  const at = (p) => ({ left: `${p.x}%`, top: `${p.y}%` });
  const shown = active == null ? last : Math.min(active, last);

  return (
    <div className="chart" dir="ltr" role="slider" tabIndex={0}
      aria-label="שער הדולר לפי יום" aria-valuemin={0} aria-valuemax={last} aria-valuenow={shown}
      aria-valuetext={`${fmtShortDate(pts[shown].date)}, ${fmtRate(pts[shown].rate)}`}
      onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setActive(null)}
      onKeyDown={onKeyDown} onBlur={() => setActive(null)}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path className="ground" d={ground} />
        <path className="line" d={line} vectorEffect="non-scaling-stroke" />
      </svg>
      {!sel && (
        <>
          <span className="mark above" style={at(high)}>שיא {fmtRate(high.rate)}</span>
          <span className="mark below" style={at(low)}>שפל {fmtRate(low.rate)}</span>
        </>
      )}
      {sel && <span className="cross" style={{ left: `${sel.x}%`, top: `${sel.y}%` }} />}
      <span className="dot" style={at(dot)} />
      {sel && (
        <span className="tip" style={{ left: `clamp(4.5rem, ${sel.x}%, 100% - 4.5rem)`, top: `${sel.y}%` }}>
          {fmtShortDate(sel.date)} <b>{fmtRate(sel.rate)}</b>
        </span>
      )}
      <span className="axis start">{fmtShortDate(pts[0].date)}</span>
      <span className="axis end">{fmtShortDate(pts[last].date)}</span>
    </div>
  );
}
