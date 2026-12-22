# Sound credits

Every note and almost every sound in Low Level is made by the code in this folder while the game loads. Nothing is AI-made.

Seven short files in `real/` are the exception. They come from **earshot** by Leon Lin (MIT, https://github.com/Leonxlnx/earshot), taken from the npm package `@storytype/sounds-earshot` 1.5.0, then trimmed and re-encoded. Earshot renders them from public domain (CC0 1.0) recordings. The CC0 terms allow any use, and the MIT licence below allows use in a public game with files players can download, as long as this notice stays.

| File | Recorded by |
|---|---|
| `blast.mp3` | "Small Explosion" by lorenzgillner, "Forest Thunder" by Electroviolence, "Thunder" by Fission9 (freesound.org), "bdrum_f_1" from VSCO 2 CE |
| `near.mp3` | "Small Explosion" by lorenzgillner (freesound.org) |
| `far.mp3` | "Distant Explosion" by BBQGiraffe, "Huge Explosion - Thunder - Exploding" by dmstudio, "OverheadExplosion" by noirenex (freesound.org), "Explosion far Away #1" by BigSoundBank |
| `thunder.mp3` | "Forest Thunder" by Electroviolence, "Thunder" by Fission9 (freesound.org) |
| `crack.mp3` | "Thunder Clap in May" by captainbenwick, "Thunder Clap" by DaniloSFX (freesound.org) |
| `rocket.mp3` | "NASA Artemis II Moon Rocket Launch" and "Rocket Launch" by qubodup (freesound.org) |
| `rifle.mp3` | "Shot of Winchester Magnum XTR" by BigSoundBank |

### MIT License

Copyright (c) 2026 Leon Lin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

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
