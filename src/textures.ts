// 程序化貼圖：全部由程式產生，無外部素材。低解析度、寫實、低彩度。
import * as THREE from 'three';

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// 可平鋪的 value noise
function noise2(seed: number, period: number) {
  const r = rng(seed);
  const g: number[] = [];
  for (let i = 0; i < period * period; i++) g.push(r());
  const at = (x: number, y: number) => g[((y % period) + period) % period * period + ((x % period) + period) % period];
  return (u: number, v: number) => {
    const x = u * period, y = v * period;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
  };
}
function fbm(seed: number, oct = 4, base = 4) {
  const ns: ((u: number, v: number) => number)[] = [];
  for (let i = 0; i < oct; i++) ns.push(noise2(seed + i * 101, base << i));
  return (u: number, v: number) => {
    let s = 0, amp = 0.5, norm = 0;
    for (const n of ns) { s += n(u, v) * amp; norm += amp; amp *= 0.5; }
    return s / norm;
  };
}

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];

export interface TexResult { tex: THREE.CanvasTexture; canvas: HTMLCanvasElement }

function makeCanvas(w: number, h: number, fn: (u: number, v: number, x: number, y: number) => RGB | [number, number, number, number]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = fn((x + 0.5) / w, (y + 0.5) / h, x, y);
    const i = (y * w + x) * 4;
    img.data[i] = Math.max(0, Math.min(255, p[0]));
    img.data[i + 1] = Math.max(0, Math.min(255, p[1]));
    img.data[i + 2] = Math.max(0, Math.min(255, p[2]));
    img.data[i + 3] = p.length > 3 ? (p as number[])[3] : 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function toTex(c: HTMLCanvasElement, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}

export function brickTexture(seed = 1, tint: RGB = [118, 70, 54]): THREE.CanvasTexture {
  const n = fbm(seed, 4, 4), grain = fbm(seed + 7, 2, 16);
  const r = rng(seed + 3);
  const rows = 16, cols = 8;
  const brickTone: number[] = [];
  for (let i = 0; i < rows * cols; i++) brickTone.push(0.75 + r() * 0.5);
  const mortar: RGB = [128, 122, 110];
  return toTex(makeCanvas(256, 256, (u, v) => {
    const ry = v * rows; const row = Math.floor(ry);
    const off = row % 2 ? 0.5 : 0;
    const rx = u * cols + off; const col = Math.floor(rx) % cols;
    const fy = ry - row, fx = rx - Math.floor(rx);
    const mh = 0.13, mw = 0.06;
    const edge = fy < mh || fx < mw || fy > 1 - 0.02;
    const g = grain(u, v);
    if (edge) {
      const k = 0.8 + g * 0.35 - (fy < mh * 0.4 ? 0.15 : 0);
      return mul(mortar, k);
    }
    const tone = brickTone[row * cols + col];
    let c = mul(tint, tone * (0.82 + g * 0.36));
    const dirt = n(u, v);
    c = mix(c, [60, 56, 50], Math.max(0, dirt - 0.5) * 0.9);
    // 邊緣磨損
    if (fy < mh + 0.06 || fx < mw + 0.03) c = mul(c, 0.88);
    return c;
  }));
}

export function plasterTexture(seed = 2, base: RGB = [150, 140, 118]): THREE.CanvasTexture {
  const n = fbm(seed, 5, 3), g = fbm(seed + 11, 3, 24), crack = fbm(seed + 5, 3, 6);
  return toTex(makeCanvas(256, 256, (u, v) => {
    const d = n(u, v);
    let c = mul(base, 0.8 + g(u, v) * 0.35);
    // 剝落露出磚
    if (d < 0.36) {
      const b = brickSample(u, v, seed);
      c = mix(b, c, Math.max(0, (d - 0.3) / 0.06));
    } else if (d < 0.4) c = mul(c, 0.7);
    const k = crack(u * 1.0, v);
    if (Math.abs(k - 0.5) < 0.012 && d > 0.4) c = mul(c, 0.55);
    // 底部水痕
    c = mix(c, [70, 68, 58], Math.max(0, v - 0.75) * 0.8);
    c = mix(c, [80, 78, 66], Math.max(0, 0.12 - v) * 1.2);
    return c;
  }));
}

function brickSample(u: number, v: number, seed: number): RGB {
  const rows = 16, cols = 8;
  const ry = v * rows; const row = Math.floor(ry);
  const rx = u * cols + (row % 2 ? 0.5 : 0);
  const fy = ry - row, fx = rx - Math.floor(rx);
  if (fy < 0.13 || fx < 0.06) return [110, 104, 94];
  const h = Math.sin(row * 12.9898 + Math.floor(rx) * 78.233 + seed) * 43758.5453;
  const t = 0.75 + (h - Math.floor(h)) * 0.5;
  return mul([112, 66, 52], t);
}

export function stoneTexture(seed = 3): THREE.CanvasTexture {
  const g = fbm(seed, 4, 12), n = fbm(seed + 9, 3, 3);
  const rows = 8, cols = 4;
  return toTex(makeCanvas(256, 256, (u, v) => {
    const ry = v * rows, row = Math.floor(ry);
    const rx = u * cols + (row % 2 ? 0.5 : 0), col = Math.floor(rx);
    const fy = ry - row, fx = rx - Math.floor(rx);
    const h = Math.abs(Math.sin(row * 31.7 + col * 17.3 + seed)) ;
    if (fy < 0.06 || fx < 0.03) return mul([70, 68, 62], 0.8 + g(u, v) * 0.4);
    let c = mix([118, 116, 108], [92, 90, 84], h);
    c = mul(c, 0.82 + g(u, v) * 0.36);
    c = mix(c, [60, 64, 52], Math.max(0, n(u, v) - 0.55) * 0.8);
    if (fy < 0.12) c = mul(c, 1.12);
    if (fy > 0.9) c = mul(c, 0.8);
    return c;
  }));
}

export function cobbleTexture(seed = 4): THREE.CanvasTexture {
  const g = fbm(seed, 3, 16), n = fbm(seed + 2, 4, 3);
  const cells = 10;
  const r = rng(seed);
  const tones: number[] = [];
  for (let i = 0; i < cells * cells; i++) tones.push(0.7 + r() * 0.55);
  return toTex(makeCanvas(256, 256, (u, v) => {
    // 變形格點
    const wu = u + (n(u, v) - 0.5) * 0.03, wv = v + (n(v, u) - 0.5) * 0.03;
    const cx = wu * cells, cy = wv * cells;
    const ix = Math.floor(cx), iy = Math.floor(cy);
    let best = 9, second = 9, bi = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const gx = ix + dx, gy = iy + dy;
      const h = Math.abs(Math.sin(gx * 127.1 + gy * 311.7) * 43758.5453) % 1;
      const h2 = Math.abs(Math.sin(gx * 269.5 + gy * 183.3) * 43758.5453) % 1;
      const px = gx + 0.2 + h * 0.6, py = gy + 0.2 + h2 * 0.6;
      const d = Math.hypot(px - cx, py - cy);
      if (d < best) { second = best; best = d; bi = ((gy % cells + cells) % cells) * cells + ((gx % cells + cells) % cells); }
      else if (d < second) second = d;
    }
    const edge = second - best;
    const gr = g(u, v);
    if (edge < 0.12) return mul([52, 50, 46], 0.8 + gr * 0.5);
    let c = mul([104, 100, 92], tones[bi] * (0.8 + gr * 0.35));
    c = mul(c, 0.85 + Math.min(1, edge * 2) * 0.25);
    const wet = n(u * 0.7, v * 0.7);
    c = mix(c, [50, 50, 48], Math.max(0, wet - 0.5) * 0.7);
    return c;
  }));
}

export function dirtTexture(seed = 5): THREE.CanvasTexture {
  const n = fbm(seed, 5, 4), g = fbm(seed + 4, 2, 32);
  return toTex(makeCanvas(256, 256, (u, v) => {
    let c = mix([84, 76, 62], [58, 54, 46], n(u, v));
    c = mul(c, 0.85 + g(u, v) * 0.3);
    if (g(u * 2, v * 2) > 0.72) c = mix(c, [120, 116, 106], 0.5);
    return c;
  }));
}

export function woodTexture(seed = 6, base: RGB = [104, 80, 52]): THREE.CanvasTexture {
  const n = fbm(seed, 4, 3), g = noise2(seed + 1, 32);
  return toTex(makeCanvas(128, 128, (u, v) => {
    const plank = Math.floor(v * 4);
    const fv = v * 4 - plank;
    if (fv < 0.05) return [30, 24, 18];
    const grain = Math.sin((u * 3 + n(u * 0.5, v * 4) * 2.5) * 18 + plank) * 0.5 + 0.5;
    let c = mul(base, 0.75 + grain * 0.3 + g(u, v) * 0.15 - plank * 0.03);
    if (Math.abs(fv - 0.5) < 0.02 && n(u, v) > 0.6) c = mul(c, 0.7);
    return c;
  }));
}

export function crateTexture(seed = 7): THREE.CanvasTexture {
  const base = woodTexture(seed, [112, 92, 60]);
  const c = base.image as HTMLCanvasElement;
  const ctx = c.getContext('2d')!;
  ctx.strokeStyle = 'rgba(50,38,24,0.9)'; ctx.lineWidth = 7;
  ctx.strokeRect(5, 5, 118, 118);
  ctx.beginPath(); ctx.moveTo(6, 6); ctx.lineTo(122, 122); ctx.stroke();
  ctx.fillStyle = 'rgba(20,18,14,0.8)';
  for (const [x, y] of [[10, 10], [118, 10], [10, 118], [118, 118]]) { ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 7); ctx.fill(); }
  base.needsUpdate = true;
  return base;
}

export function metalTexture(seed = 8, base: RGB = [78, 82, 74]): THREE.CanvasTexture {
  const n = fbm(seed, 4, 4), g = fbm(seed + 3, 2, 20);
  return toTex(makeCanvas(128, 128, (u, v) => {
    let c = mul(base, 0.8 + g(u, v) * 0.35);
    const rust = n(u, v);
    if (rust > 0.58) c = mix(c, [104, 62, 36], Math.min(1, (rust - 0.58) * 4));
    // 鉚釘
    const rx = (u * 4) % 1, ry = (v * 4) % 1;
    const d = Math.hypot(rx - 0.5, ry - 0.5);
    if (d < 0.07) c = mul(c, 1.3);
    return c;
  }));
}

export function roofTexture(seed = 9): THREE.CanvasTexture {
  const g = fbm(seed, 3, 12);
  const rows = 10, cols = 12;
  return toTex(makeCanvas(256, 256, (u, v) => {
    const ry = v * rows, row = Math.floor(ry);
    const rx = u * cols + (row % 2) * 0.5, col = Math.floor(rx);
    const fy = ry - row, fx = rx - Math.floor(rx);
    const h = Math.abs(Math.sin(row * 7.1 + col * 3.3)) ;
    if (fy < 0.12) return mul([34, 30, 30], 0.8 + g(u, v) * 0.4);
    let c = mix([92, 52, 42], [60, 44, 40], h);
    c = mul(c, 0.75 + Math.sin(fx * Math.PI) * 0.35 + g(u, v) * 0.2);
    c = mix(c, [60, 66, 56], Math.max(0, g(u * 0.5, v * 0.5) - 0.55));
    return c;
  }));
}

export function sandbagTexture(seed = 10): THREE.CanvasTexture {
  const g = fbm(seed, 3, 16);
  const rows = 4, cols = 3;
  return toTex(makeCanvas(128, 128, (u, v) => {
    const ry = v * rows, row = Math.floor(ry);
    const rx = u * cols + (row % 2) * 0.5;
    const fy = ry - row, fx = rx - Math.floor(rx);
    const d = Math.hypot((fx - 0.5) * 1.0, (fy - 0.5) * 1.6);
    let c = mul([128, 116, 86], 0.8 + g(u, v) * 0.4);
    c = mul(c, 1.05 - d * 0.5);
    if (d > 0.5) c = mul(c, 0.55);
    return c;
  }));
}

export function windowTexture(seed = 11, lit = false): THREE.CanvasTexture {
  const g = fbm(seed, 3, 8);
  return toTex(makeCanvas(64, 96, (u, v) => {
    const frame = u < 0.08 || u > 0.92 || v < 0.05 || v > 0.95;
    if (frame) return mul([70, 66, 56], 0.8 + g(u, v) * 0.3);
    const bar = Math.abs(u - 0.5) < 0.035 || Math.abs(v - 0.5) < 0.025 || Math.abs(v - 0.25) < 0.02;
    if (bar) return [58, 54, 46];
    if (lit) return mix([40, 34, 24], [120, 90, 40], g(u, v));
    let c = mix([22, 26, 30], [52, 58, 62], (1 - v) * 0.8 + g(u, v) * 0.3);
    // 破玻璃裂痕
    if (Math.abs(((u * 3 + v * 2) % 1) - 0.5) < 0.015 && seed % 2 === 0) c = [120, 124, 124];
    return c;
  }), false);
}

export function doorTexture(seed = 12): THREE.CanvasTexture {
  const g = fbm(seed, 3, 8);
  return toTex(makeCanvas(64, 128, (u, v) => {
    if (u < 0.08 || u > 0.92 || v < 0.04) return [60, 58, 52];
    const plank = Math.floor(u * 6);
    if ((u * 6) % 1 < 0.06) return [28, 22, 16];
    let c = mul([78, 58, 38], 0.8 + g(u * 0.3, v) * 0.3 + (plank % 2) * 0.08);
    if (v > 0.45 && v < 0.5) c = mul([60, 60, 58], 1);
    return c;
  }), false);
}

export function skyTexture(): THREE.CanvasTexture {
  const n = fbm(21, 5, 3), n2 = fbm(33, 4, 6);
  const c = makeCanvas(512, 256, (u, v) => {
    const h = v; // 0 top
    let col = mix([70, 76, 84], [128, 130, 128], Math.min(1, h * 1.4));
    const cl = n(u, v * 0.5) * 0.7 + n2(u, v * 0.5) * 0.3;
    const cloud = Math.max(0, cl - 0.42) * 2.2;
    col = mix(col, [58, 60, 64], Math.min(0.85, cloud) * (1 - Math.max(0, h - 0.6) * 1.5));
    col = mix(col, [150, 150, 146], Math.max(0, n2(u * 2, v) - 0.6) * 0.6);
    return col;
  });
  const t = toTex(c);
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// 士兵迷彩 / 布料
export function camoTexture(seed: number, colors: RGB[]): THREE.CanvasTexture {
  const n = fbm(seed, 3, 4), n2 = fbm(seed + 50, 3, 6);
  return toTex(makeCanvas(64, 64, (u, v) => {
    const a = n(u, v), b = n2(u, v);
    let c = colors[0];
    if (a > 0.52) c = colors[1];
    if (b > 0.56) c = colors[2];
    const f = fbm(seed + 9, 2, 16)(u, v);
    return mul(c, 0.85 + f * 0.3);
  }));
}

export function clothTexture(seed: number, base: RGB): THREE.CanvasTexture {
  const f = fbm(seed, 3, 12);
  return toTex(makeCanvas(64, 64, (u, v) => mul(base, 0.85 + f(u, v) * 0.3)));
}

export function skinTexture(): THREE.CanvasTexture {
  const f = fbm(77, 3, 8);
  return toTex(makeCanvas(32, 32, (u, v) => mul([150, 118, 96], 0.85 + f(u, v) * 0.25)));
}

export function faceTexture(seed: number): THREE.CanvasTexture {
  const f = fbm(seed, 2, 8);
  return toTex(makeCanvas(32, 32, (u, v) => {
    let c = mul([146, 114, 92], 0.88 + f(u, v) * 0.2);
    // 眼窩陰影
    if (v > 0.36 && v < 0.5 && ((u > 0.2 && u < 0.42) || (u > 0.58 && u < 0.8))) c = mul(c, 0.45);
    if (v > 0.3 && v < 0.36 && u > 0.15 && u < 0.85) c = mul(c, 0.7);
    // 鼻
    if (u > 0.45 && u < 0.55 && v > 0.45 && v < 0.66) c = mul(c, 1.08);
    // 嘴
    if (v > 0.74 && v < 0.79 && u > 0.36 && u < 0.64) c = mul(c, 0.6);
    // 鬍渣
    if (v > 0.62 && f(u, v) > 0.5) c = mul(c, 0.82);
    return c;
  }), false);
}

export function gunMetalTexture(): THREE.CanvasTexture {
  const f = fbm(91, 3, 10);
  return toTex(makeCanvas(64, 64, (u, v) => {
    let c = mul([52, 54, 56], 0.8 + f(u, v) * 0.4);
    if (f(u * 3, v * 0.5) > 0.62) c = mul(c, 1.35);
    return c;
  }));
}

export function gunWoodTexture(): THREE.CanvasTexture {
  return woodTexture(93, [112, 70, 38]);
}

// 粒子貼圖
export function puffTexture(kind: 'smoke' | 'spark' | 'flash'): THREE.CanvasTexture {
  const f = fbm(kind.length * 13, 3, 4);
  const c = makeCanvas(64, 64, (u, v) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    if (kind === 'spark') {
      const a = Math.max(0, 1 - d * 1.2);
      return [255, 220, 150, a * a * 255];
    }
    if (kind === 'flash') {
      const ang = Math.atan2(v - 0.5, u - 0.5);
      const star = 0.55 + 0.45 * Math.abs(Math.cos(ang * 3));
      const a = Math.max(0, 1 - d / star);
      const core = Math.max(0, 1 - d * 2.2);
      const col = mix([255, 150, 40], [255, 250, 220], core);
      return [col[0], col[1], col[2], Math.min(1, a * 1.4) * 255];
    }
    const n = f(u, v);
    const a = Math.max(0, 1 - d) * (0.55 + n * 0.6);
    return [255, 255, 255, Math.min(1, a) * 200];
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function decalTexture(mat: 'hole' | 'blood'): THREE.CanvasTexture {
  const f = fbm(mat === 'hole' ? 5 : 8, 3, 4);
  const c = makeCanvas(32, 32, (u, v) => {
    const d = Math.hypot(u - 0.5, v - 0.5) * 2;
    const n = f(u, v);
    if (mat === 'blood') {
      const a = Math.max(0, 1 - d * (0.8 + n * 0.6));
      return [70, 8, 6, a * 220];
    }
    if (d < 0.28) return [8, 8, 8, 240];
    const a = Math.max(0, 1 - d * (0.9 + n * 0.5));
    return [30, 28, 26, a * 170];
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---- CC0 照片材質（ambientCG，CC0）疊到程序化材質上，保留程序化的破損與污漬 ----
export function applyPhoto(tex: THREE.CanvasTexture, file: string, mode: 'replace' | 'multiply' | 'crate' = 'replace', strength = 1) {
  const img = new Image();
  img.onload = () => {
    const c = tex.image as HTMLCanvasElement;
    const ctx = c.getContext('2d')!;
    const proc = document.createElement('canvas'); proc.width = c.width; proc.height = c.height;
    proc.getContext('2d')!.drawImage(c, 0, 0);
    if (c.width < 512) { c.width = 512; c.height = 512; }
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    if (mode === 'multiply') {
      // 程序化材質的明暗當作污漬／剝落遮罩
      ctx.globalAlpha = strength;
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(proc, 0, 0, c.width, c.height);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      // 乘上之後整體變暗，補回亮度
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.0;
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    if (mode === 'crate') {
      const s = c.width / 128;
      ctx.strokeStyle = 'rgba(40,30,18,0.9)'; ctx.lineWidth = 7 * s;
      ctx.strokeRect(5 * s, 5 * s, 118 * s, 118 * s);
      ctx.beginPath(); ctx.moveTo(6 * s, 6 * s); ctx.lineTo(122 * s, 122 * s); ctx.stroke();
    }
    tex.needsUpdate = true;
  };
  img.src = `${import.meta.env.BASE_URL}tex/${file}.jpg`;
}
