import '@fontsource/jersey-10';
import '@fontsource/vt323';
import './ui/style.css';
import { createApp } from './engine/app';

const app = createApp(document.querySelector<HTMLCanvasElement>('#view')!, document.querySelector<HTMLElement>('#stage')!);
// ?screen=trials opens a screen directly, ?fly=canyon drops straight into free flight.
const q = new URLSearchParams(location.search);
(window as unknown as { app: typeof app }).app = app;
if (q.has('fly')) void app.play(app.freeFlight(q.get('fly') || 'islands'));
else app.go(q.get('screen') ?? (q.has('join') ? 'duel' : 'main'), Object.fromEntries(q));
