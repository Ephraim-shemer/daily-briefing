"use client";

import { useEffect, useRef, useState } from "react";
import { applyEvents, applySnapshot, emptyState, summarizeHistory } from "./alerts";

// Siren (docs.siren.co.il) relays Home Front Command alerts. The key is a
// "public" one: made for browsers and locked to this site's hostname.
const API = process.env.NEXT_PUBLIC_SIREN_URL || "https://api.siren.co.il";
const KEY = process.env.NEXT_PUBLIC_SIREN_KEY || "";

// Without a push connection the snapshot is polled faster. Data older than
// `stale` is never presented as the current situation.
const PACE = {
  push: { every: 60e3, stale: 100e3 },
  poll: { every: 10e3, stale: 30e3 },
};

const DEMO_CITIES = ["תל אביב - מרכז העיר", "תל אביב - מזרח", "רמת גן - מזרח", "רמת גן - מערב", "גבעתיים", "בני ברק", "חולון", "בת ים", "אזור", "הרצליה - מערב", "רמת השרון", "חיפה - מערב", "חיפה - כרמל, הדר ועיר תחתית", "נשר", "טירת כרמל"];

// status: "nokey" | "denied" | "connecting" | "live" | "offline"
export default function useAlerts({ enabled, demo }) {
  const [entries, setEntries] = useState(() => new Map());
  const [history, setHistory] = useState(null);
  const [status, setStatus] = useState("connecting");
  const [lastSync, setLastSync] = useState(null);
  const state = useRef(emptyState());

  useEffect(() => {
    if (!enabled) return;
    state.current = emptyState();
    setEntries(new Map());
    setHistory(null);
    setLastSync(null);
    const commit = (next) => { state.current = next; setEntries(next.entries); };

    if (demo) {
      setStatus("live");
      setLastSync(Date.now());
      const push = (type, cities) => commit(applyEvents(state.current, [{ type, cities }], Date.now()).state);
      const timers = [
        setTimeout(() => push("newsFlash", ["ירושלים - מערב", "ירושלים - מרכז", "ירושלים - דרום"]), 2500),
        setTimeout(() => push("missiles", DEMO_CITIES), 5000),
      ];
      return () => timers.forEach(clearTimeout);
    }
    if (!KEY) { setStatus("nokey"); return; }

    setStatus("connecting");
    let stopped = false, socket = null, syncing = false, again = false;
    let synced = 0, tried = 0, blockedUntil = 0, denied = false;
    const startedAt = Date.now();
    const pace = () => (socket?.connected ? PACE.push : PACE.poll);

    const get = async (path) => {
      const r = await fetch(API + path, {
        headers: { "X-API-Key": KEY }, cache: "no-store", signal: AbortSignal.timeout(8000),
      });
      if (r.status === 429) blockedUntil = Date.now() + 1000 * (Number(r.headers.get("Retry-After")) || 60);
      denied = r.status === 401 || r.status === 403;
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    };

    const refreshStatus = () => {
      if (stopped) return;
      const now = Date.now();
      if (synced && now - synced < pace().stale) setStatus("live");
      else if (denied) setStatus("denied");
      else if (!synced && now - startedAt < 12e3) setStatus("connecting");
      else setStatus("offline");
    };

    const sync = async () => {
      if (syncing) { again = true; return; }
      if (Date.now() < blockedUntil) return;
      syncing = true;
      const requestedAt = (tried = Date.now());
      try {
        const snapshot = await get("/active");
        if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) throw new Error("bad snapshot");
        if (stopped) return;
        commit(applySnapshot(state.current, snapshot, requestedAt, Date.now()));
        synced = requestedAt;
        setLastSync(synced);
      } catch { /* the age of the last good snapshot drives the status */ } finally {
        syncing = false;
        refreshStatus();
        if (again && !stopped) { again = false; sync(); }
      }
    };

    const loadHistory = async () => {
      try {
        const since = new Date(Date.now() - 864e5).toISOString();
        const body = await get(`/stats/history?limit=100&startDate=${encodeURIComponent(since)}`);
        if (!stopped) setHistory(summarizeHistory(body.data));
      } catch { /* optional section */ }
    };

    sync().then(() => { if (!stopped) loadHistory(); });
    const tick = setInterval(() => {
      if (Date.now() - tried >= pace().every) sync();
      refreshStatus();
    }, 2000);
    const historyTimer = setInterval(loadHistory, 3e5);
    // Timers are throttled in background tabs, so check again on return.
    const onWake = () => { if (document.visibilityState === "visible") { refreshStatus(); sync(); } };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("online", onWake);

    let retry;
    import("socket.io-client").then(({ io }) => {
      if (stopped) return;
      socket = io(API, { auth: { apiKey: KEY }, reconnectionDelay: 2000, reconnectionDelayMax: 15000 });
      socket.on("connect", sync); // there is no replay, so fill any gap
      socket.on("alert", (alerts) => {
        const r = applyEvents(state.current, alerts, Date.now());
        commit(r.state);
        if (r.needsSync) sync();
      });
      // The library does not retry by itself when the server turned us away.
      const reconnect = () => {
        clearTimeout(retry);
        if (!stopped && !socket.active) retry = setTimeout(() => socket.connect(), 20e3);
      };
      socket.on("connect_error", reconnect);
      socket.on("disconnect", () => { reconnect(); sync(); });
    }).catch(() => { /* polling still covers us */ });

    return () => {
      stopped = true;
      clearInterval(tick); clearInterval(historyTimer); clearTimeout(retry);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("online", onWake);
      socket?.disconnect();
    };
  }, [enabled, demo]);

  return { entries, history, status, lastSync };
}
