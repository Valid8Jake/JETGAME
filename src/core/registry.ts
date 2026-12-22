/**
 * Content is found by file, not by a shared list, so parallel work never edits the same index.
 * Drop a file in the folder and default-export the definition (or an array of them).
 */
export class Registry<T extends { id: string }> {
  private map = new Map<string, T>();
  constructor(readonly name: string, modules: Record<string, { default: T | T[] }>) {
    for (const [file, mod] of Object.entries(modules)) {
      for (const def of Array.isArray(mod.default) ? mod.default : [mod.default]) {
        if (!def?.id) throw new Error(`${name}: ${file} must default-export a definition with an id`);
        if (this.map.has(def.id)) throw new Error(`${name}: duplicate id "${def.id}" in ${file}`);
        this.map.set(def.id, def);
      }
    }
  }
  get(id: string): T {
    const d = this.map.get(id);
    if (!d) throw new Error(`${this.name}: unknown id "${id}"`);
    return d;
  }
  has(id: string) { return this.map.has(id); }
  all(): T[] { return [...this.map.values()]; }
}
