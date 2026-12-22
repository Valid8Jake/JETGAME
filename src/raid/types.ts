/**
 * Shared types for the compound raid. Raid mode (src/modes/raid.ts, src/raid/) owns this file.
 *
 * Who owns what
 *   map      src/world/compound/, src/world/maps/compound.ts   exports SITE from src/world/compound/index.ts
 *   soldier  src/foot/          own movement, guns, first-person camera and gun, health and ammo panels
 *   guards   src/ai/foot/       guards, target, bot partner, and drawing every body seen from outside
 *   mode     src/raid/, src/modes/raid.ts   stages, helicopter, getting in and out, objective HUD, wire
 *
 * Online, one rule: whoever OWNS a soldier (`local`) moves it and takes its health off. The host owns guards, target
 * and bot partner; each machine owns its player. Whoever FIRED decides the hit and emits
 *   { t: 'fire', by, weapon, id, pos, dir }  for every shot, for sound and muzzle flash everywhere
 *   { t: 'hit', target, by, dmg, pos, weapon }  the owner of `target` then lowers health
 *   { t: 'fell', target, by, weapon, head, pos }  from the owner at 0 health; every machine then sets alive = false, health = 0 on it
 * Soldier poses, health and mood go over the wire from src/raid: nobody else sends anything.
 * Walls, doors, crates and glass change only through game.boom().
 */
import type { Object3D, PerspectiveCamera } from 'three';
import type { FootInput, Game, LevelSpec, Soldier } from '@/contracts';

export type P3 = [x: number, y: number, z: number];
/** yaw as in three.js: 0 looks along -Z, + turns left. */
export interface Spot { x: number; y: number; z: number; yaw: number }

/* --------------------------------------------------------------- the place */
export interface Doorway extends Spot {
  id: string;
  /** Its own small structure, blocks of strength 2, every one anchored. Open means world.standing(structure) < 0.5. Walls are 3 or more, glass and lamps 1. */
  structure: string;
  width: number; height: number;
  /** Where two people wait, left and right of the door on the outside. */
  stacks: [Spot, Spot];
}
export interface Room { id: string; name: string; min: P3; max: P3; lamp?: P3 }
export interface Post extends Spot {
  /** 'guard-1' to 'guard-8' in the yard, 'tower-1' to 'tower-3', 'inside-1' to 'inside-5', 'target'. */
  id: string;
  kind: 'yard' | 'tower' | 'room' | 'target';
  /** Room id when indoors. */
  room?: string;
  /** Walks round these, feet positions. */
  route?: P3[];
  /** Platform they stand on: when it falls, so do they. */
  structure?: string;
}
/** Walkable points and the straight walks between them. Links through a door name it: closed until it is broken. */
export interface NavGraph { points: P3[]; links: { a: number; b: number; door?: string }[] }
export interface RaidSite {
  level: LevelSpec;
  /** Height of the yard. The ground is flat at this height inside the walls and 12 m outside them. */
  ground: number;
  /** Inside faces of the outer wall, and its top. */
  walls: { minX: number; maxX: number; minZ: number; maxZ: number; top: number };
  /** Helicopter's way in through the valley. Starts about 3 km out, ends over the yard. */
  approach: P3[];
  /** Two helicopters start here, in the air. */
  starts: [Spot, Spot];
  /** Clear circles of 11 m radius. */
  pads: [Spot, Spot];
  /** 'front' is the main double door; then one for each room. */
  doors: Doorway[];
  rooms: Room[];
  /** Id of the room the target is in. */
  office: string;
  /** On the desk: the papers to take. */
  desk: P3;
  /** Middle of the main building's roof, where the jets' bombs land. */
  roof: P3;
  posts: Post[];
  /** Places to crouch behind: stand here, facing the yard. */
  cover: Spot[];
  nav: NavGraph;
  /** Main building's structure ids. */
  building: string[];
}

/* ------------------------------------------------------------- the modules */
/** src/ai/foot/index.ts exports createGuards and createSoldierViews. */
export interface GuardsOptions { site: RaidSite; seed: number; skill: 'easy' | 'normal' | 'ace'; /** Ids of blue soldiers the host's bots play. Raid mode adds the Soldier entries for blue. */ mates: string[] }
export interface Guards {
  /** Host only, 60 Hz. Thinks and moves everyone in it who is `local`. Does nothing for a soldier who is `riding`. */
  tick(dt: number): void;
  /** Everyone knows. */
  alarm(): void;
  /** What the bot partner should do. `go` walks there and holds, `follow` stays near and helps, `board` runs to the point and waits. */
  order(mate: string, o: { do: 'follow'; who: string } | { do: 'go' | 'board'; at: Spot }): void;
  /** Guest of a match whose host left: start thinking for soldiers that just became local. */
  adopt(): void;
  dispose(): void;
}
export type CreateGuards = (g: Game, o: GuardsOptions) => Guards;
/** Draws every soldier in g.soldiers except the one named in `skip` and those `riding`. From viewPos, viewYaw, pitch, vel, crouch, mood, weapon, down. */
export interface SoldierViews { root: Object3D; frame(dt: number, skip: string | null): void; dispose(): void }
export type CreateSoldierViews = (g: Game) => SoldierViews;

/** Something to walk up to. */
export interface Usable {
  id: string; pos: P3; reach: number;
  /** After the key's name: 'Breach', 'Take the papers'. */
  label: string;
  /** Seconds to hold, 0 = a press. */
  hold: number;
  /** Runs on the machine of the player who did it. */
  done(by: Soldier): void;
}
/** src/foot/index.ts exports createFoot. */
export interface FootOptions { site: RaidSite; /** Asked every tick. The soldier picks the nearest in reach and in front. */ uses(): Usable[] }
export interface Foot {
  /** Put this machine's player on their feet, armed, or move them. Fills game.soldiers. `id` is '<player id>-foot'. */
  spawn(id: string, at: Spot): Soldier;
  /** 60 Hz, this machine's player only. */
  tick(dt: number, input: FootInput): void;
  /** Every drawn frame. Draws the gun in hand and, when `camera` is given, places it at the player's eye. */
  frame(dt: number, camera: PerspectiveCamera | null): void;
  /** Where the eye would be now: the end of the glide out of the helicopter. */
  eye(): { pos: P3; yaw: number; pitch: number };
  /** Hold the gun and read input. False during glides and in the air. */
  active: boolean;
  /** Text at a usable or a partner on the ground: 'E Breach'. '' when there is nothing. */
  prompt(): string;
  /** More rifle rounds, up to what you start with. */
  rounds(n: number): void;
  /** Health, ammo, crosshair, hit marks from Raid3 to Raid5. Raid mode puts it on the stage. */
  hud: HTMLElement;
  dispose(): void;
}
export type CreateFoot = (g: Game, o: FootOptions) => Foot;
/** A fresh soldier with everything filled in. Exported by src/raid/index.ts as newSoldier. */
export type NewSoldier = (o: { id: string; team: Soldier['team']; kind: Soldier['kind']; at: Spot; local: boolean }) => Soldier;
