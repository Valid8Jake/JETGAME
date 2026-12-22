import type { HeadSample } from './head';
export const BRIDGE = 'ws://127.0.0.1:4243';
export interface HeadLink { readonly open: boolean; want(on: boolean): void }
/** Listens to the head look helper (bridge/). Tries again every two seconds, and only while it is wanted. */
export function createLink(onHead: (s: HeadSample) => void, url = BRIDGE): HeadLink {
  let ws: WebSocket | null = null, wanted = false, open = false, timer: ReturnType<typeof setTimeout> | undefined;
  const drop = () => { const w = ws; ws = null; open = false; if (w) { w.onopen = w.onmessage = w.onclose = null; w.close(); } };
  const dial = () => {
    clearTimeout(timer);
    if (!wanted || ws) return;
    try { ws = new WebSocket(url); } catch { return; /* this page may not open sockets, so there is no head look here */ }
    ws.onopen = () => { open = true; };
    ws.onclose = () => { ws = null; open = false; if (wanted) timer = setTimeout(dial, 2000); };
    ws.onmessage = (e) => {
      let m: unknown;
      try { m = JSON.parse(String(e.data)); } catch { return; }
      const s = m as Partial<HeadSample> | null;
      if (typeof s?.yaw === 'number' && typeof s.pitch === 'number' && typeof s.roll === 'number') onHead(s as HeadSample);
    };
  };
  return {
    get open() { return open; },
    want(on) { if (on === wanted) return; wanted = on; if (on) dial(); else { clearTimeout(timer); drop(); } },
  };
}
