/**
 * THE SHARED CONTRACTS. Frozen: a change here goes through the lead.
 *
 * Units: metres, seconds, radians. +Y up. An aircraft's nose points to its local -Z, right wing +X.
 * Based on section 4 of docs/BUILD-SPEC.md. Parts marked [stage 1] were added for destruction,
 * online sync and the module doors. docs/STAGE-1.md says what wins where the two differ.
 */
import type { BufferGeometry, Camera, Material, Object3D, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';

/* ------------------------------------------------------------------- ids */
export type JetId = 'f22' | 'f35' | 'f14' | 'f15' | 'f16' | 'f18' | 'a10' | 'f117' | 'sr71' | 'typhoon' | 'su35' | 'su57' | 'mig29' | 'uh60';
export type WeaponId = 'heat' | 'radar' | 'long' | 'swarm' | 'rocket' | 'tank' | 'antirad' | 'cruise' | 'laser' | 'bunker';
export type MapId = 'islands' | 'canyon' | 'snow' | 'compound' | 'strait';
export type ModeId = 'strike' | 'duel' | 'bots' | 'trial' | 'raid' | 'free' | 'halla';
export type DuelRule = 'classic' | 'guns' | 'catmouse' | 'ladder' | 'ring' | 'joust';
export type Team = 'blue' | 'red';

export interface Skin { pattern: 'plain' | 'splinter' | 'stripes' | 'digital'; main: string; second: string; tips: string }
export type GunId = 'vulcan' | 'heavy' | 'twin';
/** stations: wingtip, outer wing, inner wing, belly. No `gun` means 'vulcan'. */
export interface Loadout { jet: JetId; skin: Skin; callsign: string; stations: [WeaponId, WeaponId, WeaponId, WeaponId]; gun?: GunId }

/* ----------------------------------------------------------------- input */
/** The ONLY thing pilots, bots and touch produce in the air. */
export interface Input {
  /** -1..1, where the player wants the nose to go. +X right, +Y up (climb). */
  aimX: number; aimY: number;
  /** -1..1 manual roll, + is right, 0 = auto-bank. */
  roll: number;
  /** -1..1: above 0 = go, 0 = idle and coast, below 0 = brake. Never reverse. */
  throttle: number;
  boost: boolean; gun: boolean;
  /** True for one tick when pressed. */
  fire: boolean; swap: boolean; flare: boolean; level: boolean;
  /** Held: laser, get in. */
  use: boolean;
  /** Still holding fire: rides the missile cam. */
  fireHeld: boolean;
  /** Choose a station directly, 0 = no change. */
  pick: 0 | 1 | 2 | 3 | 4;
  /** Flying by stick, like a real jet: `roll` is how fast to roll and the bank stays where it is left, `aimY` pulls along the jet's own up, `aimX` is the rudder. Off = the jet banks and levels itself. */
  stick?: boolean;
}
/** Stays on this machine, never sent online. */
export interface ViewInput {
  view: boolean; pause: boolean; recentre: boolean; missileCam: boolean;
  lookBehind: boolean; lookTarget: boolean;
}
export type Action = keyof Input | keyof ViewInput | keyof FootInput | 'go' | 'brake' | 'rollLeft' | 'rollRight' | 'station1' | 'station2' | 'station3' | 'station4';
/** 'KeyW', 'Mouse0', 'WheelUp', 'Pad7', 'Pad5+hold', 'Axis1-' */
export type Binding = { code: string; hold?: boolean };
export type DeviceId = 'mouse' | 'ps5' | 'dji' | 'pad' | 'touch';
export type Bindings = Record<DeviceId, Record<'air' | 'foot', Partial<Record<Action, [Binding | null, Binding | null]>>>>;
export interface Device { id: DeviceId; name: string; connected: boolean; lastUsed: number; read(out: Input, view: ViewInput): void; readFoot(out: FootInput): void }
/** From the goggles. Moves the camera only, never the jet. */
export interface HeadPose { live: boolean; yaw: number; pitch: number; roll: number }
/** [stage 1] DJI goggles, made by src/goggles. The engine reads these every frame, so change them in place. */
export interface Goggles {
  /** Goggles picture: 960 x 540, cockpit view, read-outs in the middle 80%, no camera shake. */
  on: boolean;
  /** Keep the horizon steady instead of rolling with the jet. */
  steady: boolean;
  /** Radians. +yaw looks left, +pitch looks up, +roll tips left. live false eases the view back to the front. */
  pose: HeadPose;
  /** Called when the player presses re-centre. */
  recentre(): void;
}

/* ------------------------------------------------------------------ jets */
export interface JetState {
  id: string; team: Team; loadout: Loadout;
  pos: Vector3; quat: Quaternion; vel: Vector3;
  /** speed m/s, g load factor, boost and hull 0..100 */
  speed: number; g: number; boost: number; hull: number;
  ammo: [number, number, number, number];
  /** Selected station, 0-3. */
  station: number; flares: number;
  /** 0 = off, else seconds since it started. */
  cobra: number;
  /** progress 0..1, 1 = locked */
  lock: { targetId: string | null; progress: number };
  threat: boolean; alive: boolean; onDeck: boolean;
  /** [stage 1] Seconds of protection left after a respawn, 0 = none. Modes set it, the engine counts it down. Above 0: weapon hits do nothing and nobody can lock this jet. Crashing still counts. */
  safe: number;
  /** [stage 1] Wheels down. Modes set it for launch and landing. They also show whenever onDeck is true. */
  gear: boolean;
  noseWheel: boolean; hook: boolean; backSeat: string | null;
  /** [stage 1] False on jets another machine flies: never step those, only smooth them. */
  local: boolean;
  /** [stage 1] Flown by a Pilot on the machine that owns it. */
  bot: boolean;
  /** [stage 1] Last input applied, so views can move control surfaces and burners. */
  input: Input;
  /** [stage 1] Smoothed pose for drawing, written by the engine every frame. Views read these. */
  viewPos: Vector3; viewQuat: Quaternion;
}
/** One row of the flight table in BUILD-SPEC section 5. */
export interface JetSpec {
  id: JetId; name: string;
  /** m/s */
  cruise: number; boost: number;
  /** deg/s */
  turn: number;
  hull: number;
  /** Per station, both sides together. */
  rounds: number;
  cobra: boolean; grip: number; heli: boolean;
  /** Hangar bars 0-6 from the design: Speed, Turn, Armour, Weapons. */
  bars: [number, number, number, number];
  knownFor: string;
  /** Metres. */
  halfSpan: number; length: number;
  /** [stage 1] Row in public/art/hangar-jets.png. */
  row: number;
  /** [stage 1] Can be flown in stage one; the rest show as locked. */
  stage1: boolean;
  /** Optional multipliers for the "known for" traits; 1 when absent. */
  traits?: { lockTime?: number; longRange?: number; boostRefill?: number; boostDrain?: number; samRange?: number; gunGround?: number; climb?: number };
}
export interface JetModel { root: Object3D; setSkin(s: Skin): void; setBurn(v: number): void; wingtips: Vector3[]; nozzles: Vector3[];
  /** [stage 1] Eight hardpoints, left then right for each station. */
  hardpoints: Vector3[];
  /** [stage 1] Hang the weapons that are still aboard. */
  setStores?(stations: Loadout['stations'], ammo: JetState['ammo']): void;
  setGear?(down: boolean): void;
  /** [stage 1] Separate copies for the break-up in the kill. */
  pieces?(): Object3D[];
}

/* ----------------------------------------------------------- destruction */
/**
 * [stage 1] The only way the world is ever changed. A Boom is plain numbers. Applying the same list
 * in `seq` order gives the same craters, fallen trees and broken buildings on every machine, so only
 * these are sent online, never the results. How it syncs: docs/STAGE-1.md, "Destruction".
 */
export interface Boom {
  /** Given by the host, 1, 2, 3... Never set it yourself: call game.boom(). */
  seq: number;
  /** blast = crater, trees, blocks. clip = a wing or body hits trees or thin blocks, no crater. */
  kind: 'blast' | 'clip';
  x: number; y: number; z: number;
  /** Metres. */
  radius: number;
  /** Crater depth, 0 = air burst, 1 = normal, 2 = bunker buster. */
  dig: number;
  /** Breaks every block whose strength is at or below this. 1 glass or wood, 2 brick, 3 concrete, 5 bunker. */
  power: number;
  by: string;
}
export interface BlockDef {
  /** Centre and full size, metres, local to the structure. */
  pos: [number, number, number]; size: [number, number, number];
  color: string; strength: number;
  /** Rests on the ground. A block with no unbroken path to an anchored block falls. */
  anchor?: boolean;
  /** Lit window or lamp. */
  glow?: boolean;
}
/** A building, bridge, arch, tunnel, tower, boat or ship, made of blocks that break one by one. */
export interface StructureDef { id: string; blocks: BlockDef[] }
export interface StructurePlacement {
  /** Unique in the level, e.g. 'bridge-1'. */
  id: string; def: StructureDef; x: number; y: number; z: number; yaw: number;
}
export interface Broken {
  /** Trees that fell, for the effects. */
  trees: { x: number; y: number; z: number; height: number; color: string }[];
  /** `fell` = lost its support rather than being hit. */
  blocks: { structure: string; index: number; pos: Vector3; size: [number, number, number]; color: string; fell: boolean }[];
  /** True if ground was dug. */
  ground: boolean; water: boolean;
}

/* ----------------------------------------------------------------- world */
export interface LevelSpec {
  map: MapId; seed: number;
  /** Route the ground must leave clear. The canyon and snow valley are carved along it. */
  route?: Vector3[];
  /** Half-width kept clear around the route, metres. */
  routeWidth?: number;
  night?: boolean;
  /** Placed on top of the map's own structures. */
  structures?: StructurePlacement[];
}
export interface Hit { pos: Vector3; normal: Vector3; what: 'ground' | 'water' | 'tree' | 'block'; dist: number; structure?: string }
/** [raid] One standing block. Centre in the world, half sizes along its own axes, turned by yaw (cos, sin). World offset (x, z) to its own axes: (x * cos - z * sin, x * sin + z * cos). */
export interface SolidBox { x: number; y: number; z: number; hx: number; hy: number; hz: number; cos: number; sin: number; strength: number; structure: string; index: number }
export interface World {
  scene: Scene; map: MapId;
  /** [stage 1] */
  spec: LevelSpec; look: MapLook;
  /** Ground or water surface, craters included. */
  height(x: number, z: number): number;
  /** [stage 1] Ground only, craters included, ignoring water. */
  ground(x: number, z: number): number;
  /** [stage 1] Water level, or null. */
  water: number | null;
  normal(x: number, z: number, out: Vector3): Vector3;
  spawn(team: Team, index: number): { pos: Vector3; quat: Quaternion };
  /** Canyon centre line or gate path. */
  route: Vector3[];
  /** [stage 1] First thing a sphere of `radius` hits going from a to b. The one collision test everyone uses. */
  sweep(a: Vector3, b: Vector3, radius: number): Hit | null;
  /** [raid] Every whole block that touches the ball at x, y, z. For walking: a capsule against boxes. Fast enough for 20 calls a tick. The box is reused, copy what you keep. */
  near(x: number, y: number, z: number, radius: number, each: (b: SolidBox) => void): void;
  /** [stage 1] Apply one Boom. Only the engine calls this. Must be deterministic. */
  apply(b: Boom): Broken;
  /** [stage 1] Undo every Boom. Only the engine calls this: use game.resetWorld(). */
  reset(): void;
  /** [stage 1] How much of a structure still stands, 0..1. 0 if it does not exist. */
  standing(structureId: string): number;
  update(dt: number, cam: Camera): void; dispose(): void;
}
/** [stage 1] One map. A file in src/world/maps/ default-exports it. */
export interface MapDef {
  id: MapId; name: string;
  create(spec: LevelSpec): MapData;
}
export interface MapData {
  /** Undamaged ground. Pure, seeded and fast: called tens of thousands of times a second. */
  base(x: number, z: number): number;
  water: number | null;
  look: MapLook;
  trees: TreeKind[];
  /** Metres between tree slots. One tree at most per slot. */
  treeCell: number;
  /** Chance 0..1 of a tree at a spot and which kind. slope 0 flat .. 1 vertical. Must be pure. */
  treeAt(x: number, z: number, h: number, slope: number): { chance: number; kind: number };
  structures: StructurePlacement[];
  spawn(team: Team, index: number): { x: number; z: number; alt: number; yaw: number };
}
export interface TreeKind { id: string; geometry(): BufferGeometry; colors: string[]; height: [number, number]; /** Crown radius / height */ crown: number }
export interface MapLook {
  /** GLSL body of `vec3 ground(vec3 p, vec3 n)`. Helpers: vnoise(vec2), fbm(vec2), hash(vec2). */
  groundGLSL: string;
  /** [stage 2] Optional GLSL that paints whole blocks, such as blotchy plaster: change `col`, read `wp` (world), `lp` (-0.5..0.5 in the block), `n`. Same helpers. It runs on every unlit block on the map, so pick yours out by colour or place. */
  blockGLSL?: string;
  water: { deep: string; mid: string; glint: string };
  /** Horizon first, overhead last; four colours. */
  sky: [string, string, string, string];
  cloudLight: string; cloudDark: string;
  /** Cover, 0..1: wisps overhead, bank on the horizon. */
  wisps: number; bank: number;
  /** Big round clouds you can fly through, about how many in sight. Default 0. */
  puffs?: number;
  sunDir: [number, number, number]; sun: string; sunSize: number; sunPower: number;
  /** Colour in full shade. Purple or blue, never black. */
  shade: string;
  fog: string; fogNear: number; fogFar: number;
}

export interface Target { id: string; kind: 'jet' | 'sam' | 'radar' | 'truck' | 'ship' | 'bunker'; team: Team; pos: Vector3; radius: number; hull: number;
  /** [stage 1] Dies when this structure is under 40% standing. */
  structure?: string;
}

/* ---------------------------------------------------------------- events */
export type GameEvent =
  | { t: 'fire'; by: string; weapon: 'gun' | 'sam' | WeaponId | FootWeapon; id: string; pos: number[]; dir: number[]; target?: string }
  | { t: 'hit'; target: string; by: string; dmg: number; pos: number[]; weapon?: string }
  | { t: 'down'; target: string; by: string; weapon: string; dist: number; pos: number[]; streak: number }
  /** Every missile ends with exactly one of these. */
  | { t: 'gone'; id: string; why: 'hit' | 'flare' | 'ground' | 'missed'; pos: number[] }
  | { t: 'lase'; by: string; target: string; on: boolean }
  | { t: 'flare'; by: string }
  | { t: 'gate'; by: string; n: number; time: number }
  /** `at` is the host's game time when it began. */
  | { t: 'stage'; name: string; at?: number }
  | { t: 'spawn'; id: string; pos: number[]; quat: number[] }
  | { t: 'cobra'; by: string }
  /** [stage 2] The owner says where a hand-steered missile is, about 5 times a second. */
  | { t: 'steer'; id: string; pos: number[]; dir: number[] }
  | { t: 'score'; blue: number; red: number }
  /** [stage 1] A machine asks for damage to the world. Only the host acts on it. */
  | { t: 'boomAsk'; boom: Boom }
  /** [stage 1] The host orders it. Everyone, host included, applies it. */
  | { t: 'boom'; boom: Boom }
  /** [stage 1] This machine only, never sent: what the last boom broke. Effects and sound listen here. */
  | { t: 'broken'; boom: Boom; broken: Broken }
  /** [raid] Someone on foot went down. Never `down`: that one plays the jet kill. */
  | { t: 'fell'; target: string; by: string; weapon: string; head: boolean; pos: number[] }
  /** [raid] The few things a raid needs besides stage, fire, hit, down and boom. Sent reliably to the other machine. */
  | { t: 'raid'; do: RaidDeed; id: string; by: string; pos?: number[]; yaw?: number; at?: number }
  | { t: 'end'; result: 'win' | 'lose'; stats: Record<string, number> };
/** `remote` is true for events that arrived from the other machine: apply them, never send them on. */
export interface Bus { emit(e: GameEvent, remote?: boolean): void; on(f: (e: GameEvent, remote: boolean) => void): () => void }

/* ------------------------------------------------------------------ game */
export type Phase = 'menu' | 'hangar' | 'play' | 'results';
export interface Shot { id: string; weapon: string; by: string; target?: string; pos: Vector3; vel: Vector3 }
export interface HudMarker { pos: Vector3; label: string; colour: string; /** Bracket size in design pixels, default 46 */ size?: number; id?: string }
export interface HudModel {
  title?: string; sub?: string; alert?: string; markers: HudMarker[];
  /** [stage 1] Colours default to the design's for each slot. */
  titleColour?: string; subColour?: string;
  topLeft?: string[];
  /** Split boxes, top right. */
  parts?: { name: string; value: string; colour?: string }[];
  meter?: { label: string; value: number; colour: string };
  hint?: string;
  /** [raid] Speed, boost, weapon and hull panels away: the player is on foot. */
  hideFlight?: boolean;
  hideWeapons?: boolean;
}
export interface Mode {
  start(g: Game): void; tick(dt: number): void; stop(): void;
  hud(): HudModel;
  /** [stage 1] Scenery the mode draws itself: gates, ghosts, rings. */
  scenery?: Object3D;
  /** [stage 1] Every drawn frame, after the tick. */
  frame?(dt: number): void;
  /** [raid] True while this machine's player is on foot. The engine then reads `game.footInput` instead of flying, and hides the cockpit. */
  readonly onFoot?: boolean;
  /** [raid] Move this local jet yourself for this tick, instead of src/flight. Return false to leave it to src/flight. */
  fly?(s: JetState, dt: number): boolean;
  /** [raid] Every drawn frame, after the camera rig. Return true if you placed the camera. */
  eye?(camera: PerspectiveCamera, dt: number): boolean;
}
/** [stage 1] A file in src/modes/ or src/trials/ default-exports one of these. */
export interface ModeDef {
  id: ModeId;
  /** World to build before start(). Must give the same answer on both machines for the same setup. */
  level(setup: MatchSetup): LevelSpec;
  create(setup: MatchSetup): Mode;
}
/** [stage 1] Everything both machines agree on before a match starts. Plain JSON: the host sends it. */
export interface MatchSetup {
  mode: ModeId; map: MapId; seed: number;
  rule?: DuelRule; trial?: number;
  players: { id: string; team: Team; loadout: Loadout; bot: boolean }[];
  /** Id of this machine's player. Differs per machine. */
  me: string;
}
export interface Game {
  phase: Phase; settings: Settings; sound: Sound; shots: Map<string, Shot>; rule?: DuelRule; soldiers: Map<string, Soldier>;
  world: World; me: JetState; jets: Map<string, JetState>; targets: Map<string, Target>;
  bus: Bus; time: number; isHost: boolean;
  /** [stage 1] */
  setup: MatchSetup; fx: Fx; online: boolean;
  /** [raid] What this machine's player is pressing on foot, refreshed every tick while mode.onFoot. */
  footInput: FootInput;
  /** [raid] Extra state a mode wants sent 20 times a second to the other machine, and whole to a player who rejoins. Plain JSON; single updates may get lost. Set it in start(). */
  wire?: { pack(whole: boolean): unknown; read(data: unknown, time: number, whole: boolean, /** With whole: this machine also takes its own people from the host, after a reload or when a bot had the seat. */ own?: boolean): void };
  /** [stage 1] Damage the world. Works on any machine; the host puts it in order. */
  boom(b: Omit<Boom, 'seq'>): void;
  /** [stage 1] Every Boom applied so far, in order. Sent whole to a player who rejoins. */
  booms: Boom[];
  /** [stage 1] Mend the whole world at once and forget every Boom, for a quick restart. Does nothing online. */
  resetWorld(): void;
  /** [stage 1] Add a jet. Bots get a Pilot from src/ai on the machine that owns them. */
  addJet(o: { id: string; team: Team; loadout: Loadout; bot?: boolean; local?: boolean; skill?: Settings['difficulty'] }): JetState;
  removeJet(id: string): void;
  /** [stage 1] The model being drawn for a jet, for replays and close-ups. */
  model(id: string): JetModel | null;
  /** [stage 1] Put a jet back in the air, full hull, boost and stores. */
  respawn(id: string, pos: Vector3, quat: Quaternion, speed: number): void;
  /** [stage 1] World speed for the kill moment. Ignored online. */
  timeScale: number;
  /** [stage 2] This player's aim while they ride a missile full screen, otherwise null. The jet flies itself meanwhile. */
  ride?: { x: number; y: number } | null;
  /** [stage 1] Same object as app.goggles. Cameras check it for shake and the steady horizon. */
  goggles?: Goggles;
  /** [stage 1] Rules a mode can change for everyone at any time. Wind is added to where jets go, m/s. */
  rules: { boostRefill: boolean; brake: boolean; groundAssist: boolean; wind: Vector3;
    /** Once rolled past 90 degrees the jet settles upside down instead of rolling upright. Aim is then relative to the jet: +X its right wing, +Y its canopy. */
    holdInverted: boolean };
  /** [stage 1] Leave the match and open a screen. */
  finish(screen: string, params?: Record<string, unknown>): void;
}

/* --------------------------------------------------------------- effects */
/** [stage 1] Smoke and fire are stippled round puffs, never alpha blended. */
export interface Fx {
  puff(o: { pos: Vector3; vel?: Vector3; size: number; grow?: number; life: number; colour: string; lit?: boolean }): void;
  explosion(pos: Vector3, size: number): void;
  ring(pos: Vector3, size: number, life: number): void;
  chunks(pos: Vector3, vel: Vector3, colour: string, size: number, count: number): void;
  shake(amount: number): void;
  flash(amount: number): void;
  update(dt: number, cam: Camera): void;
  dispose(): void;
}

/* ----------------------------------------------------------------- sound */
/** Names are the tables in BUILD-SPEC section 6e, listed in src/audio/ids.ts. Unknown names do nothing. */
export type SoundId = string;
export interface Sound {
  play(id: SoundId, o?: { pos?: Vector3; gain?: number; pitch?: number }): void;
  loop(id: SoundId, on: boolean, o?: { gain?: number; pitch?: number }): void;
  duck(group: string, db: number, ms: number): void;
  unlock(): Promise<void>;
  /** [stage 1] Every frame: listener pose, engine, wind, other jets. g is null in menus. */
  update(dt: number, g: Game | null, cam: Camera): void;
}

/* ---------------------------------------------------------------- trials */
export type TrialRule = 'ceiling' | 'night' | 'wind' | 'inverted' | 'noBrake' | 'gateBoost' | 'chase' | 'oneTouch';
export interface TrialLevel { n: number; name: string; tier: 0 | 1 | 2 | 3 | 4; map: MapId; seed: number; gates: { pos: Vector3; dir: Vector3; radius: number; roll?: number }[]; laps: number; rules: TrialRule[]; medals: { bronze: number; silver: number; gold: number; purple: number } }

/* -------------------------------------------------------------- settings */
export interface Settings { v: 1; difficulty: 'easy' | 'normal' | 'ace'; aimHelp: 0 | 1 | 2; missileCam: 'off' | 'corner' | 'full'; killSlow: boolean; invertY: boolean; autoLevel: boolean; hints: boolean; volume: Record<string, number>; pixels: 'chunky' | 'fine'; fps: 0 | 60 | 120; shake: number; flash: 'soft' | 'full'; palette: 'normal' | 'cb'; hudSize: 0 | 1 | 2; subtitles: boolean; speedLines: boolean; bindings: Bindings }
/** [stage 1] Everything else kept on this device. */
export interface Profile {
  v: 1; callsign: string; loadout: Loadout; settings: Settings;
  /** Named loadouts, and which one is in use. `loadout` is always a copy of that one. */
  saved?: { at: number; list: { name: string; loadout: Loadout }[] };
  /** Best time and ghost per trial id. */
  trials: Record<string, { best: number; jet: JetId; splits: number[]; ghost?: number[] }>;
}

/* ---------------------------------------------------------------- online */
export interface Transport {
  /** Returns the 4-letter code. */
  host(): Promise<string>;
  join(code: string): Promise<void>;
  send(msg: unknown, reliable: boolean): void;
  onMessage(f: (m: unknown) => void): void; onClose(f: () => void): void;
  /** [stage 1] */
  close(): void;
}
/** [stage 1] Two-player link that outlives screens and matches. */
export interface Session {
  role: 'solo' | 'host' | 'guest';
  state: 'idle' | 'waiting' | 'connected' | 'lost';
  code: string | null;
  /** This player's id: 'p1' for host or solo, 'p2' for guest. */
  me: string;
  /** The friend, once connected. */
  mate: { id: string; callsign: string; loadout: Loadout; ready: boolean } | null;
  host(): Promise<string>; join(code: string): Promise<void>; leave(): void;
  setReady(l: Loadout, ready: boolean): void;
  /** Host only: send the setup; both machines then get onStart. */
  start(setup: MatchSetup): void;
  onStart(f: (s: MatchSetup) => void): () => void;
  onChange(f: () => void): () => void;
  /** Guest: the host started while the open screen has no onStart, such as Loadout or Settings. The engine flies along. */
  onStray?(f: (s: MatchSetup) => void): void;
  /** [stage 1] Last thing in every 60 Hz tick of a match. Moves the remote jets. */
  tick?(dt: number): void;
  /** Bridge a running match: sends local jets and events, applies remote ones. */
  attach(g: Game): () => void;
}

/* ------------------------------------------------------------- the doors */
/** [stage 1] Each module exports exactly these from its index.ts. The engine imports nothing else. */
export interface RenderPass { scene: Scene; camera: PerspectiveCamera }
export interface GameRenderer {
  /** The 3D picture, on `canvas`. `inset` is the missile cam, drawn top right. */
  render(main: RenderPass, inset?: RenderPass | null): void;
  resize(cssWidth: number, cssHeight: number): void;
  apply(s: Settings): void;
  /** Hand over the map's sun, shade and fog. */
  setLook(look: MapLook, night: boolean): void;
  /** Up to 8 coloured lamps for hangar, deck and night. */
  setLamps(lamps: { pos: Vector3; colour: string; range: number; power: number }[]): void;
  flash(amount: number): void;
  /** [stage 1] 960 x 540 whatever the window, which doubles exactly on the goggles. */
  setGoggles(on: boolean): void;
  /** Average frame time in ms and internal size. */
  stats(): { ms: number; w: number; h: number };
  dispose(): void;
}
/** Shared toon material. `id` above 0 draws the 1 px ink outline round everything with that id. */
export interface ToonOptions { color?: string; vertexColors?: boolean; id?: number; glow?: number; rim?: number; flat?: boolean; doubleSide?: boolean; /** GLSL that may change `vec3 col` using `vec3 lp` (local pos), `vec3 wp`, `vec3 n`. */ surface?: string; /** GLSL run in the vertex shader, may move `vec3 wp` (world pos). `vec3 origin` is the instance's own place. */ vertex?: string; uniforms?: Record<string, { value: unknown }>; shadow?: boolean }
export type MakeToon = (o: ToonOptions) => Material;

export interface InputHub {
  devices: Device[]; active: DeviceId;
  /** Read this machine's player once per sim tick. One-tick flags are consumed. */
  read(out: Input, view: ViewInput): void;
  /** [raid] The same on foot, with the foot bindings. Called instead of read(). Call one or the other each tick. */
  readFoot(out: FootInput, view: ViewInput): void;
  /** Capture the mouse while flying, free it on pause. */
  capture(on: boolean): void;
  apply(s: Settings): void;
  vibrate(strong: number, weak: number, ms: number): void;
  /** Resolves with the next key, button or stick push. For the binding screen. */
  listen(device: DeviceId, signal: AbortSignal): Promise<Binding>;
  /** Name to show in a prompt, e.g. "E", "Cross". */
  prompt(a: Action): string;
  dispose(): void;
}
export interface CameraRig {
  camera: PerspectiveCamera; view: 'chase' | 'cockpit';
  /** Missile cam, when open. `full` = fills the screen. */
  missile: { camera: PerspectiveCamera; full: boolean } | null;
  update(dt: number, g: Game, view: ViewInput, head: HeadPose | null): void;
  shake(amount: number): void;
  /** [stage 1] True keeps the last picture on screen: the freeze in the kill, without slowing the match. */
  hold?: boolean;
  /** Snap instead of easing, after a spawn. */
  cut(): void;
}
/** Runs guns, missiles, bombs, flares, SAMs, locks and damage. */
export interface Combat { tick(dt: number): void; frame(dt: number): void; dispose(): void }
export interface Pilot { think(g: Game, me: JetState, dt: number, out: Input): void }
export interface Cockpit { root: Object3D; update(dt: number, g: Game): void; dispose(): void }
export interface Hud { update(dt: number, g: Game, m: HudModel, rig: CameraRig, hub: InputHub): void; dispose(): void }

/** [stage 1] A file in src/ui/screens/ or src/menus/screens/ default-exports one. */
export interface ScreenDef {
  id: string;
  /** Fill `root`, a 1440 x 810 stage the app scales to fit. Use the design's pixel values. Return a cleanup. */
  mount(root: HTMLElement, app: App, params: Record<string, unknown>): void | (() => void);
}
/** [stage 1] Params for go('results', ...). Modes fill this in; one results screen shows them all. */
export interface ResultsParams {
  won: boolean; title: string; sub: string;
  /** Column heads, one or two players. */
  heads: string[];
  rows: { label: string; values: string[] }[];
  best?: string;
  /** Extra button beside "again", e.g. next level. */
  next?: { label: string; screen: string; params?: Record<string, unknown> };
}
export interface App {
  profile: Profile; session: Session; sound: Sound; input: InputHub; renderer: GameRenderer; goggles: Goggles;
  go(screen: string, params?: Record<string, unknown>): void;
  /** One step back. */
  back(): void;
  /** Build the level and fly. */
  play(setup: MatchSetup): Promise<void>;
  /** The match in progress, or null. */
  game: Game | null;
  pause(on: boolean): void;
  /** Same match again, straight away. */
  restart(): void;
  quit(): void;
  save(): void;
}

/* --------------------------------------------------------------- on foot */
export type FootWeapon = 'rifle' | 'pistol' | 'grenade' | 'charge';
export interface FootInput {
  /** -1..1, + is right and forward. */
  moveX: number; moveY: number;
  /** Stick, -1..1, + is right and up. The soldier turns this into a turning speed. */
  lookX: number; lookY: number;
  /** Radians to turn this tick, from the mouse or a thumb, speed already in. + is right and up. Add it to what lookX and lookY give. */
  turnX: number; turnY: number;
  sprint: boolean; crouch: boolean; aim: boolean; shoot: boolean;
  /** True for one tick when pressed. */
  jump: boolean; reload: boolean; swap: boolean; grenade: boolean;
  /** Held. */
  use: boolean;
  /** [raid] 1 rifle, 2 pistol, 3 grenade, 4 charge, 0 no change. */
  pick: 0 | 1 | 2 | 3 | 4;
}
/** Everyone on foot, players, partner, guards and the target, lives in game.soldiers. */
export interface Soldier {
  /** Never the id of a jet or target: players are '<player id>-foot', the bot partner 'mate-foot'. */
  id: string; team: Team;
  /** Feet. */
  pos: Vector3;
  /** 0 looks along -Z, + turns left, as in three.js. pitch + is up. */
  yaw: number; pitch: number; vel: Vector3;
  /** 0..100 */
  health: number; weapon: FootWeapon; ammo: number; spare: number; grenades: number; charges: number; crouch: boolean; aiming: boolean;
  /** Standing and able to act. */
  alive: boolean;
  /** Room id, or null outdoors. */
  inside: string | null;
  /** [raid] */
  kind: 'player' | 'mate' | 'guard' | 'tower' | 'target';
  /** [raid] Moved and hurt by this machine. Guards, target and bot partner: the host. */
  local: boolean;
  /** [raid] For drawing: 0 calm, 1 looking for you, 2 fighting. */
  mood: 0 | 1 | 2;
  /** [raid] Seconds since they went down, 0 = up. A blue soldier can be picked up for 20 s. */
  down: number;
  /** [raid] Seconds of reload left, 0 = ready. */
  reload: number;
  onGround: boolean;
  /** [raid] In a helicopter: its jet id. Not drawn, not hit, not stepped. */
  riding: string | null;
  /** [raid] Smoothed pose for drawing. src/raid writes it for everyone, every frame. */
  viewPos: Vector3; viewYaw: number;
}
/** [raid] out/in: left or boarded a helicopter. alarm: the guards know. pickup: helped a partner up. file: took the papers. jets: called the air strike. */
export type RaidDeed = 'out' | 'in' | 'alarm' | 'pickup' | 'file' | 'jets';
