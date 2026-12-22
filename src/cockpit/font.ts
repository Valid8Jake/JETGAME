/** The panel's own 4 x 7 pixel letters, so small screen text stays sharp in the low-resolution picture. One hex digit per row. */
const G: Record<string, string> = {
  A: '699F999', B: 'E99E99E', C: '6988896', D: 'E99999E', E: 'F88E88F', F: 'F88E888', G: '698B996', H: '999F999', I: 'E44444E', J: '1111996', K: '99ACA99', L: '888888F', M: '9FF9999', N: '9DDBB99',
  O: '6999996', P: 'E99E888', Q: '69999B7', R: 'E99ECA9', S: '788611E', T: 'E444444', U: '9999996', V: '9999966', W: '9999FF9', X: '9996999', Y: '9997116', Z: 'F12488F',
  0: '6999996', 1: '2622227', 2: '691248F', 3: '6912196', 4: '26AAF22', 5: 'F8E1196', 6: '688E996', 7: 'F112444', 8: '6996996', 9: '6997116', '.': '0000004', '-': '000E000', '+': '004E400', '/': '1122448',
};
export const CELL = 2;
export const textWidth = (t: string, k = CELL) => t.length * 5 * k - k;
export function text(c: CanvasRenderingContext2D, t: string, x: number, y: number, colour: string, k = CELL) {
  c.fillStyle = colour;
  for (const ch of t.toUpperCase()) {
    const g = G[ch];
    if (g) for (let r = 0; r < 7; r++) { const row = parseInt(g[r], 16); for (let i = 0; i < 4; i++) if (row & (8 >> i)) c.fillRect(x + i * k, y + r * k, k, k); }
    x += 5 * k;
  }
}
