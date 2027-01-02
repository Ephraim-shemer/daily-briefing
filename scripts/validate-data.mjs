// Fails the build if data/briefing.json is malformed, so a bad agent update
// never replaces a working site.
import { readFileSync } from "node:fs";

const errors = [];
let d;
try {
  d = JSON.parse(readFileSync("data/briefing.json", "utf8"));
} catch (e) {
  console.error("data/briefing.json is not valid JSON:", e.message);
  process.exit(1);
}
const isDate = (s) => typeof s === "string" && !isNaN(Date.parse(s));

if (!isDate(d.last_updated)) errors.push("last_updated must be an ISO timestamp");
if (!Array.isArray(d.usd_ils_history)) errors.push("usd_ils_history must be an array");
else d.usd_ils_history.forEach((h, i) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(h.date || "")) errors.push(`usd_ils_history[${i}].date must be YYYY-MM-DD`);
  if (typeof h.rate !== "number") errors.push(`usd_ils_history[${i}].rate must be a number`);
});
for (const key of ["tech_news", "world_news"]) {
  if (!Array.isArray(d[key])) { errors.push(`${key} must be an array`); continue; }
  d[key].forEach((it, i) => {
    if (!it.title) errors.push(`${key}[${i}].title is required`);
    if (it.url && !/^https?:\/\//.test(it.url)) errors.push(`${key}[${i}].url must be http(s)`);
    if (it.image != null && !/^https:\/\//.test(it.image)) errors.push(`${key}[${i}].image must be an https URL`);
    if (!isDate(it.added_at)) errors.push(`${key}[${i}].added_at must be an ISO timestamp`);
  });
}
if (d.ai_notes != null) {
  if (!Array.isArray(d.ai_notes)) errors.push("ai_notes must be an array");
  else d.ai_notes.forEach((n, i) => {
    if (!n.text) errors.push(`ai_notes[${i}].text is required`);
    if (!isDate(n.added_at)) errors.push(`ai_notes[${i}].added_at must be an ISO timestamp`);
  });
}

// data/emergency.json decides whether the site offers emergency mode.
try {
  const e = JSON.parse(readFileSync("data/emergency.json", "utf8"));
  if (typeof e.active !== "boolean") errors.push("emergency.json: active must be true or false");
  if (e.active && !e.reason) errors.push("emergency.json: reason is required while active");
  if (e.active && !/^\d{4}-\d{2}-\d{2}$/.test(e.since || "")) errors.push("emergency.json: since must be YYYY-MM-DD while active");
} catch (e) {
  errors.push("emergency.json is not readable JSON: " + e.message);
}

if (errors.length) {
  console.error("data failed validation:\n - " + errors.join("\n - "));
  process.exit(1);
}
console.log("data/briefing.json and data/emergency.json are valid");
