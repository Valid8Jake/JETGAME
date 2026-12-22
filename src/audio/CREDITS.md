# Sound credits

Every sound and every note in Low Level is made by the code in this folder while the game loads. There are no recordings, samples, libraries or AI-made audio, so there is nothing to license.

Looked at on 22 December 2026 and not used: Ocular Sounds (paid), and SFX Kit by Wyzowl (free, CC0, but made by a synthesiser like ours, so it added nothing).

The music (`music/score.ts`) was written for this game. It is not based on any film, game or song.

## Listening

- `npm run dev`, then open `/src/audio/lab.html`: a button for every sound, the kill, each piece of music, a 44 second pretend dogfight, the big moments one by one, and half a minute on foot.
- `node src/audio/render.mjs /tmp/sound` writes the same to WAV files, to measure or to listen to.

## Layers

Every big moment is a build-up, a hit, low end, debris and a tail, each its own sound (`recipes/big.ts`). `listen.ts` (launches, explosions, kills, the gun, the dam) and `engines.ts` (boost, fly-pasts) time them. Phones keep three takes of each sound instead of up to five, to save memory.

## Adding one

1. Add its id, bus and level to `ids.ts`.
2. Add a recipe with the same id in `recipes/`.
3. `npx vitest run src/audio` checks it for clicks, clipping and bad joins.
