# Bots on foot

Guards, the target and the bot partner of the compound raid. The doors are `createGuards` and `createSoldierViews`, typed in `src/raid/types.ts`. Only the host thinks; `adopt()` lets a guest carry on alone.

| File | Does |
|---|---|
| `guard.ts` | One guard: patrol, check a noise, take cover, shoot, search, go back |
| `mate.ts` | The partner: stays close, holds fire until there is noise, picks people up whatever its order |
| `agent.ts` | Shared: follow a path, turn, aim, fire a burst |
| `sight.ts` | What a bot knows. Sight builds up; nothing sees through a wall |
| `cover.ts` | Finds a spot hidden from a threat, with a place to shoot from |
| `nav.ts`, `solids.ts` | Ways round, tried on demand on a 0.7 m grid. Doors are walls until they break |
| `body.ts` | Walking, steps, falling |
| `skill.ts` | Everything to tune, per difficulty |

**Fair on purpose:** a wait before the first round, a wide first burst, a limit on how many fire at one player at once with a short gap between them, and no double damage to players' heads.

**Broken things:** nobody keeps a map. Sight and walking ask the world, and `broken` events make them forget the paths near what fell. Cover is checked again twice a second. A tower guard falls with the tower and fights on from the ground if it lives.

**Never use** `Math.random()` or the clock here: the same start must give the same fight.

Watch them alone: `npm run dev`, then `/src/ai/foot/lab.html` (`?map=yard`, `?skill=ace`). Tests: `tests/guards.test.ts`.
