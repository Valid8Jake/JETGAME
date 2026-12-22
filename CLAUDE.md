# Low Level

Arcade jet game in the browser. Start with `docs/STAGE-2.md` (what we build now and who owns what), `docs/PLAN.md` and `docs/STAGE-1.md` (what is already built) and `src/contracts.ts` (the shared interfaces).

## Rules
- Edit only the files your chunk owns. Need a change elsewhere, above all in `src/contracts.ts`? Ask the engine thread and carry on with a local stand-in.
- Import other modules only through their `index.ts` and the contracts.
- Copy the design: `design/screens/*.dc.html` for exact sizes, colours and words, `design/art/*.png` for the picture. Screens are 1440 x 810 and use `src/ui/kit.ts`.
- The world changes only through `game.boom()`. See STAGE-1, "Destruction".
- Simulation runs at a fixed 60 Hz and must give the same answer twice. No `Math.random()` or clock in maps, flight, combat or AI: use `src/core/noise.ts`.
- Everything solid uses `makeToon()`, no transparency. Fade by stippling.
- Our own names, story, sounds and music. Nothing from any film or other game. No paid or AI-made assets unless Jake says yes.
- No new packages without asking the engine thread.

## Commands
- `npm install`, `npm run dev`, `npm run typecheck`, `npm test`, `npm run build`
- `npm run shot -- "<query>" out.png [seconds] [keys] [script]` takes a picture and prints page errors.

## Before you push
Merge in the latest `next-deploy`, then typecheck, your own tests, build, and one picture of your part that you have actually looked at. Work on a branch named `chunk-<number>-<name>`.
