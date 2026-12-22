# Low Level (working title): agent swarm build spec

Arcade jet game in the browser. First and third person, computer and phone, solo or two players online.
**This is the hand-over file.** The session that wrote it did the design and this spec only. The build runs in its own session.
Mock-up: https://claude.ai/artifact/1NQejv6rQ7vyRLAdSmhYRr
Working look code to start from: `look-prototype/look.js`

## 1. What we are building

Two builds, so there is something to play inside the first hour.

| Build 1: the jet game | Build 2: on foot |
|---|---|
| 14 aircraft, 5 skins plus free choice of 3 colours | Fly a Black Hawk into a walled compound and land |
| 10 weapons on 4 stations per jet. Mouse and keyboard, PS5 controller, DJI controller, or touch. DJI goggles as an extra screen | Get out and play on foot, first person, no loading screen |
| 3D hangar: the jet drops in. You pick weapons while you walk out to it, climb in, start up | Clear the yard, breach the door, find the target, get back out |
| Detailed 3D cockpit with working screens | 1 or 2 players, bots as guards |
| Cobra in 4 jets, missile cam, a proper kill moment, full sound | |
| 6 kinds of 1v1, dogfight vs bots, 20 time trial levels | |
| Carrier strike, part 1: launch, canyon, two bombs, climb out, home | Carrier strike, part 2: shot down, steal the old jet, dogfight, into the net |
| Full menus, settings and key binding | |
| 3 maps: autumn islands, red canyon, snow range with carrier | 1 map: desert compound |

**Out for now:** weather (except gusts in one trial), teams, ranked play, more than 2 online, accounts, damage per part, fuel, realistic systems, decals.

**The feel, in order of importance:** instantly flyable, very fast, low to the ground, generous. If realism and fun disagree, fun wins.

## 2. The look (already proven in the prototype)

- Render the 3D scene to a **720 x 405** buffer on a computer, scaled up with nearest-neighbour. Phone landscape: height 195 to 240, width by aspect.
- One sun shadow map (2048 on a computer, 1024 or off on a phone) and up to 8 coloured lamps, both stepped like the toon light.
- Panel lines on aircraft, a thin bright rim on top edges, dark edge lines on nearby buildings and props.
- Post pass: 1 px dark outline on aircraft, 4x4 Bayer dither, 15 levels per channel, slight saturation lift.
- Toon light in 3 to 4 steps. Shadows shift to purple or blue, never black.
- Thin white wingtip trails. Smoke is round puffs with dithered edges. Explosions are flat yellow, orange and cream shapes with one expanding ring.
- UI: Jersey 10 for titles and buttons, VT323 for readouts. Ink `#1c1730`, cream `#fff3d0`, amber `#ffb23e`, mint `#8df5bd`, red `#ff7a4d`.
- The low buffer is also why it should run on a phone: about 85k pixels a frame instead of 2 to 3 million. **Not measured on a real phone yet**; the first checker does that, and quality drops by itself if a frame takes over 20 ms.

## 3. Tech choices (settled, do not reopen)

| Need | Choice | Why |
|---|---|---|
| Engine | Three.js 0.188, TypeScript, Vite | Prototype already runs on it; one link plays on computer and phone |
| Flight | Our own arcade model, section 5 | Physics engines fight arcade handling and cost time |
| Collision | Height lookup for ground, spheres and capsules for the rest | Enough, and nearly free |
| Online | PeerJS 1.5.5 (direct connection, 4-letter room code) behind a `Transport` interface | No server to build tonight |
| Sound | Web Audio, no library. Synth for engine, wind and tones; recorded samples for bangs, metal and menu clicks. Section 6e | Engine follows the throttle exactly; bangs sound real |
| Jets | Prototype's code-built jets first, downloaded models as an upgrade, section 9 | Build is never blocked on a download |

Known limit: some mobile and office networks block direct connections. If that hits us, swap in a small relay server behind the same `Transport` interface.

## 4. Shared contracts

Agent 0 writes `src/contracts.ts` before anyone else starts. After that it is **frozen**; a change goes through the lead.

```ts
// Units: metres, seconds, radians. Y up. Aircraft nose points to -Z.
import type { Object3D, Vector3, Quaternion, Scene, Camera } from 'three';

export type JetId = 'f22' | 'f35' | 'f14' | 'f15' | 'f16' | 'f18' | 'a10' | 'f117' | 'sr71' | 'typhoon' | 'su35' | 'su57' | 'mig29' | 'uh60';
export type WeaponId = 'heat' | 'radar' | 'long' | 'swarm' | 'rocket' | 'tank' | 'antirad' | 'cruise' | 'laser' | 'bunker';
export type MapId = 'islands' | 'canyon' | 'snow' | 'compound';
export type ModeId = 'strike' | 'duel' | 'bots' | 'trial' | 'raid';
export type DuelRule = 'classic' | 'guns' | 'catmouse' | 'ladder' | 'ring' | 'joust';
export type Team = 'blue' | 'red';

export interface Skin { pattern: 'plain' | 'splinter' | 'stripes' | 'digital'; main: string; second: string; tips: string }
export interface Loadout { jet: JetId; skin: Skin; callsign: string; stations: [WeaponId, WeaponId, WeaponId, WeaponId] }  // tip, outer, inner, belly

export interface Input {               // the ONLY thing pilots, bots and touch produce in the air
  aimX: number; aimY: number;          // -1..1, where the player wants the nose to go
  roll: number;                        // -1..1 manual roll, 0 = auto-bank
  throttle: number;                    // -1..1: above 0 = go, 0 = engine idle and coast, below 0 = brake. Never reverse
  boost: boolean; gun: boolean;
  fire: boolean; swap: boolean; flare: boolean; level: boolean;  // true for one tick when pressed
  use: boolean;                        // true while held (laser, get in)
  fireHeld: boolean;                   // still holding fire: rides the missile cam
  pick: 0 | 1 | 2 | 3 | 4;             // choose a station directly, 0 = no change
}
export interface ViewInput {            // stays on this machine, never sent online
  view: boolean; pause: boolean; recentre: boolean;              // one tick
  missileCam: boolean;                                           // one tick: turns the corner window on or off
  lookBehind: boolean; lookTarget: boolean;                      // while held
}
export type Action = keyof Input | keyof ViewInput | keyof FootInput | 'go' | 'brake' | 'rollLeft' | 'rollRight' | 'station1' | 'station2' | 'station3' | 'station4';
export type Binding = { code: string; hold?: boolean };          // 'KeyW', 'Mouse0', 'WheelUp', 'Pad7', 'Pad5+hold', 'Axis1-'
export type Bindings = Record<DeviceId, Record<'air' | 'foot', Partial<Record<Action, [Binding | null, Binding | null]>>>>;
export type DeviceId = 'mouse' | 'ps5' | 'dji' | 'pad' | 'touch';
export interface Device { id: DeviceId; name: string; connected: boolean; lastUsed: number; read(out: Input, view: ViewInput): void; readFoot(out: FootInput): void }
export interface HeadPose { live: boolean; yaw: number; pitch: number; roll: number }  // from the goggles; moves the camera only, never the jet

export interface JetState {
  id: string; team: Team; loadout: Loadout;
  pos: Vector3; quat: Quaternion; vel: Vector3;
  speed: number; g: number; boost: number; hull: number;        // boost, hull: 0..100
  ammo: [number, number, number, number]; station: number; flares: number;
  cobra: number;                                                // 0 = off, else seconds since it started
  lock: { targetId: string | null; progress: number };          // 0..1, 1 = locked
  threat: boolean; alive: boolean; onDeck: boolean;
  noseWheel: boolean; hook: boolean; backSeat: string | null;   // strike part 2: damage, and who sits behind
}

export interface World {
  scene: Scene; map: MapId;
  height(x: number, z: number): number;                         // ground or water surface
  normal(x: number, z: number, out: Vector3): Vector3;
  spawn(team: Team, index: number): { pos: Vector3; quat: Quaternion };
  route: Vector3[];                                             // canyon centre line or gate path
  update(dt: number, cam: Camera): void; dispose(): void;
}

export interface Target { id: string; kind: 'jet' | 'sam' | 'radar' | 'truck' | 'ship' | 'bunker'; team: Team; pos: Vector3; radius: number; hull: number }

export type GameEvent =
  | { t: 'fire'; by: string; weapon: 'gun' | 'sam' | WeaponId | FootWeapon; id: string; pos: number[]; dir: number[]; target?: string }
  | { t: 'hit'; target: string; by: string; dmg: number; pos: number[] }
  | { t: 'down'; target: string; by: string; weapon: string; dist: number; pos: number[]; streak: number }
  | { t: 'gone'; id: string; why: 'hit' | 'flare' | 'ground' | 'missed'; pos: number[] }   // every missile ends with exactly one of these
  | { t: 'lase'; by: string; target: string; on: boolean }      // holding `use` with a bomb target in view
  | { t: 'flare'; by: string } | { t: 'gate'; by: string; n: number; time: number }
  | { t: 'stage'; name: string } | { t: 'end'; result: 'win' | 'lose'; stats: Record<string, number> };

export interface Bus { emit(e: GameEvent, remote?: boolean): void; on(f: (e: GameEvent) => void): () => void }

export type Phase = 'menu' | 'hangar' | 'walk' | 'board' | 'play' | 'results';
export interface Shot { id: string; weapon: string; by: string; target?: string; pos: Vector3; vel: Vector3 }   // missile cam follows one of these
export type SoundId = string;            // names are the table in section 6e
export interface Sound { play(id: SoundId, o?: { pos?: Vector3; gain?: number; pitch?: number }): void; loop(id: SoundId, on: boolean, o?: { gain?: number; pitch?: number }): void; duck(group: string, db: number, ms: number): void; unlock(): Promise<void> }
export interface TrialLevel { n: number; name: string; tier: 0 | 1 | 2 | 3 | 4; map: MapId; seed: number; gates: { pos: Vector3; dir: Vector3; radius: number; roll?: number }[]; laps: number; rules: ('ceiling' | 'night' | 'wind' | 'inverted' | 'noBrake' | 'gateBoost' | 'chase' | 'oneTouch')[]; medals: { bronze: number; silver: number; gold: number; purple: number } }
export interface Settings { v: 1; difficulty: 'easy' | 'normal' | 'ace'; aimHelp: 0 | 1 | 2; missileCam: 'off' | 'corner' | 'full'; killSlow: boolean; invertY: boolean; autoLevel: boolean; walk: 'always' | 'first' | 'skip'; hints: boolean; volume: Record<string, number>; pixels: 'chunky' | 'fine'; fps: 0 | 60 | 120; shake: number; flash: 'soft' | 'full'; palette: 'normal' | 'cb'; hudSize: 0 | 1 | 2; subtitles: boolean; speedLines: boolean; bindings: Bindings }

export interface Mode {
  start(g: Game): void; tick(dt: number): void; stop(): void;
  hud(): { title?: string; sub?: string; alert?: string; markers: { pos: Vector3; label: string; colour: string }[] };
}
export interface Game { phase: Phase; settings: Settings; sound: Sound; shots: Map<string, Shot>; rule?: DuelRule; soldiers: Map<string, Soldier>; world: World; me: JetState; jets: Map<string, JetState>; targets: Map<string, Target>; bus: Bus; time: number; isHost: boolean }

export interface Transport {
  host(): Promise<string>;              // returns the 4-letter code
  join(code: string): Promise<void>;
  send(msg: unknown, reliable: boolean): void;
  onMessage(f: (m: unknown) => void): void; onClose(f: () => void): void;
}
export type FootWeapon = 'rifle' | 'pistol' | 'grenade' | 'charge';
export interface FootInput {             // on foot, this replaces Input
  moveX: number; moveY: number; lookX: number; lookY: number;
  sprint: boolean; crouch: boolean; aim: boolean; shoot: boolean;
  jump: boolean; reload: boolean; swap: boolean; use: boolean;  // true for one tick when pressed
}
export interface Soldier {               // build 2; frozen now so build 1 leaves room for it
  id: string; team: Team; pos: Vector3; yaw: number; pitch: number; vel: Vector3;
  health: number; weapon: FootWeapon; ammo: number; spare: number; grenades: number; charges: number; crouch: boolean; aiming: boolean; alive: boolean; inside: string | null;  // vehicle id
}
export interface JetModel { root: Object3D; setSkin(s: Skin): void; setBurn(v: number): void; wingtips: Vector3[]; nozzles: Vector3[] }
```

Rules that keep the swarm fast:
1. **One owner per file.** Nobody edits another agent's folder.
2. `Math.random` is banned in map code. Maps use a seed so both players see the same world.
3. Fixed 60 Hz simulation step, rendering interpolates.
4. Every module gets a test page at `/lab/<name>.html` that runs it alone with stubs.
5. No new dependency without the lead.

## 5. Flight model

Mouse or stick moves an aim point; the jet chases it. The player never fights the controls.

- Turn the nose toward the aim point at `turnRate`, eased over 0.12 s. Auto-bank up to 80 degrees in proportion to turn; manual roll overrides it.
- Velocity blends toward nose direction at `grip` per second (3.5 default), so there is a little drift but no stalls.
- **Throttle has three states.** Forward: speed heads for 60% to 100% of cruise, by how far you push. Centred: engine off the gas, you coast down gently to 55% of cruise. Back: air brakes, down to 35% of cruise, by how far you pull. No reverse: in the air a jet never drops below 35%, on the deck it brakes to a stop.
- Boost goes on top. Climbing costs 12% at most, diving gives 15%.
- Boost: 100 units, drains 28 per second, refills 14 per second after 0.8 s.
- Low bonus: under 40 m above ground, boost refills twice as fast. This rewards the fun flying.
- Ground assist: within 0.7 s of hitting terrain, ease the nose up by at most 35%. Off in time trials.
- Pulling while inverted (more than 120 degrees of bank) turns 25% faster downward. This is what makes the ridge pull the right move.
- Glancing hit costs hull and bounces. A steep hit destroys the jet; respawn in 2 s.

| Jet | Cruise m/s | Boost m/s | Turn deg/s | Hull | Rounds per station, both sides | Cobra | Known for |
|---|---|---|---|---|---|---|---|
| F-22 | 210 | 340 | 88 | 90 | 4 | Yes | Does everything well |
| F-35 | 195 | 310 | 78 | 100 | 4 | | Locks on 20% faster |
| F-14 | 205 | 345 | 68 | 100 | 4 | | Long lance reaches 25% further |
| F-15 | 215 | 350 | 78 | 100 | 4 | | Fast climber |
| F-16 | 205 | 325 | 95 | 75 | 4 | | Tightest turn without a cobra |
| F/A-18 | 195 | 310 | 84 | 95 | 4 | | Easiest carrier landing |
| A-10 | 130 | 180 | 72 | 160 | 6 | | Gun does triple damage to ground targets |
| F-117 | 180 | 260 | 58 | 80 | 4 | | SAMs see it at half range |
| SR-71 | 270 | 460 | 45 | 80 | 2 | | Nothing catches it |
| Typhoon | 212 | 340 | 90 | 85 | 4 | | Boost refills 20% faster |
| Su-35 | 208 | 335 | 90 | 95 | 4 | Yes | Best cobra |
| Su-57 | 212 | 342 | 88 | 90 | 4 | Yes | SAMs see it at 70% range |
| MiG-29 | 200 | 325 | 92 | 80 | 4 | Yes | Cheap thrills: turns hard, burns boost fast |
| UH-60 | 75 | 110 | 110 | 140 | 6 | | Hovers, lands anywhere flat |

The Black Hawk uses the same model with `grip` 6 and can slow to 0. In build 1 it is for fights against bots and for ground targets. In build 2 it is the star.

### The cobra

The jet stands on its tail, almost stops, and whoever is chasing flies past.

- **Only** F-22, Su-35, Su-57 and MiG-29. In any other jet the same input is just a hard brake turn.
- Full brake plus full pull back, below 240 m/s. On a PS5 controller that is both sticks hard back. Costs 40 boost. 8 s before you can do it again.
- Nose swings to 110 degrees in 0.6 s (0.5 s in the Su-35) while the jet keeps travelling the same way: set `grip` to 0.
- Speed falls to 35% over 1.1 s, then the nose drops back in 0.8 s. The gun works the whole time.
- It breaks a radar missile lock. A heat seeker still hits, and you are slow afterwards, so a bad cobra loses the fight.
- Phone: brake button plus stick held fully back. Ace bots use it too.

## 5b. Controls

Four ways to play on a computer, plus touch on a phone. All of them produce the same `Input`, so every mode works with every one.

| | Needs | Flying | On foot (build 2) |
|---|---|---|---|
| Mouse and keyboard | Nothing. Always on, even with a controller plugged in | Yes | Yes |
| PS5 controller | USB cable or Bluetooth | Yes | Yes |
| DJI controller | USB cable, DJI Assistant 2, a one-minute setup | Yes | Walk and look only; use the mouse or PS5 controller to shoot |
| DJI goggles | USB cable, a separate free program, section 5c | A screen and head look, used with any of the above | Screen only |

Whichever device you touched last is in charge, and the on-screen prompts change to match it.

### Quick view

| | Mouse and keyboard | Phone |
|---|---|---|
| Steer | Mouse (or arrow keys) | Left thumb stick, appears where you touch |
| Roll | A / D | Automatic |
| Throttle | W for full, S to brake, let go for an easy cruise | Automatic |
| Boost / brake | Shift / S | Boost button / brake button |
| Gun / selected weapon | Left click / right click or F | Buttons; gun auto-fires when on target |
| Swap weapon / flare | Q or mouse wheel / X | Tap the weapon name / flare button when a missile is coming |
| Get in, get out, breach | E | Button appears when you can |
| View | V or Space | View button |
| Missile cam | Keep holding fire, or C to turn the window on or off | Tap the small window |

### Mouse and keyboard, in full

| | Flying | On foot (build 2) |
|---|---|---|
| Mouse | Steer: pull back to climb, push to dive | Look |
| Left / right click | Gun / fire weapon | Shoot / aim |
| Wheel or Q | Next weapon | Next weapon |
| W / S | Go / brake | Forward / back |
| A / D | Roll | Sidestep |
| Shift | Boost | Sprint |
| X | Flares | Not used |
| E | Get in, hold for laser | Use, breach |
| 1 to 4 | Pick station | Rifle, pistol, grenade, charge |
| F | Fire weapon | Not used |
| G / R | Not used / look behind | Grenade / reload |
| T / Z | Look at target / level the wings | Not used |
| C / Space | Missile cam / change view | Crouch / jump |
| V | Change view | Not used |
| Esc | Pause | Pause |

- Letting go of W and S gives throttle 0.5, an easy cruise. A setting changes that to 0, so you coast like the PS5 stick.
- Never use Ctrl: Ctrl+S and Ctrl+W belong to the browser. The mouse is captured while flying and freed on pause.
- Cobra: hold S and pull the mouse hard back.
- Every key can be changed, below.

### PS5 controller

Plug in by USB or pair over Bluetooth, then press any button. The game reads it through the browser's Gamepad API and switches its on-screen prompts to PS5 names.

| | Flying | On foot (build 2) |
|---|---|---|
| **Left stick forward** | Go: further = faster | Walk |
| **Left stick centred** | Off: engine idles, you coast | Stop |
| **Left stick back** | Brake: further = harder. Never reverse | Step back |
| Left stick sideways | Roll | Sidestep |
| **Right stick** | Steer: pull back to climb, push to dive | Look |
| R2 / R1 | Gun / fire weapon. Keep holding R1 to ride the missile | Shoot / grenade |
| L2 / L1 | Boost / flares | Aim / not used |
| Triangle / Circle | Change view / look behind | Next weapon / crouch |
| Cross / Square | Get in, hold for laser / next weapon | Jump / reload, hold to use |
| D-pad | Pick station 1 to 4 | Pick a weapon |
| L3 / R3 | Level the wings / look at target | Sprint / not used |
| Options | Pause | Pause |

- Dead zone 12% on both sticks, so centred really means off. Gentle curve near the middle, full rate at the edge.
- In the Black Hawk, left stick centred means hover.
- Settings: flip climb and dive, swap the sticks, sensitivity, vibration on or off.
- Vibration for gun, hits, boost, cobra and carrier landing, where the browser supports it.
- If the controller drops out, the game pauses (solo) or levels the jet and coasts (online).
- Other controllers with the standard layout work too.

### DJI controller

The target is the **DJI FPV Remote Controller 3**, the one with two sticks. People already use it as a joystick for drone simulators over USB.

**Setup, once:**
1. Install DJI Assistant 2 (Consumer Drones Series). A [simulator maker's guide](https://fpvsim.com/how-tos/simulator/controllers/dji-controller-setup) says the computer does not see the controller as a joystick without it.
2. Switch the controller on (press, then press and hold) and plug it in with a USB cable that carries data.
3. In the game, open Controls, DJI. The computer may give it a plain name such as "HID interface", so the game lists everything plugged in and you move a stick to pick the right one.
4. Move both sticks to every corner, then follow four prompts: go, brake, climb, turn right. The game learns which way each stick runs and where the middle is.
5. Press a button for each job, in this order: gun, fire weapon, boost, flares, next weapon, view. Skip any you run out of buttons for.

**Sticks:**

| | Same as PS5 (default) | Drone style |
|---|---|---|
| Left stick forward / centred / back | Go / off / brake, never reverse | The same |
| Left stick sideways | Roll | Turn |
| Right stick forward / back | Dive / climb | The same |
| Right stick sideways | Turn | Roll |

- The left stick may stay where you leave it instead of springing back. The mapping still works: the middle is off. Use a wider dead zone, 18%, with a small click sound and a mark on the HUD at the middle.
- The jet will not move until the left stick has been through the middle once.
- Any job with no button still works from the keyboard. With no gun button, the gun fires by itself when on target, as on a phone.
- Setup is saved per controller name. A Redo setup button is always there.
- It is not a standard gamepad to the browser (`mapping` is empty), so never assume button or stick numbers.
- Not supported: RC Motion 3 ([DJI says](https://www.dji.com/my/rc-motion-3/faq) it does not work with simulators) and DJI controllers with a built-in screen.

**Not yet known, first thing to check with the real one:** how many of its buttons the browser can see, and whether it behaves the same on a Mac and on Windows.

### Key binding

Settings, Controls. One list for each device (mouse and keys, PS5, DJI), with a Flying and an On foot version of each.

- Click an action, press what you want. That is all. Esc, or a second click, cancels.
- **Already used?** It says "F is already Fire weapon" and offers Swap them or Leave it. Nothing is ever silently unset.
- Each action has two slots, a main one and a spare (right click and F both fire). The mock-up shows the main one; the spare is a smaller button beside it.
- Works for keys, mouse buttons, the wheel, controller buttons, stick directions, and "hold" on a button.
- Store the key's position (`KeyboardEvent.code`), and show the letter printed on that person's keyboard.
- Cannot be bound: Tab, Ctrl, Alt, Cmd, F keys, because the browser uses them. Go, brake, gun, fire and pause can be moved but never left empty.
- Reset one action, or Reset all. Saved straight away, on this device.
- Prompts, hints and the control pictures always read from the bindings, so they are never wrong.

## 5c. DJI goggles

The goggles become a big screen on your face, and turning your head looks around the cockpit. The picture is flat, not 3D.

**How it connects.** [DJI's own FAQ](https://www.dji.com/hk/mobile/goggles-3/faq) says Goggles 3 have no HDMI input and do not support simulators. The way in is free community software that sends the computer's screen over the USB cable: [Shramko Goggles Link](https://github.com/AndriiShramko/shramko-goggles-link). We checked its version 1.8.4 pages on 22 December 2026. We have not run it.

| Goggles | Windows 10 or 11 | Mac |
|---|---|---|
| **Goggles 3** | Works, with head tracking. Firmware 01.00.1400 and 01.00.1600 checked by its author | Beta. Tested by its authors on an M1 Pro with macOS 15 |
| **Goggles 2** | Experimental, not checked by its author | No |
| Goggles N3 | Not supported | No |

Its author measured 1080p at up to 100 frames a second, and about 45 thousandths of a second from screen to eye on a Windows laptop with Goggles 3.

> **Read before installing it on your goggles.** It is not made or approved by DJI. On Goggles 3 it uses a service mode with full access and leaves some files behind until you run its uninstall. Its author warns that it may affect your DJI warranty or account. Turn the goggles off and on after playing, and never fly a real drone with it running. Installing it is the owner's decision: no agent does it.

**What we build:**

1. **Goggles picture.** One button opens a clean full-screen window: cockpit view, no menus or browser bars. It renders at **960 x 540**, which doubles exactly to the goggles' 1920 x 1080, so the pixels stay sharp. Read-outs move into the middle 80%, because the edges are hard to see.
2. **Head look.** The goggles program sends head movement to this computer on UDP port 4242, 100 times a second. A web page cannot read that, so a very small helper, `bridge/`, passes it on to the game. Run it with one command.
3. **Comfort.** No camera shake, a steady horizon option, and a re-centre button (R3 on the PS5 controller, held for a second; Home on a keyboard). The menus dim after a minute, since a still picture can wear the goggles' screens.

**Rules for the builder:**
- `HeadPose` turns the camera only. Steering still comes from the stick or mouse. In cockpit view: 1 to 1, up to 150 degrees each way. In chase view: up to 60 degrees.
- The bridge listens on 127.0.0.1 only, and passes on yaw, pitch and roll by WebSocket at `ws://127.0.0.1:4243`. It accepts connections only from the game's own address.
- The usual OpenTrack packet is 48 bytes: six little-endian doubles, x, y, z, yaw, pitch, roll, angles in degrees. **Assumed, not confirmed for this program.** Check it against real data first.
- Use Chrome. Some browsers block a secure page from talking to a program on the same computer; running the game from `localhost` avoids it.
- That program is AGPL licensed. Keep it separate: link to it, copy none of its code.
- If head data stops for half a second, ease the view back to straight ahead. No error box.
- `bridge/fake-head.mjs` sends a slow head turn, so everything can be tested without goggles.

**Before the build, two checks with the real gear** (they need no game):
1. Goggles: does the program show your computer's screen in them?
2. DJI controller: do the sticks move on any gamepad test web page?

If either fails, the game still ships with everything else.

**Cameras:** chase (spring behind, field of view 58 to 74 with speed, shake above 300 m/s or below 25 m), cockpit (section 6b), missile cam and kill moment (section 6c).

## 6. Combat

- **Gun:** 18 rounds a second, 900 m, 4 damage, gentle aim assist inside 3 degrees (6 on touch).
- **Lock-on:** hold the target inside a 14 degree circle for 1.1 s, within that weapon's range. Each station reloads one round every 9 s.
- **Flares:** 3 uses, recharge 12 s, break any missile inside 700 m that is not within 0.4 s of impact.
- **SAM:** sees you above 90 m over the ground and within 2,500 m (the carrier strike sets its own, lower ceiling). 1.6 s warning tone, then a missile you can beat with flares, a hard turn, or terrain.
- **Bots:** produce `Input` like a player, so they cannot cheat. States: patrol, chase, attack, evade, avoid ground. Easy, normal and ace change reaction time and aim error only.
- **Ground targets:** SAM site, radar, trucks, patrol boat, bunker.

### Weapons

Every jet has 4 stations, mirrored left and right: wingtip, outer wing, inner wing, belly. The rounds in the section 5 table count both sides together. Bunker busters are always 2. Wingtips take only heat seekers and radar missiles. Bunker busters go only on the belly. Names are our own.

| Weapon | How it behaves | Range m | Speed m/s | Turn deg/s | Damage |
|---|---|---|---|---|---|
| Heat seeker | Fire and forget, chases engine heat, fooled by flares | 1,500 | 440 | 95 | 40 |
| Radar missile | You must keep your nose on them until it hits | 3,000 | 460 | 65 | 55 |
| Long lance | Huge range, poor turn, needs a 2 s lock | 8,000 | 620 | 30 | 75 |
| Swarm pod | 7 small missiles fan out, then home in | 1,200 | 340 | 80 | 9 each |
| Rocket pod | 19 unguided rockets, hold to ripple | 1,400 | 480 | 0 | 12 each |
| Tank buster | Climbs, then dives on vehicles. Ground only | 3,500 | 300 | 60 | 90 |
| SAM killer | Flies at any radar that is switched on | 5,000 | 560 | 50 | 80 |
| Cruise missile | Hugs the ground; hold fire to steer it by camera | 9,000 | 210 | 45 | 150 |
| Laser bomb | Falls where you or your wingman point | drop | gravity | 25 | 120 |
| Bunker buster | Goes through concrete. Jet turns 10% slower while carrying | drop | gravity | 8 | 300 |

Eight of the ten share one `Projectile` class with different numbers. Only swarm and cruise need their own code.

## 6b. Hangar, boarding and cockpit

**Hangar.** A real 3D room: sunset through the open doors, roof lamps, crew walking, weapon racks, painted stand. A sixth skin button, Own colours, opens the 3-colour picker (not drawn in the mock-up). Picking a jet drops it on to the stand in 0.75 s with a bounce, a shadow that grows to meet it, dust, a clang and a small camera shake. Drag to spin it. Weapons you pick appear on the wings.

**The walk-out: pick your loadout while you walk to the jet.** Used for every co-op, 1v1 and dogfight match. You choose the jet, press start, and the camera drops in behind your pilot. Your mate walks beside you.

| Seconds | What happens |
|---|---|
| 0 to 12 | You walk by yourself toward your jet. The loadout panel is open: three ready-made sets (Dogfight, All-rounder, Ground), or change any of the four stations. Each pick is wheeled over by crew and clunks on to the real jet in front of you |
| Any time | Ready: you break into a jog and arrive in 3 s. You can also steer the walk and look around |
| 12 | At the ladder. Whatever is on the jet is what you fly with; the last set you used is loaded from the start, so doing nothing is fine |
| 12 to 18 | Climb in, canopy down, hold boost to start each engine, screens flicker on |
| Then | Cut to the start of the mode. In the carrier strike the same walk is on the deck, in wind and jet noise |

- Both players see each other's jet, weapons and a Ready mark. The match starts when both are in, or 20 s after the first one is.
- Setting "Walk to the jet": Always, First match, Skip. **Always is the default.** A rematch uses a 4 s version: hand on the ladder, same panel.
- Time trials skip it. Restarting must be instant.
- It hides the loading: the map and the connection get ready during the walk.

**Cockpit.** Built in 3D, about 6,000 triangles, one shared cockpit with a different colour and stick for each family. Working parts: radar, moving map, stores screen, speed, altitude, G, engine bars, warning lights, mirrors that show who is behind you, both hands moving with your input. Screens are small canvases redrawn 10 times a second. Mirrors are off on phones.

## 6c. Missile cam and the kill

### Missile cam

- Fire a missile and a **corner window** opens (36% of the width, top right) with the view from just behind it, distance counting down. You keep flying.
- **Keep holding fire** and it goes full screen until you let go. Your jet flies itself level and dodges the ground, but you can still be hit. That is the gamble.
- When it hits, the window stays 0.8 s on the blast. If flares fool it, you see it chase the flare and miss.
- Several in the air: the newest one with a target. The swarm pod shows all seven from behind.
- Setting: Off, Corner, Full. C, or a tap on a phone, turns the window on or off. Never shown in the goggles; hold fire still works there.
- Cost: a second render at 256 x 144 without trees far away or shadows, every second frame. Dropped first if frames run late.

### The kill, in order

Getting a kill is the best feeling in the game. Every kill, gun or missile, plays this. It never takes the stick away from you for more than a blink.

| Seconds | See | Hear | Feel |
|---|---|---|---|
| 0.00 | Freeze for 60 ms. The target turns solid white | All other sound drops away, one hard tick | |
| 0.06 | Two frames of flash, colours flipped | Sharp crack | One full hit |
| 0.12 | Fireball in three sizes, one ring racing out, camera kick away from it | Deep boom you feel in your chest | Long rumble, fading |
| 0.40 | The jet breaks into 6 to 9 real pieces of itself, in its own colours: a wing spins off, smoke trails | Tearing metal, bits whistling past | Small knocks as bits pass |
| 0.70 | **KILL** stamps in. Jet, weapon, distance. 2 in a row, 3 in a row | A two-note chime, one step higher for each kill in a row | |
| 1.20 | Time is back to normal, sunlight flares through the smoke | Boom rolls round the hills, music lifts for 8 s | |

- From 0.12 to 0.70 the world runs at 35% speed when playing alone. **Online it never slows**; only the freeze and the effects play, on the shooter's screen.
- Four kinds of ending, picked by how it died: blown apart, wing off and spinning, burning dive with a second bang on the ground, and cut in half by the gun. No kind twice in a row.
- Close kill, under 150 m: you fly through the fireball, with soot on the canopy for 3 s.
- Extra lines for skill: Cobra kill, Guns only, Long shot (over 5 km), Last bullet, Saved your mate.
- The match-winning kill gets a 3 s replay from the best of three cameras. Press anything to skip.
- Hits before the kill matter too: a spark, a tick and a small knock for every round that lands, rising in pitch as the target gets weaker.
- "Flashes: Soft" removes the white frame and the colour flip. No more than three flashes in any second, ever.

## 6d. Menus, settings and "it just works"

**Screens:** main menu, jets, weapons bay, 1v1, time trials, briefing and lobby, walk-out, pause, results, settings, controls, credits. All in the mock-up except credits.

**Every menu:**
- Works the same with mouse, keys, any controller and touch. There is always one highlighted button; Back always goes back one step and never loses anything.
- Answers in under 50 ms with a sound and a movement. No screen takes over 0.25 s to appear.
- From opening the page to flying is three presses: mode, start, ready. Your last jet, skin and weapons are already picked.
- Behind the main menu, your own jet sits on the deck in your own colours.

**Settings.** Each change applies at once, with no Save button, and is kept on this device.

| Tab | What is in it |
|---|---|
| Game | Difficulty, aim help, missile cam, kill slow motion, which way climbs, level my wings, walk to the jet, hints |
| Controls | Key binding for every device, section 5b |
| Sound | Everything, kills and explosions, guns and missiles, jet engines, warnings, radio voices, menus, music. Moving a slider plays that sound |
| Screen | Chunky or fine pixels, smoothness, screen shake, flashes, colour-blind colours, size of the numbers, radio subtitles, speed lines |

**Pause:** keep flying, start again, settings, controls, leave. Alone, the world stops. Online it cannot, so your jet flies itself and the screen says so.

**Results:** the score, five facts worth arguing about, the best moment replaying behind it, and Rematch as the big button. If both press it, you are flying again in under 5 s.

**It just works, tested one by one:**
1. A first-time player shoots something down within two minutes. The first flight teaches by doing: steer, go, shoot, one hint at a time, never a wall of text.
2. Nothing ever needs a page refresh. If something breaks, go back to the menu with one plain sentence.
3. Plug a controller in or pull it out at any time, in a menu or mid-fight. The game follows.
4. Switch tabs or take a call: alone, it pauses; online, your jet flies itself. Sound comes back when you do.
5. Lost connection: "Waiting for your mate, 10", then a bot takes the seat, and they can rejoin with the same code.
6. Wrong code, full room, old link: each says what is wrong and has a button that fixes it.
7. Broken or old saved settings: put back the defaults and carry on, with no error.
8. If frames run late, quality steps down by itself: missile cam, mirrors, shadows, then trees. Never the controls.
9. Fair respawns: never in sight of an enemy, never facing a hill.
10. Turn the phone upright and it asks you to turn it back, and pauses.

## 6e. Sound

The target: with your eyes shut you know how fast you are, who is behind you, and that you got them. One builder does only this.

**The style:** big, warm and chunky, like the picture. Real recordings for anything that bangs, tears or clicks, pushed a little too far. Nothing thin, nothing beepy except cockpit warnings.

### The kill, built in layers

| Layer | Starts | What it is |
|---|---|---|
| The hole | 0.00 | Everything else drops 12 dB in 10 ms. The quiet is what makes the bang big |
| Tick | 0.00 | One dry, hard click, the same every time. This is the sound people learn to love |
| Crack | 0.06 | Bright, very short |
| Boom | 0.12 | Low thump sliding from 60 to 32 Hz, plus a mid layer at 120 to 250 Hz so it still hits on phone speakers |
| Break-up | 0.40 | Metal tearing, 3 to 5 pieces whistling past in stereo |
| Chime | 0.70 | Two notes, in key with the music, one step up for each kill in a row, up to 5 |
| Roll | 1.20 | The echo: long over water, sharp slaps in a canyon, soft in snow |

At least 5 versions of crack, boom and break-up, each played at a slightly different pitch (up to 6%), never the same one twice in a row. The bang is never delayed by distance; only the echo is.

### Everything else

| Group | Sounds |
|---|---|
| Your jet | Engine in 3 layers (rumble, body, whine) that follow the throttle with no steps. Boost kicks in with a thump and a roar. Air brake shudder. Wind rises with speed. Wing creak and breathing above 6 G. A sonic thump past 330 m/s. 5 engine families: small fighter, big twin, attack jet, spy plane, helicopter |
| Other jets | Pass-by with a real pitch drop, loudest within 60 m. Ground rush under 25 m |
| Guns | A tearing burr, not single shots. Spin-up, spin-down, shell cases, a click when empty. A hit tick for each round that lands |
| Missiles | A different launch for each of the 10: clunk off the rail, then whoosh. The swarm is seven quick pops, the bunker buster a heavy drop, then silence, then a very deep hit |
| Cockpit | Lock growl that rises to a steady tone. Missile warning that gets faster as it gets closer. Too low, low boost, low hull. Each can be told apart without looking |
| On the ground | Boots on concrete, snow and steel. Ladder, harness, canopy seal (the outside goes muffled), switches, engines winding up. Crew, trolleys, weapons clunking on. Carrier deck wind, catapult slam, hook and net |
| On foot (build 2) | Rifle, reload in 3 parts, hits, door breach, helicopter overhead |
| Radio | Short lines in our own words, squashed and crackly, for the mission and warnings. Subtitled |
| Time trials | Five start beeps and a deep go. Gates ring in tune, one step up each time, so a clean run plays a melody and a missed gate breaks it. Faster and slower than your ghost sound different |
| Music | Two moods, cruise and fight, that fade across on the beat. Lifts after a kill, drops out for the bomb run. Our own, never the film's |

### Menu sounds

One family: real cockpit switches with a soft note behind them, all from one five-note scale, so moving quickly round a menu sounds like music.

| Moment | Sound |
|---|---|
| Move / pick / back | Soft tick / solid switch clunk / the same switch, lower |
| Not allowed | Dull double knock. Never a harsh buzzer |
| Tab, slider, on or off | Dial click / ticks that rise with the value / switch up, switch down |
| Jet lands on the stand | Whoosh, heavy clang, chains settling. Heavier jets land lower and longer |
| Skin / weapon | Spray hiss / ratchet and latch, matched to its weight |
| Key bound / clash / swapped | Bright latch / two soft knocks / two quick latches |
| Mate joins / ready / start | Radio click and rising note / harness snap / deep hit into the walk-out |
| Medal, unlock, win, lose | Four medals, each fuller than the last / big door opening / full chord / same chord, softer, unresolved |

### Rules that make it sound expensive

- **Order of importance:** kill, missile warning, radio, your guns, your engine, other jets, wind, music. Higher ones push lower ones down for a moment. At most 32 sounds at once; the least important are dropped.
- Heard within 20 ms of the button. Decode every short sound before the menu appears; stream only music.
- Limiter on the main output at -1 dB, so nothing crackles. Overall loudness about -16 LUFS. Menus sit well under the fight.
- Real 3D position in stereo. In cockpit view, muffle the outside; in chase view, open it up.
- No loop with a join you can hear. Nothing you hear often may be one single file: at least 4 versions of hits, steps and clicks.
- Browsers block sound until the first press, so the first screen is "Press anything", with a satisfying clunk. That press also turns sound on.
- Controller vibration comes from the same event as the sound, so they always land together.
- Whole sound folder under 8 MB. Use a format Safari and Chrome both play (AAC in `.m4a`).
- It must work on laptop speakers, headphones and a phone.

### Where the sounds come from

1. [Kenney interface sounds](https://kenney.nl/assets/interface-sounds): CC0, free for anything. A base for switches and clicks.
2. Freesound, filtered to CC0, for explosions, metal, jets and wind. **Check the licence on each file's own page** and note it in `src/audio/CREDITS.md`.
3. The synth, for engine whine, low thumps, tones and gate notes.
4. Paid or AI-made sounds only if the owner says yes first, because they cost money.

Never use sound or music from the film or from another game.

**Lab page:** `/lab/sound.html` has a button for every sound, a Kill button with a kills-in-a-row counter, and a fake 30-second dogfight. Play the kill 20 times in a row: if it gets annoying, it is not finished.

## 7. Maps and modes

**Autumn islands** (dogfight, bots): 14 km across, water, hills to 340 m, one rock arch to fly through, a few boats and trucks to shoot.

**Red canyon** (time trials, cat and mouse): 24 km of winding canyon. Narrow parts, two bridges, three tunnels, one split with a risky short cut. Levels use different stretches of it.

**Snow range** (carrier strike): see below.

**1v1, six rules on any map.** 2 s respawn, 3 s protection. All six share one file; each rule is a small settings object plus one hook.

| Rule | How it works |
|---|---|
| Classic | Head-on start, first to 5 |
| Guns only | No missiles, no flares, first to 5 |
| Cat and mouse | One runs the canyon, one hunts. 90 s, then swap. Longest survivor wins |
| Weapon ladder | Every kill gives you the next step: long lance, radar missile, heat seeker, swarm pod, rocket pod, gun. First through wins |
| Shrinking ring | Stay in the circle. It halves every 40 s. One life, best of 5 |
| Joust | One pass, one shot each, turn round, go again. First to 3 |

The opponent is a friend or a bot, picked on the same screen. Same-jet option for a fair fight, and an instant rematch button.

### Time trials: 20 levels

Racing against the clock, from anyone-can-do-it to nearly impossible.

| | # | Level | Map | Km | Gates | What makes it different |
|---|---|---|---|---|---|---|
| **Rookie** | 1 | First Light | Islands | 8 | 10 | Wide gates, open water |
| | 2 | River Run | Islands | 10 | 14 | Follow the river home |
| | 3 | Red Door | Canyon | 10 | 14 | Your first canyon walls |
| | 4 | Boat Race | Islands | 11 | 16 | Low over the water, between ships |
| **Pilot** | 5 | Rock Arch | Islands | 12 | 18 | Straight through the arch |
| | 6 | Switchback | Canyon | 13 | 20 | Left, right, left, right |
| | 7 | Snow Line | Snow | 14 | 20 | Up one side, down the other |
| | 8 | Two Bridges | Canyon | 15 | 22 | Under both, not over |
| **Ace** | 9 | The Split | Canyon | 18 | 24 | A risky short cut saves about 4 s |
| | 10 | Under 100 | Snow | 16 | 24 | Go above 100 ft and missiles launch. Practice for the carrier strike |
| | 11 | Night Shift | Canyon | 16 | 26 | Dark. Only the gates glow |
| | 12 | Crosswind | Islands | 17 | 26 | Gusts, always in the same places, push you off line |
| **Legend** | 13 | Tunnel Vision | Canyon | 18 | 28 | Three tunnels, one with a bend |
| | 14 | Upside Down | Snow | 18 | 28 | Gates only count if you are inverted |
| | 15 | No Brakes | Canyon | 19 | 30 | The brake is switched off |
| | 16 | Last Drop | Islands | 20 | 30 | Boost only refills at the gates |
| **Impossible** | 17 | Thread | Canyon | 20 | 34 | Gates barely wider than your wings |
| | 18 | Avalanche | Snow | 21 | 34 | The mountain is falling behind you. Slow down and it has you |
| | 19 | Knife Edge | Canyon | 22 | 40 | Every gate is on its side. One touch ends it |
| | 20 | Pole Position | All three | 30 | 60 | One lap on each map, joined up. One missed gate or one touch and you start again |

**The race**
- Rolling start. Five red lights, then go. Move early and it is a false start.
- The course is cut into three parts. Each shows **purple** (best ever by either of you), **green** (your own best) or **yellow** (slower), and the gap to the ghost at every gate.
- A clean line is rewarded: through the middle third of a gate gives 6 boost, and flying under 40 m refills boost twice as fast.
- Missing a gate adds 3 s on levels 1 to 16. On 17 to 20 it ends the run.
- **Restart in under a third of a second**, by holding one button. On hard levels this matters more than anything else.
- No ground assist, any jet. Best times are kept for each jet and overall.

**Medals.** Bronze on three levels opens the next row. A setting opens everything.

| Medal | Time, compared with the best bot run |
|---|---|
| Bronze | 45% slower |
| Silver | 20% slower |
| Gold | 8% slower |
| Purple | 2% slower. On levels 19 and 20, **equal to it** |

**Hard, but never unfair.** Every level must be proven possible before it ships: a bot flies it using normal player controls, the run is saved, and the medal times come from that run. If no bot run finishes, the level is made easier until one does. For 19 and 20 the bot gets 500 tries and the best one counts. The times in the mock-up are placeholders.

**Racing each other:** your mate's best run is saved as a second ghost, or race side by side, where jets pass through each other. Finishing level 20 unlocks a purple skin nobody can get another way.

### Compound raid (build 2)

Six stages, drawn in the mock-up storyboard. An invented place and invented people.

| # | Stage | What happens | Moves on when |
|---|---|---|---|
| 1 | Fly in low | Black Hawk through the valley. Player 2 flies a second one or takes the door gun | Over the wall |
| 2 | Land | Touch down on the pad, press E. Camera glides from the helicopter into your head in 0.7 s | Both out |
| 3 | The yard | First person. 8 guards, 3 towers, crates and trucks for cover | Reach the front door |
| 4 | Breach | Stack up either side. One opens, the other goes in first | Door open |
| 5 | The target | 4 rooms, 5 guards, then the office. The target shoots back | Target down |
| 6 | Get out | Call the jets on the roof, 60 s to run back and take off | Clear of the compound |

- **On foot:** walk 4.5 m/s, sprint 7, crouch, jump, aim. Capsule against boxes, no physics engine. Health refills after 5 s out of fire. Your partner can pick you up within 20 s.
- **Weapons:** rifle (30 rounds, 10 a second, 26 damage), pistol, 2 grenades, 1 breaching charge.
- **Guards:** same bot states as pilots: patrol, spot, take cover, shoot, search. Slow first shot so it feels fair.
- **Phone:** left thumb moves, right thumb looks, fires by itself when on target.
- Cartoon hits only: a flash, a puff and they fall. No blood.

### Carrier strike: the headline mission

An original mission in the spirit of a classic low-level mountain raid. Our own names, map, dialogue and music. No film names, logos, audio or footage.

| # | Stage | What happens | Moves on when |
|---|---|---|---|
| 1 | Launch | Both jets on the catapults. Hold boost, countdown, off the bow | Both airborne |
| 2 | Run-in | 20 s over the sea at wave height, form up | Reach the canyon mouth |
| 3 | Canyon | 12 km, 150 to 250 m wide, 6 SAM sites on the rims. Above 90 m (300 ft on the HUD) they lock on. 1:30 clock; a clean run takes about 1:05 | Reach the ridge |
| 4 | Ridge | Steep climb, prompt to **roll inverted and pull** over the top. Pulling inverted gives a tighter turn, so it is really the best way | Cross the ridge |
| 5 | Bomb | One jet holds the laser on the bunker for 3 s, the other drops a bunker buster. Two each, always fitted for this mission. Solo: a bot marks | Bunker destroyed |
| 6 | Get out | All SAMs wake up. Flares and hard turns up the far wall | 3 km clear |
| 7 | Chase | 3 enemy jets come from behind. Fight or outrun them; 2 more arrive after 60 s | All down, or reach the carrier zone |
| 8 | Trap | Land on the carrier with a simple glide-slope guide. Generous catch box, unlimited tries | Both down, results screen |

If one player is shot down, they respawn after 10 s behind the other. The mission fails only if both are down together or the clock runs out. Target length: 5 to 6 minutes. The briefing screen shows these as six steps.

## 8. Online

- Host makes a 4-letter code; the friend enters it or opens a link with `?join=CODE`.
- Each player owns their own jet. Send position, rotation, velocity and flags at 20 Hz, unreliable. Show the other jet 100 ms in the past, extrapolate up to 250 ms.
- The shooter decides hits on what they saw, then sends a `hit` event, reliable. The victim's machine applies the damage.
- The host runs bots, SAMs and mission stages. The guest gets them at 10 Hz plus events.
- On disconnect: 10 s to come back, then a bot takes over so the mission can finish.

## 9. Third-party assets

These aircraft are listed on Sketchfab as **CC Attribution**: free to use if we credit the author on a credits screen. Licence and triangle count checked through Sketchfab's API today.

The Su-57 and F/A-18 links are searches: choose the model that matches the triangle count and recheck its licence.

| Jet | Model | Triangles |
|---|---|---|
| F-22 | [Lockheed Martin F-22 "Raptor"](https://sketchfab.com/3d-models/none-7e7b3c372e374dda98e70208d09cfdcf) by andertan | 10,955 |
| F-35 | [F-35A Lightning II](https://sketchfab.com/3d-models/none-a06d6113cfb44a0aa7b8f17106aca9c4) by shangus930 | 190,514, must be reduced to about 15,000 |
| F-14 | [F-14 Tomcat](https://sketchfab.com/3d-models/none-082e081ecea94a6aaa8c7bb72ec9136b) by Ryan.Qin | 14,271 |
| F-16 | [F-16D Block 60](https://sketchfab.com/3d-models/none-ea8edb08d79e4eafa9c794c581f88cf3) by Muhamad Mirza Arrafi | 61,543, reduce |
| SR-71 | [Sr71](https://sketchfab.com/3d-models/none-908985d8ec544638bcd661bc315597ad) by manilov.ap | 31,421, reduce |
| Su-57 | [Low poly SU-57, on Sketchfab](https://sketchfab.com/search?q=low+poly+su-57&type=models) | 5,918 |
| F/A-18 | [Boeing F/A-18E/F Super Hornet, on Sketchfab](https://sketchfab.com/search?q=F%2FA-18E%2FF+super+hornet&type=models) | 57,856, reduce |
| UH-60 | [UH-60M low poly](https://sketchfab.com/3d-models/none-854bf0feee5b42dc92ac5329976f7942) by Yi Tsung Lee | 12,606 |

Downloading needs a free Sketchfab login, which has to be a person's. **It does not block the build:** the prototype already has all 14 aircraft, the 10 weapons, the hangar, the cockpit, the people and the compound built in code, and `JetModel` lets a downloaded one drop in later. Skins are drawn by our shader, so they work on both.

## 10. The swarm

One lead session plus 13 builders, then 3 checkers. Each builder gets this file, the contracts and only its own row.

**Step A, lead alone:** project setup, `contracts.ts`, 60 Hz loop, event bus, empty stubs for every module, so the game boots from the first minute.

**Step B, 13 builders at once:**

| # | Agent | Owns | Subtasks | Done when |
|---|---|---|---|---|
| 1 | Renderer | `src/render/` | Low-res buffer, dither, outline and edge pass, toon materials, shadows, lamps, sky, quality scaling | Lab page matches the mock-up; reports frame time |
| 2 | Terrain | `src/world/` | Seeded heights, 3 maps, water, instanced trees, distance detail, arch, bridges, tunnel | Same seed gives the same heights twice; route is clear of walls |
| 3 | Flight | `src/flight/` | Section 5 model, 14 tunings, cobra, ground handling, carrier launch and landing | Script flies each jet for 60 s, within 5% of the table. Cobra works in exactly 4 jets |
| 4 | Input and cameras | `src/input/`, `src/camera/` | Mouse, keys, PS5 controller, DJI controller, setup, touch, applying key bindings, chase and cockpit cameras, missile cam | All inputs give the same `Input`, proven with recorded stick data for each; a changed key works at once; works at 844 x 390 |
| 5 | Weapons | `src/combat/` | Gun, 10 weapons, stations, flares, SAM, damage, targets | A scripted test for each weapon: hits what it should, misses what it should |
| 6 | Bots | `src/ai/` | 5 states, 3 levels, canyon following, wingman, weapon choice, cobra | Flies the canyon 5 times without crashing; ace beats easy |
| 7 | Aircraft and effects | `src/jets/`, `src/fx/` | 14 jets, skins, colour picker, hung weapons, trails, smoke, explosions, break-up, the kill moment | All 70 jet and skin pairs render; the kill matches the 6c table to within 2 frames |
| 8 | Hangar and cockpit | `src/hangar/`, `src/cockpit/` | Room, drop-in, crew, walk-out with loadout, boarding, engine start, 3D cockpit and live screens | Matches the 5 mock-up screens; cockpit readings match `JetState` |
| 9 | HUD and match screens | `src/ui/` | HUD, weapons bay, 1v1 screen, time trial list, lobby, briefing, results, touch buttons | Each of these mock-up screens exists, at 1440 x 810 and 844 x 390 |
| 10 | Online | `src/net/` | Transport, room codes, smoothing, events, reconnect | Two browser windows see each other within 2 m at 100 ms delay |
| 11 | Goggles | `src/goggles/`, `bridge/` | Goggles picture mode, head look, the small bridge program, a fake head for testing | Picture is exactly 1920 x 1080; the fake head turns the view; pulling the bridge out mid-flight does no harm |
| 12 | Sound | `src/audio/` | All of section 6e: kill layers, engines, weapons, warnings, menus, mix, music, credits file | Lab page plays every sound; 20 kills in a row never repeat a take; no crackle with 32 sounds at once |
| 13 | Menus and settings | `src/menus/` | Main menu, pause, settings, key binding screen, saving, first-flight hints, error messages, credits | Every setting changes something you can see or hear, and survives reload; the whole menu can be worked with keys only, and with a controller only |

Agents 5, 7, 8 and 12 have the most work, and most of 7 and 8 already exists in the prototype. If one finishes early, the lead hands it a subtask from those.

**Step C, lead plus 3 builders:** wire the modules together, then one agent builds `src/modes/strike.ts` (part 1), one builds the six duels and the bot fights, and one builds `src/trials/`: the 20 levels, ghosts, and the bot runs that prove each level and set its medal times. Build levels 1 to 12 first.

**Step D, 3 fresh checkers at once.** They did not write the code and they play the real game:
1. **Player:** carrier strike part 1 solo and with two browser windows, each mode start to finish, one trial from each row, and the ten "just works" checks.
2. **Phone:** touch controls, layout and frame rate at phone size.
3. **Breaker:** disconnects mid-mission, tab hidden, landing upside down, both players down at once, cobra at ground level.

The lead fixes what they find, then hands over. **Build 1 is playable here.**

**Build 2, 5 builders at once:** compound map and rooms (`src/world/compound/`), soldier movement and guns (`src/foot/`), guards (`src/ai/foot/`), raid mode with the helicopter-to-foot switch and its HUD (`src/modes/raid.ts`), and carrier strike part 2 (`src/modes/strike2.ts`, with the airfield, the two-seat F-14 and the net). Then the same three checkers. You can keep playing build 1 while it runs.

### Time

| Step | Estimate |
|---|---|
| A. Setup and contracts | 5 min |
| B. Thirteen builders in parallel | 18 to 22 min |
| C. Wiring and modes | 15 to 20 min |
| D. Checks and fixes | 15 to 20 min |
| **Build 1, jets** | **about 55 to 65 min** |
| Build 2, on foot and strike part 2 | about 45 min more |

These are estimates, not measurements. Build 1 has grown and now sits right on the one-hour limit, so use the cut list below without waiting to be asked.

If build 1 runs late, cut in this order, and add them back afterwards: trial levels 13 to 20, final-kill replay, mirrors, cruise missile steering, joust and shrinking ring, fight music, pilot face cutaways. **Never cut:** flight feel, the kill and its sound, carrier strike part 1, two-player, the walk-out, key binding, mouse and keyboard, PS5 controller, DJI controller. The goggles are an extra screen, so they never hold up the rest.

Trying the real goggles and controllers is a separate session with you there. It is not in the times above.

## 11. Finished means

- [ ] Opens from one link on a computer and a phone, no install
- [ ] Flying within 15 s of opening the link, with the walk-out set to Skip
- [ ] Both views work in every mode, switchable mid-flight
- [ ] All 14 aircraft, 5 skins, custom colours and hung weapons work and are visible to the other player
- [ ] All 10 weapons do what the table says, on every jet that can carry them
- [ ] The cobra works in 4 jets and no others, and a chasing player really does fly past
- [ ] Picking a jet drops it into the hangar; climbing in leads to a cockpit with live screens
- [ ] A real PS5 controller flies every build 1 mode over USB and Bluetooth: forward goes, centred coasts, back brakes, nothing reverses
- [ ] A real DJI FPV Remote Controller 3 finishes setup, then flies a time trial and a 1v1
- [ ] Mouse and keyboard can do every action in the game, on foot too
- [ ] Real DJI Goggles 3 show the game full screen, and turning your head looks around the cockpit
- [ ] With no goggles and no controller plugged in, nothing about them gets in the way
- [ ] Two people on two devices complete carrier strike part 1 together, launch to landing
- [ ] All six 1v1 rules and bot fights each run start to finish
- [ ] All 20 time trials have a saved bot run that finishes using normal controls; restart takes under a third of a second
- [ ] Firing a missile opens the missile cam; holding fire fills the screen; letting go gives the jet straight back
- [ ] A kill plays every step of the 6c table, looks and sounds different each time, and never slows an online match
- [ ] You can change your loadout while walking out, and the weapons on the jet change as you watch
- [ ] Every action on every device can be rebound; a clash offers a swap; prompts show the new key
- [ ] Every sound in section 6e plays, and every menu press makes one
- [ ] All ten "it just works" checks in section 6d pass
- [ ] Build 2: two people fly in, land, get out, take the target and fly home without a loading screen
- [ ] Build 2: two people play carrier strike beats 1 to 16 without a break, and the owner agrees each beat matches the film
- [ ] 60 frames a second on a laptop; at least 40 on a real phone, measured
- [ ] No console errors in a 10-minute session
- [ ] Credits screen lists every third-party asset

Tests only the two of you can do: plug in the real PS5 controller, DJI controller and goggles, and **does it feel good after five minutes?** Leave time for one tuning round on turn rate, grip and camera.

## 12. Does it compound?

It is a side project, so only partly. What carries over: a tested pattern for frozen contracts, one owner per file and fresh checkers, which works for any swarm build; and a reusable room-code module for two-player web apps.

