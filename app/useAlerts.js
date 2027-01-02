"use client";

import { useEffect, useState } from "react";
import { EARLY, applyFeed, readFeed } from "./alerts";

// ynet republishes the Home Front Command alerts as a script (JSONP), which any
// site can read without a key. It is not a documented service.
const FEED = process.env.NEXT_PUBLIC_ALERTS_FEED
  || "https://source-alerts.ynet.co.il/alertsRss/YnetPicodeHaorefAlertFiles.js";
const EVERY_MS = 3000;
// An answer older than this is never presented as the current situation.
const STALE_MS = 15e3;

// The script is someone else's code, so it runs in a sandboxed frame that can
// only hand us data and cannot touch the page.
const frameHtml = `<script>
  var busy = 0;
  function send(m) { parent.postMessage(m, "*"); }
  window.jsonCallback = function (d) { send({ feed: JSON.stringify(d) }); };
  function poll() {
    if (busy && Date.now() - busy < 8000) return;
    busy = Date.now();
    var s = document.createElement("script");
    s.src = ${JSON.stringify(FEED)} + "?callback=jsonCallback&_=" + Date.now();
    s.onload = s.onerror = function () { busy = 0; s.remove(); };
    document.head.appendChild(s);
  }
  addEventListener("message", poll);
</script>`;

const DEMO_CITIES = ["תל אביב - מרכז העיר", "תל אביב - מזרח", "רמת גן - מזרח", "רמת גן - מערב", "גבעתיים", "בני ברק", "חולון", "בת ים", "אזור", "הרצליה - מערב", "רמת השרון", "חיפה - מערב", "חיפה - כרמל, הדר ועיר תחתית", "נשר", "טירת כרמל"];

// status: "connecting" | "live" | "offline". `since` is when unbroken coverage
// began: alerts before it may have been missed.
export default function useAlerts({ demo }) {
  const [entries, setEntries] = useState(() => new Map());
  const [status, setStatus] = useState("connecting");
  const [log, setLog] = useState([]); // [{ at, count }], new sirens in the last hour
  const [since, setSince] = useState(null);
  const [lastSync, setLastSync] = useState(null);

  useEffect(() => {
    const startedAt = Date.now();
    let current = new Map();
    setEntries(current);
    setLog([]);
    const receive = (items, now) => {
      const next = applyFeed(current, items, now);
      const count = [...next].filter(([key, e]) => e.type !== EARLY && !current.has(key)).length;
      current = next;
      setEntries(next);
      if (count) setLog((l) => [...l.filter((x) => now - x.at < 36e5), { at: now, count }]);
    };

    if (demo) {
      setStatus("live");
      setSince(startedAt - 42 * 6e4);
      setLog([[38, 6], [37, 21], [36, 9], [19, 4], [18, 12]].map(([min, count]) => ({ at: startedAt - min * 6e4, count })));
      setLastSync(startedAt);
      const push = (type, text, cities) => receive(cities.map((city) => ({ city, type, text })), Date.now());
      const timers = [
        setTimeout(() => push("early", "", ["ירושלים - מערב", "ירושלים - מרכז", "ירושלים - דרום"]), 2500),
        setTimeout(() => push("missiles", "היכנסו למרחב המוגן", DEMO_CITIES), 5000),
      ];
      return () => timers.forEach(clearTimeout);
    }

    let last = 0;
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.style.display = "none";
    frame.srcdoc = frameHtml;
    const poll = () => frame.contentWindow?.postMessage("poll", "*");
    frame.onload = poll;

    const onMessage = (e) => {
      if (e.source !== frame.contentWindow || typeof e.data?.feed !== "string") return;
      let items = null;
      try { items = readFeed(JSON.parse(e.data.feed)); } catch { /* treated as no answer */ }
      if (!items) return;
      const now = Date.now();
      if (now - last > STALE_MS) setSince(now);
      last = now;
      setLastSync(now);
      receive(items, now);
      setStatus("live");
    };
    const check = () => {
      if (Date.now() - (last || startedAt) > STALE_MS) setStatus("offline");
    };
    // Browsers slow down hidden tabs, so check at once when the reader returns.
    const onWake = () => { if (document.visibilityState === "visible") { check(); poll(); } };

    window.addEventListener("message", onMessage);
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("online", onWake);
    document.body.appendChild(frame);
    const timer = setInterval(() => { check(); poll(); }, EVERY_MS);
    return () => {
      clearInterval(timer);
      window.removeEventListener("message", onMessage);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("online", onWake);
      frame.remove();
    };
  }, [demo]);

  return { entries, log, status, since, lastSync };
}
