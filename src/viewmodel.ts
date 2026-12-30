// 第一人稱武器模型（程序化建模）
import * as THREE from 'three';
import * as T from './textures';

export type WeaponId = 'kar98' | 'mp40' | 'garand' | 'trench' | 'grenade';

export interface ViewModel {
  root: THREE.Group;
  muzzle: THREE.Object3D;
  eject: THREE.Object3D;
  bolt?: THREE.Object3D;
  mag?: THREE.Object3D;
  pump?: THREE.Object3D;
}

const M = () => new THREE.MeshLambertMaterial({ map: T.gunMetalTexture(), color: 0xd0d4d8 });
const MD = () => new THREE.MeshLambertMaterial({ map: T.gunMetalTexture(), color: 0x989ca0 });
const W = () => new THREE.MeshLambertMaterial({ map: T.gunWoodTexture() });
const WD = () => new THREE.MeshLambertMaterial({ map: T.gunWoodTexture(), color: 0xc2aa96 });
const BK = () => new THREE.MeshLambertMaterial({ map: T.clothTexture(55, [82, 50, 34]) }); // 膠木護木
const SKD = () => new THREE.MeshLambertMaterial({ map: T.skinTexture(), color: 0xf2e4d8 });
// 盟軍橄欖綠羊毛軍服袖子（不重複壓暗，保留布料質感）
const SL = () => new THREE.MeshLambertMaterial({ map: T.camoTexture(40, [[82, 84, 64], [68, 70, 52], [90, 90, 70]]) });
const CUFF = () => new THREE.MeshLambertMaterial({ map: T.clothTexture(42, [58, 60, 46]) });
const GLOVE = () => new THREE.MeshLambertMaterial({ map: T.clothTexture(44, [96, 86, 68]) });

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o;
}
function cyl(r1: number, r2: number, len: number, m: THREE.Material, x = 0, y = 0, z = 0, seg = 8) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, seg), m); o.rotation.x = Math.PI / 2; o.position.set(x, y, z); return o;
}
// 槍托側剖面沿 Z 擠出：(z, 上緣 y, 下緣 y)
function stockProfile(m: THREE.Material, width: number, pts: [number, number, number][]) {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (const p of pts.slice(1)) shape.lineTo(p[0], p[1]);
  for (const p of [...pts].reverse()) shape.lineTo(p[0], p[2]);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 });
  g.translate(0, 0, -width / 2);
  g.rotateY(-Math.PI / 2);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 3);
  return new THREE.Mesh(g, m);
}
// 從手腕 a 延伸到畫面下側 b 的軍服前臂
function limb(a: THREE.Vector3, b: THREE.Vector3, rWrist: number, rElbow: number, m: THREE.Material, cuffMat: THREE.Material) {
  const dir = b.clone().sub(a); const len = dir.length();
  const o = new THREE.Mesh(new THREE.CylinderGeometry(rElbow, rWrist, len, 10), m);
  o.position.copy(a).add(b).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  o.scale.z = 0.88;
  // 袖口捲邊
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(rWrist * 1.12, rWrist * 1.06, 0.045, 10), cuffMat);
  cuff.position.copy(a).lerp(b, 0.06);
  cuff.quaternion.copy(o.quaternion);
  const g = new THREE.Group(); g.add(o); g.add(cuff);
  return g;
}
function hand(x: number, y: number, z: number, sx = 1, curled = true) {
  const g = new THREE.Group();
  const sk = SKD(), gl = GLOVE();
  // 手背略帶軍用露指手套質感，手指為自然膚色
  g.add(box(0.064 * sx, 0.062, 0.088, gl));
  if (curled) {
    for (let i = 0; i < 4; i++) {
      g.add(box(0.068 * sx, 0.015, 0.018, sk, 0, 0.02 - i * 0.015, -0.046));
    }
    // 拇指扣在側面
    g.add(box(0.018, 0.018, 0.048, sk, -0.036 * sx, 0.022, -0.012));
  }
  g.position.set(x, y, z);
  return g;
}

export function buildViewModel(id: WeaponId): ViewModel {
  const root = new THREE.Group();
  const m = M(), md = MD(), w = W(), wd = WD(), sl = SL(), cuff = CUFF();
  const muzzle = new THREE.Object3D();
  const eject = new THREE.Object3D();
  const vm: ViewModel = { root, muzzle, eject };

  // 步槍/霰彈槍雙手：左臂從左下斜托護木，右臂從右下握槍頸
  const rifleArms = (gripZ: number, foreZ: number, y = 0) => {
    root.add(hand(0.014, -0.048 + y, gripZ, 1));
    root.add(limb(
      new THREE.Vector3(0.028, -0.065 + y, gripZ + 0.03),
      new THREE.Vector3(0.26, -0.34 + y, gripZ + 0.36),
      0.036, 0.052, sl, cuff
    ));
    root.add(hand(-0.008, -0.038 + y, foreZ, -1.02));
    root.add(limb(
      new THREE.Vector3(-0.022, -0.062 + y, foreZ + 0.02),
      new THREE.Vector3(-0.30, -0.34 + y, foreZ + 0.32),
      0.042, 0.060, sl, cuff
    ));
  };

  if (id === 'kar98' || id === 'garand') {
    const garand = id === 'garand';
    // 槍托（比例收斂，開鏡時貼腮在視線下方不擋視線）
    root.add(stockProfile(w, 0.040, [[-0.05, 0.014, -0.044], [0.08, 0.016, -0.056], [0.22, 0.018, -0.082], [0.33, 0.018, -0.102]]));
    root.add(stockProfile(md, 0.042, [[0.328, 0.018, -0.102], [0.338, 0.018, -0.102]])); // 鐵製托底板
    const wrist = box(0.038, 0.062, 0.1, w, 0, -0.014, -0.06); wrist.rotation.x = 0.12; root.add(wrist);
    // 護木與槍管
    root.add(box(0.042, 0.048, 0.46, w, 0, -0.004, -0.31));
    root.add(cyl(0.010, 0.012, garand ? 0.52 : 0.62, m, 0, 0.032, garand ? -0.43 : -0.47));
    root.add(box(0.044, 0.028, 0.22, wd, 0, 0.022, -0.26)); // 上護木
    // 金屬槍管箍環
    root.add(box(0.048, 0.052, 0.016, md, 0, 0.008, -0.36));
    root.add(box(0.046, 0.046, 0.018, md, 0, 0.010, -0.52));
    // 機匣
    root.add(cyl(0.018, 0.018, 0.17, md, 0, 0.022, -0.01, 8));
    if (!garand) {
      const bolt = new THREE.Group();
      bolt.add(cyl(0.010, 0.010, 0.15, m, 0, 0, 0));
      const handle = cyl(0.0055, 0.0055, 0.055, m, 0.026, -0.012, 0.055); handle.rotation.z = Math.PI / 2; bolt.add(handle);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.012, 7, 5), m); knob.position.set(0.052, -0.024, 0.055); bolt.add(knob);
      bolt.position.set(0, 0.028, 0.0);
      root.add(bolt); vm.bolt = bolt;
    } else {
      // Garand 機匣拉柄與導氣管
      root.add(box(0.012, 0.012, 0.12, m, 0.024, 0.028, -0.02));
      root.add(cyl(0.008, 0.008, 0.34, md, 0, 0.012, -0.52));
    }
    // 準星與照門（對齊 y = 0.054，方便精準開鏡瞄準）
    const fz = garand ? -0.67 : -0.76;
    root.add(box(0.020, 0.012, 0.022, md, 0, 0.038, fz + 0.01));
    root.add(box(0.004, 0.024, 0.005, m, 0, 0.052, fz)); // 準星柱
    // 準星護翼
    root.add(box(0.0035, 0.020, 0.012, md, -0.012, 0.050, fz));
    root.add(box(0.0035, 0.020, 0.012, md, 0.012, 0.050, fz));
    // 表尺照門（V 形缺口）
    root.add(box(0.028, 0.012, 0.032, md, 0, 0.044, -0.14));
    root.add(box(0.007, 0.012, 0.010, md, -0.010, 0.054, -0.13));
    root.add(box(0.007, 0.012, 0.010, md, 0.010, 0.054, -0.13));
    // 扳機護圈
    root.add(box(0.024, 0.007, 0.07, md, 0, -0.068, 0.0));
    root.add(box(0.024, 0.028, 0.007, md, 0, -0.054, 0.032));
    // 皮革槍背帶
    root.add(box(0.016, 0.004, 0.48, new THREE.MeshLambertMaterial({ color: 0x3a2a1c }), 0.0, -0.046, -0.25));
    muzzle.position.set(0, 0.032, fz - 0.02);
    eject.position.set(0.02, 0.048, -0.02);
    rifleArms(0.01, -0.32);
  } else if (id === 'mp40') {
    const bk = BK();
    root.add(cyl(0.023, 0.023, 0.32, md, 0, 0.0, -0.06, 10));         // 圓筒機匣
    root.add(cyl(0.010, 0.010, 0.24, m, 0, 0.004, -0.33));            // 槍管
    root.add(cyl(0.016, 0.016, 0.04, md, 0, 0.004, -0.22));           // 槍管螺母
    root.add(box(0.010, 0.016, 0.14, md, 0, -0.014, -0.34));          // 槍管下護條
    root.add(box(0.044, 0.042, 0.16, bk, 0, -0.014, 0.02));           // 棕色膠木護木
    const grip = box(0.034, 0.115, 0.046, bk, 0, -0.082, 0.09); grip.rotation.x = 0.28; root.add(grip);
    const mag = new THREE.Group();
    mag.add(box(0.024, 0.24, 0.038, md, 0, -0.12, 0));
    mag.position.set(0, -0.02, -0.12);
    root.add(mag); vm.mag = mag;
    root.add(box(0.032, 0.048, 0.048, m, 0, -0.032, -0.12));
    // 摺疊金屬槍托
    const s1 = box(0.009, 0.009, 0.24, m, -0.018, -0.022, 0.28); s1.rotation.x = -0.15; root.add(s1);
    const s2 = box(0.009, 0.009, 0.24, m, 0.018, -0.022, 0.28); s2.rotation.x = -0.15; root.add(s2);
    root.add(box(0.048, 0.046, 0.01, md, 0, -0.056, 0.40));
    // 準星與照門（對齊 y = 0.034）
    root.add(box(0.004, 0.022, 0.005, m, 0, 0.032, -0.44));
    const hood = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.0025, 5, 10), md);
    hood.position.set(0, 0.032, -0.44); root.add(hood);
    root.add(box(0.007, 0.012, 0.010, md, -0.009, 0.032, -0.02));
    root.add(box(0.007, 0.012, 0.010, md, 0.009, 0.032, -0.02));
    muzzle.position.set(0, 0.004, -0.46);
    eject.position.set(0.025, 0.02, -0.08);
    // 右手握把，左手扶彈匣井
    root.add(hand(0.012, -0.085, 0.09, 1));
    root.add(limb(new THREE.Vector3(0.026, -0.10, 0.11), new THREE.Vector3(0.25, -0.35, 0.42), 0.036, 0.052, sl, cuff));
    root.add(hand(-0.008, -0.055, -0.13, -1));
    root.add(limb(new THREE.Vector3(-0.022, -0.078, -0.10), new THREE.Vector3(-0.30, -0.36, 0.20), 0.042, 0.060, sl, cuff));
  } else if (id === 'trench') {
    root.add(stockProfile(w, 0.042, [[-0.04, 0.012, -0.044], [0.10, 0.014, -0.058], [0.28, 0.014, -0.098]]));
    root.add(stockProfile(md, 0.044, [[0.278, 0.014, -0.098], [0.288, 0.014, -0.098]]));
    root.add(cyl(0.012, 0.012, 0.60, md, 0, 0.028, -0.34));
    // 戰壕槍經典散熱護罩
    root.add(cyl(0.016, 0.016, 0.34, m, 0, 0.028, -0.44, 8));
    root.add(cyl(0.011, 0.011, 0.48, m, 0, -0.004, -0.30));
    root.add(box(0.044, 0.062, 0.20, md, 0, 0.004, -0.02));
    const pump = new THREE.Group();
    pump.add(box(0.050, 0.048, 0.16, wd, 0, 0, 0));
    for (let i = 0; i < 5; i++) pump.add(box(0.054, 0.004, 0.008, w, 0, -0.02, -0.06 + i * 0.03));
    pump.position.set(0, -0.006, -0.28);
    root.add(pump); vm.pump = pump;
    // 黃銅珠狀準星（y = 0.046）
    root.add(new THREE.Mesh(new THREE.SphereGeometry(0.005, 6, 5), new THREE.MeshLambertMaterial({ color: 0xd8b454 })).translateY(0.046).translateZ(-0.62));
    muzzle.position.set(0, 0.028, -0.65);
    eject.position.set(0.026, 0.01, -0.02);
    rifleArms(0.01, -0.28);
  } else {
    // 鳳梨手榴彈：橢圓彈體 + 分段刻紋 + 保險握片
    const olive = new THREE.MeshLambertMaterial({ map: T.metalTexture(18, [86, 92, 62]), color: 0xd8d8c8 });
    const dark = new THREE.MeshLambertMaterial({ color: 0x2e3226 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), olive);
    body.scale.set(1, 1.3, 1); body.position.set(0, 0.02, 0);
    root.add(body);
    for (let i = 0; i < 3; i++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.047 - Math.abs(i - 1) * 0.006, 0.0035, 4, 12), dark); ring.rotation.x = Math.PI / 2; ring.position.y = -0.012 + i * 0.032; root.add(ring); }
    for (let i = 0; i < 6; i++) { const rib = box(0.004, 0.11, 0.006, dark, Math.sin(i * Math.PI / 3) * 0.048, 0.02, Math.cos(i * Math.PI / 3) * 0.048); rib.rotation.y = i * Math.PI / 3; root.add(rib); }
    root.add(box(0.03, 0.022, 0.03, new THREE.MeshLambertMaterial({ color: 0x55584a }), 0, 0.092, 0));
    const lever = box(0.014, 0.1, 0.006, new THREE.MeshLambertMaterial({ color: 0x6a6d5c }), 0, 0.04, 0.052); root.add(lever);
    const pin = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0025, 4, 10), new THREE.MeshLambertMaterial({ color: 0x9a9a90 })); pin.position.set(0.022, 0.09, 0); root.add(pin);
    const h = hand(0.0, -0.01, 0.01, 1.25); h.scale.set(1.05, 1.15, 1.1); root.add(h);
    root.add(limb(new THREE.Vector3(0.02, -0.045, 0.04), new THREE.Vector3(0.24, -0.36, 0.30), 0.036, 0.050, sl, cuff));
    const inner = new THREE.Group();
    for (const ch of [...root.children]) inner.add(ch);
    inner.rotation.set(-0.2, 0.4, 0.25);
    root.add(inner);
    muzzle.position.set(0, 0, -0.1);
    eject.position.set(0, 0, 0);
  }
  root.add(muzzle); root.add(eject);
  return vm;
}
