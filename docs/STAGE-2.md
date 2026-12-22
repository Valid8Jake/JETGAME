# Stage two

Stage one is live at https://low-level-jet.vercel.app. This page says what comes next and who is working on what. `docs/STAGE-1.md` still holds for everything it covers. Read `docs/BUILD-SPEC.md` for the numbers in the sections named here; where they differ, this page wins.

## Who is working on what

This is so nobody writes the same thing twice. It is not a list of permissions: the game has two equal owners, each with their own Claude project, and either may change any file (see `CLAUDE.md`).

| Work | Mostly in | Spec | Done when |
|---|---|---|---|
| **Engine**, merging, deploys | as in `PLAN.md`, plus this page | | every release passes the checks below |
| **Flight feel and PlayStation** | the stick path in `src/flight/index.ts`, `padFeel` and friends in `src/input/` | 5, 5b | Jake likes it on a real controller |
| **Hangar and loadout** | `src/menus/hangar/`, `src/menus/screens/{hangar,loadout}.ts` | none, Jake's words below | pick a jet, build a loadout, fly |
| **Crosshair, chase HUD, gun aim help** | `src/ui/sight.ts`, the lines in `src/ui/hud.ts` that call it, the aim help in the gun code | 6 | easy to see and hit with, bots and medal times unchanged |
| **Eight more jets** | `src/jets/`, the traits in `src/flight/specs.ts` | 5 | each is recognisable in outline, its trait works, the Black Hawk hovers and lands |
| **Six more weapons** | `src/combat/` | 6 | a test for each; steering the cruise missile works by mouse, stick and touch |
| **Five more 1v1 rules** | `src/modes/duel.ts`, `src/menus/screens/duel.ts` | 7 | each plays start to rematch, against a bot and online |
| **Bot fights** | `src/ai/`, `src/modes/bots.ts`, its screen | 7 | full match with bots on both sides holds the tick rate |
| **Raid: mode** | `src/raid/`, `src/modes/raid.ts`, its screens | 7, compound raid | six stages, alone and with a friend |
| **Raid: map** | `src/world/compound/`, `src/world/maps/compound.ts` | same | same ids and shape as `RaidSite` |
| **Raid: on foot** | `src/foot/` | same | walking, guns, breaching, picking a friend up |
| **Raid: guards** | `src/ai/foot/` | same | fair to fight, no two machines disagree |
| **Second strike mission** | its own file in `src/modes/`, its own folder | none | our own story, places and set pieces. Do **not** build the spec's "strike part 2", which follows a film |
| **Controls and menus** | `src/input/` (except the stick feel), `src/menus/screens/{settings,keys,controller,dji,results,downed}.ts` | 5b | `readFoot()` finished for mouse, pad and touch |

`src/raid/types.ts` says how the four raid pieces fit together and who sends what online.

## Jake's changes, 22 December

These win over the spec, the design and STAGE-1.

- **No walk-out, no climb in, no engine start.** Gone for good, in every mode, alone and online. From the loadout you go straight into the air (or onto the catapult).
- **Weapons are picked like building a loadout in a modern shooter.** The idea only: our own layout, words, icons and sounds, nothing copied from another game.
- **PlayStation:** the right stick rolls and pulls, and the bank stays where it is left.
- Both the walk-out removal and the crosshair with aim help go live on their own, ahead of the rest.

## What the engine now offers

- `world.near(x, y, z, radius, each)`: whole blocks near a point, for walking and cover.
- `mode.onFoot`, `mode.fly`, `mode.eye`, `game.footInput`, `game.wire`, `hud.hideFlight`: a mode can put the player on foot, move a jet itself, place the camera, and send its own state online.
- `game.ride`: the player's aim while riding a missile full screen. `steer` event: where a steered missile is.
- `look.blockGLSL` on a map: paints its blocks, such as blotchy plaster.
- `Input.stick`: a stick controller rolls with `roll` and uses `aimX` as rudder. Never read `aimX` alone as "left and right".

## Locked until it works

`?all` in the address opens everything unfinished, for testing: `import { ALL } from '@/core/unlock'`. Jets do this already. Weapons and 1v1 rules: `stage1: stage1 || ALL` where the table is built. New modes: show the menu entry only when it is finished or `ALL` is set. Set `stage1` (or show the entry) in the same commit that finishes the thing.

## Getting it live

1. Branch from `next-deploy`, not `main`: it has the newest shared code. Fetch and merge it in again before you merge back.
2. Merge one tested branch at a time into `next-deploy`. Small finished pieces beat one big one.
3. Play that build. Then push it to `main`, which is the live site. Either owner's side can do this. Fetch first: if `main` has moved, merge it in, run the checks again, and never force push.
4. `next-after` holds bigger work for the release after, so the build being played stays still.
5. Test on your own machine only, never in a browser somebody is playing in. Run sound at 48 kHz, and online with two separate browsers.
