import { Game } from './game';
import { FEEL } from './feel';

const menu = document.getElementById('menu')!;
const game = new Game();
(window as any).__game = game;
(window as any).FEEL = FEEL;

const params = new URLSearchParams(location.search);
if (params.get('mute') === '1') game.audio.setMuted(true);

type Screen = 'main' | 'options' | 'help' | 'pause' | 'over' | 'none';

function controlsHtml() {
  return `<h3>操作說明</h3>
<b>W A S D</b>移動<br><b>滑鼠</b>視角<br><b>左鍵</b>射擊<br><b>右鍵</b>開鏡瞄準<br>
<b>Shift</b>衝刺　<b>Ctrl / C</b>蹲下<br><b>Space</b>跳躍<br><b>R</b>換彈<br>
<b>1</b>Kar98k 栓式步槍<br><b>2</b>MP40 衝鋒槍<br><b>3</b>M1 Garand 步槍<br><b>4</b>M1897 霰彈槍<br>
<b>5 / G</b>手榴彈（按住左鍵再放開投擲）<br><b>滾輪 / Q</b>切換武器<br><b>Esc</b>暫停`;
}

function show(screen: Screen) {
  menu.classList.toggle('show', screen !== 'none');
  if (screen === 'none') { menu.innerHTML = ''; return; }
  if (screen === 'main') {
    menu.innerHTML = `<div class="mwrap">
      <div class="mtitle"><h1>灰燼前線</h1><div class="en">ASHEN FRONT</div><div class="sub">1944 · 西線城鎮爭奪戰 · 原創致敬原型</div></div>
      <div class="mpanel"><div class="hd">主選單 MAIN MENU</div>
        <button class="mbtn sel" data-a="start">開始作戰<small>TEAM DEATHMATCH</small></button>
        <button class="mbtn" data-a="help">操作說明<small>CONTROLS</small></button>
        <button class="mbtn" data-a="options">設定<small>OPTIONS</small></button>
      </div>
      <div class="mright"><h3>戰況簡報 BRIEFING</h3>1944 年冬，盟軍與軸心守軍在一座飽受砲火蹂躪的歐洲城鎮街道展開巷戰。<br>你隸屬盟軍步兵班，與四名戰友對抗五名敵軍。<br><br>模式：團隊死鬥<br>地圖：灰燼街區<br>時限：5 分鐘</div>
      <div class="mfoot">點選「開始作戰」後，點擊畫面鎖定滑鼠</div><div class="mver">VER 1.00</div></div>`;
  } else if (screen === 'help') {
    menu.innerHTML = `<div class="mwrap"><div class="mtitle"><h1>灰燼前線</h1><div class="en">ASHEN FRONT</div></div>
      <div class="mpanel"><div class="hd">操作說明</div><button class="mbtn" data-a="back">返回<small>BACK</small></button></div>
      <div class="mright">${controlsHtml()}</div></div>`;
  } else if (screen === 'options') {
    menu.innerHTML = `<div class="mwrap"><div class="mtitle"><h1>灰燼前線</h1><div class="en">ASHEN FRONT</div></div>
      <div class="mpanel" style="width:340px"><div class="hd">設定 OPTIONS</div>
        <div class="mopt"><span>滑鼠靈敏度</span><span><button data-a="sens-">◀</button> <span id="sensv">${game.sensitivity.toFixed(1)}</span> <button data-a="sens+">▶</button></span></div>
        <div class="mopt"><span>音量</span><span><button data-a="vol-">◀</button> <span id="volv">${Math.round(game.audio.volume * 100)}</span> <button data-a="vol+">▶</button></span></div>
        <div class="mopt"><span>內部解析度</span><span><button data-a="res">${game.settings.res}p</button></span></div>
        <div class="mopt"><span>放大濾鏡</span><span><button data-a="filter">${game.settings.filter === 'soft' ? '柔和' : '銳利（像素）'}</button></span></div>
        <div class="mopt"><span>16 位元色抖動</span><span><button data-a="dither">${game.settings.dither ? '開' : '關'}</button></span></div>
        <button class="mbtn" data-a="${game.state === 'paused' ? 'pause' : 'back'}">返回<small>BACK</small></button>
      </div></div>`;
  } else if (screen === 'pause') {
    menu.innerHTML = `<div class="mwrap"><div class="mtitle"><h1>灰燼前線</h1><div class="en">PAUSED</div></div>
      <div class="mpanel"><div class="hd">暫停 PAUSED</div>
        <button class="mbtn sel" data-a="resume">繼續作戰<small>RESUME</small></button>
        <button class="mbtn" data-a="options">設定<small>OPTIONS</small></button>
        <button class="mbtn" data-a="quit">回到主選單<small>QUIT</small></button>
      </div><div class="mright">${controlsHtml()}</div></div>`;
  } else if (screen === 'over') {
    const s = game.score;
    const win = s.allies > s.axis ? '盟軍勝利' : s.allies < s.axis ? '軸心勝利' : '平手';
    const rows = [...game.soldiers].sort((a, b) => b.kills - a.kills).map(p =>
      `<tr><td style="color:${p.team === 'allies' ? '#7fe07f' : '#f0705a'}">${p.name}</td><td>${p.kills}</td><td>${p.deaths}</td></tr>`).join('');
    menu.innerHTML = `<div class="mwrap"><div class="mtitle"><h1>灰燼前線</h1><div class="en">ROUND OVER</div></div>
      <div class="mpanel"><div class="hd">回合結束</div>
        <button class="mbtn sel" data-a="start">再戰一局<small>REMATCH</small></button>
        <button class="mbtn" data-a="quit">回到主選單<small>MENU</small></button></div>
      <div class="mright"><h3>${win}　盟軍 ${s.allies} : ${s.axis} 軸心</h3>
      <table style="width:100%;border-collapse:collapse"><tr><th align="left">士兵</th><th align="left">擊殺</th><th align="left">陣亡</th></tr>${rows}</table></div></div>`;
  }
  menu.querySelectorAll<HTMLButtonElement>('button').forEach(b => b.onclick = () => {
    game.audio.init(); game.audio.uiClick();
    const a = b.dataset.a;
    if (a === 'start') { show('none'); game.startMatch(); }
    else if (a === 'help') show('help');
    else if (a === 'options') show('options');
    else if (a === 'back') show('main');
    else if (a === 'resume') { show('none'); game.resume(); }
    else if (a === 'pause') show('pause');
    else if (a === 'quit') { game.state = 'menu'; show('main'); }
    else if (a === 'sens-') { game.sensitivity = Math.max(0.2, game.sensitivity - 0.1); show('options'); }
    else if (a === 'sens+') { game.sensitivity = Math.min(3, game.sensitivity + 0.1); show('options'); }
    else if (a === 'vol-') { game.audio.setVolume(Math.max(0, game.audio.volume - 0.1)); show('options'); }
    else if (a === 'vol+') { game.audio.setVolume(Math.min(1, game.audio.volume + 0.1)); show('options'); }
    else if (a === 'res') { game.settings.res = game.settings.res === 480 ? 360 : game.settings.res === 360 ? 600 : 480; game.resize(); show('options'); }
    else if (a === 'filter') { game.settings.filter = game.settings.filter === 'soft' ? 'sharp' : 'soft'; game.resize(); show('options'); }
    else if (a === 'dither') { game.settings.dither = !game.settings.dither; game.postMat.uniforms.uDither.value = game.settings.dither ? 1 : 0; show('options'); }
  });
}

(window as any).__showPause = () => show('pause');
(window as any).__showMenu = () => show('main');
(window as any).__showOver = () => show('over');

show('main');
if (params.get('autostart') === '1') { show('none'); game.state = 'play'; game.startMatch(); }
