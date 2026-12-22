# Low Level

Arcade jet game in the browser. Start with `docs/STAGE-2.md` (what we build now, who is working on what, and how a change goes live), `docs/PLAN.md` and `docs/STAGE-1.md` (what is already built) and `src/contracts.ts` (the shared interfaces).

## Two owners
Jake and Jake's friend own this game equally and each builds on it from their own Claude project. Nothing here is only one person's call, and either side may edit any file, merge, and push to any branch, `main` included.
- `git fetch` and merge before every push. Never force push a shared branch (`main`, `next-deploy`, `next-after`), and never drop the other side's work to settle a conflict.
- Every push to `main` goes live for both. Do it when the checks below pass, and not while someone is in the middle of a match.
- `src/contracts.ts` is shared by everything: keep changes small and additive, and say so in the commit message.

## Rules
- The tables in `docs/` say who is already working on what, so two people don't write the same thing. They are not permissions. Working on something that is listed? Look at its latest branch first.
- Import other modules only through their `index.ts` and the contracts.
- Copy the design: `design/screens/*.dc.html` for exact sizes, colours and words, `design/art/*.png` for the picture. Screens are 1440 x 810 and use `src/ui/kit.ts`.
- The world changes only through `game.boom()`. See STAGE-1, "Destruction".
- Simulation runs at a fixed 60 Hz and must give the same answer twice. No `Math.random()` or clock in maps, flight, combat or AI: use `src/core/noise.ts`.
- Everything solid uses `makeToon()`, no transparency. Fade by stippling.
- Our own names, story, sounds and music. Nothing from any film or other game. No paid or AI-made assets unless an owner says yes.
- Add a package only when there is no small way without it, and say why in the commit message.

## Commands
- `npm install`, `npm run dev`, `npm run typecheck`, `npm test`, `npm run build`
- `npm run shot -- "<query>" out.png [seconds] [keys] [script]` takes a picture and prints page errors.

## Before you push
Merge in the latest `next-deploy`, then typecheck, your own tests, build, and one picture of your part that you have actually looked at. Work on a branch with a name that says what it is for.
