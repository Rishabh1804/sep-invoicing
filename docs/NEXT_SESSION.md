# Next session — SEP Invoicing (Session B of four)

**Set by the owner, 24 Sep 2026.** This repo is worked in its **own session**. A separate
**compile session** (Session D) attaches all three SEP repos and reconciles their data. The model
is described once, canonically, in `soma-internal/docs/CROSS_REPO_SESSIONS.md`. This file
carries **this repo's side** of it: the work queued here, and what this app produces and consumes.

---

**Older session closes are in `docs/sessions/` by month** (`2026-09.md`, `2026-10.md`, `2026-11.md`, `2026-12.md`), moved word for word on 11 Nov 2026.
At a close, the new entry replaces the one below, which moves to the top of its month's file. Subjects are looked up through `docs/atlas/INDEX.md`.

## Session close, 10 Dec 2026: the app's speed (#228, P297) (read this first)

- **What was built** (#228, ready; merged only on the owner's word): the app had grown slow to start, to draw Home and to
  move between screens. Measured with a full book on a desktop: start 6.3 s → 2.25 s; Home 1.5 s → 0.48 s; Reports
  1.5 s → 0.53 s; Clients 0.68 s → 0.34 s; Stock 0.70 s → 0.39 s.
  - **The To-do list is worked out once per piece of work** (`split/todo.js`, `todoAppAll`). Home's tiles, the red
    counts and the stock badge each asked for it; they now share one run. The memo lives for one microtask only, because
    the rules read the clock, the device, the print station and the feeds, and tests stub rules after boot. A longer memo
    (until the next save) was tried and broke 25 tests; do not lengthen it without moving those reads into the stamp.
  - **The pickled-load-without-challan rule reads an index** (`split/production.js`, `prodChallanLines`): challan lines
    by client, built once a piece of work, instead of a scan of every challan per load. It agrees with the old rule on
    every check of a real book; 440 ms → 26 ms.
  - P297 (`tests/e2e/p297-todo-once.spec.ts`) fails on the build before (two runs in one Home draw) and passes after; it
    also proves a save is read at once. Topics: `docs/atlas/insight/home-and-todo.md`, `docs/atlas/floor/production.md`.
- **After the merge**: the owner checks the phone (start, Home, a tab change). What a To-do run still costs on the phone
  is the codex's T-KB.
- **The sandbox**: run Playwright with `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome` after
  `pnpm install --frozen-lockfile`. p246 "Send to office asks first" fails here on `main` as well; CI passes it.
- **Not built**: whatever the owner asks next.

### Opening prompt for the next session
> Read `CLAUDE.md`, then this file, then the codex's latest handoff (`soma-internal/handoffs/`). Look up a subject by the
> atlas's route. Arm the unattended close after orientation. Build nothing unasked; one PR a step, a draft, merged on the
> owner's word.
