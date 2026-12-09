// Image size from file headers (PNG, JPEG, WebP, GIF, SVG). No decoding, no dependencies.

export interface ImageSize { width: number; height: number }

export function imageSize(head: Buffer, ext: string): ImageSize | null {
  try {
    if (ext === '.png' && head.length >= 24 && head.readUInt32BE(12) === 0x49484452) {
      return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
    }
    if (ext === '.gif' && head.length >= 10) return { width: head.readUInt16LE(6), height: head.readUInt16LE(8) };
    if ((ext === '.jpg' || ext === '.jpeg') && head[0] === 0xff && head[1] === 0xd8) {
      let i = 2;
      while (i + 9 < head.length) {
        if (head[i] !== 0xff) { i++; continue; }
        const marker = head[i + 1] ?? 0;
        const len = head.readUInt16BE(i + 2);
        // SOF0–SOF15 except DHT (C4), JPG (C8) and DAC (CC) carry the size.
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          return { height: head.readUInt16BE(i + 5), width: head.readUInt16BE(i + 7) };
        }
        i += 2 + len;
      }
      return null;
    }
    if (ext === '.webp' && head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WEBP') {
      const chunk = head.toString('ascii', 12, 16);
      if (chunk === 'VP8X') return { width: 1 + head.readUIntLE(24, 3), height: 1 + head.readUIntLE(27, 3) };
      if (chunk === 'VP8 ') return { width: head.readUInt16LE(26) & 0x3fff, height: head.readUInt16LE(28) & 0x3fff };
      if (chunk === 'VP8L') {
        const b = head.readUInt32LE(21);
        return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
      }
    }
    if (ext === '.svg') {
      const s = head.toString('utf8');
      const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
      if (vb?.[1] && vb[2]) return { width: Math.round(Number(vb[1])), height: Math.round(Number(vb[2])) };
      const w = /\swidth\s*=\s*["']([\d.]+)/i.exec(s);
      const h = /\sheight\s*=\s*["']([\d.]+)/i.exec(s);
      if (w?.[1] && h?.[1]) return { width: Math.round(Number(w[1])), height: Math.round(Number(h[1])) };
    }
  } catch {
    return null;
  }
  return null;
}
