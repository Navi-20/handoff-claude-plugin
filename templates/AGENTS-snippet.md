## Session handoff

If the project root has a `handoffs/` folder, several sessions share it: your handoff is `handoffs/<session id>.md` (`CLAUDE_CODE_SESSION_ID`), `handoff.md` is only an index, and the other files belong to other sessions. Otherwise, if `handoff.md` exists in the project root and is about the current task, read it before starting work: never retry anything it marks `FAILED:`, and continue from its "What to do next" section.

When the session gets long, before compacting or ending it, or when asked for a handoff, write or update your handoff file with the `handoff` skill: six sections (Goal, Where things stand, Files involved, What changed, What failed and why, What to do next), every dead end as `- FAILED: <what was tried> - <why it failed>`, and no secrets.
