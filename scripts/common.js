const fs = require('fs');
const path = require('path');
const os = require('os');

// Which agent runs the hook: "claude" (default, the plugin) or "qwen" (hooks added by scripts/install.js).
const argAgent = process.argv.find(a => a.startsWith('--agent='));
const AGENT = argAgent ? argAgent.slice(8).toLowerCase() : 'claude';

// Hook input arrives as JSON on stdin.
function readInput() {
  try { return JSON.parse(fs.readFileSync(0, 'utf8').replace(/^﻿/, '').trim() || '{}'); } catch { return {}; }
}

function projectDir(input) { return process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd(); }
function safeId(id) { return String(id).replace(/[^\w-]/g, '_'); }
const INDEX_MARK = '<!-- handoff-index -->';

// Per-session mode: when the project root has a handoffs/ folder (several sessions share the folder),
// each session keeps its own handoffs/<session id>.md and handoff.md is an index of them.
function perSessionDir(input) {
  const d = path.join(projectDir(input), 'handoffs');
  try { return fs.statSync(d).isDirectory() ? d : null; } catch { return null; }
}

// This session's handoff file: handoffs/<session id>.md in per-session mode, else handoff.md in the project root.
function handoffPath(input) {
  const per = perSessionDir(input);
  if (per && input.session_id) return path.join(per, safeId(input.session_id) + '.md');
  return path.join(projectDir(input), 'handoff.md');
}

// Per-session mode only: a handoff.md that is still one session's handoff (written before handoffs/ existed)
// is copied to handoffs/<its session>.md, so that session finds its own FAILED items there. Never overwrites: if the name is taken, it adds -2, -3, ...
function migrateRoot(input) {
  const per = perSessionDir(input);
  if (!per) return;
  let text = '';
  try { text = fs.readFileSync(path.join(projectDir(input), 'handoff.md'), 'utf8'); } catch { return; }
  if (!text.trim() || text.includes(INDEX_MARK)) return;
  const base = safeId(sessionOf(text) || 'before-per-session');
  try {
    for (let i = 1; ; i++) {
      const dest = path.join(per, base + (i > 1 ? `-${i}` : '') + '.md');
      if (!fs.existsSync(dest)) { fs.writeFileSync(dest, text, 'utf8'); return; }
      if (fs.readFileSync(dest, 'utf8') === text) return;   // already copied
    }
  } catch {}
}

// Per-session mode only: rewrite handoff.md as an index of handoffs/*.md, newest first.
function writeIndex(input) {
  const per = perSessionDir(input);
  if (!per) return;
  migrateRoot(input);
  const rows = [];
  let names = [];
  try { names = fs.readdirSync(per).filter(n => n.toLowerCase().endsWith('.md')); } catch { return; }
  for (const n of names) {
    const f = path.join(per, n);
    let text = '', mtime = 0;
    try { text = fs.readFileSync(f, 'utf8'); mtime = fs.statSync(f).mtimeMs; } catch { continue; }
    const t = (text.match(/^# (.*)$/m) || [null, n.slice(0, -3)])[1].trim().replace(/[\[\]]/g, '');
    const nf = failedLines(text).length;
    rows.push({ mtime, line: `- [${t}](handoffs/${n}) - updated ${utcMinute(mtime)} UTC - ${nf} FAILED item${nf === 1 ? '' : 's'}` });
  }
  rows.sort((a, b) => b.mtime - a.mtime);
  const doc = `# Handoffs\n${INDEX_MARK}\n_Several sessions share this folder, so each keeps its own handoff in handoffs/<session id>.md. ` +
    `A session reads and writes only its own file. This index is rebuilt by the handoff plugin; newest first._\n\n` +
    (rows.length ? rows.map(r => r.line).join('\n') : '_No handoffs yet._') + '\n';
  try { fs.writeFileSync(path.join(projectDir(input), 'handoff.md'), doc, 'utf8'); }
  catch (e) { process.stderr.write(`handoff: could not write the index: ${e.message}\n`); }
}

// Temp file where PreCompact records when this compaction started (read by after-compact.js).
function stampPath(input) {
  const id = String(input.session_id || 'nosession').replace(/[^\w-]/g, '_');
  return path.join(os.tmpdir(), `handoff-${id}.start`);
}
// Same minute format as the "_Auto-written ... at <time> UTC_" header line.
function utcMinute(ms) { return new Date(ms).toISOString().replace('T', ' ').slice(0, 16); }

// Real FAILED entries only: lines that start with an optional bullet/number, then "FAILED:"
// (bold "**FAILED:**" and "**FAILED**:" are accepted too).
const PREFIX = String.raw`^(?:[-*]\s+|\d+[.)]\s+)?(?:\*\*FAILED:\*\*|\*\*FAILED\*\*:|FAILED:)\s*`;
const FAILED_RE = new RegExp(PREFIX + '(.*)$');
function failedLines(text) {
  const out = [];
  for (const line of (text || '').split(/\r?\n/)) {
    const m = line.trim().match(FAILED_RE);
    if (!m || !m[1]) continue;
    const item = `- FAILED: ${m[1].trim()}`;   // normalised bullet style
    if (out.some(o => sameFailure(o, item))) continue;
    out.push(item);
  }
  return out;
}
// Two FAILED lines describe the same failure if their keys match, or if Claude reworded it:
// at least 75% of the shorter item's words (3+ letters) also appear in the other one.
// If each item names a file the other does not (e.g. "harness.js" vs "edge.js"), they are different failures.
function wordsOf(s) { return new Set(failedKey(s).match(/[a-z0-9]{3,}/g) || []); }
function filesOf(s) { return new Set(failedKey(s).match(/[\w-]+\.[a-z][a-z0-9]{0,4}\b/g) || []); }
function sameFailure(a, b) {
  if (failedKey(a) === failedKey(b)) return true;
  const FA = filesOf(a), FB = filesOf(b);
  if ([...FA].some(f => !FB.has(f)) && [...FB].some(f => !FA.has(f))) return false;
  const A = wordsOf(a), B = wordsOf(b);
  const small = Math.min(A.size, B.size);
  if (small < 4) return false;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / small >= 0.75;
}
// Comparison key: the text after "FAILED:", whitespace collapsed, case-insensitive.
function failedKey(s) {
  return s.trim().replace(new RegExp(PREFIX), '').replace(/\s+/g, ' ').trim().toLowerCase();
}

// Hidden marker recording which session wrote the file.
function sessionOf(text) {
  const m = (text || '').match(/<!--\s*handoff-session:\s*([^\s]+)\s*-->/);
  return m ? m[1] : null;
}
// FAILED items from the existing handoff.md that belong to this session.
// Files with no marker (for example written by /handoff) count as this session.
function previousFailed(file, sessionId) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return []; }
  const owner = sessionOf(text);
  if (owner && sessionId && owner !== sessionId) return [];
  return failedLines(text);
}

module.exports = { AGENT, fs, path, readInput, handoffPath, perSessionDir, migrateRoot, writeIndex, stampPath, utcMinute, failedLines, failedKey, sameFailure, previousFailed };
