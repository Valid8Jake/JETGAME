import type { App } from '@/contracts';
/**
 * The running app, for the few things that need more than keys: menu sounds, pausing when a controller drops out, the gun on touch.
 * main.ts puts it on the window. Null in tests and before the start.
 */
export const host = (): App | null => (globalThis as { app?: App }).app ?? null;
