# Sound credits

Every sound and every note in Low Level is made by the code in this folder while the game loads. There are no recordings, samples, libraries or AI-made audio, so there is nothing to license.

The music (`music/score.ts`) was written for this game. It is not based on any film, game or song.

## Listening

- `npm run dev`, then open `/src/audio/lab.html`: a button for every sound, the kill, each piece of music and a 44 second pretend dogfight.
- `node src/audio/render.mjs /tmp/sound` writes the same to WAV files, to measure or to listen to.

## Adding one

1. Add its id, bus and level to `ids.ts`.
2. Add a recipe with the same id in `recipes/`.
3. `npx vitest run src/audio` checks it for clicks, clipping and bad joins.
