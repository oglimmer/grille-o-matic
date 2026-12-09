# Game rules (draft for M1)

Numbers live in `data/*.json`. This page explains what they mean. Change the data, not this page, when tuning.

## Carrying

The robot has two places to keep things:

- **Tray** (0 or 1). `take` at the tray dispenser gives a tray with one empty glass on it. Only possible when the robot has no tray.
  - The tray holds a **stack** of any number of ingredients, in any state (raw, washed, cut, cooked, fried, baked, burnt).
  - The tray holds exactly **1 glass**. `fill` at a soda machine fills an empty glass with that machine's flavour. A full glass cannot be refilled.
- **Mini fridge** (`miniFridgeSize` in `data/robot.json`, 10 slots). Holds **raw** ingredients only (the item's `initial` state).

Actions:

- `take` at the fridge or pantry puts a new raw ingredient into the mini fridge. The mini fridge must have a free slot.
- `move` takes one raw ingredient from the mini fridge and puts it on the tray stack. The robot does not drive for this. Click the item in the mini fridge panel. Needs a tray.
- `take` at a sauce machine puts a sauce portion on the tray stack. Needs a tray.
- `put` moves one ingredient from the mini fridge or the tray stack into a station. The station must have a free slot (`capacity`).
- `take` at a cooking/prep station moves the ingredient from the station onto the tray stack. Needs a tray.
- Order on the stack does not matter: any ingredient on the stack can be taken off.
- `serve` at the delivery counter hands the tray (stack + glass) to a waiting guest. The robot then has no tray.
- `put` into the **trash** destroys one ingredient (from the mini fridge or the stack). `clear` empties the whole stack and the glass; the robot keeps the tray.

## Cooking and burning

- While an item sits in a station, its `process` timer for that station type runs. The robot can walk away.
- When the timer ends, the item changes state. The next state can have its own timer at the same station: that is burning.
- Take the item out to stop all timers. Items never change state outside a station.
- **Attended** stations (wash, cutting) need the robot to stay there until the timer ends. Leaving pauses the timer.

Every food, its steps and its cook time are in `recipes.md` (the data is in `data/items.json`).

- Steps: wash 2 s at the sink, cut 3 s and season 2 s at the cutting table (both attended).
- Cooking: fry (pan), deep-fry (fryer), boil (pot), bake (oven) take 6–10 s. A cooked item burns 18 s later if it stays in.
- Seasoning comes after cooking: take the cooked item out and put it on the cutting table.

## Sauces

- The three sauce dispensers give one sauce each. Set 1: Mayo, Ketchup, Senf. Set 2: Weiße Soße, Jägersoße, Käsesoße.
- The **sauce switch** next to them flips all three dispensers to the other set. Each day starts with set 1.
- A sauce in a recipe is a normal tray item: the dish is not complete without it.

## Guests and patience

- Guests arrive every `spawnInterval` seconds (random in range), up to `maxGuests` at once (max 5).
- Each guest orders `dishesPerOrder` dishes from the day's menu, plus a drink with chance `drinkChance`.
- Patience starts at `patience` seconds and counts down. At 0 the guest leaves. The order is lost.

## Scoring

A served tray is matched to the guest's order:

- A dish **matches** when every non-optional requirement is on the tray in the right state, and the requested sauces are there.
- **Pay** = the sum of `price` of matched dishes.
- **Speed tip** = Pay × 0.5 × (patience left ÷ starting patience), rounded.
- **Freshness**: food that was heated (taken out of a pan, pot, oven or fryer) is hot. If it came out of the heat more than 60 s before serving, it is cold and takes 1 off the pay (once per item). What happens after the heat (seasoning, cutting) does not reset the clock. Food that was never heated never goes cold.
- **Mistakes**: each burnt item, wrong item or missing dish costs 1. The score for a tray never goes below 0.
- The guest leaves after being served, even if the tray was wrong.
