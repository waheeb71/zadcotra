"use strict";

/**
 * Prepares Cloudflare Workers deployment artifacts:
 * 1. Copies ./public into ./dist and bundles ./uploads/hero-current.mp4 into ./dist/uploads/
 * 2. Generates ./d1/seed.sql from ./data/seed.json (idempotent INSERT OR IGNORE)
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const DIST_DIR = path.join(ROOT, "dist");
const HERO_SRC = path.join(ROOT, "uploads", "hero-current.mp4");
const SEED_JSON = path.join(ROOT, "data", "seed.json");
const SEED_SQL = path.join(ROOT, "d1", "seed.sql");

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function sqlStr(val) {
  if (val === null || val === undefined) return "NULL";
  return `'${String(val).replace(/'/g, "''")}'`;
}

// 1. Build static assets directory
fs.rmSync(DIST_DIR, { recursive: true, force: true });
copyDir(PUBLIC_DIR, DIST_DIR);
if (fs.existsSync(HERO_SRC)) {
  fs.mkdirSync(path.join(DIST_DIR, "uploads"), { recursive: true });
  fs.copyFileSync(HERO_SRC, path.join(DIST_DIR, "uploads", "hero-current.mp4"));
}

// 2. Generate d1/seed.sql from data/seed.json (or data/database.json if seed missing)
const dbPath = fs.existsSync(SEED_JSON) ? SEED_JSON : path.join(ROOT, "data", "database.json");
if (!fs.existsSync(dbPath)) {
  throw new Error("Missing data/seed.json and data/database.json");
}
const seed = JSON.parse(fs.readFileSync(dbPath, "utf8"));
const lines = ["-- Auto-generated from data/seed.json (idempotent seed)"];

const sessionSecret =
  seed.auth && typeof seed.auth.sessionSecret === "string" && seed.auth.sessionSecret
    ? seed.auth.sessionSecret
    : crypto.randomBytes(32).toString("hex");

const kvRows = [
  ["settings", JSON.stringify(seed.settings || {})],
  ["pages", JSON.stringify(seed.pages || {})],
  ["hero", JSON.stringify(seed.hero ?? null)],
  ["about_version", String(seed.aboutVersion || 2)],
  ["session_secret", sessionSecret],
];

for (const [k, v] of kvRows) {
  lines.push(`INSERT OR IGNORE INTO kv_state (key, value) VALUES (${sqlStr(k)}, ${sqlStr(v)});`);
}

let maxCatId = 0;
for (const c of seed.categories || []) {
  maxCatId = Math.max(maxCatId, Number(c.id) || 0);
  lines.push(
    `INSERT OR IGNORE INTO categories (id, name_ar, name_en, sort_order, image_asset, image_url, translations, display_style) VALUES (` +
      `${Number(c.id)}, ${sqlStr(c.nameAr)}, ${sqlStr(c.nameEn || "")}, ${Number(c.sortOrder || 0)}, ` +
      `${sqlStr(c.imageAsset ?? null)}, ${sqlStr(c.imageUrl ?? null)}, ${sqlStr(JSON.stringify(c.translations || {}))}, ${sqlStr(c.displayStyle || "inherit")});`,
  );
}

let maxItemId = 0;
for (const i of seed.items || []) {
  maxItemId = Math.max(maxItemId, Number(i.id) || 0);
  lines.push(
    `INSERT OR IGNORE INTO items (id, category_id, name_ar, name_en, description, price, image_asset, image_url, visible, sort_order, featured, keywords, translations) VALUES (` +
      `${Number(i.id)}, ${Number(i.categoryId)}, ${sqlStr(i.nameAr)}, ${sqlStr(i.nameEn || "")}, ${sqlStr(i.description || "")}, ` +
      `${Number(i.price || 0)}, ${sqlStr(i.imageAsset ?? null)}, ${sqlStr(i.imageUrl ?? null)}, ${i.visible === false ? 0 : 1}, ` +
      `${Number(i.sortOrder || 0)}, ${Number(i.featured || 0)}, ${sqlStr(i.keywords || "")}, ${sqlStr(JSON.stringify(i.translations || {}))});`,
  );
}

let maxAdminId = 0;
for (const a of seed.admins || []) {
  maxAdminId = Math.max(maxAdminId, Number(a.id) || 0);
  lines.push(
    `INSERT OR IGNORE INTO admins (id, username, username_lower, display_name, password_hash, must_change_password, created_at, updated_at) VALUES (` +
      `${Number(a.id)}, ${sqlStr(a.username)}, ${sqlStr(String(a.username).toLowerCase())}, ${sqlStr(a.displayName || "")}, ` +
      `${sqlStr(a.passwordHash)}, ${a.mustChangePassword === true ? 1 : 0}, ${sqlStr(a.createdAt || new Date().toISOString())}, ${sqlStr(a.updatedAt || new Date().toISOString())});`,
  );
}

lines.push(`INSERT OR IGNORE INTO sqlite_sequence (name, seq) VALUES ('categories', ${maxCatId});`);
lines.push(`INSERT OR IGNORE INTO sqlite_sequence (name, seq) VALUES ('items', ${maxItemId});`);
lines.push(`INSERT OR IGNORE INTO sqlite_sequence (name, seq) VALUES ('admins', ${maxAdminId});`);

fs.mkdirSync(path.dirname(SEED_SQL), { recursive: true });
fs.writeFileSync(SEED_SQL, lines.join("\n") + "\n", "utf8");
console.log(`[build-cf] Built dist/ and generated d1/seed.sql (${(seed.categories || []).length} categories, ${(seed.items || []).length} items, ${(seed.admins || []).length} admins).`);
