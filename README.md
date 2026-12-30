# 灰燼前線 ASHEN FRONT

> 單人復古二戰第一人稱射擊遊戲原創致敬原型（Vite + TypeScript + Three.js）

**線上試玩**：https://hl2dm.github.io/ashen-front-fps/

## 專案說明

本作是以 2000 年代初期韓系／PC 寫實二戰線上射擊遊戲（低面數、去飽和度、冷冽歐洲冬日巷戰、軍規 HUD）為目標所製作的**原創單人原型**。所有名稱、場景貼圖與音效均為原創程序化生成；士兵角色為使用者提供的寫實綁骨架模型經 Blender 改造，不含任何外部商業遊戲素材、商標或名稱。

- **模式**：單人團隊死鬥（5v5，玩家率領 4 名盟軍 AI 戰友對抗 5 名軸心 AI 敵軍），時限 5 分鐘。
- **武器**：Kar98k 栓式步槍、MP40 衝鋒槍、M1 Garand 半自動步槍、M1897 戰壕霰彈槍、鳳梨手榴彈。
- **復古渲染**：480p 內部解析度（設定內可切換 360p / 480p / 600p）、Nearest/Linear 放大濾鏡、16-bit 色抖動開關與距離霧。

## 操作說明

| 按鍵 | 功能 |
|---|---|
| `W A S D` | 移動 |
| `滑鼠` | 視角瞄準（開始作戰後點擊畫面鎖定滑鼠） |
| `左鍵` | 射擊（手榴彈為按住蓄力、放開投擲） |
| `右鍵` | 開鏡瞄準（ADS，穩定呼吸） |
| `Shift` | 衝刺 |
| `Ctrl` / `C` | 蹲下 |
| `Space` | 跳躍 |
| `R` | 換彈（支援戰術換彈與分段接續） |
| `1` – `5` / `Q` / `滾輪` | 切換武器（`G` 快速切手榴彈） |
| `Esc` | 暫停選單 |

## 射擊手感 10 項參數實作（`src/feel.ts`）

所有手感參數均集中於 [`src/feel.ts`](./src/feel.ts) 的 `FEEL` 設定表中，可單項微調：

1. **拉栓上膛機械聲（`FEEL.bolt`）**：四段金屬卡扣音效（抬拉、後拉退殼 90ms、前推、鎖定 180ms，整套 0.75s）搭配手部微震。
2. **彈殼落地叮噹（`FEEL.shell`）**：3.2 m/s 拋出旋轉、0.45× 反彈、±12% 音高隨機，並依地面材質切換音效。
3. **槍口後坐回正（`FEEL.recoil`）**：55ms 快速上跳 2.8°（依武器倍率），190ms 阻尼平滑回正。
4. **空倉掛機提示（`FEEL.lowAmmo`）**：末 3 發音調漸升 +18%，打空鎖止播放 3.4 kHz 清脆空倉響。
5. **開鏡屏息縮放（`FEEL.ads`）**：180ms 平滑收窄視野 −35%、瞄準靈敏度減半、2.5s 屏息穩鏡並伴隨呼吸聲。
6. **槍口焰與硝煙（`FEEL.muzzle`）**：45ms 隨機旋轉星形火舌、60ms 暖色點光源與 0.4s 輕煙消散。
7. **狙擊彈道尾跡（`FEEL.tracer`）**：0.45s 扭曲氣痕、120ms 曳光高亮、子彈擦身 80ms 音爆延遲。
8. **霰彈近距轟飛（`FEEL.shotgun`）**：8 顆彈丸 6.5° 扇形散布、最高 12 m/s 近距擊退、合併 40ms 頓幀與低頻重擊聲。
9. **掩體碎屑飛濺（`FEEL.impact`）**：命中不同材質噴出 14 顆碎屑、0.8s 煙塵與 15s 法線對齊彈孔。
10. **戰術換彈節奏（`FEEL.reload`）**：膛內有彈 1.6s／空倉 2.2s，拆為 3 段節點，切槍打斷後可從已完成段落接續。

## 本機開發

```bash
npm install
npm run dev
npm run build
```

## 素材授權聲明

- **場景貼圖與音效**：由本專案 TypeScript 程式碼透過 HTML5 Canvas 2D 與 Web Audio API 即時程序化生成（原創程式碼採 MIT 授權，可自由使用）。
- **士兵模型 `public/models/soldier_axis.glb`、`soldier_allies.glb`**：以使用者提供的寫實綁骨架士兵 `soldier-rigged.glb` 為基礎，在 Blender 中移除現代頭盔與背包、精簡至約 8,000 面、重新著色為德軍野戰灰／美軍橄欖綠，並加上 Blender 製作的德式 Stahlhelm 與美式 M1 鋼盔，手持 Poly Haven 的栓動步槍。原始模型的授權未隨檔案提供，來源待確認。
- **士兵動作**：Quaternius《Universal Animation Library 2》（UAL2_Standard，CC0 1.0），重新定向到士兵骨架：idle、walk、run、sprint、crouch_idle、crouch_walk、hit、death。
- **Kar98k 步槍**：Poly Haven「Bolt Action Rifle 7.62」（CC0 1.0），移除瞄準鏡後使用。
- **MP40、M1 Garand、M1897 戰壕霰彈槍**：本專案在 Blender 中建模並製作木紋、烤藍鋼、電木貼圖。
- **第三方函式庫**：`three`（MIT License）、`vite`（MIT License）、`typescript`（Apache-2.0 License）。
