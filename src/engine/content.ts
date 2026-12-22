/** Finds content by file, so parallel work never edits a shared list. Add a file and it is in the game. */
import type { ModeDef, ModeId, ScreenDef } from '@/contracts';
import { Registry } from '@/core/registry';
type Mods<T> = Record<string, { default: T | T[] }>;
export const screens = new Registry<ScreenDef>('screens', {
  ...import.meta.glob('../ui/screens/*.ts', { eager: true }),
  ...import.meta.glob('../menus/screens/*.ts', { eager: true }),
} as Mods<ScreenDef>);
export const modes = new Registry<ModeDef & { id: ModeId }>('modes', {
  ...import.meta.glob('../modes/*.ts', { eager: true }),
  ...import.meta.glob('../trials/mode.ts', { eager: true }),
} as Mods<ModeDef>);
