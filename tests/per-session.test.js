// Per-session mode: a handoffs/ folder in the project root gives each session its own file and turns
// handoff.md into an index, so sessions sharing one folder no longer overwrite each other.
// Run: node tests/per-session.test.js   (HK_SCRIPTS=<dir> tests another copy of scripts/)
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const P = (process.env.HK_SCRIPTS || path.join(__dirname, '..', 'scripts')) + path.sep;
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'hk-persession-'));
const H = path.join(D, 'handoffs');
const ROOT = path.join(D, 'handoff.md');
const run = (s, input) => execFileSync('node', [P + s], { input: JSON.stringify({ cwd: D, ...input }), env: { ...process.env, CLAUDE_PROJECT_DIR: '' }, stdio: ['pipe', 'pipe', 'ignore'] }).toString();
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
let pass = 0, fail = 0;
const ok = (name, c) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + name); };
const sum = (title, failed) => `# ${title}\n## 1. Goal\ng\n## 2. Where things stand\nw\n## 3. Files involved\nf\n## 4. What changed\nc\n## 5. What failed and why\n${failed}\n## 6. What to do next\nn`;

// a) no handoffs/ folder: unchanged single-file behaviour
run('post-compact.js', { session_id: 'S0', compact_summary: sum('Solo', '- FAILED: solo item - r') });
ok('a: without handoffs/ the summary goes to handoff.md', read(ROOT).includes('# Solo') && !fs.existsSync(H));

// b) handoffs/ appears: the old single-session handoff.md is kept as handoffs/S0.md
fs.mkdirSync(H);
run('post-compact.js', { session_id: 'S1', compact_summary: sum('Task one', '- FAILED: one item - r') });
ok('b: own file written', read(path.join(H, 'S1.md')).includes('# Task one'));
ok('b: earlier handoff.md moved to its session', read(path.join(H, 'S0.md')).includes('solo item'));
ok('b: handoff.md is now an index', read(ROOT).includes('<!-- handoff-index -->') && read(ROOT).includes('(handoffs/S1.md)') && read(ROOT).includes('(handoffs/S0.md)'));

// c) a second session does not touch the first one's file
run('post-compact.js', { session_id: 'S2', compact_summary: sum('Task two', 'None so far.') });
ok('c: second session has its own file', read(path.join(H, 'S2.md')).includes('# Task two'));
ok('c: first session file untouched', read(path.join(H, 'S1.md')).includes('one item'));
ok('c: index lists both, newest first', read(ROOT).indexOf('S2.md') < read(ROOT).indexOf('S1.md'));

// d) the first session compacts again: its FAILED items carry over from its own file only
const pre = run('pre-compact.js', { session_id: 'S1' });
ok('d: pre-compact recalls own FAILED items', pre.includes('one item') && !pre.includes('solo item'));
run('post-compact.js', { session_id: 'S1', compact_summary: sum('Task one', 'None so far.') });
ok('d: own FAILED items carried over', read(path.join(H, 'S1.md')).includes('Earlier FAILED items (carried over)') && read(path.join(H, 'S1.md')).includes('one item'));
ok('d: other session not carried in', !read(path.join(H, 'S1.md')).includes('solo item'));

// e) after-compact points each session at its own file and says the rest are not its own
const out = run('after-compact.js', { session_id: 'S2' });
ok('e: after-compact names the own file', out.includes(path.join('handoffs', 'S2.md')));
ok('e: after-compact warns about other sessions', out.includes('belong to other sessions'));

// f) odd session ids are made safe; the index never migrates itself
run('post-compact.js', { session_id: '../x y', compact_summary: sum('Odd', 'None so far.') });
ok('f: sanitised file name', fs.existsSync(path.join(H, '___x_y.md')) && !fs.existsSync(path.join(D, 'x y.md')));
ok('f: index not copied into handoffs/', !fs.readdirSync(H).some(n => read(path.join(H, n)).includes('<!-- handoff-index -->')));

// g) a handoff.md whose name in handoffs/ is already taken is kept under a new name, not lost to the index
for (const t of ['first unmarked', 'second unmarked']) {
  fs.writeFileSync(ROOT, sum(t, 'None so far.'));
  run('pre-compact.js', { session_id: 'S1' });
  run('post-compact.js', { session_id: 'S1', compact_summary: sum('Task one', 'None so far.') });
}
const kept = fs.readdirSync(H).filter(n => n.startsWith('before-per-session'));
ok('g: both earlier handoffs kept, once each', kept.length === 2 && ['first unmarked', 'second unmarked'].every(t => kept.filter(n => read(path.join(H, n)).includes(t)).length === 1));

console.log(`\nper-session: ${pass} passed, ${fail} failed`);
fs.rmSync(D, { recursive: true, force: true });
for (const s of ['S0', 'S1', 'S2', '___x_y']) { try { fs.unlinkSync(path.join(os.tmpdir(), `handoff-${s}.start`)); } catch {} }
process.exit(fail ? 1 : 0);
