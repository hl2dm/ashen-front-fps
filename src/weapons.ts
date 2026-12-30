import type { WeaponId } from './viewmodel';
import { FEEL } from './feel';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  short: string;
  auto: boolean;
  rpm: number;           // 每分鐘射速
  mag: number;
  reserve: number;
  damage: number;
  headMul: number;
  spreadHip: number;     // 腰射散布（弧度）
  spreadAds: number;
  recoilMul: number;     // 相對 FEEL.recoil.kickDeg
  boltAction: boolean;
  reloadTac: number;
  reloadEmpty: number;
  pellets: number;
  range: number;
  sound: 'rifle' | 'smg' | 'shotgun' | 'garand';
  moveMul: number;
  shellBig: boolean;
}

export const WEAPONS: Record<string, WeaponDef> = {
  kar98: { id: 'kar98', name: 'Kar98k 栓式步槍', short: 'KAR98K', auto: false, rpm: 60, mag: 5, reserve: 40, damage: 78, headMul: 2.2, spreadHip: 0.035, spreadAds: 0.0015, recoilMul: 1.25, boltAction: true, reloadTac: FEEL.reload.tacticalS * 1.5, reloadEmpty: FEEL.reload.emptyS * 1.35, pellets: 1, range: 200, sound: 'rifle', moveMul: 0.95, shellBig: true },
  mp40: { id: 'mp40', name: 'MP40 衝鋒槍', short: 'MP40', auto: true, rpm: 520, mag: 32, reserve: 160, damage: 24, headMul: 2.0, spreadHip: 0.022, spreadAds: 0.009, recoilMul: 0.42, boltAction: false, reloadTac: FEEL.reload.tacticalS, reloadEmpty: FEEL.reload.emptyS, pellets: 1, range: 120, sound: 'smg', moveMul: 1.05, shellBig: false },
  garand: { id: 'garand', name: 'M1 Garand 半自動步槍', short: 'M1 GARAND', auto: false, rpm: 260, mag: 8, reserve: 64, damage: 52, headMul: 2.0, spreadHip: 0.03, spreadAds: 0.003, recoilMul: 0.9, boltAction: false, reloadTac: FEEL.reload.tacticalS * 1.1, reloadEmpty: FEEL.reload.emptyS * 1.1, pellets: 1, range: 200, sound: 'garand', moveMul: 0.95, shellBig: true },
  trench: { id: 'trench', name: 'M1897 戰壕霰彈槍', short: 'M1897', auto: false, rpm: 70, mag: 5, reserve: 30, damage: 15, headMul: 1.5, spreadHip: 0, spreadAds: 0, recoilMul: 1.6, boltAction: true, reloadTac: FEEL.reload.tacticalS * 1.6, reloadEmpty: FEEL.reload.emptyS * 1.6, pellets: FEEL.shotgun.pellets, range: 45, sound: 'shotgun', moveMul: 1.0, shellBig: true },
  grenade: { id: 'grenade', name: '手榴彈', short: 'GRENADE', auto: false, rpm: 60, mag: 1, reserve: 2, damage: 120, headMul: 1, spreadHip: 0, spreadAds: 0, recoilMul: 0, boltAction: false, reloadTac: 1, reloadEmpty: 1, pellets: 1, range: 30, sound: 'rifle', moveMul: 1.05, shellBig: false },
};

export const LOADOUT: WeaponId[] = ['kar98', 'mp40', 'garand', 'trench', 'grenade'];
