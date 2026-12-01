# Handoff plugin for Claude Code – keep context after /compact

![tests](https://github.com/Navi-20/handoff-claude-plugin/actions/workflows/test.yml/badge.svg) ![license](https://img.shields.io/badge/license-MIT-blue) ![node](https://img.shields.io/badge/node-%3E%3D18-green)

**Claude Code session handoff and compaction memory:** a Claude Code plugin (hooks + `/handoff` skill) that preserves context across auto-compaction and `/compact`, so Claude remembers the goal, progress and failed attempts instead of forgetting them.

When a long Claude Code conversation is compacted, details get lost and Claude may repeat fixes it already tried. This plugin prevents that. On every compaction it saves a `handoff.md` in your project folder with six sections: goal, current progress, files involved, what changed, what failed and why (each marked `FAILED:`), and next steps. Failed attempts from earlier compactions in the same session are kept. Afterwards, Claude reads the file first, skips anything marked `FAILED:`, and continues from the next steps. Type `/handoff` to write it manually at any time. It adds no extra model calls and needs no npm packages.

## What it does

On every compaction (automatic or manual `/compact`):

1. **Before compacting** – Claude writes its summary as a six-section handoff: Goal, Where things stand, Files involved, What changed, What failed and why (each dead end prefixed `FAILED:` with its reason), What to do next.
2. **After compacting** – the summary is saved to `handoff.md` in the project root, replacing the previous version. If Claude's summary skips any of the six sections, it is still saved, with a note at the top naming the missing sections. Earlier `FAILED:` items from the same session that are missing from the new summary are kept under "Earlier FAILED items (carried over)". A `handoff.md` left over from a different session is replaced, and its `FAILED:` items are not carried into the new task.
3. **When the conversation resumes** – Claude is told to read `handoff.md` first, never retry anything marked `FAILED:`, and continue from "What to do next". If the file was not updated by this compaction (for example the summary was empty), Claude is told not to rely on it instead.

After an automatic compaction Claude continues by itself; after a manual `/compact` it reads the file on your next message (e.g. "continue").

Type `/handoff` at any time to write or update the file manually.

It adds no extra model calls and only writes `handoff.md`. Claude is told to keep passwords, API keys and other secrets out of the summary. If the project is a git repository, you will probably want to add `handoff.md` to `.gitignore`.

## Requirements

- Claude Code
- Node.js 18 or later (the hook scripts run with `node`; no npm packages are needed)
- Works on Windows, macOS and Linux: the test suite passes on all three with Node 20 and 22, and on Windows and Linux with Node 18 (see Testing).

## Install

**From GitHub** (easiest) – in a terminal:
```
claude plugin marketplace add Navi-20/handoff-claude-plugin
claude plugin install handoff@handoff-local
```
then start a **new** session.

**From the zip:**

1. Unzip and put the `handoff-claude-plugin` folder somewhere permanent, e.g. `C:\Users\<you>\handoff-claude-plugin`.
2. In Claude Code:
   ```
   /plugin marketplace add C:\Users\<you>\handoff-claude-plugin
   /plugin install handoff@handoff-local
   ```
   Or from a terminal:
   ```
   claude plugin marketplace add "C:\Users\<you>\handoff-claude-plugin"
   claude plugin install handoff@handoff-local
   ```
3. Start a **new** session. Sessions that were already open don't load the hooks.

Note: only adding the marketplace to `settings.json` by hand is not enough. The plugin must be installed with one of the commands above. Check with `claude plugin list`: `handoff@handoff-local` should show as enabled.

**Check it works:** in a new session, run `/compact`, then send any message. `handoff.md` should appear in the project folder and Claude should read it first.

## Update

Replace the files in your `handoff-claude-plugin` folder with the new version, then reinstall:
```
claude plugin uninstall handoff@handoff-local
claude plugin marketplace update handoff-local
claude plugin install handoff@handoff-local
```
and start a new session. (Claude Code runs a cached copy of the plugin, so editing the folder alone changes nothing.)

## Uninstall

```
claude plugin uninstall handoff@handoff-local
claude plugin marketplace remove handoff-local
```
Existing `handoff.md` files are left in place; delete them if you don't need them.

## Testing

```
node tests/run-all.js
```
(or `npm test`). It runs 75 tests in temporary folders and never touches your own `handoff.md`. To test the installed copy instead of this folder, set `HK_SCRIPTS` to its `scripts` folder first. The same tests run on Windows, macOS and Linux with Node 18, 20 and 22 (Node 18 on Windows and Linux only) through `.github/workflows/test.yml` on every push.

## Not included, on purpose

- **History of old handoffs** – each compaction replaces `handoff.md`, so the project folder only ever gets one file. Earlier `FAILED:` items are kept inside it instead.
- **Git status capture** – Claude's summary already lists the files it changed; the plugin does not run git.
- **Restoring after `/clear`** – `/clear` means "start fresh", so the plugin only runs on compaction.

## Files

| File | Role |
|---|---|
| `.claude-plugin/plugin.json` | Plugin name and description |
| `.claude-plugin/marketplace.json` | Lets Claude Code install it from this folder |
| `hooks/hooks.json` | Which script runs at each moment |
| `scripts/pre-compact.js` | Tells Claude to write the summary in the six-section format |
| `scripts/post-compact.js` | Saves the summary to `handoff.md`, keeps old `FAILED:` items |
| `scripts/after-compact.js` | Tells Claude to read `handoff.md` and continue |
| `scripts/common.js` | Shared helpers used by the three scripts |
| `skills/handoff/SKILL.md` | The manual `/handoff` command |
| `tests/*.test.js`, `tests/run-all.js` | The test suite (75 tests, no dependencies) |
| `tests/fixtures/reworded-duplicates.md` | A real handoff with reworded duplicate `FAILED:` items, used by the tests |
| `.github/workflows/test.yml` | Runs the tests on Windows, macOS and Linux on GitHub |
| `package.json` | Lets `npm test` run the tests; no dependencies |
| `.gitattributes` | Keeps line endings the same on every system |
| `LICENSE` | MIT license |

## License

MIT - see `LICENSE`.
