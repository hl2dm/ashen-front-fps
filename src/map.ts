// 地圖「灰燼街區」：原創的二戰末期歐洲城鎮廢墟街道。
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as T from './textures';
import type { Material } from './feel';

export interface Box { min: THREE.Vector3; max: THREE.Vector3; mat: Material; }
export interface CoverPoint { pos: THREE.Vector3; }
export interface MapData {
  group: THREE.Group;
  colliders: Box[];
  cover: CoverPoint[];
  waypoints: THREE.Vector3[];
  spawns: { allies: THREE.Vector3[]; axis: THREE.Vector3[] };
  lamps: THREE.Vector3[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

type V3 = [number, number, number];

class Builder {
  buckets = new Map<string, THREE.BufferGeometry[]>();
  mats = new Map<string, THREE.Material>();
  colliders: Box[] = [];
  group = new THREE.Group();

  mat(key: string, m: THREE.Material) { this.mats.set(key, m); }

  add(key: string, geo: THREE.BufferGeometry) {
    if (!this.buckets.has(key)) this.buckets.set(key, []);
    this.buckets.get(key)!.push(geo);
  }

  // 軸對齊方塊，貼圖以世界尺寸縮放（tile = 每張貼圖幾公尺）
  box(key: string, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, tile: number, solid: boolean, mat: Material, tint?: V3) {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    // BoxGeometry 面順序: +x,-x,+y,-y,+z,-z
    const dims: [number, number][] = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
    for (let f = 0; f < 6; f++) {
      for (let i = 0; i < 4; i++) {
        const k = f * 4 + i;
        uv.setXY(k, uv.getX(k) * dims[f][0] / tile, uv.getY(k) * dims[f][1] / tile);
      }
    }
    g.translate(cx, cy, cz);
    this.paint(g, tint);
    this.add(key, g);
    if (solid) this.colliders.push({ min: new THREE.Vector3(cx - sx / 2, cy - sy / 2, cz - sz / 2), max: new THREE.Vector3(cx + sx / 2, cy + sy / 2, cz + sz / 2), mat });
  }

  paint(g: THREE.BufferGeometry, tint?: V3) {
    const p = g.attributes.position as THREE.BufferAttribute;
    const n = g.attributes.normal as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), ny = n.getY(i), nx = n.getX(i);
      // 烘焙感光照：朝上亮、朝下暗、側面中等；近地面環境遮蔽
      let l = 0.62 + ny * 0.34 - Math.max(0, -nx) * 0.06;
      const ao = Math.min(1, Math.max(0, y / 2.2));
      l *= 0.62 + 0.38 * ao * ao * (3 - 2 * ao) * 0.5 + 0.19 * ao;
      if (ny < -0.5) l *= 0.8;
      const t = tint ?? [1, 1, 1];
      col[i * 3] = l * t[0]; col[i * 3 + 1] = l * t[1]; col[i * 3 + 2] = l * t[2];
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }

  plane(key: string, cx: number, cy: number, cz: number, w: number, h: number, rotY: number, tile: number, tint?: V3, rotX = 0) {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tile, uv.getY(i) * h / tile);
    if (rotX) g.rotateX(rotX);
    g.rotateY(rotY);
    g.translate(cx, cy, cz);
    this.paint(g, tint);
    this.add(key, g);
  }

  // 山牆屋頂（三角柱）
  roof(key: string, cx: number, yBase: number, cz: number, sx: number, sz: number, h: number, ridgeAlongX: boolean, tile = 2.2) {
    const shape = new THREE.Shape();
    const w = ridgeAlongX ? sz : sx;
    shape.moveTo(-w / 2 - 0.3, 0); shape.lineTo(w / 2 + 0.3, 0); shape.lineTo(0, h); shape.closePath();
    const depth = (ridgeAlongX ? sx : sz) + 0.4;
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    g.translate(0, 0, -depth / 2);
    if (ridgeAlongX) g.rotateY(Math.PI / 2);
    g.translate(cx, yBase, cz);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tile, uv.getY(i) / tile);
    g.computeVertexNormals();
    this.paint(g);
    this.add(key, g);
    // 碰撞：用階梯近似
    const steps = 3;
    for (let s = 0; s < steps; s++) {
      const f = 1 - s / steps;
      const ww = w * f;
      const y0 = yBase + (h * s) / steps, y1 = yBase + (h * (s + 1)) / steps;
      const hx = ridgeAlongX ? sx / 2 : ww / 2, hz = ridgeAlongX ? ww / 2 : sz / 2;
      this.colliders.push({ min: new THREE.Vector3(cx - hx, y0, cz - hz), max: new THREE.Vector3(cx + hx, y1, cz + hz), mat: 'stone' });
    }
  }

  build() {
    for (const [k, geos] of this.buckets) {
      const merged = mergeGeometries(geos.map(g => { const c = g.index ? g.toNonIndexed() : g; c.deleteAttribute('uv1'); return c; }), false)!;
      const mesh = new THREE.Mesh(merged, this.mats.get(k)!);
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
    }
  }
}

let seed = 1234;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

export function buildMap(): MapData {
  const B = new Builder();
  const lambert = (map: THREE.Texture, extra: Partial<THREE.MeshLambertMaterialParameters> = {}) =>
    new THREE.MeshLambertMaterial({ map, vertexColors: true, ...extra });
  B.mat('brick', lambert(T.brickTexture(1)));
  B.mat('brick2', lambert(T.brickTexture(5, [104, 84, 62])));
  B.mat('plaster', lambert(T.plasterTexture(2)));
  B.mat('plaster2', lambert(T.plasterTexture(8, [128, 128, 120])));
  B.mat('plaster3', lambert(T.plasterTexture(14, [140, 124, 96])));
  B.mat('stone', lambert(T.stoneTexture(3)));
  B.mat('cobble', lambert(T.cobbleTexture(4)));
  B.mat('dirt', lambert(T.dirtTexture(5)));
  B.mat('wood', lambert(T.woodTexture(6)));
  B.mat('crate', lambert(T.crateTexture(7)));
  B.mat('metal', lambert(T.metalTexture(8)));
  B.mat('barrel', lambert(T.metalTexture(18, [70, 76, 62])));
  B.mat('roof', lambert(T.roofTexture(9)));
  B.mat('sand', lambert(T.sandbagTexture(10)));
  B.mat('dark', lambert(T.clothTexture(3, [30, 30, 30])));
  B.mat('rubble', lambert(T.stoneTexture(23)));
  const winMat = new THREE.MeshLambertMaterial({ map: T.windowTexture(11), vertexColors: true });
  const winDark = new THREE.MeshLambertMaterial({ map: T.windowTexture(12), vertexColors: true });
  const doorMat = new THREE.MeshLambertMaterial({ map: T.doorTexture(12), vertexColors: true });
  // 換上 CC0 照片材質
  const pm = (k: string, f: string, mode: 'replace' | 'multiply' | 'crate' = 'replace', st = 1) => T.applyPhoto((B.mats.get(k) as THREE.MeshLambertMaterial).map as THREE.CanvasTexture, f, mode, st);
  pm('brick', 'brick', 'multiply', 0.35);
  pm('brick2', 'brick', 'multiply', 0.45);
  pm('plaster', 'plaster', 'multiply', 0.75);
  pm('plaster2', 'plaster', 'multiply', 0.8);
  pm('plaster3', 'plaster', 'multiply', 0.75);
  pm('stone', 'cobble2', 'multiply', 0.4);
  pm('cobble', 'cobble', 'multiply', 0.3);
  pm('dirt', 'dirt', 'multiply', 0.4);
  pm('wood', 'wood');
  pm('crate', 'wood', 'crate');
  pm('roof', 'roof', 'multiply', 0.3);
  pm('rubble', 'cobble2', 'multiply', 0.4);
  B.mats.set('win', winMat); B.mats.set('win2', winDark); B.mats.set('door', doorMat);

  const bounds = { minX: -62, maxX: 62, minZ: -40, maxZ: 40 };

  // 地面
  B.box('dirt', 0, -0.5, 0, 200, 1, 200, 4, true, 'dirt');
  B.box('cobble', 0, -0.44, 0, 124, 1, 15, 3.2, false, 'stone');
  B.box('cobble', 0, -0.44, 0, 13, 1, 80, 3.2, false, 'stone');
  // 人行道
  for (const s of [-1, 1]) {
    B.box('stone', 0, 0.07, s * 8.3, 124, 0.14, 1.7, 2.5, false, 'stone', [0.9, 0.9, 0.9]);
    B.box('stone', s * 7.3, 0.07, 0, 1.7, 0.14, 80, 2.5, false, 'stone', [0.9, 0.9, 0.9]);
  }

  type Side = 'N' | 'S' | 'E' | 'W';
  interface BSpec { x0: number; x1: number; z0: number; z1: number; h: number; key: string; front: Side; floors: number; ruin?: boolean; roof?: boolean; }

  const windowsOn = (side: Side, b: BSpec) => {
    const along = side === 'N' || side === 'S';
    const a0 = along ? b.x0 : b.z0, a1 = along ? b.x1 : b.z1;
    const len = a1 - a0;
    const n = Math.max(1, Math.floor(len / 3.2));
    const step = len / n;
    for (let f = 0; f < b.floors; f++) {
      const y = 2.0 + f * 3.1;
      if (y + 1 > b.h) break;
      for (let i = 0; i < n; i++) {
        const a = a0 + step * (i + 0.5);
        if (b.ruin && rnd() < 0.35) continue;
        const isDoor = f === 0 && i === Math.floor(n / 2) && (side === b.front);
        const w = isDoor ? 1.3 : 1.1, h = isDoor ? 2.4 : 1.7;
        const yy = isDoor ? h / 2 + 0.14 : y;
        const key = isDoor ? 'door' : (rnd() < 0.5 ? 'win' : 'win2');
        let px = 0, pz = 0, ry = 0;
        if (side === 'S') { px = a; pz = b.z0 - 0.03; ry = Math.PI; }
        if (side === 'N') { px = a; pz = b.z1 + 0.03; ry = 0; }
        if (side === 'W') { px = b.x0 - 0.03; pz = a; ry = -Math.PI / 2; }
        if (side === 'E') { px = b.x1 + 0.03; pz = a; ry = Math.PI / 2; }
        B.plane(key, px, yy, pz, w, h, ry, Math.max(w, h));
        // 窗框 / 窗台
        if (!isDoor) {
          const ox = side === 'S' ? -0.0 : side === 'N' ? 0 : 0;
          void ox;
          if (side === 'S' || side === 'N') {
            const zz = side === 'S' ? pz - 0.08 : pz + 0.08;
            B.box('stone', px, yy - h / 2 - 0.08, zz, w + 0.3, 0.14, 0.2, 1, false, 'stone', [1.1, 1.1, 1.1]);
            B.box('stone', px, yy + h / 2 + 0.1, zz - (side === 'S' ? 0.02 : -0.02), w + 0.3, 0.2, 0.22, 1, false, 'stone');
          } else {
            const xx = side === 'W' ? px - 0.08 : px + 0.08;
            B.box('stone', xx, yy - h / 2 - 0.08, pz, 0.2, 0.14, w + 0.3, 1, false, 'stone', [1.1, 1.1, 1.1]);
          }
        }
      }
    }
  };

  const building = (b: BSpec) => {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    const sx = b.x1 - b.x0, sz = b.z1 - b.z0;
    B.box(b.key, cx, b.h / 2, cz, sx, b.h, sz, 2.6, true, 'brick');
    // 底層石基
    B.box('stone', cx, 0.6, cz, sx + 0.12, 1.2, sz + 0.12, 2.2, false, 'stone', [0.85, 0.85, 0.85]);
    // 樓層線腳
    for (let f = 1; f < b.floors; f++) {
      const y = f * 3.1 + 0.25;
      if (y < b.h - 0.3) B.box('stone', cx, y, cz, sx + 0.16, 0.18, sz + 0.16, 2, false, 'stone');
    }
    // 簷口
    if (!b.ruin) B.box('stone', cx, b.h - 0.15, cz, sx + 0.4, 0.3, sz + 0.4, 2, false, 'stone', [0.9, 0.9, 0.9]);
    for (const s of ['N', 'S', 'E', 'W'] as Side[]) {
      // 只在朝街道或可見的面開窗
      windowsOn(s, b);
    }
    if (b.roof !== false && !b.ruin) B.roof('roof', cx, b.h, cz, sx, sz, Math.min(sx, sz) * 0.38, sx > sz);
    if (b.ruin) {
      // 崩塌的頂部：碎塊
      for (let i = 0; i < 6; i++) {
        const rx = b.x0 + rnd() * sx, rz = b.z0 + rnd() * sz;
        B.box(b.key, rx, b.h + 0.3 + rnd() * 0.4, rz, 0.8 + rnd() * 1.5, 0.6 + rnd() * 1.2, 0.8 + rnd() * 1.5, 2.6, false, 'brick');
      }
    }
  };

  // 北側建築（面向南，臨主街）
  building({ x0: -62, x1: -44, z0: 9.2, z1: 24, h: 9.6, key: 'brick', front: 'S', floors: 3 });
  building({ x0: -43, x1: -27, z0: 9.2, z1: 22, h: 10.2, key: 'plaster', front: 'S', floors: 3 });
  building({ x0: -26, x1: -12, z0: 9.2, z1: 23, h: 6.6, key: 'plaster3', front: 'S', floors: 2, ruin: true });
  building({ x0: 12, x1: 27, z0: 9.2, z1: 24, h: 9.8, key: 'brick2', front: 'S', floors: 3 });
  building({ x0: 28, x1: 43, z0: 9.2, z1: 21, h: 7.0, key: 'plaster2', front: 'S', floors: 2 });
  building({ x0: 44, x1: 62, z0: 9.2, z1: 25, h: 10.5, key: 'brick', front: 'S', floors: 3 });
  // 北側十字路口兩側
  building({ x0: -11, x1: -7.6, z0: 9.2, z1: 24, h: 9.4, key: 'plaster2', front: 'E', floors: 3 });
  building({ x0: 7.6, x1: 11, z0: 9.2, z1: 24, h: 8.8, key: 'brick', front: 'W', floors: 3 });
  building({ x0: -11, x1: -7.6, z0: 25, z1: 40, h: 9.0, key: 'brick2', front: 'E', floors: 3 });
  building({ x0: 7.6, x1: 11, z0: 25, z1: 40, h: 10.0, key: 'plaster', front: 'W', floors: 3 });
  // 南
  building({ x0: -62, x1: -45, z0: -24, z1: -9.2, h: 9.2, key: 'plaster3', front: 'N', floors: 3 });
  building({ x0: -44, x1: -28, z0: -22, z1: -9.2, h: 6.4, key: 'brick', front: 'N', floors: 2, ruin: true });
  building({ x0: -27, x1: -12, z0: -25, z1: -9.2, h: 10.4, key: 'plaster', front: 'N', floors: 3 });
  building({ x0: 12, x1: 26, z0: -23, z1: -9.2, h: 7.2, key: 'plaster2', front: 'N', floors: 2 });
  building({ x0: 27, x1: 44, z0: -24, z1: -9.2, h: 9.9, key: 'brick', front: 'N', floors: 3 });
  building({ x0: 45, x1: 62, z0: -22, z1: -9.2, h: 6.8, key: 'brick2', front: 'N', floors: 2, ruin: true });
  building({ x0: -11, x1: -7.6, z0: -24, z1: -9.2, h: 9.6, key: 'brick', front: 'E', floors: 3 });
  building({ x0: 7.6, x1: 11, z0: -24, z1: -9.2, h: 9.2, key: 'plaster3', front: 'W', floors: 3 });
  building({ x0: -11, x1: -7.6, z0: -40, z1: -25, h: 8.6, key: 'plaster', front: 'E', floors: 3 });
  building({ x0: 7.6, x1: 11, z0: -40, z1: -25, h: 9.8, key: 'brick2', front: 'W', floors: 3 });
  // 街尾封口
  building({ x0: -62, x1: -56, z0: -9, z1: 9, h: 8, key: 'brick', front: 'E', floors: 2, roof: false });
  building({ x0: 56, x1: 62, z0: -9, z1: 9, h: 8.5, key: 'plaster2', front: 'W', floors: 2, roof: false });
  B.box('brick', 0, 4, 40.5, 16, 8, 1.5, 2.6, true, 'brick');
  B.box('brick', 0, 4, -40.5, 16, 8, 1.5, 2.6, true, 'brick');

  // 教堂塔（北側後方地標）
  B.box('stone', -19, 9, 30, 8, 18, 8, 2.4, true, 'stone');
  B.box('stone', -19, 18.3, 30, 8.8, 0.6, 8.8, 2.4, false, 'stone');
  for (const [dx, dz] of [[-2, -4.05], [2, -4.05], [-4.05, 0], [4.05, 0]]) {
    B.plane('win2', -19 + dx, 14.5, 30 + dz + (dz < 0 ? 0 : 0), 1.2, 3.2, dz < 0 ? Math.PI : dx < 0 ? -Math.PI / 2 : Math.PI / 2, 3.2);
  }
  {
    const g = new THREE.ConeGeometry(6.2, 7, 4);
    g.rotateY(Math.PI / 4); g.translate(-19, 22, 30);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 3);
    B.paint(g, [0.6, 0.65, 0.62]);
    B.add('roof', g);
  }

  // 路障與掩體
  const sandWall = (x: number, z: number, len: number, alongX: boolean, rows = 3) => {
    for (let r = 0; r < rows; r++) {
      const n = Math.floor(len / 0.62) - (r === rows - 1 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const a = -len / 2 + 0.31 + i * 0.62 + (r % 2) * 0.2;
        const y = 0.13 + r * 0.25;
        if (alongX) B.box('sand', x + a, y, z, 0.6, 0.25, 0.38, 0.6, false, 'sand', [0.9 + rnd() * 0.2, 0.9 + rnd() * 0.2, 0.9]);
        else B.box('sand', x, y, z + a, 0.38, 0.25, 0.6, 0.6, false, 'sand', [0.9 + rnd() * 0.2, 0.9 + rnd() * 0.2, 0.9]);
      }
    }
    const h = rows * 0.25 + 0.02;
    if (alongX) B.colliders.push({ min: new THREE.Vector3(x - len / 2, 0, z - 0.22), max: new THREE.Vector3(x + len / 2, h, z + 0.22), mat: 'sand' });
    else B.colliders.push({ min: new THREE.Vector3(x - 0.22, 0, z - len / 2), max: new THREE.Vector3(x + 0.22, h, z + len / 2), mat: 'sand' });
  };
  sandWall(-20, -3.5, 3.6, true);
  sandWall(-18.2, -1.8, 3.0, false);
  sandWall(20, 3.5, 3.6, true);
  sandWall(18.2, 1.8, 3.0, false);
  sandWall(-3, 17, 3.2, true);
  sandWall(3.5, -16, 3.2, true);
  sandWall(-36, 2.5, 3.0, false);
  sandWall(37, -2.5, 3.0, false);

  const crate = (x: number, z: number, s = 1.0, y = 0, ry = 0) => {
    void ry;
    B.box('crate', x, y + s / 2, z, s, s, s, s, true, 'wood');
  };
  crate(-30, -5.5, 1.1); crate(-28.8, -5.6, 1.1); crate(-29.4, -5.5, 1.0, 1.1);
  crate(31, 5.4, 1.2); crate(32.3, 5.2, 0.9);
  crate(-5, 27, 1.0); crate(4.8, -28, 1.1); crate(4.8, -28, 0.9, 1.1);
  crate(-46, 5.8, 1.0); crate(47, -5.6, 1.2);
  crate(9.5, 14, 1.0);

  const barrel = (x: number, z: number, fallen = false) => {
    const g = new THREE.CylinderGeometry(0.36, 0.36, 1.0, 12);
    if (fallen) { g.rotateZ(Math.PI / 2); g.translate(x, 0.36, z); }
    else g.translate(x, 0.5, z);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i));
    B.paint(g);
    B.add('barrel', g);
    B.colliders.push({ min: new THREE.Vector3(x - 0.38, 0, z - 0.38), max: new THREE.Vector3(x + 0.38, fallen ? 0.72 : 1.0, z + 0.38), mat: 'metal' });
  };
  barrel(-14, 6.2); barrel(-13.2, 6.4); barrel(-13.6, 6.3, false);
  barrel(14.5, -6.3); barrel(15.3, -6.1, true);
  barrel(5.8, 8); barrel(-40, -6.2); barrel(26, -6.4);

  // 瓦礫堆
  const rubble = (x: number, z: number, r: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, d = rnd() * r;
      const s = 0.25 + rnd() * 0.6;
      const g = new THREE.BoxGeometry(s, s * 0.6, s * (0.7 + rnd() * 0.6));
      g.rotateY(rnd() * 3); g.rotateX((rnd() - 0.5) * 0.5);
      g.translate(x + Math.cos(a) * d, s * 0.25, z + Math.sin(a) * d);
      B.paint(g, [0.8 + rnd() * 0.3, 0.8 + rnd() * 0.3, 0.8 + rnd() * 0.3]);
      B.add(rnd() < 0.5 ? 'rubble' : 'brick', g);
    }
    B.colliders.push({ min: new THREE.Vector3(x - r * 0.6, 0, z - r * 0.6), max: new THREE.Vector3(x + r * 0.6, 0.45, z + r * 0.6), mat: 'stone' });
  };
  rubble(-19, 7.2, 3.0, 40);
  rubble(35, -7.0, 2.6, 30);
  rubble(-2, -7.2, 1.8, 16);
  rubble(6, 30, 2.2, 20);
  rubble(-50, -4, 2.0, 18);
  rubble(14, -6.8, 2.2, 22);
  rubble(-10, 6.9, 2.4, 24);
  rubble(28, 6.8, 2.0, 18);

  // 燒毀的卡車
  const truck = (x: number, z: number, ry: number) => {
    const parts: THREE.BufferGeometry[] = [];
    const add = (g: THREE.BufferGeometry, key: string) => { g.rotateY(ry); g.translate(x, 0, z); B.paint(g, [0.55, 0.55, 0.52]); B.add(key, g); parts.push(g); };
    const chassis = new THREE.BoxGeometry(2.2, 0.4, 5.6); chassis.translate(0, 0.75, 0); add(chassis, 'metal');
    const cab = new THREE.BoxGeometry(2.1, 1.5, 1.6); cab.translate(0, 1.7, 1.8); add(cab, 'metal');
    const hood = new THREE.BoxGeometry(1.8, 0.8, 1.2); hood.translate(0, 1.35, 3.1); add(hood, 'metal');
    const bed = new THREE.BoxGeometry(2.2, 0.9, 3.2); bed.translate(0, 1.4, -1.1); add(bed, 'wood');
    for (const [wx, wz] of [[-1.1, 2.0], [1.1, 2.0], [-1.1, -1.8], [1.1, -1.8]]) {
      const w = new THREE.CylinderGeometry(0.5, 0.5, 0.3, 10); w.rotateZ(Math.PI / 2); w.translate(wx, 0.5, wz); add(w, 'dark');
    }
    B.colliders.push({ min: new THREE.Vector3(x - 2.9, 0, z - 2.9), max: new THREE.Vector3(x + 2.9, 2.4, z + 2.9), mat: 'metal' });
  };
  truck(2.5, 3.0, 0.5);
  truck(-33, -1.5, 1.3);

  // 拒馬（木製）
  const hedgehog = (x: number, z: number) => {
    for (let i = 0; i < 3; i++) {
      const g = new THREE.BoxGeometry(0.16, 2.2, 0.16);
      g.rotateZ(0.7 * Math.cos(i * 2.1)); g.rotateX(0.7 * Math.sin(i * 2.1));
      g.translate(x, 0.8, z);
      B.paint(g, [0.7, 0.7, 0.7]); B.add('metal', g);
    }
    B.colliders.push({ min: new THREE.Vector3(x - 0.7, 0, z - 0.7), max: new THREE.Vector3(x + 0.7, 1.3, z + 0.7), mat: 'metal' });
  };
  hedgehog(-8, -4); hedgehog(10, 5); hedgehog(-25, 18 - 18); hedgehog(44, 3);

  // 路燈
  const lamps: THREE.Vector3[] = [];
  for (const [x, z] of [[-40, 8.2], [-15, -8.2], [15, 8.2], [40, -8.2], [-6.8, 20], [6.8, -20], [-6.8, -30], [24, -8.2]]) {
    const pole = new THREE.CylinderGeometry(0.07, 0.1, 4.2, 6); pole.translate(x, 2.1, z); B.paint(pole); B.add('dark', pole);
    B.box('dark', x, 4.3, z, 0.4, 0.5, 0.4, 1, false, 'metal');
    B.colliders.push({ min: new THREE.Vector3(x - 0.12, 0, z - 0.12), max: new THREE.Vector3(x + 0.12, 4.2, z + 0.12), mat: 'metal' });
    lamps.push(new THREE.Vector3(x, 4.2, z));
  }
  // 電線桿
  for (const [x, z] of [[-48, 8.4], [-22, 8.4], [4, 8.4], [30, 8.4], [50, 8.4]]) {
    const pole = new THREE.CylinderGeometry(0.12, 0.16, 7.5, 6); pole.translate(x, 3.75, z); B.paint(pole); B.add('wood', pole);
    B.box('wood', x, 6.9, z, 1.6, 0.12, 0.12, 1, false, 'wood');
  }

  // 木板圍籬
  const fence = (x: number, z: number, len: number, alongX: boolean) => {
    if (alongX) B.box('wood', x, 0.9, z, len, 1.8, 0.12, 1.8, true, 'wood');
    else B.box('wood', x, 0.9, z, 0.12, 1.8, len, 1.8, true, 'wood');
  };
  fence(-11.6, 32, 0, true);
  fence(0, -34, 6, false);

  B.build();

  // 地面接觸陰影（建築牆腳環境遮蔽、砲彈焦痕、掩體底影）
  const aoCanv = document.createElement('canvas'); aoCanv.width = 64; aoCanv.height = 64;
  const aoCtx = aoCanv.getContext('2d')!;
  const ag = aoCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
  ag.addColorStop(0, 'rgba(8,8,6,0.72)'); ag.addColorStop(0.55, 'rgba(10,9,7,0.36)'); ag.addColorStop(1, 'rgba(0,0,0,0)');
  aoCtx.fillStyle = ag; aoCtx.fillRect(0, 0, 64, 64);
  const aoMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(aoCanv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });

  const stripCanv = document.createElement('canvas'); stripCanv.width = 16; stripCanv.height = 64;
  const sCtx = stripCanv.getContext('2d')!;
  const sg = sCtx.createLinearGradient(0, 0, 0, 64);
  sg.addColorStop(0, 'rgba(0,0,0,0)'); sg.addColorStop(0.5, 'rgba(6,6,5,0.55)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
  sCtx.fillStyle = sg; sCtx.fillRect(0, 0, 16, 64);
  const stripMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(stripCanv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });

  // 主街兩側建築牆腳 AO 陰影帶
  for (const z of [-8.6, 8.6]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(118, 2.4), stripMat);
    strip.rotation.x = -Math.PI / 2; strip.position.set(0, 0.018, z);
    B.group.add(strip);
  }
  // 砲彈焦痕與載具/掩體接地陰影
  for (const [x, z, r] of [
    [2.5, 3.0, 4.4], [-33, -1.5, 4.4], [-18, -3.5, 2.8], [18, 3.5, 2.8],
    [35, -3.0, 2.4], [-26, 2.2, 2.6], [11, -1.8, 3.0], [-4, 1.5, 3.2],
    [26, 1.2, 2.5], [-42, -2.5, 2.8], [44, 3.0, 2.2], [-8, -4.0, 2.2]
  ]) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), aoMat);
    d.rotation.x = -Math.PI / 2; d.position.set(x, 0.016, z);
    B.group.add(d);
  }

  // 天空（地平線柔和銜接霧色，消除遠景斷層）
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 24, 12), new THREE.MeshBasicMaterial({ map: T.skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false }));
  B.group.add(sky);

  // 遠景：柔和融入霧中的低矮廢墟輪廓
  const silMat = new THREE.MeshBasicMaterial({ color: 0x52565a, fog: true });
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const r = 105 + rnd() * 25;
    const h = 5 + rnd() * 9;
    const m = new THREE.Mesh(new THREE.BoxGeometry(12 + rnd() * 14, h, 10 + rnd() * 10), silMat);
    m.position.set(Math.cos(a) * r, h / 2 - 1.5, Math.sin(a) * r);
    m.rotation.y = rnd();
    B.group.add(m);
  }

  const cover: CoverPoint[] = [];
  const cp = (x: number, z: number) => cover.push({ pos: new THREE.Vector3(x, 0, z) });
  // 掩體旁的站位
  for (const [x, z] of [[-20, -4.6], [-20, -2.4], [-17.2, -1.8], [-19.2, -1.8], [20, 4.6], [20, 2.4], [17.2, 1.8], [19.2, 1.8],
    [-3, 16], [-3, 18], [3.5, -15], [3.5, -17], [-35, 2.5], [-37, 2.5], [36, -2.5], [38, -2.5],
    [-30, -4.3], [31, 4.2], [-14, 5.2], [14.5, -5.3], [2.5, 0.2], [2.5, 5.8], [-33, 1.2], [-33, -4.2],
    [-8, -2.8], [10, 3.8], [44, 1.8], [-46, 4.6], [47, -4.4], [-5, 25.8], [4.8, -26.8],
    [-24, 8.0], [-12.5, -8.0], [13, 8.0], [26, -8.0], [-40, -8.0], [40, 8.0], [-6.5, 12], [6.5, -12], [-6.5, -28], [6.5, 28],
    [5.5, 3], [-1, 3], [-52, 6], [52, -6], [-52, -6], [52, 6]]) cp(x, z);

  const waypoints: THREE.Vector3[] = [];
  for (let x = -52; x <= 52; x += 6) for (const z of [-5.5, 0, 5.5]) waypoints.push(new THREE.Vector3(x, 0, z));
  for (let z = -36; z <= 36; z += 6) for (const x of [-4.5, 0, 4.5]) if (Math.abs(z) > 6) waypoints.push(new THREE.Vector3(x, 0, z));

  const spawns = {
    allies: [new THREE.Vector3(-50, 0, -3), new THREE.Vector3(-51, 0, 2), new THREE.Vector3(-48, 0, 5), new THREE.Vector3(-47, 0, -5), new THREE.Vector3(-52, 0, 0)],
    axis: [new THREE.Vector3(50, 0, 3), new THREE.Vector3(51, 0, -2), new THREE.Vector3(48, 0, -5), new THREE.Vector3(47, 0, 5), new THREE.Vector3(52, 0, 0)],
  };

  return { group: B.group, colliders: B.colliders, cover, waypoints, spawns, lamps, bounds };
}
