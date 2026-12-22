# Work plan

Read `docs/STAGE-1.md`, then your row here, then `src/contracts.ts`. Read `docs/BUILD-SPEC.md` only for the sections your row names. `CLAUDE.md` has the working rules.

Every row can start **now**, at the same time. Each has its own files, so nobody waits. The table shows how stage one was split, not who may edit what (see `CLAUDE.md`). Where a row needs something another row is still building, a working stand-in is already in the repo.

## Stage one: 16 chunks

| # | Chunk | Mostly in | Design screens | Uses | Done when |
|---|---|---|---|---|---|
| 0 | **Engine and world** (thread "Build the shared game engine") | `src/contracts.ts`, `src/engine/`, `src/core/`, `src/render/`, `src/world/*.ts`, `src/flight/`, `src/world/kits/trees.ts`, `src/ui/kit.ts`, `src/ui/hud.ts`, `tools/`, configs | Dogfight | all | 60 fps on a laptop, look matches the art |
| 1 | **Autumn islands** | `src/world/maps/islands.ts`, `src/world/kits/rock.ts`, `src/world/kits/harbour.ts` | Dogfight, Duel art | `MapDef`, `StructureDef` | Matches `design/art/dogfight.png`; arch, boats, village, jetties, lighthouse all break; same seed gives the same world |
| 2 | **Red canyon** | `src/world/maps/canyon.ts`, `src/world/kits/canyon.ts` | Canyon | `LevelSpec.route` | Matches `design/art/canyon.png`; route always clear by `routeWidth`; two bridges, three tunnels made of blocks, the split |
| 3 | **Kessa range, dam and carrier** | `src/world/maps/snow.ts`, `src/world/kits/carrier.ts`, `src/world/kits/dam.ts`, `src/strike/site.ts` | Strike, Climb, Main art | `site.ts` | River flyable, rims, bridges, dam breaks bottom to top, carrier deck to spec, boats |
| 4 | **Jets and hung weapons** | `src/jets/` | Hangar, Loadout | `JetModel`, `Shape` | f15, f16, f18, typhoon, su35 each a `models/<id>.ts` you would recognise in outline; stores, gear, break-up pieces; matches `hangar-jets.png` |
| 5 | **Weapons and damage** | `src/combat/` | Dogfight, Strike | `Combat`, `game.boom`, `world.sweep`, events | Gun, 4 weapons, locks, flares, SAMs and rim guns, targets tied to structures; a Vitest test per weapon |
| 6 | **Bots** | `src/ai/` | none | `Pilot`, `world.sweep` | Three skills, follows a route, dogfights, wingman; 5 canyon runs without a crash; ace beats easy. Sees only what a player sees |
| 7 | **Cameras, missile cam, the kill** | `src/camera/`, `src/fx/` | MissileCam, Kill, Cobra | `CameraRig`, `Fx`, events | Spec 6c table to within 2 frames, never slows an online match; tree, ground, water and building breaks each look right |
| 8 | **Cockpit** | `src/cockpit/` | Cockpit, Seat | `Cockpit`, `JetState` | Matches `cockpit.png`; live screens read the jet |
| 9 | **Sound** | `src/audio/` | none | `Sound`, events incl. `broken` | Spec 6e, made in code, all original; engine, wind, weapons, warnings, collapse sounds, menus, music |
| 10 | **Online** | `src/net/`, `src/menus/screens/net.ts` | Net (lobby part), Duel | `Session`, `Transport`, `boom`, `boomAsk` | Two browser windows within 2 m at 100 ms delay; same craters on both; reconnect; `?join=CODE` |
| 11 | **Time trials** | `src/trials/`, `src/menus/screens/trials.ts` | Trials, Canyon, Results | `ModeDef` id `trial`, `rules`, `HudModel.parts` | 20 courses from `levels.json`, gates, laps, all rules, ghost, instant restart; medal times from bot runs once 6 lands |
| 12 | **1v1** | `src/modes/duel.ts`, `src/menus/screens/duel.ts` | Duel, Dogfight, Results | `ModeDef` id `duel`, `Session` | Classic start to rematch, against a bot and online |
| 13 | **Strike mission** | `src/modes/strike.ts`, `src/strike/` except `site.ts`, `src/menus/screens/briefing.ts` | Briefing, Strike, Climb, Main | `site.ts`, `standing()`, `HudModel` | Launch to landing solo, then co-op. Our own story only, see STAGE-1 |
| 14 | **Hangar, loadout, walk-out** | `src/menus/screens/{hangar,loadout,walkout,board,seat}.ts`, `src/menus/hangar/` | Hangar, Loadout, Walkout, Board, Seat | `Profile.loadout`, `buildJet` | Matches the five screens; locked jets say so |
| 15 | **Controls, settings, shared screens** | `src/input/`, `src/menus/screens/{settings,keys,controller,dji,results,downed}.ts`, `src/ui/screens/`, `src/engine/profile.ts` | Settings, Keys, Controller, DJI, Phone, Pause, Results, Main | `InputHub`, `Settings`, `ResultsParams` | Every setting does something; rebinding works at once; PS5, DJI and touch give the same `Input`; menus work by keys alone |
| 18 | **DJI goggles** | `src/goggles/`, `bridge/`, `src/menus/screens/goggles.ts` | Goggles | `Goggles`, `HeadPose`, `App.goggles`, spec section 5c | Picture is exactly 960 x 540, doubled to 1920 x 1080; the fake head turns the view; stopping the bridge mid-flight does no harm; nothing shows when no goggles are used |

**Net.dc.html** is mostly a landing net from strike part 2; only a plain lobby is needed now, styled like Duel.

### Who really depends on whom

- 11, 12, 13 build their mode against the stand-in weapons, bots and maps, then get better as 1 to 6 land. Nothing to wait for except **11's medal times** (needs 2 and 6) and **13's final tuning** (needs 3 and 5).
- 10 can test destruction sync today: `game.boom()` works.
- If one thread has to go first, it is **5**, then **6**, then **10**: the three modes lean on them most.

### After those land

- **16 Put together:** play every path, fix the seams.
- **17 Three fresh checkers:** player, phone, breaker (spec section 10, step D).

## After stage one

Can run in parallel once 0 to 15 are in: the other eight jets; the other six weapons; five more 1v1 rules (`rule` hook in `duel.ts`); bot fights; compound map; on foot (`src/foot/`); guards (`src/ai/foot/`); raid mode (Raid1 to 6); strike part 2, rewritten as our own story (Downed, Steal, Bluff, Net screens for layout only); cruise missile steering.

## Handy

| Want to | Do |
|---|---|
| Fly right now | `npm run dev`, open `/?fly=islands` (or `canyon`, `snow`) |
| Open one screen | `/?screen=trials` |
| Take a picture | `npm run shot -- "fly=islands" /tmp/a.png 2 "KeyW+ShiftLeft" "app.game.me.pos.y = 90"` |
| Add a screen, mode, map, jet | Drop a file in the folder. It is found by itself, there is no list to edit |
| Blow something up | In the browser console: `app.game.boom({kind:'blast',x:0,y:0,z:0,radius:16,dig:1,power:3,by:'p1'})` |
