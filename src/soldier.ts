// 低面數士兵模型（程序化建模）：德式鋼盔敵軍、盟軍 M1 鋼盔友軍。
import * as THREE from 'three';
import * as T from './textures';

export type Team = 'allies' | 'axis';

export interface SoldierRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  legL: THREE.Group; legR: THREE.Group;
  shinL: THREE.Group; shinR: THREE.Group;
  armL: THREE.Group; armR: THREE.Group;
  foreL: THREE.Group; foreR: THREE.Group;
  gun: THREE.Group;
  mats: THREE.Material[];
}

let _blob: THREE.Material | null = null;
function blobMat() {
  if (!_blob) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(0,0,0,0.82)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.45)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    _blob = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
  }
  return _blob;
}
const cache = new Map<string, THREE.Material>();
function lam(key: string, make: () => THREE.Material) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key)!;
}

function part(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

export function buildSoldier(team: Team, variant = 0): SoldierRig {
  const axis = team === 'axis';
  const uni = axis
    ? lam('uniA' + (variant % 2), () => new THREE.MeshLambertMaterial({ map: T.clothTexture(40 + variant, variant % 2 ? [84, 92, 82] : [74, 82, 74]) }))
    : lam('uniB' + (variant % 2), () => new THREE.MeshLambertMaterial({ map: T.camoTexture(60 + variant, [[116, 106, 74], [86, 78, 54], [74, 82, 56]]) }));
  const collarM = axis
    ? lam('colA', () => new THREE.MeshLambertMaterial({ map: T.clothTexture(48, [46, 54, 48]) }))
    : lam('colB', () => new THREE.MeshLambertMaterial({ map: T.clothTexture(49, [96, 88, 62]) }));
  const pants = axis
    ? lam('pantsA', () => new THREE.MeshLambertMaterial({ map: T.clothTexture(65, [70, 76, 68]) }))
    : lam('pantsB', () => new THREE.MeshLambertMaterial({ map: T.clothTexture(66, [88, 80, 56]) }));
  const gaiters = lam('gaiters', () => new THREE.MeshLambertMaterial({ map: T.clothTexture(67, [104, 98, 76]) }));
  const helm = axis
    ? lam('helmA', () => new THREE.MeshLambertMaterial({ map: T.clothTexture(70, [62, 68, 60]) }))
    : lam('helmB', () => new THREE.MeshLambertMaterial({ map: T.clothTexture(71, [76, 82, 56]) }));
  const leather = lam('leather', () => new THREE.MeshLambertMaterial({ map: T.clothTexture(72, [38, 30, 22]) }));
  const canvas = lam('canvas', () => new THREE.MeshLambertMaterial({ map: T.clothTexture(75, [104, 96, 72]) }));
  const canister = lam('canister', () => new THREE.MeshLambertMaterial({ map: T.metalTexture(76, [66, 74, 62]) }));
  const buckle = lam('buckle', () => new THREE.MeshLambertMaterial({ color: 0x9c9478 }));
  const boots = lam('boots', () => new THREE.MeshLambertMaterial({ map: T.clothTexture(73, [28, 24, 20]) }));
  const skin = lam('skin', () => new THREE.MeshLambertMaterial({ map: T.skinTexture() }));
  const face = lam('face' + variant, () => new THREE.MeshLambertMaterial({ map: T.faceTexture(80 + variant) }));
  const gunM = lam('gunM', () => new THREE.MeshLambertMaterial({ map: T.gunMetalTexture() }));
  const gunW = lam('gunW', () => new THREE.MeshLambertMaterial({ map: T.gunWoodTexture() }));

  const root = new THREE.Group();
  // 明顯的落地軟陰影，消除飄浮感
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.64, 16), blobMat());
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.03; blob.scale.set(1.0, 1.2, 1); root.add(blob);

  const hips = new THREE.Group(); hips.position.y = 0.92; root.add(hips);
  const torso = new THREE.Group(); hips.add(torso);

  // 軀幹（微倒梯形，軍服下擺）
  const chest = part(new THREE.CylinderGeometry(0.24, 0.20, 0.58, 8), uni, 0, 0.33, 0);
  chest.scale.z = 0.65; chest.rotation.y = Math.PI / 8;
  torso.add(chest);
  // 軍服下擺
  const skirtTunic = part(new THREE.CylinderGeometry(0.21, 0.225, 0.16, 8), uni, 0, 0.0, 0);
  skirtTunic.scale.z = 0.66; skirtTunic.rotation.y = Math.PI / 8;
  torso.add(skirtTunic);
  const pelvis = part(new THREE.BoxGeometry(0.36, 0.18, 0.23), pants, 0, -0.05, 0);
  hips.add(pelvis);

  // 腰帶、帶扣、前後裝備
  torso.add(part(new THREE.BoxGeometry(0.45, 0.068, 0.29), leather, 0, 0.06, 0));
  torso.add(part(new THREE.BoxGeometry(0.065, 0.058, 0.03), buckle, 0, 0.06, 0.148));
  // 前方彈匣袋
  torso.add(part(new THREE.BoxGeometry(0.11, 0.11, 0.065), leather, -0.14, 0.09, 0.15));
  torso.add(part(new THREE.BoxGeometry(0.11, 0.11, 0.065), leather, 0.14, 0.09, 0.15));

  // 前後 Y 字背帶（正面與背面皆有細節）
  const strap = lam('strap', () => new THREE.MeshLambertMaterial({ map: T.clothTexture(74, [44, 36, 26]) }));
  for (const sx of [-1, 1]) {
    const sf = part(new THREE.BoxGeometry(0.044, 0.52, 0.02), strap, sx * 0.11, 0.35, 0.148);
    sf.rotation.z = sx * 0.08; torso.add(sf);
    const sb = part(new THREE.BoxGeometry(0.044, 0.38, 0.02), strap, sx * 0.09, 0.42, -0.148);
    sb.rotation.z = -sx * 0.22; torso.add(sb);
  }
  torso.add(part(new THREE.BoxGeometry(0.048, 0.24, 0.02), strap, 0, 0.18, -0.148));

  if (axis) {
    // 德軍背面經典裝備：圓筒防毒面具罐 + 麵包袋 + 水壺
    const gm = part(new THREE.CylinderGeometry(0.058, 0.058, 0.28, 9), canister, -0.02, 0.12, -0.19);
    gm.rotation.z = Math.PI / 2 - 0.18; torso.add(gm);
    torso.add(part(new THREE.BoxGeometry(0.20, 0.16, 0.09), canvas, 0.04, 0.01, -0.17)); // 麵包袋
    torso.add(part(new THREE.CylinderGeometry(0.042, 0.046, 0.14, 7), leather, 0.16, 0.04, -0.15)); // 水壺
    // 肩章
    for (const sx of [-1, 1]) torso.add(part(new THREE.BoxGeometry(0.09, 0.02, 0.05), collarM, sx * 0.17, 0.62, 0));
  } else {
    // 盟軍背面裝備：帆布野戰背包 + 圓鍬 + 水壺
    torso.add(part(new THREE.BoxGeometry(0.28, 0.34, 0.13), canvas, 0, 0.32, -0.19));
    torso.add(part(new THREE.BoxGeometry(0.29, 0.05, 0.14), strap, 0, 0.38, -0.19));
    torso.add(part(new THREE.BoxGeometry(0.11, 0.18, 0.03), canister, 0, 0.22, -0.26)); // 工兵鏟
    torso.add(part(new THREE.CylinderGeometry(0.042, 0.046, 0.14, 7), canvas, -0.17, 0.04, -0.14));
  }
  // 深色立領
  torso.add(part(new THREE.CylinderGeometry(0.095, 0.105, 0.08, 8), collarM, 0, 0.63, 0));

  // 頭
  const head = new THREE.Group(); head.position.y = 0.66; torso.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.116, 10, 8), skin);
  skull.scale.set(0.92, 1.10, 1.0); skull.position.y = 0.12; head.add(skull);
  const fm = face.clone(); fm.transparent = false;
  const faceP = new THREE.Mesh(new THREE.SphereGeometry(0.120, 8, 6, Math.PI / 2 - 0.72, 1.44, 0.62, 1.35), fm);
  faceP.scale.copy(skull.scale); faceP.position.y = 0.12; head.add(faceP);
  head.add(part(new THREE.CylinderGeometry(0.052, 0.06, 0.08, 7), skin, 0, 0.0, 0));

  if (axis) {
    // 德軍 M35/M40 鋼盔（標誌性帽檐與護頸裙邊）
    const dome = part(new THREE.SphereGeometry(0.15, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56), helm, 0, 0.17, 0);
    dome.scale.set(1.0, 0.94, 1.12); head.add(dome);
    const brim = part(new THREE.CylinderGeometry(0.168, 0.184, 0.052, 12), helm, 0, 0.148, -0.006);
    brim.scale.set(1.0, 1, 1.16); head.add(brim);
    const skirt = part(new THREE.CylinderGeometry(0.148, 0.168, 0.075, 10, 1, false, Math.PI * 0.75, Math.PI * 1.5), helm, 0, 0.105, -0.025);
    skirt.scale.set(1.02, 1, 1.12); head.add(skirt);
  } else {
    // 盟軍 M1 鋼盔 + 顎帶
    const dome = part(new THREE.SphereGeometry(0.158, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56), helm, 0, 0.165, 0);
    dome.scale.set(1.04, 0.92, 1.14); head.add(dome);
    const brim = part(new THREE.CylinderGeometry(0.182, 0.186, 0.024, 12), helm, 0, 0.155, 0.01);
    brim.scale.set(1.02, 1, 1.12); head.add(brim);
    head.add(part(new THREE.BoxGeometry(0.20, 0.016, 0.02), leather, 0, 0.05, 0.06));
  }

  // 腿（稍粗壯、德軍長筒皮靴 / 盟軍帆布綁腿+軍靴）
  const mkLeg = (sx: number) => {
    const leg = new THREE.Group(); leg.position.set(sx * 0.105, -0.08, 0); hips.add(leg);
    leg.add(part(new THREE.CylinderGeometry(0.105, 0.088, 0.43, 8), pants, 0, -0.21, 0));
    const shin = new THREE.Group(); shin.position.y = -0.42; leg.add(shin);
    shin.add(part(new THREE.CylinderGeometry(0.085, 0.072, 0.36, 8), axis ? boots : gaiters, 0, -0.18, 0));
    shin.add(part(new THREE.BoxGeometry(0.155, 0.105, 0.27), boots, 0, -0.37, 0.04));
    return { leg, shin };
  };
  const L = mkLeg(-1), R = mkLeg(1);

  // 手臂（肩寬收斂，自然貼合軀幹）
  const mkArm = (sx: number) => {
    const arm = new THREE.Group(); arm.position.set(sx * 0.235, 0.55, 0); torso.add(arm);
    arm.add(part(new THREE.CylinderGeometry(0.074, 0.064, 0.30, 8), uni, 0, -0.14, 0));
    arm.add(part(new THREE.SphereGeometry(0.082, 7, 5), uni, 0, 0, 0));
    const fore = new THREE.Group(); fore.position.y = -0.28; arm.add(fore);
    fore.add(part(new THREE.CylinderGeometry(0.062, 0.050, 0.27, 8), uni, 0, -0.13, 0));
    fore.add(part(new THREE.BoxGeometry(0.082, 0.082, 0.095), skin, 0, -0.28, 0));
    return { arm, fore };
  };
  const AL = mkArm(-1), AR = mkArm(1);

  // 武器（更清楚的步槍/衝鋒槍剪影）
  const gun = new THREE.Group();
  const stock = part(new THREE.BoxGeometry(0.05, 0.095, 0.44), gunW, 0, 0, -0.10); gun.add(stock);
  const barrel = part(new THREE.CylinderGeometry(0.013, 0.013, 0.62, 6), gunM, 0, 0.036, 0.40); barrel.rotation.x = Math.PI / 2; gun.add(barrel);
  const handG = part(new THREE.BoxGeometry(0.055, 0.062, 0.28), gunW, 0, 0.018, 0.24); gun.add(handG);
  const rec = part(new THREE.BoxGeometry(0.046, 0.055, 0.16), gunM, 0, 0.032, 0.06); gun.add(rec);
  if (axis && variant % 2 === 1) {
    // 部分德軍持 MP40 下掛彈匣
    gun.add(part(new THREE.BoxGeometry(0.028, 0.22, 0.04), gunM, 0, -0.11, 0.22));
  }
  torso.add(gun);

  root.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = false; } });
  return { root, hips, torso, head, legL: L.leg, legR: R.leg, shinL: L.shin, shinR: R.shin, armL: AL.arm, armR: AR.arm, foreL: AL.fore, foreR: AR.fore, gun, mats: [] };
}

export type Pose = 'idle' | 'walk' | 'run' | 'crouch' | 'dead';

export function animateSoldier(r: SoldierRig, pose: Pose, t: number, aimPitch: number, deathT: number, hitT: number, crouch: boolean) {
  r.hips.position.y = 0.92; r.hips.rotation.set(0, 0, 0);
  r.torso.rotation.set(0, 0, 0);
  r.root.rotation.set(0, r.root.rotation.y, 0);
  r.root.position.y = 0;
  const swing = pose === 'run' ? 0.85 : pose === 'walk' ? 0.55 : 0;
  const freq = pose === 'run' ? 11 : 7.5;
  const s = Math.sin(t * freq);
  r.legL.rotation.x = s * swing; r.legR.rotation.x = -s * swing;
  r.shinL.rotation.x = Math.max(0, -s) * swing * 0.9; r.shinR.rotation.x = Math.max(0, s) * swing * 0.9;
  if (swing) r.hips.position.y = 0.92 + Math.abs(Math.cos(t * freq)) * 0.03;

  // 實戰持槍側身姿態（避免僵硬直立或類 T-pose）
  r.armR.rotation.set(-0.85 + aimPitch * 0.6, 0.08, -0.18);
  r.foreR.rotation.set(-1.15, 0, 0);
  r.armL.rotation.set(-1.10 + aimPitch * 0.6, -0.45, 0.42);
  r.foreL.rotation.set(-0.75, 0.25, 0);
  r.gun.position.set(0.08, 0.40, 0.34);
  if (deathT < 0) {
    r.torso.rotation.x = 0.10;
    r.torso.rotation.y = -0.18;
  }
  r.gun.rotation.set(aimPitch, 0.18, 0);
  r.head.rotation.set(aimPitch * 0.5, 0.18, 0);

  if (crouch) {
    r.hips.position.y = 0.62;
    r.legL.rotation.x = -1.2; r.legR.rotation.x = -1.0;
    r.shinL.rotation.x = 1.9; r.shinR.rotation.x = 1.8;
  }
  if (hitT > 0) {
    r.torso.rotation.x = -0.35 * hitT;
    r.torso.rotation.z = 0.15 * hitT;
  }
  if (deathT >= 0) {
    const k = Math.min(1, deathT / 0.7);
    const e = 1 - (1 - k) * (1 - k);
    r.root.rotation.x = -e * Math.PI / 2 * 0.96;
    r.root.position.y = e * 0.12;
    r.armR.rotation.set(-0.4, 0.6, 0.3); r.armL.rotation.set(-0.3, -0.8, -0.4);
    r.legL.rotation.x = 0.1 * e; r.legR.rotation.x = -0.3 * e;
    r.shinL.rotation.x = 0.3 * e;
    r.gun.position.set(0.35, 0.2, 0.1);
    r.head.rotation.set(0.3 * e, 0, 0);
  }
}
