# The second strike: "Light for Halla"

Follows Kessa Dam: same people, same storm, next night. Our own story, place and words, and not taken from any film. The "strike part 2" in the older spec (a stolen jet, an airfield, a landing net) is not built.

**Story.** Drowning the turbines at Kessa saved the fleet and put out every light on the coast. Orrin's people are on the island of Halla, cold and in the dark. The supply ship *Patience* has a generator and a winter of fuel aboard, and the last of the private army means to stop her. You broke the power. Now you walk the light home.

**People.** *Marlow*, *Finch* and *Tern* as before. New: *Bree*, skipper of the *Patience*, cheerful in bad weather.

**What makes it different from Kessa Dam.** There, two jets run ahead of something. Here, they look after something slow. The ship steams up the strait by herself and stops when her way is shut, and her hull is the only clock.

| # | Stage | What happens | Moves on when |
|---|---|---|---|
| 1 | Black water | In the air at dusk, out over a storm sea. Waterspouts walk between you and the ship. Go round, or bomb a spout's foot to break it | A jet reaches her |
| 2 | The ice road | Three bergs, washed out by the Kessa flood, plug the channel. Mines are moored round their feet: shoot one and the chain cracks the ice. Bombs work too. Ice squeezes her hull while she waits | Her way is clear |
| 3 | The Sisters | Two sea forts, each with a searchlight. They only ever look at **one** jet, and their guns only hit what is lit. One jet takes the light, the other puts out the lamps | Both lamps out |
| 4 | Shut the door | Six raider boats chase her. A rock arch stands over the channel. Once she is under it, break **both** legs and it falls on them. A count shows how long is left. Boats that get through must be sunk one by one | No boats left |
| 5 | The Kite | The eye of the storm. A gun station hangs under a gasbag on four cables, with two fighters round it. Cut all four moorings and it comes down | It falls |
| 6 | Halla | One last berg in the harbour mouth, then she docks and the town lights up, house by house | She is at the quay |

6 to 8 minutes. Lost only if the *Patience* sinks: losing a jet costs time, and she pays for it. A downed pilot is back after 10 s, behind the ship. **Fly again** picks up at the stage where she was lost; going in through the briefing starts from the sea. Fly past close to her for new bombs and a patched hull.

**Two players need each other** at the Sisters (one lit, one dark), the arch (a leg each) and the Kite (one covers, one cuts). Alone, Finch takes the other half.

## How it is built

- Mode `halla`, map `strait`. Everything is placed in `src/halla/site.ts`. The channel is a curve x = `laneX(z)`, and the ship's place on it is just z.
- The host moves the ship and the boats by writing `Target.pos`, which already travels online. No other state is needed to rejoin.
- `src/halla/place.ts` remembers that stage. On the first tick the host breaks what was broken on the way there with ordinary booms, so a friend sees the same.
- The world changes only through `game.boom()`: mines, lightning and the arch included.
- Nothing is tuned to exact handling: no landing, no tight gates.
