import * as THREE from 'three';
import { FEEL, type Material } from './feel';
import { buildMap, type Box, type MapData } from './map';
import { buildSoldier, updateSoldierRig, loadSoldierModels, attachPendingModels, type SoldierRig, type Team } from './soldier';
import { buildViewModel, type ViewModel, type WeaponId } from './viewmodel';
import { WEAPONS, LOADOUT, type WeaponDef } from './weapons';
import { AudioSys } from './audio';
import * as T from './textures';

const INTERNAL_H = 480;
const ASPECT = 4 / 3;
const BASE_FOV = 72;
const EYE = 1.66, EYE_CROUCH = 1.08;
const RADIUS = 0.36;

interface WeaponState { mag: number; reserve: number; reloadStage: number; reloadT: number; reloadTotal: number; reloading: boolean; reloadEmpty: boolean; }

interface Soldier {
  id: number; name: string; team: Team; rig: SoldierRig;
  pos: THREE.Vector3; vel: THREE.Vector3; yaw: number; pitch: number;
  hp: number; alive: boolean; deathT: number; respawnT: number; hitT: number;
  weapon: WeaponDef; ammo: number;
  target: Soldier | null; goal: THREE.Vector3 | null; path: THREE.Vector3[];
  state: 'roam' | 'cover' | 'fight';
  thinkT: number; fireT: number; burst: number; burstPause: number;
  animT: number; moving: boolean; crouch: boolean; stepT: number;
  strafeDir: number; strafeT: number; stuckT: number; lastSeen: number;
  kills: number; deaths: number; isPlayer: boolean;
  reactT: number;
}

interface Particle {
  mesh: THREE.Object3D; vel: THREE.Vector3; life: number; maxLife: number;
  gravity: number; grow: number; spin: THREE.Vector3; kind: string; drag: number;
}
interface Shell { mesh: THREE.Mesh; vel: THREE.Vector3; av: THREE.Vector3; life: number; bounces: number; mat: Material; }
interface Decal { mesh: THREE.Mesh; life: number; }
interface Tracer { mesh: THREE.Mesh; life: number; from: THREE.Vector3; to: THREE.Vector3; }
interface Grenade { mesh: THREE.Mesh; vel: THREE.Vector3; fuse: number; }

const NAMES_A = ['HARRIS', 'MILLER', 'KOWALSKI', 'BAKER', 'REED', 'DOYLE'];
const NAMES_X = ['KRUGER', 'VOGEL', 'BRANDT', 'SEIDEL', 'HOFFMAN', 'LANGE'];

export class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  vmScene = new THREE.Scene();
  vmCamera: THREE.PerspectiveCamera;
  rt: THREE.WebGLRenderTarget;
  postScene = new THREE.Scene();
  postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  postMat!: THREE.ShaderMaterial;
  glCanvas: HTMLCanvasElement;
  hud: HTMLCanvasElement;
  hctx: CanvasRenderingContext2D;
  map: MapData;
  audio = new AudioSys();
  soldiers: Soldier[] = [];
  player!: Soldier;
  keys = new Set<string>();
  mouseDown = [false, false, false];
  locked = false;
  state: 'menu' | 'loading' | 'play' | 'paused' | 'over' = 'menu';
  yaw = 0; pitch = 0;
  pos = new THREE.Vector3(); vel = new THREE.Vector3();
  onGround = true; crouch = false; eye = EYE;
  sensitivity = 1.0;
  ads = 0; adsWanted = false; breathT = 0;
  recoilPitch = 0; recoilYaw = 0; recoilT = 99; recoilPeak = 0;
  viewPunch = 0;
  weapons: Record<string, WeaponState> = {};
  curWeapon: WeaponId = 'kar98';
  vms: Record<string, ViewModel> = {};
  fireCooldown = 0;
  boltT = -1; boltStageDone = 0;
  pumpT = -1;
  switchT = 0;
  grenades = 3;
  grenadeCook = -1;
  particles: Particle[] = [];
  shells: Shell[] = [];
  decals: Decal[] = [];
  tracers: Tracer[] = [];
  nades: Grenade[] = [];
  flashSprite!: THREE.Sprite; flashT = 0;
  flashLight!: THREE.PointLight; flashLightT = 0;
  hitstop = 0;
  time = 0; roundTime = 300; roundLen = 300;
  score = { allies: 0, axis: 0 };
  killfeed: { text: string; t: number; killerTeam: Team; victimTeam: Team; killer: string; victim: string; weapon: string }[] = [];
  hitmarker = 0; hitmarkerHead = false;
  damageDirs: { ang: number; t: number }[] = [];
  hurtFlash = 0;
  bobT = 0; stepDist = 0;
  shake = 0;
  msg = ''; msgT = 0;
  spawnProtect = 0;
  lastFrame = performance.now();
  fpsSmooth = 60;
  menuCamT = 0;
  deathCamT = 0;
  settings = { dither: false, filter: 'soft' as 'sharp' | 'soft', res: 600 };
  stats = { shots: 0, hits: 0 };
  muzzleWorld = new THREE.Vector3();
  decalTex = T.decalTexture('hole');
  bloodTex = T.decalTexture('blood');
  puffTex = T.puffTexture('smoke');
  flashTex = T.puffTexture('flash');
  sparkTex = T.puffTexture('spark');
  shellMat = new THREE.MeshLambertMaterial({ color: 0xc8a24a });
  shardMats: Record<string, THREE.Material> = {};
  minimap: HTMLCanvasElement | null = null;
  debug = false;

  constructor() {
    this.glCanvas = document.getElementById('gl') as HTMLCanvasElement;
    this.hud = document.getElementById('hud') as HTMLCanvasElement;
    this.hctx = this.hud.getContext('2d')!;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.glCanvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(1);
    this.renderer.autoClear = false;
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, ASPECT, 0.05, 400);
    this.vmCamera = new THREE.PerspectiveCamera(55, ASPECT, 0.01, 10);
    this.rt = new THREE.WebGLRenderTarget(INTERNAL_H * ASPECT, INTERNAL_H, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
    this.rt.texture.colorSpace = THREE.SRGBColorSpace;
    this.setupPost();

    this.map = buildMap();
    this.scene.add(this.map.group);
    this.scene.fog = new THREE.FogExp2(0x6e7276, 0.0145);
    this.scene.background = new THREE.Color(0x6e7276);
    this.scene.add(new THREE.HemisphereLight(0xaab4be, 0x3b352d, 1.25));
    const sun = new THREE.DirectionalLight(0xffebd2, 2.25);
    sun.position.set(-38, 34, 22);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0x7c8ea2, 0.55);
    rim.position.set(32, 20, -24);
    this.scene.add(rim);

    this.vmScene.add(new THREE.HemisphereLight(0xd0d4d8, 0x5a564c, 2.0));
    const vl = new THREE.DirectionalLight(0xffffff, 1.0); vl.position.set(-1, 2, 1); this.vmScene.add(vl);
    for (const id of LOADOUT) { const vm = buildViewModel(id); vm.root.visible = false; this.vms[id] = vm; this.vmScene.add(vm.root); }

    this.flashSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true }));
    this.flashSprite.visible = false; this.vmScene.add(this.flashSprite);
    this.flashLight = new THREE.PointLight(0xffb060, 0, 7, 1.6);
    this.scene.add(this.flashLight);
    this.vmScene.add(new THREE.PointLight(0xffb060, 0, 3));

    this.shardMats = {
      stone: new THREE.MeshLambertMaterial({ color: 0x8a8680 }),
      brick: new THREE.MeshLambertMaterial({ color: 0x7a4a38 }),
      wood: new THREE.MeshLambertMaterial({ color: 0x6a5030 }),
      metal: new THREE.MeshLambertMaterial({ color: 0x9a9a90 }),
      dirt: new THREE.MeshLambertMaterial({ color: 0x4a4030 }),
      sand: new THREE.MeshLambertMaterial({ color: 0x8a7c5a }),
      flesh: new THREE.MeshLambertMaterial({ color: 0x5a0c0a }),
      glass: new THREE.MeshLambertMaterial({ color: 0xa0b0b8 }),
    };

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.bindInput();
    this.resetWeapons();
    this.spawnSoldiers();
    loadSoldierModels().then(() => attachPendingModels(this.soldiers.map(s => s.rig))).catch(e => console.error('soldier models', e));
    this.lastFrame = performance.now();
    requestAnimationFrame(() => this.frame());
  }

  setupPost() {
    this.postMat = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: this.rt.texture }, uDither: { value: 0 }, uRes: { value: new THREE.Vector2(640, 480) }, uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D tDiffuse; uniform float uDither; uniform vec2 uRes; varying vec2 vUv;
        float bayer(vec2 p){
          int x = int(mod(p.x, 4.0)); int y = int(mod(p.y, 4.0));
          int i = x + y * 4;
          float m[16];
          m[0]=0.0; m[1]=8.0; m[2]=2.0; m[3]=10.0; m[4]=12.0; m[5]=4.0; m[6]=14.0; m[7]=6.0;
          m[8]=3.0; m[9]=11.0; m[10]=1.0; m[11]=9.0; m[12]=15.0; m[13]=7.0; m[14]=13.0; m[15]=5.0;
          for(int k=0;k<16;k++){ if(k==i) return (m[k]+0.5)/16.0 - 0.5; }
          return 0.0;
        }
        void main(){
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          // 輕微去飽和、壓低暗部，模擬舊時代的灰暗色調
          float l = dot(c, vec3(0.299, 0.587, 0.114));
          c = mix(vec3(l), c, 0.86);
          c = pow(c, vec3(0.86)) * 1.02;
          vec2 d = vUv - 0.5;
          c *= 1.0 - dot(d, d) * 0.32;
          if (uDither > 0.5) {
            float b = bayer(vUv * uRes);
            c = floor(c * vec3(31.0, 63.0, 31.0) + 0.5 + b * 0.55) / vec3(31.0, 63.0, 31.0);
          }
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
      depthTest: false, depthWrite: false,
    });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMat);
    this.postScene.add(q);
  }

  resize() {
    const ww = window.innerWidth, wh = window.innerHeight;
    let h = wh, w = Math.round(h * ASPECT);
    if (w > ww) { w = ww; h = Math.round(w / ASPECT); }
    for (const c of [this.glCanvas, this.hud]) { c.style.width = w + 'px'; c.style.height = h + 'px'; }
    const ih = this.settings.res, iw = Math.round(ih * ASPECT);
    this.renderer.setSize(iw, ih, false);
    this.rt.setSize(iw, ih);
    this.hud.width = iw; this.hud.height = ih;
    this.postMat.uniforms.uRes.value.set(iw, ih);
    const f = this.settings.filter;
    this.rt.texture.magFilter = f === 'soft' ? THREE.LinearFilter : THREE.NearestFilter;
    this.rt.texture.minFilter = f === 'soft' ? THREE.LinearFilter : THREE.NearestFilter;
    this.glCanvas.style.imageRendering = f === 'soft' ? 'auto' : 'pixelated';
    this.hud.style.imageRendering = 'auto';
    this.minimap = null;
  }

  // ---------------- input ----------------
  bindInput() {
    window.addEventListener('keydown', e => {
      if (['Space', 'Tab', 'ControlLeft'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (this.state !== 'play') return;
      if (e.code === 'KeyR') this.startReload();
      if (e.code === 'Digit1') this.switchWeapon('kar98');
      if (e.code === 'Digit2') this.switchWeapon('mp40');
      if (e.code === 'Digit3') this.switchWeapon('garand');
      if (e.code === 'Digit4') this.switchWeapon('trench');
      if (e.code === 'Digit5' || e.code === 'KeyG') this.switchWeapon('grenade');
      if (e.code === 'KeyQ') this.cycleWeapon();
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('mousedown', e => {
      this.audio.init();
      if (this.state !== 'play') return;
      if (!this.locked) { this.lockPointer(); return; }
      this.mouseDown[e.button] = true;
      if (e.button === 0) this.triggerPressed();
      if (e.button === 2) this.adsWanted = true;
    });
    window.addEventListener('mouseup', e => {
      this.mouseDown[e.button] = false;
      if (e.button === 2) this.adsWanted = false;
      if (e.button === 0 && this.curWeapon === 'grenade' && this.grenadeCook >= 0) this.throwGrenade();
    });
    window.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('mousemove', e => {
      if (!this.locked || this.state !== 'play' || !this.player.alive) return;
      const sens = 0.0022 * this.sensitivity * (1 - this.ads * (1 - FEEL.ads.sensMul));
      this.yaw -= e.movementX * sens;
      this.pitch -= e.movementY * sens;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch));
    });
    window.addEventListener('wheel', e => { if (this.state === 'play' && this.locked) this.cycleWeapon(e.deltaY > 0 ? 1 : -1); });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.glCanvas;
      if (!this.locked && this.state === 'play') this.pause();
    });
  }

  lockPointer() {
    const p = this.glCanvas.requestPointerLock() as unknown as Promise<void> | undefined;
    if (p && (p as any).catch) (p as any).catch(() => {});
  }

  // ---------------- setup ----------------
  resetWeapons() {
    this.weapons = {};
    for (const id of LOADOUT) { const d = WEAPONS[id]; this.weapons[id] = { mag: d.mag, reserve: d.reserve, reloadStage: 0, reloadT: 0, reloadTotal: 0, reloading: false, reloadEmpty: false }; }
    this.grenades = 3;
  }

  spawnSoldiers() {
    for (const s of this.soldiers) this.scene.remove(s.rig.root);
    this.soldiers = [];
    const mk = (team: Team, name: string, isPlayer: boolean, i: number): Soldier => {
      const rig = buildSoldier(team, i);
      this.scene.add(rig.root);
      rig.root.visible = !isPlayer;
      const wpn = team === 'axis' ? (i % 3 === 0 ? WEAPONS.mp40 : WEAPONS.kar98) : (i % 3 === 0 ? WEAPONS.mp40 : WEAPONS.garand);
      return {
        id: this.soldiers.length, name, team, rig, pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0,
        hp: 100, alive: true, deathT: -1, respawnT: 0, hitT: 0, weapon: isPlayer ? WEAPONS.kar98 : wpn, ammo: 30,
        target: null, goal: null, path: [], state: 'roam', thinkT: Math.random(), fireT: 1 + Math.random(), burst: 0, burstPause: 0,
        animT: Math.random() * 10, moving: false, crouch: false, stepT: 0, strafeDir: 1, strafeT: 0, stuckT: 0, lastSeen: 0,
        kills: 0, deaths: 0, isPlayer, reactT: 0,
      };
    };
    this.player = mk('allies', 'PLAYER', true, 0);
    this.soldiers.push(this.player);
    for (let i = 0; i < 4; i++) this.soldiers.push(mk('allies', NAMES_A[i], false, i + 1));
    for (let i = 0; i < 5; i++) this.soldiers.push(mk('axis', NAMES_X[i], false, i));
    for (const s of this.soldiers) this.respawn(s, true);
  }

  startMatch() {
    this.audio.init();
    this.state = 'play';
    this.score = { allies: 0, axis: 0 };
    this.roundTime = this.roundLen;
    this.killfeed = [];
    this.resetWeapons();
    this.curWeapon = 'kar98';
    for (const s of this.soldiers) { s.kills = 0; s.deaths = 0; this.respawn(s, true); }
    this.stats = { shots: 0, hits: 0 };
    this.lockPointer();
    this.showMsg('團隊死鬥 — 灰燼街區', 3);
  }

  pause() {
    if (this.state !== 'play') return;
    this.state = 'paused';
    (window as any).__showPause?.();
  }
  resume() { if (this.state === 'paused') { this.state = 'play'; this.lockPointer(); } }
  quitToMenu() {
    this.state = 'menu';
    if (document.pointerLockElement) document.exitPointerLock();
    (window as any).__showMenu?.();
  }

  showMsg(t: string, d = 2) { this.msg = t; this.msgT = d; }

  respawn(s: Soldier, initial = false) {
    const list = this.map.spawns[s.team];
    const p = list[Math.floor(Math.random() * list.length)].clone();
    p.x += (Math.random() - 0.5) * 2; p.z += (Math.random() - 0.5) * 2;
    s.pos.copy(p); s.vel.set(0, 0, 0);
    s.hp = 100; s.alive = true; s.deathT = -1; s.hitT = 0;
    s.yaw = s.team === 'allies' ? -Math.PI / 2 : Math.PI / 2;
    s.rig.root.visible = !s.isPlayer;
    s.goal = null; s.target = null; s.state = 'roam'; s.ammo = 30;
    s.reactT = 0.5;
    if (s.isPlayer) {
      this.pos.copy(p); this.vel.set(0, 0, 0);
      this.yaw = s.yaw; this.pitch = 0;
      this.spawnProtect = 2.0;
      this.resetWeapons();
      this.deathCamT = 0;
      for (const id of LOADOUT) this.weapons[id].reloadStage = 0;
    }
    void initial;
  }

  // ---------------- collision ----------------
  collideMove(pos: THREE.Vector3, dx: number, dz: number, height: number, radius = RADIUS) {
    const tryAxis = (nx: number, nz: number) => {
      const x = pos.x + nx, z = pos.z + nz;
      for (const b of this.map.colliders) {
        if (b.max.y <= pos.y + 0.42 || b.min.y >= pos.y + height) continue;
        if (x + radius > b.min.x && x - radius < b.max.x && z + radius > b.min.z && z - radius < b.max.z) return false;
      }
      const bd = this.map.bounds;
      if (x < bd.minX || x > bd.maxX || z < bd.minZ || z > bd.maxZ) return false;
      return true;
    };
    if (tryAxis(dx, 0)) pos.x += dx;
    if (tryAxis(0, dz)) pos.z += dz;
  }

  groundHeight(pos: THREE.Vector3, radius = RADIUS): number {
    let g = 0;
    for (const b of this.map.colliders) {
      if (b.max.y <= pos.y + 0.45 && b.max.y > g && pos.x + radius > b.min.x && pos.x - radius < b.max.x && pos.z + radius > b.min.z && pos.z - radius < b.max.z) g = b.max.y;
    }
    return g;
  }

  groundMat(pos: THREE.Vector3): Material {
    for (const b of this.map.colliders) {
      if (Math.abs(b.max.y - pos.y) < 0.05 && b.max.y > 0.05 && pos.x > b.min.x && pos.x < b.max.x && pos.z > b.min.z && pos.z < b.max.z) return b.mat;
    }
    if (Math.abs(pos.z) < 7.6 || Math.abs(pos.x) < 6.6) return 'stone';
    return 'dirt';
  }

  // 射線 vs AABB，回傳 t 與法線
  rayBox(o: THREE.Vector3, d: THREE.Vector3, b: Box): { t: number; n: THREE.Vector3 } | null {
    let tmin = 0, tmax = Infinity; let axis = 0, sign = 1;
    const oo = [o.x, o.y, o.z], dd = [d.x, d.y, d.z], mn = [b.min.x, b.min.y, b.min.z], mx = [b.max.x, b.max.y, b.max.z];
    for (let i = 0; i < 3; i++) {
      if (Math.abs(dd[i]) < 1e-9) { if (oo[i] < mn[i] || oo[i] > mx[i]) return null; continue; }
      let t1 = (mn[i] - oo[i]) / dd[i], t2 = (mx[i] - oo[i]) / dd[i];
      let s = -1;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
      if (t1 > tmin) { tmin = t1; axis = i; sign = s; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
    if (tmax < 0) return null;
    const n = new THREE.Vector3();
    n.setComponent(axis, sign);
    return { t: tmin, n };
  }

  rayWorld(o: THREE.Vector3, d: THREE.Vector3, maxT: number): { t: number; n: THREE.Vector3; mat: Material } | null {
    let best: { t: number; n: THREE.Vector3; mat: Material } | null = null;
    for (const b of this.map.colliders) {
      const r = this.rayBox(o, d, b);
      if (r && r.t < maxT && (!best || r.t < best.t)) best = { t: r.t, n: r.n, mat: b.mat };
    }
    if (d.y < 0) {
      const t = -o.y / d.y;
      if (t > 0 && t < maxT && (!best || t < best.t)) {
        const px = o.x + d.x * t, pz = o.z + d.z * t;
        const mat: Material = (Math.abs(pz) < 7.6 || Math.abs(px) < 6.6) ? 'stone' : 'dirt';
        best = { t, n: new THREE.Vector3(0, 1, 0), mat };
      }
    }
    return best;
  }

  losClear(a: THREE.Vector3, b: THREE.Vector3): boolean {
    const d = b.clone().sub(a); const len = d.length(); d.normalize();
    const r = this.rayWorld(a, d, len);
    return !r;
  }

  // 士兵命中盒：身體 + 頭
  raySoldier(o: THREE.Vector3, d: THREE.Vector3, s: Soldier, maxT: number): { t: number; head: boolean } | null {
    if (!s.alive) return null;
    const crouch = s.crouch && !s.isPlayer;
    const h = crouch ? 1.25 : 1.8;
    const body: Box = { min: new THREE.Vector3(s.pos.x - 0.3, s.pos.y, s.pos.z - 0.3), max: new THREE.Vector3(s.pos.x + 0.3, s.pos.y + h - 0.32, s.pos.z + 0.3), mat: 'flesh' };
    const head: Box = { min: new THREE.Vector3(s.pos.x - 0.15, s.pos.y + h - 0.32, s.pos.z - 0.15), max: new THREE.Vector3(s.pos.x + 0.15, s.pos.y + h, s.pos.z + 0.15), mat: 'flesh' };
    const rh = this.rayBox(o, d, head);
    const rb = this.rayBox(o, d, body);
    let best: { t: number; head: boolean } | null = null;
    if (rh && rh.t < maxT) best = { t: rh.t, head: true };
    if (rb && rb.t < maxT && (!best || rb.t < best.t)) best = { t: rb.t, head: false };
    return best;
  }

  // ---------------- weapons ----------------
  get wdef() { return WEAPONS[this.curWeapon]; }
  get wst() { return this.weapons[this.curWeapon]; }

  switchWeapon(id: WeaponId) {
    if (id === this.curWeapon || this.switchT > 0) return;
    // 換彈被打斷：保留已完成的分段
    const st = this.wst;
    if (st.reloading) { st.reloading = false; }
    this.curWeapon = id;
    this.switchT = 0.45;
    this.boltT = -1;
    this.adsWanted = false;
    this.audio.weaponSwitch();
  }
  cycleWeapon(dir = 1) {
    const i = LOADOUT.indexOf(this.curWeapon);
    this.switchWeapon(LOADOUT[(i + dir + LOADOUT.length) % LOADOUT.length]);
  }

  startReload() {
    const d = this.wdef, st = this.wst;
    if (d.id === 'grenade' || st.reloading || this.boltT >= 0) return;
    if (st.mag >= d.mag || st.reserve <= 0) return;
    st.reloading = true;
    st.reloadEmpty = st.mag === 0;
    st.reloadTotal = st.reloadEmpty ? d.reloadEmpty : d.reloadTac;
    st.reloadT = 0;
    // 從上次完成的分段接續
    if (st.reloadStage > 0) this.showMsg('接續換彈', 0.8);
  }

  finishReloadStageCheck(st: WeaponState, d: WeaponDef, prevFrac: number, frac: number) {
    const ends = FEEL.reload.stageEnds;
    for (let i = 0; i < 3; i++) {
      const e = ends[i];
      if (prevFrac < e && frac >= e && st.reloadStage <= i) {
        st.reloadStage = i + 1;
        this.audio.reloadStage(i, d.boltAction ? 'bolt' : 'smg');
        if (i === 1) {
          // 插入彈匣：補彈
          const need = d.mag - st.mag;
          const take = Math.min(need, st.reserve);
          st.mag += take; st.reserve -= take;
        }
      }
    }
  }

  triggerPressed() {
    if (!this.player.alive) return;
    if (this.curWeapon === 'grenade') { if (this.grenades > 0 && this.grenadeCook < 0) this.grenadeCook = 0; return; }
    if (!this.wdef.auto) this.tryFire();
  }

  tryFire() {
    const d = this.wdef, st = this.wst;
    if (!this.player.alive || this.switchT > 0 || this.fireCooldown > 0 || this.boltT >= 0) return;
    if (st.reloading) {
      if (st.mag > 0) { st.reloading = false; } else return;
    }
    if (st.mag <= 0) { this.audio.dryFire(); this.fireCooldown = 0.3; return; }
    st.mag--;
    this.stats.shots++;
    this.fireCooldown = 60 / d.rpm;
    // 04 末三發音調 +18%
    const low = st.mag < FEEL.lowAmmo.warnRounds;
    const pitch = low ? 1 + FEEL.lowAmmo.pitchUp * (1 - st.mag / FEEL.lowAmmo.warnRounds) * 0.6 + 0.06 : 1;
    this.audio.gunshot(d.sound, pitch);
    if (st.mag === 0 && !d.boltAction) setTimeout(() => this.audio.dryFire(), 120);

    // 03 後座力
    this.recoilT = 0;
    this.recoilPeak = FEEL.recoil.kickDeg * d.recoilMul * (1 - this.ads * 0.3);
    this.viewPunch = 1;
    this.recoilYaw = (Math.random() - 0.5) * this.recoilPeak * 0.35;

    // 槍口
    this.flashT = FEEL.muzzle.flashMs / 1000;
    this.flashLightT = FEEL.muzzle.lightMs / 1000;
    this.spawnMuzzleSmoke();

    const origin = this.camera.position.clone();
    const pellets = d.pellets;
    let hitAny = false, hitHead = false;
    const hitSoldiers = new Map<Soldier, { dmg: number; head: boolean }>();
    for (let p = 0; p < pellets; p++) {
      const dir = this.aimDir();
      let spread = this.ads > 0.5 ? d.spreadAds : d.spreadHip;
      if (d.id === 'trench') spread = THREE.MathUtils.degToRad(FEEL.shotgun.coneDeg) * (this.ads > 0.5 ? 0.8 : 1) * 0.5;
      if (!this.onGround) spread *= 2.2;
      if (this.keys.has('ShiftLeft') && this.moving()) spread *= 1.6;
      spread *= 1 + (1 - this.ads) * 0.0;
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
      const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
      const up = new THREE.Vector3().crossVectors(right, dir).normalize();
      dir.addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
      const res = this.fireRay(origin, dir, d, this.player, p === 0 || d.id !== 'trench');
      if (res.soldier) {
        hitAny = true; if (res.head) hitHead = true;
        const e = hitSoldiers.get(res.soldier) ?? { dmg: 0, head: false };
        e.dmg += d.damage * (res.head ? d.headMul : 1);
        e.head = e.head || res.head;
        hitSoldiers.set(res.soldier, e);
        if (d.id === 'trench') {
          const dist = res.soldier.pos.distanceTo(this.pos);
          const push = FEEL.shotgun.pushMax * Math.max(0, 1 - dist / FEEL.shotgun.pushRange) / pellets * 1.5;
          res.soldier.vel.addScaledVector(dir, push * 3);
        }
      }
    }
    for (const [s, e] of hitSoldiers) {
      this.damageSoldier(s, e.dmg, this.player, d.short, e.head);
      this.stats.hits++;
    }
    if (hitAny) { this.hitmarker = 0.25; this.hitmarkerHead = hitHead; this.audio.hitMarker(hitHead); }
    if (d.id === 'trench' && hitAny) this.hitstop = FEEL.shotgun.hitstopMs / 1000;

    // 02 拋殼（栓式步槍在拉栓時拋殼）
    if (d.boltAction && d.id === 'kar98') {
      this.boltT = 0; this.boltStageDone = 0;
    } else if (d.id === 'trench') {
      this.boltT = 0; this.boltStageDone = 0; // 泵動
    } else {
      this.ejectShell(d.shellBig);
    }
    if (st.mag === 0 && d.boltAction) { /* 空倉 */ }
  }

  moving() { return Math.hypot(this.vel.x, this.vel.z) > 0.5; }

  aimDir() {
    const d = new THREE.Vector3();
    this.camera.getWorldDirection(d);
    return d;
  }

  fireRay(origin: THREE.Vector3, dir: THREE.Vector3, d: WeaponDef, shooter: Soldier, showTracer: boolean, damageScale = 1): { soldier: Soldier | null; head: boolean; point: THREE.Vector3 } {
    const world = this.rayWorld(origin, dir, d.range);
    let bestT = world ? world.t : d.range;
    let hitS: Soldier | null = null, head = false;
    for (const s of this.soldiers) {
      if (s === shooter || !s.alive) continue;
      const r = this.raySoldier(origin, dir, s, bestT);
      if (r && r.t < bestT) { bestT = r.t; hitS = s; head = r.head; }
    }
    const end = origin.clone().addScaledVector(dir, bestT);
    if (hitS) {
      this.bloodPuff(end, dir);
      if (!shooter.isPlayer && hitS.isPlayer) { /* handled by damage */ }
      if (shooter.isPlayer || damageScale !== 1 || !hitS.isPlayer) {
        if (!shooter.isPlayer) this.damageSoldier(hitS, d.damage * (head ? d.headMul : 1) * damageScale, shooter, hitS === this.player ? d.short : d.short, head);
      }
    } else if (world) {
      this.impactEffect(end, world.n, world.mat);
    }
    if (showTracer && Math.random() < 1) {
      const from = shooter.isPlayer ? this.muzzleWorld.clone() : shooter.pos.clone().add(new THREE.Vector3(Math.sin(shooter.yaw + Math.PI) * 0.0, 1.35, 0)).add(new THREE.Vector3(-Math.sin(shooter.yaw) * 0.6, 0, -Math.cos(shooter.yaw) * 0.6));
      this.spawnTracer(from, end);
    }
    // 07 子彈從玩家身邊擦過
    if (!shooter.isPlayer && this.player.alive && hitS !== this.player) {
      const toP = this.camera.position.clone().sub(origin);
      const t = toP.dot(dir);
      if (t > 0 && t < bestT) {
        const closest = origin.clone().addScaledVector(dir, t);
        if (closest.distanceTo(this.camera.position) < 2.5) setTimeout(() => this.audio.crack(closest), FEEL.tracer.crackDelayMs);
      }
    }
    return { soldier: hitS, head, point: end };
  }

  damageSoldier(s: Soldier, dmg: number, from: Soldier, weapon: string, head: boolean) {
    if (!s.alive) return;
    if (s.team === from.team && s !== from) return; // 無友軍傷害
    if (s.isPlayer && this.spawnProtect > 0) return;
    s.hp -= dmg;
    s.hitT = 1;
    if (!s.isPlayer) {
      s.reactT = Math.max(s.reactT, 0.15);
      if (Math.random() < 0.7) this.audio.pain(s.pos, false);
      if (!s.target) s.target = from;
    } else {
      this.hurtFlash = Math.min(1, this.hurtFlash + dmg / 60);
      this.audio.playerHurt();
      const dx = from.pos.x - this.pos.x, dz = from.pos.z - this.pos.z;
      const ang = Math.atan2(dx, -dz) - 0; // world angle
      this.damageDirs.push({ ang: Math.atan2(dx, dz) + this.yaw, t: 1.2 });
      void ang;
      this.shake = Math.min(0.5, this.shake + 0.15);
    }
    if (s.hp <= 0) this.kill(s, from, weapon, head);
  }

  kill(s: Soldier, from: Soldier, weapon: string, head: boolean) {
    s.alive = false; s.hp = 0; s.deathT = 0; s.deaths++;
    s.respawnT = 5;
    from.kills++;
    if (s.team === 'allies') this.score.axis++; else this.score.allies++;
    this.killfeed.unshift({ text: '', t: 6, killerTeam: from.team, victimTeam: s.team, killer: from.name, victim: s.name, weapon: weapon + (head ? ' 爆頭' : '') });
    if (this.killfeed.length > 5) this.killfeed.pop();
    if (!s.isPlayer) { this.audio.pain(s.pos, true); s.rig.root.visible = true; }
    else {
      this.deathCamT = 0.001;
      this.adsWanted = false;
      this.showMsg('你陣亡了', 3);
    }
  }

  throwGrenade() {
    this.grenadeCook = -1;
    if (this.grenades <= 0) return;
    this.grenades--;
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.13, 8), new THREE.MeshLambertMaterial({ color: 0x4a5240 }));
    mesh.position.copy(this.camera.position).addScaledVector(this.aimDir(), 0.4);
    this.scene.add(mesh);
    const vel = this.aimDir().multiplyScalar(15 + (1 - this.ads) * 0);
    vel.y += 2.5;
    vel.add(this.vel.clone().multiplyScalar(0.5));
    this.nades.push({ mesh, vel, fuse: 3.2 });
    this.switchT = 0.3;
  }

  explode(p: THREE.Vector3) {
    this.audio.explosion(p);
    this.shake = Math.min(1, this.shake + Math.max(0, 1 - p.distanceTo(this.pos) / 25));
    for (let i = 0; i < 26; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(3 + Math.random() * 7);
      this.spawnParticle('smoke', p, v, 1.2 + Math.random(), 0.6, 1.8, i < 10 ? 0x3a3630 : 0x6a665e);
    }
    for (let i = 0; i < 18; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9, Math.random() - 0.5).normalize().multiplyScalar(5 + Math.random() * 8);
      this.spawnParticle('shard', p, v, 1.5, 0, 0, 0, 'stone');
    }
    const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    fl.position.copy(p); fl.scale.setScalar(4);
    this.scene.add(fl);
    this.particles.push({ mesh: fl, vel: new THREE.Vector3(), life: 0.12, maxLife: 0.12, gravity: 0, grow: 0, spin: new THREE.Vector3(), kind: 'flash', drag: 0 });
    for (const s of this.soldiers) {
      if (!s.alive) continue;
      const c = s.pos.clone().add(new THREE.Vector3(0, 1, 0));
      const dist = c.distanceTo(p);
      if (dist > 7.5) continue;
      if (!this.losClear(p.clone().add(new THREE.Vector3(0, 0.3, 0)), c)) continue;
      const dmg = 140 * (1 - dist / 7.5);
      if (s.team !== 'allies' || s.isPlayer || dist < 0) {
        // 手雷可傷及所有人（含自己），但不計友軍擊殺懲罰
      }
      s.hp -= dmg; s.hitT = 1;
      if (s.isPlayer) { this.hurtFlash = 1; this.audio.playerHurt(); }
      if (s.hp <= 0) {
        if (s.team === 'allies' && !s.isPlayer) { s.alive = false; s.deathT = 0; s.respawnT = 5; s.deaths++; this.score.axis++; this.killfeed.unshift({ text: '', t: 6, killerTeam: 'allies', victimTeam: s.team, killer: 'PLAYER', victim: s.name, weapon: '手榴彈(誤傷)' }); }
        else this.kill(s, this.player, '手榴彈', false);
      }
    }
    // 彈坑
    this.addDecal(new THREE.Vector3(p.x, 0.02, p.z), new THREE.Vector3(0, 1, 0), 'dirt', 1.6);
  }

  // ---------------- effects ----------------
  spawnParticle(kind: string, p: THREE.Vector3, vel: THREE.Vector3, life: number, size: number, grow: number, color = 0xffffff, mat?: string) {
    let mesh: THREE.Object3D;
    if (kind === 'shard') {
      const s = 0.025 + Math.random() * 0.05;
      mesh = new THREE.Mesh(new THREE.BoxGeometry(s, s * (0.5 + Math.random()), s), this.shardMats[mat ?? 'stone']);
    } else {
      const m = new THREE.SpriteMaterial({ map: kind === 'spark' ? this.sparkTex : this.puffTex, transparent: true, depthWrite: false, color, opacity: kind === 'spark' ? 1 : 0.55, blending: kind === 'spark' ? THREE.AdditiveBlending : THREE.NormalBlending });
      mesh = new THREE.Sprite(m);
    }
    mesh.position.copy(p);
    if (size) mesh.scale.setScalar(size);
    this.scene.add(mesh);
    this.particles.push({ mesh, vel, life, maxLife: life, gravity: kind === 'shard' ? 9.8 : kind === 'smoke' ? -0.4 : 0, grow, spin: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10), kind, drag: kind === 'smoke' ? 1.5 : 0.2 });
  }

  spawnMuzzleSmoke() {
    const p = this.muzzleWorld.clone();
    const fwd = this.aimDir();
    for (let i = 0; i < 2; i++) {
      const v = fwd.clone().multiplyScalar(0.6 + Math.random() * 0.5).add(new THREE.Vector3(0, 0.3, 0));
      this.spawnParticle('smoke', p.clone().addScaledVector(fwd, i * 0.1), v, FEEL.muzzle.smokeS + i * 0.1, 0.12, 0.5, 0xb0aca4);
    }
  }

  bloodPuff(p: THREE.Vector3, dir: THREE.Vector3) {
    if (p.distanceTo(this.camera.position) < 1.2) return;
    for (let i = 0; i < 7; i++) {
      const v = dir.clone().multiplyScalar(1 + Math.random() * 2).add(new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).multiplyScalar(2));
      this.spawnParticle('shard', p, v, 0.5, 0, 0, 0, 'flesh');
    }
    this.spawnParticle('smoke', p, dir.clone().multiplyScalar(0.5), 0.35, 0.25, 0.6, 0x5a0a08);
  }

  impactEffect(p: THREE.Vector3, n: THREE.Vector3, mat: Material) {
    const count = FEEL.impact.shards + (mat === 'wood' ? 2 : 0);
    for (let i = 0; i < count; i++) {
      const v = n.clone().multiplyScalar(1.5 + Math.random() * 2.5).add(new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).multiplyScalar(3));
      this.spawnParticle(mat === 'metal' && i % 2 ? 'spark' : 'shard', p, v, mat === 'metal' ? 0.25 : 0.9, mat === 'metal' ? 0.06 : 0, 0, 0, mat);
    }
    // 煙塵
    for (let i = 0; i < 3; i++) {
      const v = n.clone().multiplyScalar(0.4 + Math.random() * 0.4).add(new THREE.Vector3(Math.random() - 0.5, 0.3, Math.random() - 0.5).multiplyScalar(0.5));
      const col = mat === 'wood' ? 0x8a7050 : mat === 'metal' ? 0x888888 : mat === 'dirt' ? 0x6a5a44 : 0x9a948a;
      this.spawnParticle('smoke', p, v, FEEL.impact.dustS, 0.18, 0.7, col);
    }
    this.audio.impact(mat, p);
    if (n.y < 0.99 || true) this.addDecal(p, n, mat, mat === 'dirt' ? 0.22 : 0.16);
  }

  addDecal(p: THREE.Vector3, n: THREE.Vector3, mat: Material, size: number) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: this.decalTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.position.copy(p).addScaledVector(n, 0.012);
    m.lookAt(m.position.clone().add(n));
    m.rotateZ(Math.random() * Math.PI * 2);
    this.scene.add(m);
    this.decals.push({ mesh: m, life: FEEL.impact.decalS });
    if (this.decals.length > FEEL.impact.maxDecals) { const d = this.decals.shift()!; this.scene.remove(d.mesh); }
    void mat;
  }

  spawnTracer(from: THREE.Vector3, to: THREE.Vector3) {
    const full = from.distanceTo(to);
    if (full < 1.5) return;
    // 只畫一段短亮痕，不畫整條貫穿畫面的線
    const len = Math.min(full, 5.0);
    const geo = new THREE.CylinderGeometry(0.009, 0.009, len, 4, 1, true);
    geo.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    const dir = to.clone().sub(from).normalize();
    mesh.position.copy(from).addScaledVector(dir, Math.min(full, len * 0.5 + 0.6));
    mesh.lookAt(to);
    mesh.userData.dir = dir; mesh.userData.speed = Math.max(0, full - len) / FEEL.tracer.trailS;
    this.scene.add(mesh);
    this.tracers.push({ mesh, life: FEEL.tracer.trailS, from: from.clone(), to: to.clone() });
  }

  ejectShell(big: boolean, fromBot?: THREE.Vector3) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(big ? 0.006 : 0.0045, big ? 0.006 : 0.0045, big ? 0.055 : 0.02, 5), this.shellMat);
    let right: THREE.Vector3;
    if (fromBot) {
      mesh.position.copy(fromBot);
      right = new THREE.Vector3(1, 0, 0);
    } else {
      const vm = this.vms[this.curWeapon];
      vm.eject.getWorldPosition(mesh.position);
      // 轉到世界座標
      mesh.position.applyMatrix4(this.camera.matrixWorld);
      right = new THREE.Vector3(1, 0.3, 0).applyQuaternion(this.camera.quaternion);
    }
    mesh.position.copy(fromBot ? mesh.position : mesh.position);
    this.scene.add(mesh);
    const vel = right.normalize().multiplyScalar(FEEL.shell.ejectSpeed * (0.85 + Math.random() * 0.3));
    vel.y += 1.2 + Math.random() * 0.5;
    vel.add(this.vel.clone().multiplyScalar(fromBot ? 0 : 0.5));
    this.shells.push({ mesh, vel, av: new THREE.Vector3(Math.random() * 30, Math.random() * 30, Math.random() * 30), life: FEEL.shell.lifeS, bounces: 0, mat: 'stone' });
    if (this.shells.length > 60) { const s = this.shells.shift()!; this.scene.remove(s.mesh); }
  }

  // ---------------- update ----------------
  frame() {
    const now = performance.now();
    let dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.fpsSmooth += ((1 / Math.max(dt, 1e-3)) - this.fpsSmooth) * 0.05;
    if (this.hitstop > 0) { this.hitstop -= dt; dt *= 0.05; }
    try { this.update(dt); } catch (e) { console.error(e); }
    this.render();
    requestAnimationFrame(() => this.frame());
  }

  update(dt: number) {
    this.time += dt;
    if (this.state === 'menu' || this.state === 'paused' || this.state === 'over') {
      this.menuCamT += dt * 0.03;
      const a = this.menuCamT;
      this.camera.position.set(Math.sin(a) * 30 - 5, 6 + Math.sin(a * 0.7) * 2, Math.cos(a * 0.8) * 6);
      this.camera.lookAt(Math.sin(a) * 30 + 15, 3, 0);
      this.camera.rotation.z = 0;
      for (const id of LOADOUT) this.vms[id].root.visible = false;
      if (this.state !== 'menu') { /* paused: keep view */ }
      if (this.state === 'paused') this.updateCameraPlay(0);
      this.updateEffects(dt * 0.3);
      this.updateSoldierAnims(dt);
      return;
    }
    // play
    this.roundTime -= dt;
    if (this.roundTime <= 0) { this.roundTime = 0; this.state = 'over'; if (document.pointerLockElement) document.exitPointerLock(); (window as any).__showOver?.(this.score); }
    this.spawnProtect = Math.max(0, this.spawnProtect - dt);
    this.updatePlayer(dt);
    this.updateBots(dt);
    this.updateEffects(dt);
    this.updateSoldierAnims(dt);
    this.updateCameraPlay(dt);
    this.updateViewModel(dt);
    this.audio.listenerPos = { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z };
  }

  updatePlayer(dt: number) {
    const p = this.player;
    if (!p.alive) {
      this.deathCamT += dt;
      p.respawnT -= dt;
      if (p.respawnT <= 0) { this.respawn(p); this.showMsg('重新部署', 1.5); }
      this.vel.set(0, 0, 0);
      return;
    }
    const k = this.keys;
    let fx = 0, fz = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) fz += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) fz -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) fx += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) fx -= 1;
    this.crouch = k.has('ControlLeft') || k.has('KeyC') || k.has('ControlRight');
    p.crouch = this.crouch;
    const sprint = (k.has('ShiftLeft') || k.has('ShiftRight')) && fz > 0 && !this.crouch && this.ads < 0.3;
    let speed = this.crouch ? 1.9 : sprint ? 6.4 : 4.1;
    speed *= this.wdef.moveMul;
    if (this.ads > 0.5) speed *= 0.6;
    const len = Math.hypot(fx, fz) || 1;
    fx /= len; fz /= len;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    // forward = (-sin, -cos), right = (cos, -sin)
    const wx = (-sin * fz + cos * fx) * speed;
    const wz = (-cos * fz - sin * fx) * speed;
    const accel = this.onGround ? 14 : 3;
    this.vel.x += (wx - this.vel.x) * Math.min(1, accel * dt);
    this.vel.z += (wz - this.vel.z) * Math.min(1, accel * dt);
    if (k.has('Space') && this.onGround) { this.vel.y = 4.6; this.onGround = false; }
    this.vel.y -= 13 * dt;
    const height = this.crouch ? 1.25 : 1.8;
    const prev = this.pos.clone();
    this.collideMove(this.pos, this.vel.x * dt, this.vel.z * dt, height);
    this.pos.y += this.vel.y * dt;
    const g = this.groundHeight(this.pos);
    if (this.pos.y <= g) { this.pos.y = g; this.vel.y = 0; this.onGround = true; } else this.onGround = false;
    // 天花板
    const moved = Math.hypot(this.pos.x - prev.x, this.pos.z - prev.z);
    if (this.onGround && moved > 0.001) {
      this.stepDist += moved;
      this.bobT += moved * (sprint ? 1.6 : 2.0);
      const stride = sprint ? 2.3 : this.crouch ? 2.2 : 1.8;
      if (this.stepDist > stride) { this.stepDist = 0; this.audio.footstep(this.groundMat(this.pos) === 'wood' ? 'wood' : this.groundMat(this.pos) === 'dirt' ? 'dirt' : 'stone', sprint); }
    }
    const targetEye = this.crouch ? EYE_CROUCH : EYE;
    this.eye += (targetEye - this.eye) * Math.min(1, dt * 10);
    p.pos.copy(this.pos);
    p.yaw = this.yaw;

    // ADS
    const adsTarget = this.adsWanted && this.curWeapon !== 'grenade' && this.switchT <= 0 && !sprint ? 1 : 0;
    const adsRate = dt / (FEEL.ads.timeMs / 1000);
    this.ads += Math.sign(adsTarget - this.ads) * Math.min(Math.abs(adsTarget - this.ads), adsRate);
    if (this.ads > 0.9) { if (this.breathT === 0) this.audio.breath(); this.breathT += dt; } else this.breathT = 0;

    // 開火
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.mouseDown[0] && this.wdef.auto && this.locked) this.tryFire();
    if (this.curWeapon === 'grenade' && this.grenadeCook >= 0) this.grenadeCook += dt;

    // 栓式拉栓 / 泵動
    if (this.boltT >= 0) {
      const prevT = this.boltT;
      this.boltT += dt;
      const cyc = FEEL.bolt.cycleS;
      const st = FEEL.bolt.stages;
      for (let i = 0; i < 4; i++) {
        if (prevT < st[i] * cyc && this.boltT >= st[i] * cyc) {
          if (this.curWeapon === 'trench') { if (i === 1 || i === 3) this.audio.pump(); }
          else this.audio.boltStage(i);
          if (i === 1) this.ejectShell(true);
        }
      }
      if (this.boltT >= cyc) this.boltT = -1;
    }

    // 換彈
    const d = this.wdef, st = this.wst;
    if (st.reloading) {
      const prevFrac = this.reloadFrac(st);
      st.reloadT += dt;
      const frac = this.reloadFrac(st);
      this.finishReloadStageCheck(st, d, prevFrac, frac);
      if (frac >= 1) { st.reloading = false; st.reloadStage = 0; }
    }
    // 自動換彈
    if (st.mag === 0 && st.reserve > 0 && !st.reloading && this.boltT < 0 && d.id !== 'grenade' && this.fireCooldown <= 0) this.startReload();
    this.switchT = Math.max(0, this.switchT - dt);

    // 後座力回復
    this.recoilT += dt;
    this.viewPunch = Math.max(0, this.viewPunch - dt * 8);
  }

  reloadFrac(st: WeaponState) {
    // 進度以「已完成分段 + 當前段」計算；從續接點開始
    const ends = FEEL.reload.stageEnds;
    const startFrac = st.reloadStage > 0 ? ends[st.reloadStage - 1] : 0;
    const remain = 1 - startFrac;
    return Math.min(1, startFrac + (st.reloadT / Math.max(0.01, st.reloadTotal * remain)) * remain);
  }

  recoilOffset(): number {
    const rise = FEEL.recoil.riseMs / 1000, rec = FEEL.recoil.recoverMs / 1000;
    const t = this.recoilT;
    if (t < rise) { const k = t / rise; return this.recoilPeak * (1 - (1 - k) * (1 - k)); }
    const k = Math.min(1, (t - rise) / rec);
    return this.recoilPeak * (1 - k) * (1 - k) * (1 - 0) ;
  }

  updateCameraPlay(dt: number) {
    void dt;
    const p = this.player;
    const bob = this.onGround && this.moving() ? 1 : 0;
    const bobAmt = (this.ads > 0.5 ? 0.006 : 0.022) * bob;
    let cx = this.pos.x, cy = this.pos.y + this.eye, cz = this.pos.z;
    cy += Math.sin(this.bobT * 2) * bobAmt;
    const sway = Math.cos(this.bobT) * bobAmt * 0.6;
    cx += Math.cos(this.yaw) * sway; cz += -Math.sin(this.yaw) * sway;
    let pitch = this.pitch + THREE.MathUtils.degToRad(this.recoilOffset());
    let yaw = this.yaw + THREE.MathUtils.degToRad(this.recoilYaw * (this.recoilOffset() / Math.max(0.01, this.recoilPeak)));
    // 05 開鏡晃動，屏息 2.5 s 內衰減到零
    if (this.ads > 0.01) {
      const steady = Math.max(0, 1 - this.breathT / FEEL.ads.breathHoldS);
      const sw = THREE.MathUtils.degToRad(FEEL.ads.swayDeg) * steady * this.ads;
      pitch += Math.sin(this.time * 1.3) * sw;
      yaw += Math.cos(this.time * 0.9) * sw;
    }
    if (this.shake > 0) {
      pitch += (Math.random() - 0.5) * this.shake * 0.05;
      yaw += (Math.random() - 0.5) * this.shake * 0.05;
      this.shake = Math.max(0, this.shake - dt * 1.5);
    }
    if (!p.alive) {
      // 死亡鏡頭：倒地
      const k = Math.min(1, this.deathCamT / 0.8);
      cy = this.pos.y + this.eye * (1 - k) + 0.35 * k;
      this.camera.position.set(cx, cy, cz);
      this.camera.rotation.set(0, 0, 0);
      this.camera.rotateY(yaw);
      this.camera.rotateX(pitch * (1 - k) - 0.2 * k);
      this.camera.rotateZ(k * 1.2);
    } else {
      this.camera.position.set(cx, cy, cz);
      this.camera.rotation.set(0, 0, 0);
      this.camera.rotateY(yaw);
      this.camera.rotateX(pitch);
    }
    const fov = BASE_FOV * (1 - FEEL.ads.fovReduce * this.smooth(this.ads) * (this.curWeapon === 'kar98' || this.curWeapon === 'garand' ? 1 : 0.7));
    if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    this.camera.updateMatrixWorld();
  }
  smooth(x: number) { return x * x * (3 - 2 * x); }

  updateViewModel(dt: number) {
    void dt;
    for (const id of LOADOUT) this.vms[id].root.visible = false;
    const vm = this.vms[this.curWeapon];
    const alive = this.player.alive;
    vm.root.visible = alive;
    const ads = this.smooth(this.ads);
    // 各武器專屬腰射 / 開鏡位置（精準對齊照門與準星高度，不擋視線）
    const hip = new THREE.Vector3(0.15, -0.14, -0.58);
    const adsP = new THREE.Vector3(0.0, -0.055, -0.33);
    if (this.curWeapon === 'mp40') { hip.set(0.15, -0.13, -0.50); adsP.set(0.0, -0.032, -0.36); }
    else if (this.curWeapon === 'trench') { hip.set(0.15, -0.14, -0.55); adsP.set(0.0, -0.044, -0.42); }
    else if (this.curWeapon === 'grenade') { hip.set(0.16, -0.14, -0.48); adsP.copy(hip); }
    const p = hip.clone().lerp(adsP, ads);
    const bob = this.onGround && this.moving() ? 1 : 0;
    p.x += Math.cos(this.bobT) * 0.012 * bob * (1 - ads * 0.8);
    p.y += Math.abs(Math.sin(this.bobT)) * 0.01 * bob * (1 - ads * 0.8);
    // 後座
    p.z += this.viewPunch * 0.05;
    p.y += this.viewPunch * 0.01;
    // 換武器 / 換彈下沉
    let rotX = -this.viewPunch * 0.12;
    let rotZ = 0;
    if (this.switchT > 0) { const k = this.switchT / 0.45; p.y -= k * 0.3; rotX -= k * 0.6; }
    const st = this.wst;
    if (st.reloading) {
      const f = this.reloadFrac(st);
      const dip = Math.sin(Math.min(1, f) * Math.PI);
      p.y -= dip * 0.12 * (1 - ads * 0.5); rotZ += dip * 0.5; rotX -= dip * 0.3;
      if (vm.mag) vm.mag.position.y = -0.15 - (f > 0.15 && f < 0.6 ? Math.sin((f - 0.15) / 0.45 * Math.PI) * 0.2 : 0);
    }
    // 拉栓動畫
    if (vm.bolt) {
      vm.bolt.position.z = 0; vm.bolt.rotation.z = 0;
      if (this.boltT >= 0) {
        const f = this.boltT / FEEL.bolt.cycleS;
        let lift = 0, back = 0;
        if (f < 0.16) lift = f / 0.16;
        else if (f < 0.46) { lift = 1; back = (f - 0.16) / 0.3; }
        else if (f < 0.74) { lift = 1; back = 1 - (f - 0.46) / 0.28; }
        else { lift = 1 - (f - 0.74) / 0.26; back = 0; }
        vm.bolt.rotation.z = -lift * 1.2;
        vm.bolt.position.z = back * 0.08;
        rotZ += Math.sin(f * 40) * FEEL.bolt.handShake * (f > 0.1 && f < 0.8 ? 1 : 0);
        p.x += back * 0.01;
      }
    }
    if (vm.pump && this.boltT >= 0) {
      const f = this.boltT / FEEL.bolt.cycleS;
      vm.pump.position.z = -0.28 + Math.sin(Math.min(1, f) * Math.PI) * 0.09;
    }
    if (this.curWeapon === 'grenade' && this.grenadeCook >= 0) { p.y += 0.08; p.z += 0.05; }
    vm.root.position.copy(p);
    // 腰射時槍身略向內傾，開鏡時回正
    vm.root.rotation.set(rotX + 0.02 * (1 - ads), 0.10 * (1 - ads), rotZ - 0.04 * (1 - ads));
    vm.root.updateMatrixWorld(true);
    vm.muzzle.getWorldPosition(this.muzzleWorld);
    this.muzzleWorld.applyMatrix4(this.camera.matrixWorld);

    // 06 槍口焰
    if (this.flashT > 0 && alive) {
      this.flashT -= dt * (this.hitstop > 0 ? 0.05 : 1);
      this.flashSprite.visible = true;
      this.flashSprite.position.copy(this.muzzleWorld).applyMatrix4(this.camera.matrixWorldInverse);
      const s = 0.10 + Math.random() * 0.05;
      this.flashSprite.scale.set(s, s, 1);
      this.flashSprite.material.rotation = Math.random() * Math.PI * 2;
    } else this.flashSprite.visible = false;
    if (this.flashLightT > 0) {
      this.flashLightT -= dt;
      this.flashLight.position.copy(this.muzzleWorld);
      this.flashLight.intensity = 6;
    } else this.flashLight.intensity = 0;
  }

  // ---------------- bots ----------------
  updateBots(dt: number) {
    for (const s of this.soldiers) {
      if (s.isPlayer) continue;
      if (!s.alive) {
        s.deathT += dt;
        s.respawnT -= dt;
        if (s.respawnT <= 0) this.respawn(s);
        continue;
      }
      s.hitT = Math.max(0, s.hitT - dt * 3.5);
      s.reactT = Math.max(0, s.reactT - dt);
      s.thinkT -= dt;
      const eye = s.pos.clone().add(new THREE.Vector3(0, 1.55, 0));
      if (s.thinkT <= 0) {
        s.thinkT = 0.35 + Math.random() * 0.3;
        // 選目標：最近可見的敵人
        let best: Soldier | null = null, bd = 1e9;
        for (const o of this.soldiers) {
          if (!o.alive || o.team === s.team) continue;
          const oe = o.pos.clone().add(new THREE.Vector3(0, o.isPlayer ? this.eye : 1.5, 0));
          const d = oe.distanceTo(eye);
          if (d > 70) continue;
          if (d < bd && this.losClear(eye, oe)) { bd = d; best = o; }
        }
        if (best) { s.target = best; s.lastSeen = this.time; }
        else if (s.target && (!s.target.alive || this.time - s.lastSeen > 4)) s.target = null;

        if (s.target) {
          // 找掩體：靠近自己、且位於敵人方向有遮蔽的點
          if (s.state !== 'cover' || Math.random() < 0.25) {
            let bestC: THREE.Vector3 | null = null, bs = 1e9;
            for (const c of this.map.cover) {
              const dSelf = c.pos.distanceTo(s.pos);
              if (dSelf > 16) continue;
              const dT = c.pos.distanceTo(s.target.pos);
              if (dT < 6) continue;
              const exposed = this.losClear(c.pos.clone().add(new THREE.Vector3(0, 1.0, 0)), s.target.pos.clone().add(new THREE.Vector3(0, 1.2, 0)));
              const score = dSelf + (exposed ? 14 : 0) + Math.abs(dT - 22) * 0.3 + Math.random() * 3;
              if (score < bs) { bs = score; bestC = c.pos; }
            }
            if (bestC && bestC.distanceTo(s.pos) > 1.2) { s.goal = bestC.clone(); s.state = 'cover'; }
            else if (!s.goal) s.state = 'fight';
          }
        } else if (!s.goal || s.pos.distanceTo(s.goal) < 1.5) {
          // 巡邏：往敵方半場推進
          const wps = this.map.waypoints;
          const wp = wps[Math.floor(Math.random() * wps.length)];
          s.goal = wp.clone();
          s.state = 'roam';
        }
      }

      // 移動
      let mv = new THREE.Vector3();
      let wantCrouch = false;
      if (s.goal) {
        const to = s.goal.clone().sub(s.pos); to.y = 0;
        if (to.length() < 1.0) { s.goal = null; if (s.state === 'cover') s.state = 'fight'; }
        else mv = to.normalize();
      }
      if (s.target && s.target.alive) {
        const dist = s.target.pos.distanceTo(s.pos);
        if (!s.goal && s.state !== 'roam') {
          // 交戰中橫移
          s.strafeT -= dt;
          if (s.strafeT <= 0) { s.strafeT = 0.8 + Math.random() * 1.5; s.strafeDir = Math.random() < 0.5 ? -1 : 1; if (Math.random() < 0.3) s.strafeDir = 0; }
          const to = s.target.pos.clone().sub(s.pos).setY(0).normalize();
          const side = new THREE.Vector3(-to.z, 0, to.x).multiplyScalar(s.strafeDir);
          mv = side;
          if (dist > 38) mv.add(to);
          if (dist < 7) mv.sub(to);
          wantCrouch = s.weapon.id !== 'mp40' && dist > 15 && s.strafeDir === 0;
        }
        // 面向目標
        const dx = s.target.pos.x - s.pos.x, dz = s.target.pos.z - s.pos.z;
        const wantYaw = Math.atan2(-dx, -dz);
        s.yaw = this.lerpAngle(s.yaw, wantYaw, Math.min(1, dt * 6));
        const dy = (s.target.isPlayer ? this.eye : 1.3) - 1.4;
        s.pitch = Math.atan2(dy, dist);

        // 射擊
        const tgtEye = s.target.pos.clone().add(new THREE.Vector3(0, s.target.isPlayer ? this.eye - 0.1 : 1.35, 0));
        const visible = this.losClear(eye, tgtEye);
        s.fireT -= dt;
        if (visible && s.reactT <= 0 && dist < 60) {
          if (s.burstPause > 0) s.burstPause -= dt;
          else if (s.fireT <= 0) {
            this.botFire(s, tgtEye, dist);
            if (s.weapon.auto) { s.burst++; s.fireT = 60 / s.weapon.rpm; if (s.burst >= 3 + Math.floor(Math.random() * 4)) { s.burst = 0; s.burstPause = 0.5 + Math.random() * 0.7; } }
            else s.fireT = s.weapon.id === 'kar98' ? 1.6 + Math.random() * 1.2 : 0.55 + Math.random() * 0.5;
            s.ammo--;
            if (s.ammo <= 0) { s.ammo = 30; s.burstPause = 2.2; }
          }
        }
      } else if (mv.lengthSq() > 0) {
        s.yaw = this.lerpAngle(s.yaw, Math.atan2(-mv.x, -mv.z), Math.min(1, dt * 5));
        s.pitch = 0;
      }
      s.crouch = wantCrouch;
      const spd = s.crouch ? 1.2 : (s.goal ? 3.6 : 2.2);
      const prev = s.pos.clone();
      if (mv.lengthSq() > 0) {
        mv.normalize();
        this.collideMove(s.pos, mv.x * spd * dt, mv.z * spd * dt, 1.8, 0.34);
      }
      const moved = Math.hypot(s.pos.x - prev.x, s.pos.z - prev.z);
      s.moving = moved > 0.005;
      if (s.goal && moved < spd * dt * 0.3) { s.stuckT += dt; if (s.stuckT > 0.8) { s.goal = null; s.stuckT = 0; } } else s.stuckT = 0;
      // 重力
      s.vel.y -= 13 * dt;
      s.pos.y += s.vel.y * dt;
      const g = this.groundHeight(s.pos, 0.34);
      if (s.pos.y <= g) { s.pos.y = g; s.vel.y = 0; }
      if (s.moving) {
        s.animT += dt * (s.goal ? 1.2 : 0.8);
        s.stepT += moved;
        if (s.stepT > 1.9) { s.stepT = 0; const m = this.groundMat(s.pos); this.audio.footstep(m === 'wood' ? 'wood' : m === 'dirt' ? 'dirt' : 'stone', false, s.pos); }
      }
      // 士兵之間互相推開
      for (const o of this.soldiers) {
        if (o === s || !o.alive || o.isPlayer) continue;
        const dx = s.pos.x - o.pos.x, dz = s.pos.z - o.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.7 && d > 0.001) { s.pos.x += dx / d * (0.7 - d) * 0.5; s.pos.z += dz / d * (0.7 - d) * 0.5; }
      }
    }
  }

  lerpAngle(a: number, b: number, t: number) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  botFire(s: Soldier, tgt: THREE.Vector3, dist: number) {
    const eye = s.pos.clone().add(new THREE.Vector3(0, 1.42, 0));
    const dir = tgt.clone().sub(eye).normalize();
    // 命中率隨距離下降
    const movingTarget = s.target && (s.target.isPlayer ? this.moving() : s.target.moving);
    let spread = 0.018 + dist * 0.0009 + (movingTarget ? 0.015 : 0) + (s.moving ? 0.02 : 0) + (s.hitT > 0 ? 0.03 : 0);
    if (s.target?.isPlayer && this.crouch) spread *= 0.85;
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir).normalize();
    dir.addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
    this.audio.gunshot(s.weapon.sound === 'smg' ? 'smg' : 'bot', 0.92, eye);
    const dmgScale = s.target?.isPlayer ? 0.55 : 0.8;
    this.fireRay(eye, dir, s.weapon, s, Math.random() < 0.6, dmgScale);
    // 槍口焰
    const mp = eye.clone().addScaledVector(dir, 0.7);
    const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, rotation: Math.random() * 6 }));
    fl.position.copy(mp); fl.scale.setScalar(0.45);
    this.scene.add(fl);
    this.particles.push({ mesh: fl, vel: new THREE.Vector3(), life: FEEL.muzzle.flashMs / 1000, maxLife: FEEL.muzzle.flashMs / 1000, gravity: 0, grow: 0, spin: new THREE.Vector3(), kind: 'flash', drag: 0 });
    this.spawnParticle('smoke', mp, dir.clone().multiplyScalar(0.5), FEEL.muzzle.smokeS, 0.15, 0.5, 0xb0aca4);
    if (!s.weapon.auto || Math.random() < 0.5) this.ejectShell(s.weapon.shellBig, eye.clone().add(new THREE.Vector3(0.2, -0.1, 0)));
  }

  updateSoldierAnims(dt: number) {
    for (const s of this.soldiers) {
      if (s.isPlayer) { s.rig.root.visible = false; continue; }
      const r = s.rig;
      r.root.position.set(s.pos.x, s.pos.y, s.pos.z);
      r.root.rotation.y = s.yaw;
      updateSoldierRig(r, {
        alive: s.alive, crouch: s.crouch, moving: s.moving, running: !!s.goal || s.state !== 'fight',
        sprinting: false, aiming: s.state === 'fight', hitT: s.hitT, deathT: s.deathT, speed: 0,
      }, dt);
      r.root.rotation.y = s.yaw;
      if (!s.alive && s.deathT > 4.2) r.root.visible = false;
    }
  }

  updateEffects(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.scene.remove(p.mesh); this.particles.splice(i, 1); continue; }
      p.vel.y -= p.gravity * dt;
      p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.kind === 'shard' && p.mesh.position.y < 0.02) { p.mesh.position.y = 0.02; p.vel.y *= -0.3; p.vel.x *= 0.6; p.vel.z *= 0.6; }
      if (p.kind === 'shard') { p.mesh.rotation.x += p.spin.x * dt; p.mesh.rotation.y += p.spin.y * dt; }
      const k = p.life / p.maxLife;
      if (p.grow) { const base = (p.mesh as any).__base ?? ((p.mesh as any).__base = p.mesh.scale.x); p.mesh.scale.setScalar(base + (1 - k) * p.grow); }
      const sm = (p.mesh as THREE.Sprite).material as THREE.SpriteMaterial | undefined;
      if (sm && (p.mesh as THREE.Sprite).isSprite && p.kind !== 'flash') sm.opacity = (p.kind === 'spark' ? 1 : 0.55) * k;
    }
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.life -= dt;
      if (s.life <= 0) { this.scene.remove(s.mesh); this.shells.splice(i, 1); continue; }
      s.vel.y -= 9.8 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += s.av.x * dt; s.mesh.rotation.z += s.av.z * dt;
      const g = this.groundHeight(s.mesh.position, 0.01);
      if (s.mesh.position.y < g + 0.006 && s.vel.y < 0) {
        s.mesh.position.y = g + 0.006;
        s.vel.y = -s.vel.y * FEEL.shell.bounce;
        s.vel.x *= 0.7; s.vel.z *= 0.7;
        s.av.multiplyScalar(0.6);
        if (Math.abs(s.vel.y) > 0.4 && s.bounces < 3) {
          const m = this.groundMat(s.mesh.position);
          this.audio.shellBounce(m === 'wood' ? 'wood' : m === 'dirt' ? 'dirt' : 'stone', s.mesh.position, 1 - s.bounces * 0.25);
        }
        s.bounces++;
        if (Math.abs(s.vel.y) < 0.3) { s.vel.set(0, 0, 0); s.mesh.rotation.x = Math.PI / 2; }
      }
    }
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      d.life -= dt;
      const m = d.mesh.material as THREE.MeshBasicMaterial;
      if (d.life < 2) m.opacity = Math.max(0, d.life / 2);
      if (d.life <= 0) { this.scene.remove(d.mesh); this.decals.splice(i, 1); }
    }
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) { this.scene.remove(t.mesh); this.tracers.splice(i, 1); continue; }
      const age = FEEL.tracer.trailS - t.life;
      const m = t.mesh.material as THREE.MeshBasicMaterial;
      const glow = age < FEEL.tracer.glowMs / 1000 ? 1 : 0.45;
      m.opacity = glow * (t.life / FEEL.tracer.trailS) * 0.8;
      // 氣痕由直變彎：輕微下垂與扭曲
      const bend = age * 0.08;
      t.mesh.position.y -= bend * dt * 2;
      if (t.mesh.userData.dir) t.mesh.position.addScaledVector(t.mesh.userData.dir, t.mesh.userData.speed * dt);
      // 貼近鏡頭的曳光彈會被透視放大成粗光帶，靠近時隱藏
      const dc = t.mesh.position.distanceTo(this.camera.position);
      const dv = t.mesh.userData.dir as THREE.Vector3 | undefined;
      const rel = t.mesh.position.clone().sub(this.camera.position);
      const endOn = dv ? Math.abs(dv.dot(rel.clone().normalize())) > 0.8 : false;
      t.mesh.visible = dc > 3.0 && !(endOn && dc < 14);
      t.mesh.scale.x = t.mesh.scale.z = 1 + age * 1.5;
    }
    for (let i = this.nades.length - 1; i >= 0; i--) {
      const n = this.nades[i];
      n.fuse -= dt;
      n.vel.y -= 13 * dt;
      n.mesh.position.addScaledVector(n.vel, dt);
      const g = this.groundHeight(n.mesh.position, 0.04);
      if (n.mesh.position.y < g + 0.04 && n.vel.y < 0) {
        n.mesh.position.y = g + 0.04;
        n.vel.y = -n.vel.y * 0.35; n.vel.x *= 0.7; n.vel.z *= 0.7;
        if (Math.abs(n.vel.y) > 1) this.audio.grenadeBounce(n.mesh.position);
      }
      for (const b of this.map.colliders) {
        if (n.mesh.position.y > b.min.y && n.mesh.position.y < b.max.y && n.mesh.position.x > b.min.x - 0.05 && n.mesh.position.x < b.max.x + 0.05 && n.mesh.position.z > b.min.z - 0.05 && n.mesh.position.z < b.max.z + 0.05 && b.max.y > 0.1) {
          n.vel.x *= -0.4; n.vel.z *= -0.4;
        }
      }
      n.mesh.rotation.x += dt * 8;
      if (n.fuse <= 0) { this.explode(n.mesh.position.clone()); this.scene.remove(n.mesh); this.nades.splice(i, 1); }
    }
    this.hitmarker = Math.max(0, this.hitmarker - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 0.6);
    this.msgT = Math.max(0, this.msgT - dt);
    for (const k of this.killfeed) k.t -= dt;
    this.killfeed = this.killfeed.filter(k => k.t > 0);
    for (const d of this.damageDirs) d.t -= dt;
    this.damageDirs = this.damageDirs.filter(d => d.t > 0);
  }

  // ---------------- render ----------------
  render() {
    const r = this.renderer;
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(this.scene, this.camera);
    if (this.state === 'play' || this.state === 'paused' || this.state === 'over') {
      r.clearDepth();
      r.render(this.vmScene, this.vmCamera);
    }
    r.setRenderTarget(null);
    r.render(this.postScene, this.postCam);
    this.drawHud();
  }

  drawHud() {
    const c = this.hctx, W = this.hud.width, H = this.hud.height;
    c.clearRect(0, 0, W, H);
    if (this.state === 'menu') return;
    const u = H / 480; // 單位
    // 受傷紅暈
    if (this.hurtFlash > 0 || (this.player.alive && this.player.hp < 35)) {
      const a = Math.max(this.hurtFlash * 0.55, this.player.alive && this.player.hp < 35 ? 0.25 + Math.sin(this.time * 4) * 0.08 : 0);
      const g = c.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
      g.addColorStop(0, 'rgba(120,0,0,0)'); g.addColorStop(1, `rgba(110,0,0,${a})`);
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    }
    if (!this.player.alive) { c.fillStyle = 'rgba(40,0,0,0.35)'; c.fillRect(0, 0, W, H); }

    // 準星
    const cx = W / 2, cy = H / 2;
    if (this.player.alive && this.ads < 0.6) {
      c.strokeStyle = 'rgba(230,230,220,0.85)'; c.lineWidth = 1.5 * u;
      const sp = (5 + (this.moving() ? 3 : 0) + (this.wdef.auto ? 2 : 0)) * u;
      const l = 6 * u;
      c.beginPath();
      c.moveTo(cx - sp - l, cy); c.lineTo(cx - sp, cy);
      c.moveTo(cx + sp, cy); c.lineTo(cx + sp + l, cy);
      c.moveTo(cx, cy - sp - l); c.lineTo(cx, cy - sp);
      c.moveTo(cx, cy + sp); c.lineTo(cx, cy + sp + l);
      c.stroke();
      c.fillStyle = 'rgba(230,230,220,0.9)'; c.fillRect(cx - u, cy - u, 2 * u, 2 * u);
    } else if (this.player.alive && !(this.curWeapon === 'kar98' || this.curWeapon === 'garand' || this.curWeapon === 'trench')) {
      c.strokeStyle = 'rgba(220,220,210,0.7)'; c.lineWidth = u;
      c.beginPath(); c.arc(cx, cy, 9 * u, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.moveTo(cx - 3 * u, cy); c.lineTo(cx + 3 * u, cy); c.moveTo(cx, cy - 3 * u); c.lineTo(cx, cy + 3 * u); c.stroke();
    }
    // 命中標記
    if (this.hitmarker > 0) {
      c.strokeStyle = this.hitmarkerHead ? 'rgba(255,80,60,0.95)' : 'rgba(255,255,255,0.9)'; c.lineWidth = 2 * u;
      const a = 5 * u, b = 11 * u;
      c.beginPath();
      c.moveTo(cx - b, cy - b); c.lineTo(cx - a, cy - a); c.moveTo(cx + b, cy - b); c.lineTo(cx + a, cy - a);
      c.moveTo(cx - b, cy + b); c.lineTo(cx - a, cy + a); c.moveTo(cx + b, cy + b); c.lineTo(cx + a, cy + a);
      c.stroke();
    }
    // 受傷方向
    for (const d of this.damageDirs) {
      c.save(); c.translate(cx, cy); c.rotate(-d.ang);
      c.strokeStyle = `rgba(220,30,20,${Math.min(1, d.t)})`; c.lineWidth = 4 * u;
      c.beginPath(); c.arc(0, 0, 42 * u, -Math.PI / 2 - 0.35, -Math.PI / 2 + 0.35); c.stroke();
      c.restore();
    }

    this.drawMinimap(c, u);
    this.drawAmmoPanel(c, W, H, u);
    this.drawTopBar(c, W, u);
    this.drawKillfeed(c, W, u);

    // 換彈提示
    const st = this.wst;
    c.textAlign = 'center';
    if (st.reloading) {
      c.fillStyle = 'rgba(230,220,190,0.9)'; c.font = `${13 * u}px Arial`;
      c.fillText('換彈中', cx, cy + 50 * u);
      c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(cx - 40 * u, cy + 56 * u, 80 * u, 5 * u);
      c.fillStyle = '#d8c890'; c.fillRect(cx - 40 * u, cy + 56 * u, 80 * u * this.reloadFrac(st), 5 * u);
    } else if (st.mag === 0 && this.curWeapon !== 'grenade' && st.reserve === 0) {
      c.fillStyle = 'rgba(230,120,90,0.9)'; c.font = `${13 * u}px Arial`; c.fillText('彈藥耗盡', cx, cy + 50 * u);
    }
    if (this.msgT > 0) {
      c.fillStyle = `rgba(235,225,195,${Math.min(1, this.msgT)})`;
      c.font = `bold ${20 * u}px "Noto Serif CJK TC", PMingLiU, serif`;
      c.fillText(this.msg, cx, H * 0.28);
    }
    if (!this.player.alive) {
      c.fillStyle = 'rgba(230,220,200,0.9)'; c.font = `${16 * u}px Arial`;
      c.fillText(`${Math.ceil(this.player.respawnT)} 秒後重新部署`, cx, H * 0.62);
    }
    if (this.spawnProtect > 0 && this.player.alive && this.spawnProtect < 100) {
      c.fillStyle = 'rgba(195,215,180,0.78)'; c.font = `${11 * u}px Arial`;
      c.fillText('重生防護中', cx, H - 18 * u);
    }
    if (this.state === 'paused') { c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(0, 0, W, H); }
    if (this.debug) { c.fillStyle = '#fff'; c.textAlign = 'left'; c.font = '12px monospace'; c.fillText(this.fpsSmooth.toFixed(0) + ' fps', 5, 60); }
  }

  panel(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    c.fillStyle = 'rgba(16,18,14,0.68)'; c.fillRect(x, y, w, h);
    c.strokeStyle = 'rgba(165,158,128,0.62)'; c.lineWidth = 1;
    c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    c.strokeStyle = 'rgba(0,0,0,0.65)';
    c.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
  }

  drawMinimap(c: CanvasRenderingContext2D, u: number) {
    const size = 118 * u;
    const x0 = 12 * u, y0 = this.hud.height - size - 12 * u;
    if (!this.minimap) {
      const m = document.createElement('canvas');
      m.width = 248; m.height = 160;
      const mc = m.getContext('2d')!;
      const bd = this.map.bounds;
      const sx = m.width / (bd.maxX - bd.minX), sz = m.height / (bd.maxZ - bd.minZ);
      mc.fillStyle = '#3a3830'; mc.fillRect(0, 0, m.width, m.height);
      mc.fillStyle = '#4a4840';
      mc.fillRect((bd.minX * -1) * sx, (-7.5 - bd.minZ) * sz, (bd.maxX - bd.minX) * sx, 15 * sz);
      mc.fillRect((-6.5 - bd.minX) * sx, 0, 13 * sx, m.height);
      for (const b of this.map.colliders) {
        if (b.max.y < 1.0 || b.min.y > 1.0) continue;
        if (b.max.x - b.min.x > 150) continue;
        mc.fillStyle = b.mat === 'wood' ? '#6a5638' : b.mat === 'sand' ? '#8a7c58' : '#6e6a60';
        mc.fillRect((b.min.x - bd.minX) * sx, (b.min.z - bd.minZ) * sz, Math.max(1, (b.max.x - b.min.x) * sx), Math.max(1, (b.max.z - b.min.z) * sz));
      }
      this.minimap = m;
    }
    c.save();
    c.beginPath(); c.arc(x0 + size / 2, y0 + size / 2, size / 2, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#2a2a26'; c.fillRect(x0, y0, size, size);
    // 以玩家為中心，旋轉地圖使玩家朝上
    const bd = this.map.bounds;
    const scale = 1.35 * u * (248 / 124);
    c.translate(x0 + size / 2, y0 + size / 2);
    c.rotate(this.yaw + Math.PI);
    c.scale(scale, scale);
    c.translate(-(this.pos.x - bd.minX), -(this.pos.z - bd.minZ));
    c.globalAlpha = 0.9;
    c.drawImage(this.minimap, 0, 0);
    c.globalAlpha = 1;
    for (const s of this.soldiers) {
      if (s.isPlayer || !s.alive) continue;
      c.fillStyle = s.team === 'allies' ? '#4fd04f' : '#e04030';
      c.beginPath(); c.arc(s.pos.x - bd.minX, s.pos.z - bd.minZ, 1.6, 0, Math.PI * 2); c.fill();
    }
    c.restore();
    // 外框
    const ccx = x0 + size / 2, ccy = y0 + size / 2;
    c.strokeStyle = '#8a8878'; c.lineWidth = 4 * u;
    c.beginPath(); c.arc(ccx, ccy, size / 2, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = '#2a2a26'; c.lineWidth = 1.5 * u;
    c.beginPath(); c.arc(ccx, ccy, size / 2 + 2 * u, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = '#b0ac98'; c.lineWidth = 1 * u;
    c.beginPath(); c.arc(ccx, ccy, size / 2 - 2 * u, 0, Math.PI * 2); c.stroke();
    // 方位
    c.fillStyle = '#d8d4c0'; c.font = `bold ${9 * u}px Arial`; c.textAlign = 'center'; c.textBaseline = 'middle';
    const dirs: [string, number][] = [['N', 0], ['E', Math.PI / 2], ['S', Math.PI], ['W', -Math.PI / 2]];
    for (const [t, a] of dirs) {
      const ang = a + this.yaw - Math.PI / 2;
      c.fillText(t, ccx + Math.cos(ang) * (size / 2 - 0 * u), ccy + Math.sin(ang) * (size / 2));
    }
    // 玩家箭頭
    c.fillStyle = '#f0f0e0';
    c.beginPath(); c.moveTo(ccx, ccy - 6 * u); c.lineTo(ccx + 4 * u, ccy + 4 * u); c.lineTo(ccx - 4 * u, ccy + 4 * u); c.closePath(); c.fill();
    c.textBaseline = 'alphabetic';
  }

  drawAmmoPanel(c: CanvasRenderingContext2D, W: number, H: number, u: number) {
    const w = 190 * u, h = 74 * u;
    const x = W - w - 12 * u, y = H - h - 12 * u;
    this.panel(c, x, y, w, h);
    const d = this.wdef, st = this.wst;
    c.textAlign = 'left';
    c.fillStyle = '#b8b29a'; c.font = `bold ${12 * u}px Arial`;
    c.fillText(d.short, x + 8 * u, y + 16 * u);
    // 武器剪影
    this.drawWeaponIcon(c, d.id, x + 8 * u, y + 24 * u, 100 * u, 26 * u);
    c.textAlign = 'right';
    const low = st.mag <= FEEL.lowAmmo.warnRounds && d.id !== 'grenade';
    c.fillStyle = low ? '#e0603a' : '#e8e2cc';
    c.font = `bold ${28 * u}px "Courier New", monospace`;
    if (d.id === 'grenade') c.fillText(`${this.grenades}`, x + w - 10 * u, y + 50 * u);
    else {
      c.fillText(`${String(st.mag).padStart(2, '0')}`, x + w - 58 * u, y + 52 * u);
      c.fillStyle = '#a8a28c'; c.font = `bold ${16 * u}px "Courier New", monospace`;
      c.fillText(`/${String(st.reserve).padStart(3, '0')}`, x + w - 8 * u, y + 50 * u);
    }
    // 生命
    c.textAlign = 'left';
    const hp = Math.max(0, Math.round(this.player.hp));
    c.fillStyle = '#b8b29a'; c.font = `${11 * u}px Arial`;
    c.fillText('HP', x + 8 * u, y + h - 8 * u);
    c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(x + 28 * u, y + h - 17 * u, 80 * u, 9 * u);
    c.fillStyle = hp > 60 ? '#7a9a4a' : hp > 30 ? '#c0a040' : '#c04030';
    c.fillRect(x + 28 * u, y + h - 17 * u, 80 * u * hp / 100, 9 * u);
    c.fillStyle = '#e0dcc8'; c.font = `bold ${12 * u}px Arial`;
    c.fillText(String(hp), x + 112 * u, y + h - 8 * u);
    c.fillStyle = '#b8b29a'; c.font = `${11 * u}px Arial`;
    c.fillText(`手榴彈 ${this.grenades}`, x + 134 * u, y + h - 8 * u);
  }

  drawWeaponIcon(c: CanvasRenderingContext2D, id: WeaponId, x: number, y: number, w: number, h: number) {
    c.save(); c.translate(x, y);
    c.fillStyle = 'rgba(220,216,196,0.85)';
    const s = w / 100;
    c.scale(s, s);
    c.beginPath();
    if (id === 'mp40') {
      c.rect(10, 8, 60, 6); c.rect(66, 9, 20, 3); c.rect(30, 14, 5, 18); c.rect(14, 14, 6, 12); c.rect(4, 10, 8, 4);
    } else if (id === 'grenade') {
      c.rect(44, 6, 12, 18); c.rect(48, 0, 4, 6);
    } else if (id === 'trench') {
      c.rect(4, 10, 30, 8); c.rect(30, 9, 66, 4); c.rect(34, 14, 20, 4);
    } else {
      c.rect(2, 10, 30, 8); c.rect(28, 9, 30, 5); c.rect(56, 10, 40, 3); c.rect(30, 15, 4, 6);
    }
    c.fill();
    c.restore();
  }

  drawTopBar(c: CanvasRenderingContext2D, W: number, u: number) {
    const w = 220 * u, h = 30 * u;
    const x = W / 2 - w / 2, y = 8 * u;
    this.panel(c, x, y, w, h);
    c.textAlign = 'center';
    c.font = `bold ${20 * u}px "Courier New", monospace`;
    c.fillStyle = '#6fd06f'; c.fillText(String(this.score.allies), x + 40 * u, y + 22 * u);
    c.fillStyle = '#e0604a'; c.fillText(String(this.score.axis), x + w - 40 * u, y + 22 * u);
    const t = Math.max(0, Math.ceil(this.roundTime));
    const mm = Math.floor(t / 60), ss = t % 60;
    c.fillStyle = '#e0dcc8'; c.font = `bold ${17 * u}px "Courier New", monospace`;
    c.fillText(`${mm}:${String(ss).padStart(2, '0')}`, W / 2, y + 21 * u);
    c.font = `${9 * u}px Arial`; c.fillStyle = '#9a9680';
    c.fillText('盟軍', x + 40 * u, y + h + 10 * u); c.fillText('軸心', x + w - 40 * u, y + h + 10 * u);
  }

  drawKillfeed(c: CanvasRenderingContext2D, W: number, u: number) {
    c.textAlign = 'right';
    c.font = `bold ${12 * u}px Arial`;
    let y = 58 * u;
    for (const k of this.killfeed) {
      const col = (t: Team) => t === 'allies' ? '#7fe07f' : '#f0705a';
      const a = Math.min(1, k.t);
      const txt3 = k.victim;
      const txt2 = ` [${k.weapon}] `;
      c.globalAlpha = a;
      c.fillStyle = col(k.victimTeam); c.fillText(txt3, W - 12 * u, y);
      const w3 = c.measureText(txt3).width;
      c.fillStyle = '#d8d4c0'; c.fillText(txt2, W - 12 * u - w3, y);
      const w2 = c.measureText(txt2).width;
      c.fillStyle = col(k.killerTeam); c.fillText(k.killer, W - 12 * u - w3 - w2, y);
      c.globalAlpha = 1;
      y += 17 * u;
    }
  }
}
