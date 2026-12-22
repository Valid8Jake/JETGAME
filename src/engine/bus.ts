import type { Bus, GameEvent } from '@/contracts';
export function createBus(): Bus {
  const fs = new Set<(e: GameEvent, remote: boolean) => void>();
  return {
    emit(e, remote = false) { for (const f of [...fs]) f(e, remote); },
    on(f) { fs.add(f); return () => void fs.delete(f); },
  };
}
