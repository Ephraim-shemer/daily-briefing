// Copies data/briefing.json into public/ so the static site can fetch it at runtime.
import { mkdirSync, copyFileSync } from "node:fs";
mkdirSync("public/data", { recursive: true });
copyFileSync("data/briefing.json", "public/data/briefing.json");
console.log("synced data/briefing.json -> public/data/briefing.json");
