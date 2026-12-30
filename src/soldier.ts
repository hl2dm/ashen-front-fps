// 士兵：Blender 製作的寫實綁骨架模型（soldier_axis.glb / soldier_allies.glb），以 AnimationMixer 驅動動作。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';

export type Team = 'allies' | 'axis';
export type ClipName = 'idle' | 'walk' | 'run' | 'sprint' | 'crouch_idle' | 'crouch_walk' | 'hit' | 'death';

export interface SoldierRig {
  root: THREE.Group;
  model: THREE.Object3D | null;
  mixer: THREE.AnimationMixer | null;
  actions: Partial<Record<ClipName, THREE.AnimationAction>>;
  current: ClipName | null;
  blob: THREE.Mesh;
  fireT: number;      // 開火後座剩餘時間
  deathStarted: boolean;
  wasAlive: boolean;
  team: Team;
}

const sources: Partial<Record<Team, { scene: THREE.Group; clips: THREE.AnimationClip[] }>> = {};
let loadPromise: Promise<void> | null = null;

export function loadSoldierModels(): Promise<void> {
  if (loadPromise) return loadPromise;
  const loader = new GLTFLoader();
  const base = import.meta.env.BASE_URL;
  const one = (team: Team) => new Promise<void>((resolve, reject) => {
    loader.load(`${base}models/soldier_${team}.glb`, (g) => {
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.frustumCulled = false;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mm of mats) {
            const sm = mm as THREE.MeshStandardMaterial;
            if (sm.isMeshStandardMaterial) {
              // 復古低解析質感：降低金屬反射，保留貼圖細節
              sm.metalness = Math.min(sm.metalness, 0.35);
              sm.roughness = Math.max(sm.roughness, 0.6);
              sm.envMapIntensity = 0.4;
            }
          }
        }
      });
      sources[team] = { scene: g.scene, clips: g.animations };
      resolve();
    }, undefined, reject);
  });
  loadPromise = Promise.all([one('axis'), one('allies')]).then(() => undefined);
  return loadPromise;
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

export function buildSoldier(team: Team, _variant = 0): SoldierRig {
  const root = new THREE.Group();
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.64, 16), blobMat());
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.03; blob.scale.set(1.0, 1.2, 1); root.add(blob);
  const rig: SoldierRig = { root, model: null, mixer: null, actions: {}, current: null, blob, fireT: 0, deathStarted: false, wasAlive: true, team };
  attachModel(rig);
  return rig;
}

function attachModel(rig: SoldierRig) {
  const src = sources[rig.team];
  if (!src || rig.model) return;
  const model = skeletonClone(src.scene);
  // 模型面向 +Z（Blender -Y），遊戲的前方是 -Z
  model.rotation.y = 0;
  rig.root.add(model);
  rig.model = model;
  const mixer = new THREE.AnimationMixer(model);
  rig.mixer = mixer;
  for (const clip of src.clips) {
    const name = clip.name.replace(/_Armature$/, '') as ClipName;
    const a = mixer.clipAction(clip);
    if (name === 'death' || name === 'hit') {
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
    }
    rig.actions[name] = a;
  }
  const idle = rig.actions.idle;
  if (idle) { idle.play(); rig.current = 'idle'; idle.time = Math.random() * idle.getClip().duration; }
}

export function attachPendingModels(rigs: SoldierRig[]) {
  for (const r of rigs) attachModel(r);
}

function fadeTo(rig: SoldierRig, name: ClipName, dur = 0.18, restart = false) {
  const next = rig.actions[name];
  if (!next) return;
  if (rig.current === name && !restart) return;
  const prev = rig.current ? rig.actions[rig.current] : null;
  next.reset();
  next.enabled = true;
  next.setEffectiveWeight(1);
  next.play();
  if (prev && prev !== next) next.crossFadeFrom(prev, dur, false);
  rig.current = name;
}

export interface AnimInput {
  alive: boolean; crouch: boolean; moving: boolean; running: boolean; sprinting: boolean;
  aiming: boolean; hitT: number; deathT: number; speed: number;
}

export function updateSoldierRig(rig: SoldierRig, a: AnimInput, dt: number) {
  if (!rig.mixer) { attachModel(rig); if (!rig.mixer) return; }
  if (!a.alive) {
    if (!rig.deathStarted) {
      rig.deathStarted = true;
      fadeTo(rig, 'death', 0.12, true);
    }
  } else {
    if (rig.deathStarted) { rig.deathStarted = false; rig.current = null; }
    let want: ClipName;
    if (a.crouch) want = a.moving ? 'crouch_walk' : 'crouch_idle';
    else if (a.moving) want = a.sprinting ? 'sprint' : a.running ? 'run' : 'walk';
    else want = 'idle';
    if (a.hitT > 0.7 && rig.actions.hit && rig.current !== 'hit' && !a.crouch) {
      fadeTo(rig, 'hit', 0.06, true);
    } else if (rig.current === 'hit') {
      const h = rig.actions.hit!;
      if (!h.isRunning() || h.time >= h.getClip().duration - 0.02) fadeTo(rig, want, 0.15);
    } else {
      fadeTo(rig, want, 0.18);
    }
    const cur = rig.current ? rig.actions[rig.current] : null;
    if (cur) {
      if (rig.current === 'walk') cur.timeScale = 1.0;
      else if (rig.current === 'run') cur.timeScale = 1.05;
    }
  }
  rig.mixer.update(dt);
  rig.fireT = Math.max(0, rig.fireT - dt);
}
