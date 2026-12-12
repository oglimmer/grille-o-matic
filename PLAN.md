# Grille-O-Matic — Implementation Plan

A 3D browser game. The player commands a kitchen robot in a fast-food restaurant: up to 5 guests order food, and the robot prepares, cooks and assembles each meal on a tray, then delivers it.

- **Engine:** Three.js + TypeScript + Vite
- **Concept art:** Seedream (ByteDance; 5.x models accept up to 10 reference images)
- **3D models:** Tripo 3D API (image/multiview → 3D, auto-rig, animation presets, GLB output)
- **Orchestration:** Claude Code builds the game code and runs the asset pipeline scripts

Work through the phases in order. Tick tasks off (`- [x]`) as they are done. Each phase ends with acceptance criteria, which must pass before the next phase starts.

---

## 0. Guiding principles

1. **The simulation is separate from rendering.** Game logic (`src/sim/`) must not import Three.js. It runs headless and is unit-tested. The renderer only observes the sim state and emits input commands.
2. **Data-driven content.** Stations, items, recipes and the menu live in JSON under `data/`. Adding a dish should mean editing data, not code.
3. **Greybox first.** The full game loop must be playable with primitive boxes (M1) before any generated art is used.
4. **Assets are reproducible.** Every generated asset comes from a script plus a prompt file checked into the repo. One command regenerates a single asset.
5. **Placeholders are always swappable.** The renderer loads models by ID through the asset manifest and falls back to a labeled box when a GLB is missing.

---

## 1. Open decisions (defaults in **bold**: proceed with them unless Oli says otherwise)

| Topic | Options | Default |
|---|---|---|
| Art style | stylized/toy-like · realistic | **Stylized, soft toy-like, low-poly with clean PBR** |
| Platform | desktop · desktop + touch | **Desktop first, touch-friendly UI (no hover-only interactions)** |
| Carry model | robot carries the tray · one item in the gripper + tray on an assembly spot | **Decided by Oli: the robot carries 0–1 tray (stack of ingredients + 1 glass) and has a mini fridge for 10 raw ingredients** |
| Command input | immediate only · queue | **Queue of up to 4 commands, visible and cancelable** |
| Game structure | endless · days/levels | **Days (shifts) of about 4 min with rising difficulty** |
| Relation to the C64 "The Big Deal" | faithful · loose | **Loose reinterpretation; borrow ideas where they fit** |

---

## 2. Repository layout

```
/
├─ CLAUDE.md
├─ PLAN.md
├─ package.json, vite.config.ts, tsconfig.json
├─ data/
│  ├─ stations.json      # station registry
│  ├─ items.json         # ingredients + state machines
│  ├─ recipes.json       # dishes and their requirements
│  ├─ menu.json          # which dishes appear per day
│  └─ difficulty.json    # guest spawn rate, patience, per day
├─ src/
│  ├─ sim/               # pure TS, no three.js
│  │  ├─ world.ts        # tick(dt), state container, event bus
│  │  ├─ stations.ts
│  │  ├─ items.ts
│  │  ├─ robot.ts        # command queue, carry slot
│  │  ├─ guests.ts       # spawn, queueing, patience, ordering
│  │  ├─ orders.ts       # recipe matching, scoring
│  │  └─ pathing.ts      # waypoint graph + A*
│  ├─ render/            # three.js
│  │  ├─ scene.ts        # setup, lights, environment
│  │  ├─ assets.ts       # manifest loader, GLB cache, box fallback
│  │  ├─ cameraRig.ts    # follow cam, station framing, occlusion fade
│  │  ├─ picking.ts      # station hit volumes, raycast (three-mesh-bvh)
│  │  ├─ robotView.ts    # robot hierarchy, IK, action clips
│  │  ├─ stationViews.ts # door/basket/lid tweens, indicators
│  │  ├─ guestView.ts    # skinned guests, AnimationMixer
│  │  └─ fx.ts           # steam, oil bubbles, smoke, pour
│  ├─ ui/                # DOM overlay: radial menu, orders sidebar, HUD
│  ├─ audio/
│  └─ main.ts
├─ assets/
│  ├─ manifest.json      # id → glb path, node names, anchors
│  ├─ models/            # optimized GLBs (committed or LFS)
│  └─ concept/           # approved concept art
├─ pipeline/
│  ├─ prompts/           # one YAML per asset (prompt, refs, tripo params)
│  ├─ seedream.ts        # generate concept/reference images
│  ├─ tripo.ts           # image → 3D, rig, animate; poll + download
│  ├─ blender/           # cleanup scripts (python), run in a windowless Blender
│  ├─ optimize.ts        # gltf-transform: meshopt, KTX2, resize
│  └─ build-asset.ts     # CLI: build one asset end-to-end
└─ tests/                # vitest for src/sim
```

---

## 3. Data model (initial schemas)

### stations.json
```jsonc
{
  "id": "fryer_1",
  "type": "fryer",                 // tray_dispenser | delivery_counter | pantry | fridge | wash | cutting | fryer | pan | oven | pot | sauce | soda | trash
  "variant": null,                 // sauce: ketchup|mustard|mayo ; soda: coke|sprite|drpepper
  "position": [x, y, z],
  "rotationY": 0,
  "standSpot": [x, z],             // where the robot stands
  "interactPoint": [x, y, z],      // where the gripper reaches (IK target)
  "capacity": 1,
  "camera": { "offset": [x, y, z], "lookAt": [x, y, z] },  // optional framing hint
  "actions": ["insert", "remove"]
}
```

Station list (23 total): `tray_dispenser`, `delivery_counter`, `pantry`, `fridge`, `wash_table`, `cutting_table`, `fryer_1`, `fryer_2`, `pan_1`, `pan_2`, `oven_1`, `oven_2`, `pot_1`, `pot_2`, `sauce_ketchup`, `sauce_mustard`, `sauce_mayo`, `soda_coke`, `soda_sprite`, `soda_drpepper`, `trash`. The robot home spot and the guest counter area are scene anchors, not stations.

### items.json
```jsonc
{
  "id": "patty",
  "source": "fridge",              // fridge | pantry
  "states": {
    "raw":    { "on": { "pan": { "to": "cooking", "time": 8 } } },
    "cooking":{ "auto": { "to": "cooked", "after": 8 } },
    "cooked": { "auto": { "to": "burnt", "after": 6 } },
    "burnt":  {}
  },
  "visual": { "raw": "patty_raw", "cooked": "patty_cooked", "burnt": "patty_burnt" } // model IDs or material tints
}
```
Initial items: bun, patty, sausage, hotdog_bun, potato → fries (cut → fry), lettuce (wash → cut), tomato (wash → cut), cheese, pizza_base, soup_mix (pot), cup (soda), tray.

### recipes.json
```jsonc
{
  "id": "burger",
  "name": "Burger",
  "tray": [
    { "item": "bun" },
    { "item": "patty", "state": "cooked" },
    { "item": "lettuce", "state": "cut", "optional": true },
    { "item": "tomato", "state": "cut", "optional": true }
  ],
  "sauces": { "allowed": ["ketchup", "mustard", "mayo"] },
  "price": 6
}
```
Initial menu: burger, fries, hot dog, pizza (oven), soup (pot), soda (coke/sprite/drpepper). An order is 1–3 dishes plus an optional drink, with order-specific sauce requests.

---

## 4. Phases and tasks

### M0 — Project setup and spec
- [x] Scaffold Vite + TS + Three.js; add vitest, eslint, prettier
- [x] Add deps: `three`, `three-mesh-bvh`, `camera-controls`, a tween lib (e.g. `@tweenjs/tween.js`), `@gltf-transform/*`
- [x] Write `data/*.json` with the schemas above, for the initial menu
- [x] Write a short `docs/rules.md`: carry rules, burn timings, scoring formula, guest patience
- **Accept:** `npm run dev` shows an empty scene; `npm test` runs; the data files validate against TS types (zod or ajv)

### M1 — Greybox prototype (the most important milestone)
- [x] `sim/world.ts`: fixed-timestep tick, event bus (`itemStateChanged`, `orderPlaced`, `orderServed`, `guestLeft`…)
- [x] `sim/pathing.ts`: waypoint graph over the kitchen floor, A*, path smoothing (M1: straight lines, the floor is open; A* when an obstacle is added)
- [x] `sim/robot.ts`: command queue (max 4), walk → act → result; tray slot + mini fridge
- [x] `sim/stations.ts` + `items.ts`: state machines, timers that run while the robot is elsewhere, burning
- [x] Tray on the robot (ingredient stack + 1 glass), mini fridge (10 raw); sauce machines add to the stack, soda machines fill the glass; serve at the delivery counter
- [x] Trash removes the carried item (and optionally clears a tray)
- [x] `sim/guests.ts`: spawn (max 5), walk to the counter queue, order, patience, leave
- [x] `sim/orders.ts`: match the tray against the order; score on accuracy, speed and freshness
- [x] Render: each station as a colored, labeled box; the robot as a capsule; guests as cylinders
- [x] `render/picking.ts`: generous invisible hit volumes per station (plain raycast; three-mesh-bvh in M3)
- [x] `ui/`: radial action menu on click (only actions valid now), command queue strip, orders sidebar, timers/progress rings above stations, score
- [x] `render/cameraRig.ts`: smoothed follow cam at a 40–55° pitch, per-station framing, overview toggle (key `Tab`), fade occluders
- [x] Sim unit tests: cooking/burn timing, recipe matching, the command queue
- **Accept:** a full shift is playable with boxes: guests order, the player cooks parallel dishes, burns food when careless, serves trays and gets a score. **Oli plays it and confirms that it is fun.**

### M2 — Concept art (Seedream)
- [x] `pipeline/seedream.ts`: generate images with a prompt and reference images; save to `assets/concept/` with a sidecar JSON (prompt, seed, model)
- Decided by Oli: images come from chatgpt.com, driven by Claude in Chrome (Seedream 5.5 was not activated). The prompts stay in `pipeline/prompts/*.yaml`; the sidecar JSON says `model: chatgpt.com`. `seedream.ts` stays as a fallback.
- [x] Generate a style bible: a kitchen overview, the robot (front/side/back), 3 guest types, a food prop sheet
- [x] **Stop for Oli's approval of the style.** Approved by Oli on 2026-12-06 (no git repo yet, so nothing is committed). Commit the approved images as `assets/concept/style/*`
- [ ] Per asset, generate a clean reference image (isolated, neutral background, 3/4 view; front/side/back for complex items), with the style images as references
  - Done (2026-12-06): all 13 station models, the robot, 4 guests (`assets/concept/<id>.png`). Decided by Oli: food uses the approved props sheet plus simple hand-built shapes, no image per food item. Still open: separate images for moving parts (fryer basket, oven door, pot lid).
- **Accept:** every asset in the manifest has an approved reference image

### M3 — 3D asset pipeline (Tripo)
- [x] `pipeline/tripo.ts`: submit image/multiview → 3D, poll, download the GLB; respect that credits are charged per task (no blind retries; a cap per run)
  - Tripo API v3 (`npm run tripo -- <id>`). Ran end to end on 2026-12-06 (trash_can: 30 credits, 1.4M tris raw, so tasks now ask for `face_limit: 20000`).
- [x] `pipeline/blender/normalize.py` (`npm run normalize -- <id>`): apply scale in meters, origin at the floor center, forward = +Z (the game's station front; was −Z here), rename moving parts (`door`, `basket`, `lid`, `nozzle`, `lever`), add anchor empties (`anchor_interact`, `anchor_slot_0..n`)
  - Runs in a separate windowless Blender, decided by Oli after 2 crashes of the live Blender. Height/slots/yaw come from the prompt file. Moving-part renames: not yet (no parts generated).
- [ ] Appliances with moving parts: generate the body and the moving part separately and join them in Blender (oven + door, fryer + basket, pot + lid)
- [x] `pipeline/optimize.ts`: meshopt, KTX2 textures (max 1k for props, 2k for hero assets), polygon budgets
  - `npm run optimize -- <id>`. Uses WebP, not KTX2 (no toktx); `budget_tris`/`texture_size` in the prompt file. trash_can: 42 MB → 0.35 MB.
- [ ] `pipeline/build-asset.ts <id>`: prompt → image → 3D → normalize → optimize → update the manifest
- [x] Generate the room shell (floor, walls, counters, window to the dining area)
  - Built in code (`src/render/scene.ts`) with 3 ChatGPT tile textures (`pipeline/prompts/tex/*`, `assets/textures/*.webp`), a low front counter and 3 Tripo `table_set` models in the dining area. The pass-through window is part of the delivery counter model.
- [ ] Swap the greybox for the real models through the manifest
  - Stations done (2026-12-06): all 13 models in `assets/manifest.json`, 21 placed stations, ~210k tris, ~4.8 MB. Sauce/soda variants share one model, recolored in the shader (`tintSaturated`). Food (2026-12-06): hand-built shapes in `src/render/food.ts` for all 30 visual ids (review page `dev/food.html`), no Tripo. Still open: robot, guests (M4).
- **Budgets:** appliances 5–15k tris; food props 1–3k; the robot about 20k; guests about 20k. Total scene under 400k tris and under 40 MB of transferred assets
- **Accept:** the whole kitchen is dressed, stays at 60 fps on a mid-range laptop and loads in under 10 s on broadband
  - Measured 2026-12-06 (production build, this Mac, 1728×997 at pixel ratio 2): ~100 fps in follow and overview views; 14 GLBs, 5.2 MB transferred, all models loaded 0.3 s after start (local). At 25 Mbit/s that is about 2 s. Not yet tested on a mid-range laptop. Robot and guests move to M4 (rigging).

### M4 — Robot and appliance animation
- [x] Robot as a rigid hierarchy (base/wheels, torso, 2 arms with 2–3 segments, grippers, head), generated as separate parts and assembled in code or Blender
  - Body and head are Tripo models (`robot_body`, `robot_head`); arms and grippers are primitives in `src/render/robotView.ts`. Review page: `dev/robot.html?st=<station id>`.
- [x] Two-bone IK per arm toward `interactPoint`; procedural idle (bob, head look-at toward the active station)
  - `src/render/ik.ts`, tested in `tests/ik.test.ts`. One generic reach + chop/scrub wiggle for now; per-action clips are the next task.
- [x] Action clips (procedural, parameterized): `reach_grab`, `place`, `chop_loop`, `stir_loop`, `press_dispenser`, `open_door`/`close_door`, `wash_loop`, `toss`
  - `src/render/clips.ts` (pure, tested in `tests/clips.test.ts`), plus `push_tray` for serve and the tray dispenser. Review: `dev/robot.html?st=<id>&a=<action>&slow=6`.
- [x] Locomotion: drive along the path, lean into turns, smooth arrival rotation
  - Render-only: `travel()` in `clips.ts` speeds up and slows down with the sim's arrival time; the path is still a straight line (open floor, see `sim/pathing.ts`).
- [x] Carried item attached to the gripper socket
  - Shortcut: during a take the item also stays drawn on the station until the action ends.
- [x] Station tweens: oven door, fryer basket dip, pot lid rattle, dispenser nozzle
  - Parts are cut out in Blender by a `parts:` box in the prompt file (`normalize.py`); boxes found with `pipeline/blender/ortho.py`. The pot model has no lid, so the whole pot rattles. Code: `stationViews.ts`.
- [x] FX (`render/fx.ts`): steam (pots/pans), oil bubbles (fryers), smoke on burn, soda pour stream, sauce squirt
- [x] Audio: sizzle, fryer, chop, door, dispenser, bell on order, ding on cooked, alarm on burn
  - Synthesized with Web Audio in `src/audio.ts` (no sound files); starts after the first click, M mutes. Not yet heard by Oli.
- **Accept:** every action in the radial menu has a readable animation plus a sound; the robot never pops or teleports

- Free mode (Oli, 2026-12-06): F or the help-bar button toggles; click the floor to drive (`World.goto`, clamped to `FREE_AREA`), OrbitControls camera. Station menus work in both modes.

### M5 — Guests
- [x] 4–6 guest variants: Tripo image → 3D → auto-rig → animation presets (walk, idle, talk/order, impatient, sit/eat); in-place clips with root motion done in code
  - 4 guests (office, kid, elder, worker), `rig:` in the prompt file, `npm run tripo` chains 3D → rig (v1.0, the only version with sit/wait) → 4 clips: idle, walk, sit, wait. 95 credits each. No talk/eat presets exist: ordering = idle + bubble, eating = sit + 😋. Review: `dev/guests.html`.
- [x] `guestView.ts`: AnimationMixer, crossfades, speech bubble with order icons, patience ring
  - Patience is the bar under the guest number (kept from M1), not a ring.
- [x] Dining area: seats, guests sit and eat after being served, then leave
  - `SEATS` / `AISLE_Z` in `sim/guests.ts`; guests walk an aisle so they never cross a table; no free seat → they leave. Review: `dev/dining.html`.
- **Accept:** 5 guests at once, readable orders, no animation glitches

### M6 — Game layer and polish
- [x] Day structure: day intro, shift timer, end-of-day summary (served, lost, burnt, tips)
  - Intro card (`panels.intro`) pauses the sim until Start / Enter / Space; it names the dishes new today.
- [x] Difficulty curve from `difficulty.json` (more guests, bigger orders, less patience, new dishes unlocked)
  - Already in `data/difficulty.json` + `data/menu.json` since M1 (days 1–4; later days reuse day 4). Tuning waits for playtests.
- [x] Main menu, pause, settings (volume; game mode easy/medium/hard after the last day. Camera speed and quality preset were cut on 2026-12-12: too many choices, "high" is always used)
  - Menu when the address has no `?day` (`ui/menu.ts`); pause with Esc / P (Esc first closes an open station menu); settings in menu and pause card (`ui/settings.ts`, saved in localStorage).
- [x] Tutorial day: guided first burger
  - Day 0 (`?day=0`; the default until finished once, flag `kr.tutorialDone` in localStorage): one guest, burger + ketchup. `ui/tutorial.ts` shows one step at a time from the game state and makes the station label glow; a burnt patty gets its own step. `tests/tutorial.test.ts` plays it through.
- [x] Quality presets (shadows, FX density, pixel ratio)
  - low / medium / high: pixel ratio 1 / 1.5 / 2, particles 35 / 70 / 100 %. The game has no shadows yet, so there is nothing to switch.
- [x] Persist the best scores in localStorage (wrapped in try/catch)
  - `kr.best` per day; the summary says "New best!"; the menu shows each day's best and unlocks the next day.
- [x] Training mode: pick a day, then a dish from that day; cook it with no guests and no shift clock
  - Menu → Training (`?training`, `?training=N`), run with `?day=N&train=<recipe>`. Serving at the delivery counter scores the tray against the dish (`State.training`) and ends the run; the result card shows time, pay, missing parts, burnt and thrown-away items, and the best time per dish (`kr.trainBest`, only for dishes without mistakes).
- [ ] Deploy: static build in a container image → K3s (ingress + TLS)
  - Helm chart `helm/grille-o-matic`, `Dockerfile` (nginx-unprivileged), `nginx.conf`, `./oglimmer.sh build|helm` (same pattern as space-taxi).
- **Accept:** a new player gets through the tutorial and day 1 without help; Lighthouse performance score of 80 or more on desktop

---

## 5. Asset list (for the pipeline)

**Stations:** tray_dispenser, delivery_counter, pantry_shelf, fridge, wash_table (sink), cutting_table, fryer (×2, same model), pan_on_burner (×2), oven (×2), pot_on_stove (×2), sauce_dispenser (one model, 3 color variants via material), soda_fountain (one model with 3 labels or 3 nozzles), trash_can
**Room:** floor, walls, counter run, pass-through window, dining tables and chairs, door
**Food (per visible state):** bun, patty_raw/cooked/burnt, sausage_raw/cooked/burnt, hotdog_bun, potato, fries_raw/cooked/burnt, lettuce whole/cut, tomato whole/cut, cheese_slice, pizza_raw/baked/burnt, soup_pot_contents, cup_empty/full ×3, tray, sauce blobs
**Characters:** robot (parts), guests ×4–6

States that differ only in color (cooked vs. burnt) use material tinting instead of separate models where it looks acceptable.

---

## 6. Pipeline configuration

`.env` (never committed):
```
SEEDREAM_API_KEY=...
SEEDREAM_BASE_URL=...     # BytePlus ModelArk or another provider
TRIPO_API_KEY=tsk_...
BLENDER_BIN=              # optional; default /Applications/Blender.app/Contents/MacOS/Blender
# Decided by Oli: cleanup runs in a windowless Blender (the live Blender crashed twice);
# the Blender MCP is only used to look at results.
```
Each asset gets a `pipeline/prompts/<id>.yaml`:
```yaml
id: fryer
refs: [assets/concept/style/kitchen_overview.png, assets/concept/style/props_sheet.png]
prompt: "stylized toy-like commercial deep fryer, stainless steel, single basket, isolated on neutral grey background, 3/4 view, soft studio light, no shadows"
tripo:
  mode: image_to_3d
  texture: true
  pbr: true
parts:                # optional: generated separately, joined in Blender
  - id: fryer_basket
    prompt: "..."
nodes: { basket: fryer_basket }
anchors: { interact: [0, 0.9, 0.3] }
budget_tris: 10000
```

---

## 7. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Inconsistent art style across assets | Lock the style bible first; always pass the style references; reject and regenerate off-style assets |
| Poor Tripo topology on small props | Generous budgets for retries; use simple hand-built primitives for trivial items (slices, blobs) |
| Auto-rig doesn't suit the mechanical robot | Robot = rigid parts + procedural IK (no skinning) |
| Moving parts fused into one mesh | Generate the parts separately; join in Blender |
| API cost runaway | A per-run task cap in `tripo.ts`; log credits per asset in `pipeline/costs.csv` |
| The game isn't fun | M1 greybox gate with Oli before any art spend |
| Web performance | Polygon/texture budgets, KTX2, instancing for duplicate stations, quality presets |

---

## 8. Definition of done (v1)

A playable browser game with a fully dressed 3D kitchen, an animated robot reaching all 23 stations, 6 menu items, up to 5 concurrent guests, a day/score loop, sound, and a deployment on the K3s cluster.
