#!/usr/bin/env node
// Blocks until the user clicks "Done" in the CodeTok page, then prints the picks and exits.
// Usage: node scripts/wait-done.js <path/to/.code-tok/decisions.json>
// Only a Done click made after this script started counts.
const fs = require('fs');

const file = process.argv[2];
if (!file) { console.error('usage: wait-done.js <decisions.json>'); process.exit(2); }
const startedAt = Date.now();

function check() {
  let d;
  try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return; }
  if (!d.finished || new Date(d.savedAt).getTime() < startedAt) return;
  const picked = (d.decisions || []).filter((x) => x.liked);
  console.log(`CODETOK_DONE picked=${picked.length} ids=${picked.map((x) => x.id).join(',')} vote=${d.vote || 'none'}`);
  process.exit(0);
}

setInterval(check, 1000);
