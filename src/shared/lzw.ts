/** LZW-Kodierung nach GIF-Art: Codes variabler Breite, als Unterblöcke ≤ 255 Byte */
export function lzw(pixel: Uint8Array, minBits: number): number[] {
  const clear = 1 << minBits, ende = clear + 1;
  let breite = minBits + 1, naechster = ende + 1;
  let tabelle = new Map<string, number>();
  const bytes: number[] = [];
  let puffer = 0, bits = 0;
  const schreib = (code: number) => {
    puffer |= code << bits; bits += breite;
    while (bits >= 8) { bytes.push(puffer & 255); puffer >>= 8; bits -= 8; }
  };
  schreib(clear);
  let w = String(pixel[0]);
  for (let i = 1; i < pixel.length; i++) {
    const k = pixel[i], wk = w + "," + k;
    if (tabelle.has(wk)) { w = wk; continue; }
    schreib(w.includes(",") ? tabelle.get(w)! : Number(w));
    if (naechster < 4096) {
      tabelle.set(wk, naechster++);
      // der Leser hinkt einen Eintrag hinterher: erst ab 2^breite + 1 Einträgen wird breiter gelesen
      if (naechster > (1 << breite) && breite < 12) breite++;
    } else {
      schreib(clear);
      tabelle = new Map(); breite = minBits + 1; naechster = ende + 1;
    }
    w = String(k);
  }
  schreib(w.includes(",") ? tabelle.get(w)! : Number(w));
  schreib(ende);
  if (bits > 0) bytes.push(puffer & 255);
  const aus: number[] = [];
  for (let i = 0; i < bytes.length; i += 255) {
    const teil = bytes.slice(i, i + 255);
    aus.push(teil.length, ...teil);
  }
  aus.push(0);
  return aus;
}
