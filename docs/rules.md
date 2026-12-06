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

| Item            | Station        | Done after | Burns after a further |
| --------------- | -------------- | ---------- | --------------------- |
| patty           | pan            | 8 s        | 6 s                   |
| sausage         | pan            | 6 s        | 6 s                   |
| potato (cut)    | fryer          | 7 s        | 5 s                   |
| pizza           | oven           | 12 s       | 8 s                   |
| soup            | pot            | 10 s       | 10 s                  |
| lettuce, tomato | wash → cutting | 2 s + 3 s  | never                 |
| potato (whole)  | cutting        | 3 s        | never                 |

## Guests and patience

- Guests arrive every `spawnInterval` seconds (random in range), up to `maxGuests` at once (max 5).
- Each guest orders `dishesPerOrder` dishes from the day's menu, plus a drink with chance `drinkChance`.
- Each dish's sauces are picked from the recipe `extras` (between `min` and `max`).
- Patience starts at `patience` seconds and counts down. At 0 the guest leaves. The order is lost.

## Scoring

A served tray is matched to the guest's order:

- A dish **matches** when every non-optional requirement is on the tray in the right state, and the requested sauces are there.
- **Pay** = the sum of `price` of matched dishes.
- **Speed tip** = Pay × 0.5 × (patience left ÷ starting patience), rounded.
- **Freshness**: a cooked item that left its station more than 30 s before serving takes 1 off the pay (once per item).
- **Mistakes**: each burnt item, wrong item or missing dish costs 1. The score for a tray never goes below 0.
- The guest leaves after being served, even if the tray was wrong.
