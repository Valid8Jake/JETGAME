import { Group } from 'three';
import type { Cockpit, JetId } from '@/contracts';
/** STUB for builder 8: an empty cockpit. */
export function createCockpit(_jet: JetId): Cockpit { return { root: new Group(), update() {}, dispose() {} }; }
