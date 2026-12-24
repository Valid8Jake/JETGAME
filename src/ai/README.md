# Bot pilots

Bots fill in the same `Input` a player does, so they cannot cheat. Import everything from `@/ai`.

## In a match

`game.addJet({ id, team, loadout, bot: true, skill })` gives the jet a pilot. Tell it what to do with

```ts
giveOrder(jet, { do: 'route', points: gates.map((g) => ({ pos: g.pos, dir: g.dir, radius: g.radius, roll: g.roll })), loop: true });
```

With no order it fights enemies it can see, else follows `world.route`, else patrols. The orders: `free`, `route`, `wing` (`leader`, `side`, `quiet`), `attack` (a jet or ground target id; bombs run in level with the laser on), `mark` (hold the laser for someone else's bomb), `patrol`, `cruise`. They are spelled out in `orders.ts`. An order lasts until you give another; if its target or leader is dead the bot thinks for itself. A jet with `onDeck` true is left alone: the mode flies launches and landings. `roll: Math.PI` means fly through inverted, `Math.PI / 2` on its side.

## Medal times

```ts
const run = flyCourse(levelSpec, gates, { jet: 'f16', tries: 12 });
if (run.finished) medals = { purple: run.time * 1.02, gold: run.time * 1.08, silver: run.time * 1.2, bronze: run.time * 1.45 };
```

It flies the course `tries` times with no picture, in a fresh world, with normal controls and ground assist off, and returns the best run: `time` (from the start position, 120 m before gate 1 unless you pass `start`), `splits`, `missed`, `touches`, and a `path` for a ghost. Same call, same answer. A 12 km course takes about 0.2 s a try, so run it in a script or test and save the result, not in the menu.

- Level rules go in `setup(g)` (`g.rules.brake = false`), `each(g, me)` (wind; return false to end the run) and `onGate(n, g, me, middle)` (gate boost). `oneTouch`, `laps`, `ceiling` and `width` are options.
- Not finished? `run.missed` and `run.splits.length` say where it went wrong.

## Skill

`skill.ts`: reaction time, aim wobble, how hard it pulls in a close fight, gun bursts, how often it fires missiles and drops flares. Set for people, who are much weaker than bots: judge a change with a weak pilot in the player's seat, as in "a beginner stands a chance" in `tests/botfight.test.ts`, not bot against bot. Friendly bots (Finch) fly as `ace` whatever the setting. Two easy bots with rockets only can go on for ever; against a person that does not matter.

`createSim(levelSpec)` is the screenless match underneath, for your own tests.

## Weapons

The tables at the top of `fight.ts` say how much a bot likes each weapon: `AIR` by distance, `HARD` for buildings, `SOFT` for vehicles and boats. The SAM killer is kept for radars and SAM sites. After a long-range shot at the ground (`STANDOFF`) the bot circles instead of flying over the target.

## 1v1 rules

The mode gives bots their orders (`tellBots()` in `src/modes/duel.ts`). Only joust is handled in the bot: how far off it dares to shoot, which grows with skill and changes every pass, and getting off the line once its shot is gone.

## Bot fights

`src/modes/bots.ts`: five waves against you and Finch, or you and a mate. Tune it with `WAVES`, `JETS`, `CROWD` and `HULL` at the top. With a simulated beginner in the player's seat, 8 fights each: jets lost per fight went from 4.1, 8.1 and 8.0 (easy, normal, ace) to 0, 0.3 and 4.4 on 2026-12-24, and all are won.
