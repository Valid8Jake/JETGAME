# Playing in DJI Goggles 3

The goggles show the laptop's screen, and turning your head looks around the cockpit. Steer with the DJI controller, a PS5 controller, or mouse and keys.

## Every time you play

1. Plug the goggles into the Mac with a USB-C **data** cable, no hub. Then switch them on.
2. Open the goggles program and show **My screen**. You should see the Mac's screen in the goggles.
3. In a terminal, in this folder: `npm run goggles`
4. In Chrome, open <http://localhost:4243/?screen=goggles>. The squares turn green when head movement arrives.
5. Look straight ahead and press **Open in goggles**.
6. When you finish, stop the goggles program, then switch the goggles off and on.

| In the game | Does |
|---|---|
| Home, or hold R3 on a PS5 controller | Makes where you look now straight ahead |
| Space, or Triangle | Cockpit or chase view |
| Hold fire | Ride the missile |
| Goggles screen, Options | Steady horizon, and swaps if head look turns or tips the wrong way |

Head look starts by itself in every match on this page, also after a reload. Closing the goggles view turns it off until you press Open in goggles again.

The online game can use the helper too. Leave the helper running, open <https://low-level-jet.vercel.app/?screen=goggles> in Chrome and press Open in goggles once. If Chrome asks to reach devices or apps on your computer, allow it. If the squares stay grey, use the local page. On the local page a friend can still join: give them the 4-letter code, not the link.

## Once: the goggles program

DJI goggles have no video input for a computer. A free program by volunteers, [Shramko Goggles Link](https://github.com/AndriiShramko/shramko-goggles-link), sends the screen over USB. We only link to it. Checked by reading version 1.8.4 on 22 December 2026, not by running it.

**Risks, yours to accept**
- DJI does not make or approve it, and it may affect the warranty or your DJI account.
- It opens a service mode with full access to the goggles until they are switched off, and leaves some files on them until you run its uninstall.
- One user reported goggles that froze, then would not switch on until they were charged. That was an older version, cause unknown.
- Never fly a real drone with it running.

**On a Mac it is a beta.** Volunteers tested it on an M1 Pro, macOS 15, goggles firmware 01.00.1600. Its [Mac guide](https://github.com/AndriiShramko/shramko-goggles-link/blob/HEAD/mac/README.md) has the steps. In short: Homebrew, `bash mac/setup.sh`, allow Screen Recording, open `mac/Goggles.app`. Try its **Test pattern** first. If it does not work, a Windows laptop is the better supported way.

## Trying it without goggles

`npm run goggles` in one terminal, `node bridge/fake-head.mjs` in another.

## How it fits together

The goggles program sends 48-byte packets (six little-endian doubles: x, y, z, yaw, pitch, roll, in degrees) to UDP 127.0.0.1:4242. `head.mjs` passes them to the game at `ws://127.0.0.1:4243`, only to pages opened from this computer or from the online game. `src/goggles/` turns them into `app.goggles.pose`. If they stop, the view eases back to the front.
