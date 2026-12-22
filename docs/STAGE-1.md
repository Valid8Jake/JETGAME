# Stage one

`docs/BUILD-SPEC.md` is the base. This page says what stage one keeps, changes and adds. Where the two differ, this page wins, because it carries what Jake asked for afterwards.

## What is in

| In stage one | Later |
|---|---|
| All 20 time trials, with ghosts and medals | Other 1v1 rules, bot fights |
| One strike mission, solo with a bot wingman or two-player co-op | Compound raid, on foot, strike part 2 |
| One 1v1, online against a friend by 4-letter code or link, or against a bot | |
| Six jets: F-22, F-15, F-16, F/A-18, Typhoon, Su-35 | The other eight show as locked in the hangar |
| Four weapons and the gun: heat seeker, radar missile, laser bomb, bunker buster | The other six show as locked |
| Keys and mouse, PS5 controller, DJI controller, touch, key binding | |
| **DJI goggles** as a full-screen picture with head look, asked for by Jake for stage one. Spec section 5c | |

**Nicer pictures than the mock-up:** real woods of round trees, 720 x 405 picture instead of 480 x 270, sun shadows, shore foam, glitter on the water, puffy clouds.
**Everything breaks:** ground, trees, buildings, bridges, arches, the dam.

## Choices made where the design was open

Marked **(pick)** so Jake can change them.

- **(pick) 1v1 is Classic**: head-on start on Autumn islands, first to 5, 2 s respawn, 3 s protection. It is the first rule in the design and needs no extra teaching.
- **(pick) The strike is the carrier strike**, as our own original mission, below. The design makes it the headline mission.
- **(pick) Six jets**, one of each feel, including two that can cobra.
- **(gap) Medal times** in the design are placeholders. Real ones come from bot runs, see the trials chunk.
- **(gap) Pause online:** the match keeps going and the jet flies itself, as the pause screen says.
- **(gap) Restart, leave, lost connection:** 10 s to come back, then a bot takes the seat so the match can finish.

## The strike: "Kessa Dam"

Our own story, place, people and words. It does **not** follow any film's scenes. In particular, leave out of the older spec and mock-up text: one jet lasing while the other drops, the roll-inverted-and-pull ridge, the lone enemy-airfield escape, a low run under missile sites, one bomb to open a roof and a second down the hole, and any film dialogue, call sign or music.

**Story.** Winter in the Kessa range. A private army has taken the dam above the fishing town of Orrin and is using its power station to run a jammer that has blinded every ship on the coast. A storm closes the strait at dusk and forty boats are still out. The carrier *Northwind* has two jets that can get there first. Break the wall and the lake drowns the turbines, and the jammer dies with them. Orrin was evacuated yesterday, but how you break the wall decides what is left to come home to.

**People.** *Marlow*, deck chief, dry and unhurried. *Finch*, your wingman, talks too much when nervous. *Tern*, harbour master in Orrin, on a hand radio, knows every bend of the river. Short lines, one breath each, text on screen; voices only if Jake approves paying for them.

| # | Stage | What happens | Moves on when |
|---|---|---|---|
| 1 | Launch | Catapult off *Northwind* into low sun and first snow | Airborne |
| 2 | Coast | Low over the sea past the stranded boats, Tern flashes a harbour lamp to mark the river | River mouth |
| 3 | River | Up the frozen gorge, at any height you like. Four gun barges are frozen into the ice, each aimed by a dish on the rim above it. Break the dish and its gun goes quiet, or bomb the barge, or run past. Two rail bridges and an ice arch to thread | Dam in sight |
| 4 | Dam | The gorge opens on a 120 m wall, and **you choose where to break it**. Each end lets part of the lake down and takes the gun beside it along; both ends drown the turbine hall. The middle column holds up all the ice, so breaking the gates on top of it, up on the crest between both guns, does the job with one bomb and lets everything go at once. Nobody bombs the hall: the water does it. Finch waits to see what you do, then takes the other end | Water over the turbines |
| 5 | Break | The turbines drown, the jammer and the guns go dark, and the ice comes. Outrun it down the river, climbing as it rises. **Both ends broken:** the middle of the wall stands, the ice is slower and lower, and the bridges and Orrin's pier survive. **Middle broken:** the whole wall goes, the ice is at full speed and takes the crossings and the pier | Clear of the gorge |
| 6 | Weather | Two interceptors in the snow cloud, radar dead for both sides: heat and guns only | Both down, or lost |
| 7 | Home | Boat lights guide you to the deck. Trap on the carrier; missed wires go round again | Both down |

5 to 6 minutes. A downed pilot is back after 10 s behind the other. It fails only if both are down together, or the storm clock runs out. Positions are fixed in `src/strike/site.ts`.

## Destruction

One rule: **the world changes only through `game.boom()`**.

1. Anything that explodes or crashes calls `game.boom({ kind, x, y, z, radius, dig, power, by })`, on whichever machine owns it.
2. The host gives each boom the next `seq` number and emits `boom`. A guest's call travels as `boomAsk` first. Playing alone, you are the host.
3. Every machine applies booms strictly in `seq` order through `world.apply()`. It uses only the numbers in the boom and the level seed, so craters, felled trees and fallen buildings match everywhere without sending any results.
4. `broken` then tells this machine's effects and sound what fell. It is never sent.
5. A player who rejoins gets `game.booms` whole and applies it.

What a blast does: cuts a ball out of the ground, and what stood above drops in; fells trees in reach; breaks every block with `strength` at or below `power`; then any block with no unbroken path to an `anchor` block falls. So knocking out a bridge's legs drops the span.

Blast sizes for each weapon are in `src/combat/weapons.ts` (`boom`). Besides those: a gun round that hits a tree or block, every sixth one, is radius 2.5, dig 0, power 1; a jet crash is radius 12, dig 0.8, power 2; a wing clipping a tree is a `clip` of radius 5.

Rules for builders: never change the world any other way; never use `Math.random()`, `Date` or frame time in anything a boom touches; never let falling pieces affect the simulation; ask `world.standing(id)` rather than counting blocks. Trial ghosts and bots must cope with broken ground, so trials start every run from a fresh world.
