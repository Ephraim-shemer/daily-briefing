// Copies the data files into public/ so the static site can fetch them at runtime.
import { mkdirSync, copyFileSync } from "node:fs";
mkdirSync("public/data", { recursive: true });
for (const file of ["briefing.json", "emergency.json"]) {
  copyFileSync(`data/${file}`, `public/data/${file}`);
  console.log(`synced data/${file} -> public/data/${file}`);
}
