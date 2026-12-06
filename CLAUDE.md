# CLAUDE.md — Grille-O-Matic game

3D browser game: the player commands a robot in a fast-food kitchen to cook orders for up to 5 guests. Three.js + TypeScript + Vite. Concept art comes from Seedream and 3D models from Tripo 3D, both through scripts in `pipeline/`.

**Read `PLAN.md` first.** It holds the phases (M0–M6), the task checklists, the data schemas and the acceptance criteria. Work on the earliest unfinished phase, tick tasks off in `PLAN.md` as you finish them, and don't start a phase before the previous one's acceptance criteria pass.

## Rules
- `src/sim/` is pure TypeScript and must never import `three`. It is unit-tested with vitest.
- Game content (stations, items, recipes, menu, difficulty) lives in `data/*.json`, validated against TS types.
- The renderer loads models by ID through `assets/manifest.json` and falls back to labeled boxes.
- Asset generation is script-driven and reproducible: one `pipeline/prompts/<id>.yaml` per asset; `npm run asset -- <id>` builds it.
- API keys come from `.env` only and are never committed or printed.
- Tripo charges credits per task: never loop retries automatically, respect the per-run cap, and log each task in `pipeline/costs.csv`.
- Stop and ask Oli at these gates: the end of M1 (is it fun?), the approval of the M2 style bible, and any batch run that generates more than 10 assets.
- Open decisions in `PLAN.md` §1 use the bold defaults unless Oli has decided otherwise.

## Commands (set these up in M0)
- `npm run dev` — dev server
- `npm test` — sim unit tests
- `npm run build` — production build
- `npm run asset -- <id>` — run the asset pipeline for one asset
