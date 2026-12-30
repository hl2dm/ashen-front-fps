// 射擊手感參數（依使用者的「射擊與槍械手感參數規範 第十集」筆記）
// 所有數值都是筆記中的起步值，集中在這裡方便調整。
export const FEEL = {
  // 01 拉栓上膛機械聲：四段（抬拉、後拉退殼、前推、鎖定）
  bolt: {
    cycleS: 0.75,        // 整套周期
    clickMs: 90,         // 退殼咔噠（後拉段）
    lockMs: 180,         // 推栓鎖定（鎖定段）
    stages: [0.0, 0.16, 0.46, 0.74], // 四段起始時間（占 cycle 比例）
    handShake: 0.012,    // 手部微震幅度（公尺）
  },
  // 02 彈殼落地叮噹
  shell: {
    ejectSpeed: 3.2,     // 拋出初速 m/s
    bounce: 0.45,        // 落地反彈係數
    pitchVar: 0.12,      // 音高隨機 ±12%
    lifeS: 6,
  },
  // 03 槍口後坐回正
  recoil: {
    kickDeg: 2.8,        // 上跳峰值（基準，各武器倍率見 WEAPONS）
    riseMs: 55,          // 上跳耗時
    recoverMs: 190,      // 平滑回正
  },
  // 04 空倉掛機提示
  lowAmmo: {
    warnRounds: 3,       // 末三發預警
    pitchUp: 0.18,       // 音調抬升 +18%
    dryClickHz: 3400,    // 鎖止脆響
  },
  // 05 開鏡屏息縮放
  ads: {
    timeMs: 180,         // 開鏡耗時
    fovReduce: 0.35,     // 視野收窄 −35%
    sensMul: 0.5,        // 靈敏度減半
    breathHoldS: 2.5,    // 屏息穩鏡
    swayDeg: 0.35,
  },
  // 06 槍口焰與硝煙
  muzzle: {
    flashMs: 45,         // 火舌時長（隨機旋轉）
    lightMs: 60,         // 瞬時點光
    smokeS: 0.4,         // 硝煙消散
  },
  // 07 彈道尾跡
  tracer: {
    trailS: 0.45,        // 氣痕留存
    glowMs: 120,         // 曳光高亮
    crackDelayMs: 80,    // 音爆延遲
    everyNth: 1,         // 每幾發顯示一條尾跡
  },
  // 08 霰彈近距轟飛
  shotgun: {
    pellets: 8,
    coneDeg: 6.5,
    pushMax: 12,         // 近距擊退 m/s
    pushRange: 14,       // 擊退衰減距離
    hitstopMs: 40,       // 合併頓幀
  },
  // 09 掩體碎屑飛濺
  impact: {
    shards: 14,          // 碎屑粒子 12+
    dustS: 0.8,          // 煙塵滯留
    decalS: 15,          // 彈孔留痕
    maxDecals: 160,
  },
  // 10 戰術換彈節奏
  reload: {
    tacticalS: 1.6,      // 膛內有彈
    emptyS: 2.2,         // 空倉
    stages: 3,           // 退彈匣、插彈匣、拉栓／釋放
    stageEnds: [0.32, 0.7, 1.0], // 各段結束點（比例），打斷後從已完成的段接續
  },
};

export type Material = 'stone' | 'brick' | 'wood' | 'metal' | 'dirt' | 'sand' | 'flesh' | 'glass';
