import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("Usage: node scripts/d1-remote-apply.mjs <sql-file> [...]");
  process.exit(1);
}

const wranglerJs = path.resolve("node_modules", "wrangler", "bin", "wrangler.js");

function splitStatements(sql) {
  const cleaned = sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
  const stmts = [];
  let cur = "";
  let inSingle = false;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    cur += ch;
    if (ch === "'") {
      if (inSingle && cleaned[i + 1] === "'") {
        cur += cleaned[++i];
      } else {
        inSingle = !inSingle;
      }
    } else if (ch === ";" && !inSingle) {
      const s = cur.trim();
      if (s && s !== ";") stmts.push(s);
      cur = "";
    }
  }
  const tail = cur.trim();
  if (tail) stmts.push(tail);
  return stmts;
}

function runBatch(sql) {
  const res = spawnSync(
    process.execPath,
    [wranglerJs, "d1", "execute", "zad-socotra-db", "--remote", "--command", sql],
    { encoding: "utf8", shell: false },
  );
  if (res.status !== 0) {
    console.error(res.stdout);
    console.error(res.stderr);
    throw new Error(`wrangler d1 execute failed with status ${res.status}`);
  }
}

for (const file of files) {
  const sql = fs.readFileSync(file, "utf8");
  const stmts = splitStatements(sql);
  console.log(`[d1-remote] Applying ${file} (${stmts.length} statements)...`);
  let batch = "";
  let batchCount = 0;
  for (const stmt of stmts) {
    if (batch && batch.length + stmt.length > 6000) {
      runBatch(batch);
      batch = "";
      batchCount = 0;
    }
    batch += (batch ? "\n" : "") + stmt;
    batchCount++;
  }
  if (batch) runBatch(batch);
  console.log(`[d1-remote] Done ${file}.`);
}
