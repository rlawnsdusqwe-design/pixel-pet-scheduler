const { app, BrowserWindow, ipcMain, screen, Notification, Tray, Menu, nativeImage, nativeTheme, shell, net, powerMonitor, dialog } = require('electron');
const GCAL = require('./gcal.js');
const path = require('path');
const fs = require('fs');
const S = require('./shared.js');
const CHARS = require('./characters.js');
const V5M = require('./v5/manifest.json');
// 창 좌표: -0.4 같은 값은 Math.round가 -0을 돌려줘 Electron이 오류를 냄 → 항상 정수 0으로
const ri = (n) => Math.round(Number(n) || 0) || 0;
const WS = require('./workstats.js');

// =============== 데이터 ===============
const DATA_FILE = () => path.join(app.getPath('userData'), 'pet-data.json');
const DEFAULT_SETTINGS = {
  scale: 4, speed: 1.5, walking: true, chatter: true, openAtLogin: false, followCursor: false,
  sound: 'chime', volume: 0.6, sleepEnabled: true, sleepStart: '23:30', sleepEnd: '07:00', autoNap: true, napLow: 30, v5Quality: 'high', v5Size: 100, perfOverlay: false, petPos: null,
  workGoal: 480, workIdleMin: 10, workEnd: '18:00', workAutoClock: true, workRewards: true, workBreakMin: 90,
  focusMin: 25, breakMin: 5, autoBreak: true, carryOver: true, defaultAlarm: 'strong', dayStart: '09:00', dayEnd: '21:00',
  calSource: 'both', gcal: { urls: [], category: 'work', status: null },
  widgets: { calendar: { on: false, onTop: false, opacity: 1, locked: false }, daily: { on: false, onTop: false, opacity: 1, locked: false } },
};
const DEFAULT_PET = {
  hunger: 80, fun: 80, clean: 90, energy: 90, xp: 0, coins: 50, owned: [], equipped: null,
  food: { rice: 2, cookie: 1 }, lastSeen: Date.now(), lastFreeMeal: 0, lastWash: 0, lastPlay: 0, strokes: [],
};
const APP_ICON = path.join(__dirname, 'icon.ico');
const WEB = { preload: path.join(__dirname, 'preload.js'), autoplayPolicy: 'no-user-gesture-required' };

function fillFrames(ch) {
  const f = ch.frames;
  f.blink = f.blink || f.idle.slice(); f.walk1 = f.walk1 || f.idle.slice(); f.walk2 = f.walk2 || f.idle.slice();
  f.happy = f.happy || f.blink.slice(); f.sleep = f.sleep || f.blink.slice(); f.eat = f.eat || f.idle.slice();
  return ch;
}
let data;
function loadData() {
  let d = {};
  try { d = JSON.parse(fs.readFileSync(DATA_FILE(), 'utf8')); } catch {}
  const pet = { ...DEFAULT_PET, ...(d.pet || {}) };
  pet.food = { ...(d.pet ? {} : DEFAULT_PET.food), ...(pet.food || {}) };
  // 릴리(최신)·예전 오소리 버전은 모두 최신 릴리로. 마크 1(badger32)은 그대로
  const refChar = d.character && d.character.ref ? CHARS.list.find((c) => c.id === d.character.id) : null;
  // V5(3D 릴리) 첫 적용: 기존 데이터 백업 후 한 번만 새 캐릭터로 바꿈 (마크 1·직접 만든 캐릭터는 목록에서 다시 고를 수 있음)
  const toV5 = !(d.settings && d.settings.v5Migrated);
  if (toV5 && d.pet) backupData('before-v5');
  const upgrade = toV5 || !d.character || (d.character.ref && !refChar) || ['badger', 'lily5'].includes(d.character.id);
  if (d.character && d.character.id === 'badger32') d.character.name = '벌꿀오소리 릴리 (마크 1)';
  const settings = { ...DEFAULT_SETTINGS, ...(d.settings || {}) };
  settings.widgets = { calendar: { ...DEFAULT_SETTINGS.widgets.calendar, ...((d.settings || {}).widgets || {}).calendar }, daily: { ...DEFAULT_SETTINGS.widgets.daily, ...((d.settings || {}).widgets || {}).daily } };
  if (upgrade && settings.scale < 4) settings.scale = 4; // 고해상도 오소리로 바뀔 때 한 번만 크기 조정
  settings.v5Migrated = true; settings.v6Migrated = true;
  pet.wear = S.normWear(pet.wear);
  for (const k of Object.keys(pet.wear)) if (pet.wear[k] && !(pet.owned || []).includes(pet.wear[k])) pet.wear[k] = null;
  pet.presets = Array.isArray(pet.presets) ? pet.presets.slice(0, 6) : [];
  if (!(d.settings && d.settings.v6Migrated) && d.pet) backupData('before-v6');
  return {
    events: d.events || [], gEvents: d.gEvents || [], gDone: d.gDone || {}, todos: migrateDue(d.todos || [], settings),
    character: fillFrames(JSON.parse(JSON.stringify(upgrade ? CHARS.list[0] : refChar || d.character))),
    myCharacters: d.myCharacters || [],
    settings,
    pet, focusLog: d.focusLog || {}, snoozes: d.snoozes || [], work: d.work || {},
  };
}
let saveTimer = null;
const serialize = () => JSON.stringify({ ...data, character: data.character.rig || data.character.sprite || data.character.v5 ? { id: data.character.id, ref: true } : data.character });
// 업데이트 전 사용자 데이터 백업 (userData/backups, 최근 10개 유지)
function backupData(tag) {
  try {
    const src = DATA_FILE(); if (!fs.existsSync(src)) return;
    const dir = path.join(app.getPath('userData'), 'backups'); fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    fs.copyFileSync(src, path.join(dir, `pet-data-${tag}-${stamp}.json`));
    const old = fs.readdirSync(dir).filter((f) => f.startsWith('pet-data-')).sort();
    for (const f of old.slice(0, Math.max(0, old.length - 10))) fs.unlinkSync(path.join(dir, f));
  } catch (e) { console.error('backup', e); }
}
function saveData() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { fs.writeFileSync(DATA_FILE(), serialize()); } catch (e) { console.error(e); } }, 300);
}

// =============== 창 ===============
let pet = null, panel = null, alarmWin = null, tray = null, gameWin = null;
const widgetWins = {};
function petSize() {
  if (isV5()) { const g = v5geom(); return { w: g.w, h: g.h, cssW: g.cw, cssH: g.ch }; }
  const dpr = pet && !pet.isDestroyed() ? screen.getDisplayMatching(pet.getBounds()).scaleFactor : screen.getPrimaryDisplay().scaleFactor;
  const d = S.petDisplay(data.settings.scale, data.character.rig && data.character.rig.hd ? 0 : data.character.size, dpr), cssW = Math.ceil(d.cssW), cssH = Math.ceil(d.cssH);
  return { w: Math.max(340, cssW + 60), h: cssH + 190, cssW, cssH };
}
const st = { x: 0, y: 0, vy: 0, dir: -1, mode: 'idle', timer: 60, jumpT: 0, sent: '', targetX: null, wokeUntil: 0, alarmActive: false,
  v: { phase: 'idle', clip: null, t0: 0, x0: 0, loops: 0, stop: false, emo: null, emoUntil: 0, pend: null, wear: {} } };
let paused = false; // 화면 잠금·절전 중에는 움직임 계산 멈춤

// =============== 릴리 V5: 화면 크기 계산 ===============
// 시트 1px = 실제 화면 sp픽셀 (고화질 312px·절전 156px 기준, 크기 설정으로 배율 조정) → 창 좌표(DIP)는 k = sp / 화면배율
const isV5 = () => !!(data && data.character && data.character.v5);
const v5tier = () => (data.settings.v5Quality === 'eco' ? 'eco' : 'high');
function v5geom() {
  const tier = v5tier(), T = V5M.tiers[tier];
  const dpr = (pet && !pet.isDestroyed() ? screen.getDisplayMatching(pet.getBounds()) : screen.getPrimaryDisplay()).scaleFactor || 1;
  const sp = S.clamp(Number(data.settings.v5Size) || 100, 50, 200) / 100, k = sp / dpr;
  const cw = T.wide[0] * k, ch = T.size[1] * k;
  const w = Math.ceil(Math.max(340, cw + 24)), h = Math.ceil(ch + 190), left = Math.round((w - cw) / 2);
  return { tier, T, dpr, sp, k, cw, ch, w, h, left };
}
// 발밑 기준점까지의 가로 거리(시트 px): 왼쪽 보기(원본)는 anchor.x, 오른쪽 보기는 전체 반전이라 wide - anchor.x
const v5A = (g, dir) => (dir < 0 ? g.T.anchor[0] : g.T.wide[0] - g.T.anchor[0]);
const v5AnchorX = (g, dir = st.dir) => st.x + g.left + v5A(g, dir) * g.k;
const v5Dur = (g, clip) => V5M.clips[clip].layers.base[g.tier].count / g.T.fps * 1000;
function v5Send() { st.sent = ''; }
// 그림이 차지하는 가로 범위(기준점 기준, 시트 px). 구루마를 차면 전체(wide)
function v5Extent(g, dir, cart) {
  const L = g.T.anchor[0], R = (cart ? g.T.wide[0] : g.T.size[0]) - L;
  return dir < 0 ? [-L, R] : [-R, L];
}
// 출발: idle → turn(grab) → walk(pull) 반복 → 역재생 → idle
function v5StartWalk(g, wa, wantDir, wantLoops) {
  const v = st.v, cart = !!data.pet.wear.cart, clip = cart ? 'pull' : 'walk';
  const travel = (g.T.travelPerLoopByClip || {})[clip] || g.T.travelPerLoop;
  const step = travel * g.k;
  const ax = v5AnchorX(g);
  const room = (dir) => {
    const [a, b] = v5Extent(g, dir, cart);
    const lo = wa.x + 6 - a * g.k, hi = wa.x + wa.width - 6 - b * g.k; // 기준점이 갈 수 있는 범위
    return dir < 0 ? ax - lo : hi - ax;
  };
  let dir = wantDir || (Math.random() < 0.5 ? -1 : 1);
  let max = Math.floor(room(dir) / step);
  if (max < 1) { dir = -dir; max = Math.floor(room(dir) / step); }
  if (max < 1) return false;
  const loops = Math.max(1, Math.min(max, wantLoops || 2 + Math.floor(Math.random() * 4)));
  if (dir !== st.dir) { st.x += (v5A(g, st.dir) - v5A(g, dir)) * g.k; st.dir = dir; } // 기준점 고정한 채 반전
  Object.assign(v, { phase: 'in', clip, t0: Date.now(), loops, stop: false, wear: { ...data.pet.wear } });
  st.mode = 'walk'; v5Send();
  return true;
}
// 지금 걸음(주기)을 마치고 멈추기
function v5Stop() {
  const v = st.v;
  if (v.phase === 'in') v.stop = true;
  else if (v.phase === 'move') {
    const g = v5geom(), N = V5M.clips[v.clip].layers.base[g.tier].count;
    const done = Math.floor((Date.now() - v.t0) / 1000 * g.T.fps / N);
    v.loops = Math.min(v.loops, done + 1);
  }
}
function v5Cut() { const v = st.v; if (v.phase !== 'idle') { v.phase = 'idle'; v.wear = { ...data.pet.wear }; v5Send(); } }
// 감정 표현: 한 번 재생 후 idle 복귀. 겹치면 마지막 요청 하나만 보관. 걷는 중이면 이번 걸음 마치고 멈춘 뒤 재생
const V5_ACT = { dizzy: 'surprise', gift: 'joy', idea: 'curious', play: 'joy', proud: 'proud', question: 'curious', stroke: 'joy', wash: 'joy' };
const ITEM3D = (id) => S.V5_ITEMS.find((x) => x.id === id);
// 레전드리는 전용 동작이 manifest에 있어야 판매·착용 가능 (없으면 목록에서 빼고 기록)
function legendaryOk(it) { return !!it && (it.grade !== 'legendary' || (Array.isArray(it.motion) && it.motion.length > 0 && it.motion.every((c) => V5M.clips[c]))); }
for (const it of S.V5_ITEMS) if (!legendaryOk(it)) console.error(`[아이템 검사] 레전드리 "${it.name}"(${it.id})에 전용 동작이 없어 판매에서 제외합니다`);
const hasAstro = () => data.pet.wear && data.pet.wear.head === 'lily6/astro';
function v5Emote(id) {
  if (!isV5() || !V5M.clips[id]) return;
  const v = st.v;
  if (st.mode === 'sleep' || paused) return;
  if (id === 'encore') {
    if (!hasAstro()) return;
    if ((v.emo && v.emo.id === 'encore' && Date.now() < v.emoUntil) || v.pend === 'encore') return; // 이미 공연 중·예약됨
  } else if (v.pend === 'encore') return; // 예약된 공연을 다른 감정이 덮지 않음
  if (v.phase !== 'idle' || ['drag', 'fall', 'hop', 'eat'].includes(st.mode) || (v.emo && Date.now() < v.emoUntil)) { v.pend = id; v5Stop(); return; }
  const g = v5geom(), t0 = Date.now() + 120; // 시트 준비 여유
  v.emo = { id, t0 }; v.emoUntil = t0 + v5Dur(g, id) + 250; v.pend = null;
  v5Send();
}
function v5Loco(g, wa, floor) {
  const v = st.v, now = Date.now();
  st.y = floor;
  switch (v.phase) {
    case 'idle': {
      if (v.emo && now >= v.emoUntil) { v.emo = null; v5Send(); }
      if (v.emo && v.emo.id === 'encore' && !hasAstro()) { v.emo = null; v5Send(); } // 모자 벗으면 공연 중지
      if (JSON.stringify(v.wear) !== JSON.stringify(data.pet.wear)) { v.wear = { ...data.pet.wear }; v5Send(); } // 감정 표현 중에도 착용 바로 반영
      if (v.emo) return;
      if (v.pend) { const p = v.pend; v.pend = null; v5Emote(p); return; }
      if (focus.state === 'focus' || shouldSleep()) { pickNext(); return; }
      if (data.settings.followCursor) {
        const c = screen.getCursorScreenPoint(), d = c.x - v5AnchorX(g);
        const step = ((g.T.travelPerLoopByClip || {})[data.pet.wear.cart ? 'pull' : 'walk'] || 60) * g.k;
        if (Math.abs(d) > Math.max(60, step)) v5StartWalk(g, wa, Math.sign(d), Math.floor(Math.abs(d) / step));
        return;
      }
      if (--st.timer <= 0) pickNext();
      return;
    }
    case 'in':
      if (now >= v.t0 + v5Dur(g, v.clip === 'pull' ? 'grab' : 'turn')) {
        v.t0 += v5Dur(g, v.clip === 'pull' ? 'grab' : 'turn'); v.x0 = st.x;
        if (v.stop) { v.phase = 'out'; } else v.phase = 'move';
        v5Send();
      }
      return;
    case 'move': {
      const N = V5M.clips[v.clip].layers.base[g.tier].count, fps = g.T.fps;
      const travel = ((g.T.travelPerLoopByClip || {})[v.clip] || g.T.travelPerLoop) * g.k;
      const tick = Math.floor((now - v.t0) / 1000 * fps), total = v.loops * N;
      // 같은 시계로 위치 계산: (완료 주기 + i/N) × 주기 이동량 → 발이 미끄러지지 않음. 늦은 프레임은 건너뜀
      st.x = v.x0 + st.dir * (Math.min(tick, total) / N) * travel;
      if (tick >= total) { v.phase = 'out'; v.t0 += total / fps * 1000; v5Send(); }
      return;
    }
    case 'out':
      if (now >= v.t0 + v5Dur(g, v.clip === 'pull' ? 'grab' : 'turn')) {
        v.phase = 'idle'; st.mode = 'idle'; st.timer = 45 + Math.random() * 150; v.wear = { ...data.pet.wear }; v5Send();
      }
      return;
  }
}
function v5Pick() {
  const g = v5geom(), wa = screen.getDisplayNearestPoint({ x: Math.round(v5AnchorX(g)), y: Math.round(st.y + g.h - 10) }).workArea;
  st.mode = 'idle';
  if (!data.settings.walking) { st.timer = 90; return; }
  const r = Math.random(), hour = new Date().getHours();
  if (r < 0.58) { if (!v5StartWalk(g, wa)) st.timer = 60; return; }
  st.timer = 60 + Math.random() * 150;
  if (r > 0.9) { // 평소의 소소한 행동
    const p = data.pet;
    v5Emote(p.energy < 40 || hour >= 22 || hour < 6 ? 'sleepy' : p.fun > 70 && Math.random() < 0.5 ? 'joy' : 'curious');
  }
}

function createPet() {
  const { w, h } = petSize(), pos = data.settings.petPos;
  const disp = pos && screen.getAllDisplays().find((d) => pos.x >= d.workArea.x && pos.x < d.workArea.x + d.workArea.width);
  const wa = (disp || screen.getPrimaryDisplay()).workArea, ref = disp ? pos.x : wa.x + wa.width * 0.7;
  if (isV5()) { const g = v5geom(); st.x = Math.round(ref - g.left - v5A(g, st.dir) * g.k); st.y = Math.round(wa.y + wa.height - h + (g.T.size[1] - g.T.anchor[1]) * g.k); }
  else { st.x = Math.round(ref - w / 2); st.y = wa.y + wa.height - h; }
  pet = new BrowserWindow({
    width: w, height: h, x: st.x, y: st.y, transparent: true, frame: false, resizable: false, hasShadow: false,
    alwaysOnTop: true, skipTaskbar: true, backgroundColor: '#00000000', webPreferences: WEB,
  });
  pet.setAlwaysOnTop(true, 'screen-saver');
  pet.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  pet.setIgnoreMouseEvents(true, { forward: true });
  pet.loadFile('pet.html');
  pet.webContents.on('did-finish-load', () => { st.sent = ''; }); // 창이 다시 그려지면 상태 다시 보냄
  pet.on('closed', () => { pet = null; });
}
function openPanel(tab = 'today') {
  if (panel) { if (panel.isMinimized()) panel.restore(); panel.show(); panel.focus(); panel.webContents.send('panel:tab', tab); return; }
  panel = new BrowserWindow({
    width: 1200, height: 800, minWidth: 980, minHeight: 640, title: 'Pixel Pet Scheduler', icon: APP_ICON,
    autoHideMenuBar: true, backgroundColor: nativeTheme.shouldUseDarkColors ? '#0f1115' : '#f5f6f8', webPreferences: WEB,
  });
  panel.loadFile('panel.html', { query: { tab } });
  panel.on('closed', () => { panel = null; });
}
// =============== 바탕화면 위젯 ===============
const WIDGET_SIZE = { calendar: { width: 420, height: 470 }, daily: { width: 340, height: 560 } };
function widgetCfg(kind) { return data.settings.widgets[kind]; }
function openWidget(kind) {
  if (widgetWins[kind]) return;
  const c = widgetCfg(kind), wa = screen.getPrimaryDisplay().workArea, sz = WIDGET_SIZE[kind];
  const b = c.bounds || { width: sz.width, height: sz.height, x: wa.x + wa.width - sz.width - 24 - (kind === 'calendar' ? sz.width + 16 : 0), y: wa.y + 24 };
  const w = new BrowserWindow({
    ...b, minWidth: 260, minHeight: 300, frame: false, resizable: true, skipTaskbar: true, minimizable: false, maximizable: false, fullscreenable: false,
    alwaysOnTop: !!c.onTop, backgroundColor: nativeTheme.shouldUseDarkColors ? '#171a20' : '#ffffff', title: kind === 'calendar' ? '달력 위젯' : '데일리 위젯', webPreferences: WEB,
  });
  w.setOpacity(c.opacity || 1);
  w.loadFile('widget.html', { query: { kind } });
  let t = null;
  const saveBounds = () => { clearTimeout(t); t = setTimeout(() => { if (!w.isDestroyed()) { widgetCfg(kind).bounds = w.getBounds(); saveData(); } }, 400); };
  w.on('moved', saveBounds); w.on('resized', saveBounds);
  w.webContents.once('did-finish-load', () => applyWidget(kind));
  w.on('closed', () => { delete widgetWins[kind]; });
  widgetWins[kind] = w;
}
function applyWidget(kind) {
  const w = widgetWins[kind], c = widgetCfg(kind); if (!w) return;
  w.setAlwaysOnTop(!!c.onTop, 'floating'); w.setOpacity(c.opacity || 1);
  w.setIgnoreMouseEvents(!!c.locked, { forward: true });
  w.webContents.send('widget:cfg', { kind, cfg: c });
}
function toggleWidget(kind, force) {
  const on = force != null ? force : !widgetWins[kind];
  widgetCfg(kind).on = on; saveData();
  if (on) openWidget(kind); else if (widgetWins[kind]) widgetWins[kind].close();
  setTimeout(() => { broadcast('widgets:changed', widgetState()); refreshTray(); }, 60);
  return widgetState();
}
const widgetState = () => ({ calendar: !!widgetWins.calendar || widgetCfg('calendar').on, daily: !!widgetWins.daily || widgetCfg('daily').on });

// =============== 구글 캘린더 (읽기 전용, 비공개 iCal 주소) ===============
let gSyncing = false;
async function syncGoogle() {
  const g = data.settings.gcal; if (!g || !g.urls || !g.urls.length) { if (data.gEvents.length) { data.gEvents = []; saveData(); broadcast('data:gevents', []); } return { ok: true, count: 0 }; }
  if (gSyncing) return g.status; gSyncing = true;
  const all = [], errors = [];
  for (const [i, u] of g.urls.entries()) {
    const url = String(u.url || '').trim().replace(/^webcal:\/\//i, 'https://');
    try {
      const r = await net.fetch(url, { headers: { Accept: 'text/calendar' } });
      if (!r.ok) throw new Error(r.status === 404 ? '주소를 찾을 수 없어요 (404)' : `응답 오류 ${r.status}`);
      const text = await r.text();
      if (!/BEGIN:VCALENDAR/.test(text)) throw new Error('iCal 형식이 아니에요');
      all.push(...GCAL.parseICS(text, { category: u.category || g.category || 'work', tag: 'g' + i }));
    } catch (e) { errors.push(`${u.name || '캘린더 ' + (i + 1)}: ${e.message || e}`); }
  }
  gSyncing = false;
  for (const e of all) if (data.gDone[e.id] === 'r') e.doneDates = [e.date];
  if (!errors.length || all.length) { data.gEvents = all; broadcast('data:gevents', all); }
  g.status = { at: Date.now(), ok: !errors.length, count: all.length, error: errors.join('\n') };
  saveData(); broadcast('data:settings', data.settings);
  return g.status;
}

// =============== 바탕화면 바로가기 (Windows) ===============
// 포터블 exe는 임시 폴더에서 실행되므로 원래 exe 경로(PORTABLE_EXECUTABLE_FILE)를 가리켜야 함
const exePath = () => process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
const shortcutPath = () => path.join(app.getPath('desktop'), 'Pixel Pet Scheduler.lnk');
function writeShortcut(mode) {
  if (process.platform !== 'win32' || !app.isPackaged) return false;
  try {
    const target = exePath();
    return shell.writeShortcutLink(shortcutPath(), mode, { target, cwd: path.dirname(target), icon: target, iconIndex: 0, description: '벌꿀오소리 릴리 일정 관리' });
  } catch { return false; }
}
function syncShortcut() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  const s = data.settings;
  if (!s.shortcutDone) { // 처음 실행: 한 번 만들어 줌 (지운 뒤에는 다시 만들지 않음)
    if (writeShortcut('create') || fs.existsSync(shortcutPath())) { s.shortcutDone = true; saveData(); }
    return;
  }
  // exe를 옮겼으면 이미 있는 바로가기의 대상만 새 위치로 고침
  try { if (fs.existsSync(shortcutPath()) && shell.readShortcutLink(shortcutPath()).target !== exePath()) writeShortcut('replace'); } catch {}
}
function makeShortcut() {
  const ok = writeShortcut(fs.existsSync(shortcutPath()) ? 'replace' : 'create');
  if (ok) { data.settings.shortcutDone = true; saveData(); }
  say(ok ? '바탕화면에 바로가기를 만들었어! 🖥️' : '바로가기를 못 만들었어… 😢', 3500);
  return ok;
}

// =============== 한 번 클릭 → 할 일 팝업 ===============
let quickWin = null, quickHidAt = 0;
const QW = 320, QH = 500;
function placeQuick() {
  const pb = pet.getBounds(), { cssH } = petSize(), g = isV5() ? v5geom() : null;
  const wa = screen.getDisplayNearestPoint({ x: pb.x + pb.width / 2, y: pb.y + pb.height }).workArea;
  const cx = g ? pb.x + g.left + v5A(g, st.dir) * g.k : pb.x + pb.width / 2, headY = g ? pb.y + pb.height - (g.T.size[1] - 18) * g.k : pb.y + pb.height - cssH * 0.86;
  let x = Math.round(cx - QW / 2), y = Math.round(headY - QH + 4);
  x = Math.min(Math.max(x, wa.x + 4), wa.x + wa.width - QW - 4);
  y = Math.max(y, wa.y + 4);
  const tail = Math.min(Math.max(Math.round(cx - x), 28), QW - 28);
  return { x, y, tail };
}
function toggleQuick() {
  if (!pet) return;
  if (quickWin && quickWin.isVisible()) { quickWin.hide(); return; }
  if (Date.now() - quickHidAt < 350) return; // 캐릭터를 눌러 닫힌 직후 다시 열리지 않게
  if (!quickWin) {
    quickWin = new BrowserWindow({ width: QW, height: QH, show: false, frame: false, transparent: true, resizable: false, hasShadow: false,
      skipTaskbar: true, alwaysOnTop: true, minimizable: false, maximizable: false, fullscreenable: false, title: '오늘 할 일', webPreferences: WEB });
    quickWin.setAlwaysOnTop(true, 'pop-up-menu');
    quickWin.loadFile('quick.html');
    quickWin.on('blur', () => { if (quickWin && quickWin.isVisible()) { quickWin.hide(); quickHidAt = Date.now(); } });
    quickWin.on('closed', () => { quickWin = null; });
  }
  const { x, y, tail } = placeQuick();
  quickWin.setBounds({ x: ri(x), y: ri(y), width: QW, height: QH });
  const show = () => { quickWin.webContents.send('quick:show', { tail }); quickWin.show(); quickWin.focus(); };
  if (quickWin.webContents.isLoading()) quickWin.webContents.once('did-finish-load', show); else show();
}
const hideQuick = () => { if (quickWin && quickWin.isVisible()) quickWin.hide(); };

// =============== 바탕화면 미니게임 ===============
function openGame() {
  if (gameWin) { gameWin.focus(); return; }
  const wa = screen.getPrimaryDisplay().workArea;
  gameWin = new BrowserWindow({ x: wa.x, y: wa.y, width: wa.width, height: wa.height, frame: false, transparent: true, resizable: false, hasShadow: false,
    alwaysOnTop: true, skipTaskbar: true, backgroundColor: '#00000000', webPreferences: WEB });
  gameWin.setAlwaysOnTop(true, 'screen-saver');
  gameWin.loadFile('game.html');
  if (pet) pet.hide();
  gameWin.on('closed', () => { gameWin = null; if (pet) pet.show(); say('재밌었다! 또 하자 🎮', 3000); });
}

function resizePet() {
  if (!pet) return;
  if (isV5()) {
    const b = pet.getBounds(), g = v5geom(), keep = st.lastAx != null ? st.lastAx : b.x + b.width / 2;
    st.x = keep - g.left - v5A(g, st.dir) * g.k; v5Cut();
    const wa = screen.getDisplayNearestPoint({ x: Math.round(keep), y: Math.round(b.y + b.height - 10) }).workArea;
    st.y = Math.round(wa.y + wa.height - g.h + (g.T.size[1] - g.T.anchor[1]) * g.k);
    pet.setBounds({ x: ri(st.x), y: ri(st.y), width: g.w, height: g.h }); v5Send(); return;
  }
  const { w, h } = petSize();
  const wa = screen.getDisplayNearestPoint({ x: Math.round(st.x), y: Math.round(st.y) }).workArea;
  st.y = wa.y + wa.height - h;
  pet.setBounds({ x: ri(st.x), y: ri(st.y), width: w, height: h });
}
function broadcast(ch, payload) {
  for (const win of [pet, panel, alarmWin, gameWin, quickWin, ...Object.values(widgetWins)]) if (win && !win.isDestroyed()) win.webContents.send(ch, payload);
}
const toPet = (ch, p) => { if (pet && !pet.isDestroyed()) pet.webContents.send(ch, p); };
const say = (text, ms = 5000) => toPet('pet:bubble', { text, ms });
const emote = (emoji, count = 3) => toPet('pet:emote', { emoji, count });
const act = (anim, ms = 2000) => { if (isV5()) return V5_ACT[anim] && v5Emote(V5_ACT[anim]); toPet('pet:act', { anim, ms }); }; // 캐릭터별 전용 모션
const playSound = (type) => toPet('pet:sound', { type: type || data.settings.sound, volume: data.settings.volume });
function notify(title, body) { try { if (Notification.isSupported()) new Notification({ title, body, silent: true }).show(); } catch {} }
const busy = () => ['drag', 'fall', 'goto', 'alert'].includes(st.mode);

// =============== 움직임 ===============
function isNight() {
  if (!data.settings.sleepEnabled) return false;
  const t = S.hm(new Date()), a = data.settings.sleepStart, b = data.settings.sleepEnd;
  return a > b ? (t >= a || t < b) : (t >= a && t < b);
}
// ---- 낮잠: 기운이 빨리 차요 (분당 +4). 기운이 다 차거나 정한 시간이 지나면 저절로 깸 ----
const NAP_RATE = 4;
const napping = () => !!(data.pet.nap && Date.now() < data.pet.nap.until);
function startNap(auto = false, minutes) {
  const p = data.pet;
  if (focus.state === 'focus') return { ok: false, msg: '집중하는 중이라 지금은 못 자요' };
  if (st.alarmActive) return { ok: false, msg: '알람이 울리는 중이에요' };
  if (p.energy >= 98 && !minutes) return { ok: false, msg: '기운이 넘쳐서 잠이 안 와! 💪' };
  const need = Math.ceil((100 - p.energy) / NAP_RATE);
  const min = Math.max(5, Math.min(40, minutes || need));
  p.nap = { start: Date.now(), until: Date.now() + min * 60000, from: p.energy, auto };
  st.wokeUntil = 0;
  if (!busy()) st.mode = 'sleep';
  say(auto ? `기운이 없어서… 잠깐 낮잠 잘게 💤\n(${min}분 뒤 일어날게)` : `낮잠 잘게~ ${min}분 뒤 깨워줄게 💤`, 4000);
  pushPet(); refreshTray(); return { ok: true, minutes: min };
}
function endNap(silent) {
  const p = data.pet; if (!p.nap) return;
  const gained = Math.max(0, Math.round(p.energy - (p.nap.from || 0)));
  p.nap = null;
  if (!silent) { say(`낮잠 잘 잤다! 기운 +${gained} 🌞`, 3500); emote('✨', 3); act('proud', 2000); }
  pushPet(); refreshTray();
}
const shouldSleep = () => focus.state !== 'focus' && (napping() || (Date.now() > st.wokeUntil && (isNight() || data.pet.energy < 12)));
// 감정: 기한 지난 할 일 → 슬픔 / 오래 입력이 없으면 → 졸림
const mood = { overdue: -1, sleepyAt: 0 };
function moodCheck() {
  if (!isV5()) return;
  const today = S.ymd(new Date());
  const over = data.todos.filter((t) => !t.done && t.due && t.due < today);
  if (mood.overdue >= 0 && over.length > mood.overdue) { v5Emote('sad'); say(`"${over[0].text}" 기한이 지났어… 🥲`, 5000); }
  mood.overdue = over.length;
  let idle = 0; try { idle = powerMonitor.getSystemIdleTime(); } catch {}
  if (idle >= 15 * 60 && Date.now() - mood.sleepyAt > 20 * 60000 && st.mode !== 'sleep') { mood.sleepyAt = Date.now(); v5Emote('sleepy'); }
}
// 기운이 낮으면 알아서 낮잠 (설정에서 끌 수 있음)
function maybeAutoNap() {
  const s = data.settings, p = data.pet;
  if (p.nap && !napping()) { st.mode = 'idle'; st.timer = 60; endNap(); return; }
  if (!s.autoNap || napping() || st.mode === 'sleep' || busy() || st.alarmActive || focus.state === 'focus' || gameWin) return;
  if (Date.now() < st.wokeUntil) return;
  if (p.energy < (s.napLow || 30)) startNap(true);
}

function pickNext() {
  if (focus.state === 'focus') { st.mode = 'focus'; return; }
  if (shouldSleep()) { st.mode = 'sleep'; say('졸려… 잘 자 💤', 2500); return; }
  if (isV5()) return v5Pick();
  const r = Math.random();
  if (!data.settings.walking) { st.mode = 'idle'; st.timer = 90; return; }
  if (r < 0.55) { st.mode = 'walk'; st.timer = 60 + Math.random() * 200; if (Math.random() < 0.4) st.dir *= -1; }
  else if (r < 0.92) { st.mode = 'idle'; st.timer = 60 + Math.random() * 150; }
  else { st.mode = 'hop'; st.jumpT = 0; }
}
function jump(mode = 'hop') {
  if (isV5()) {
    if (mode === 'happy') return v5Emote('joy');
    if (mode === 'alert') { v5Cut(); v5Emote('surprise'); } else if (st.v.phase !== 'idle') return;
  }
  if (!busy() || mode === 'alert') { st.mode = mode; st.jumpT = 0; }
}

function tick() {
  if (!pet || pet.isDestroyed() || paused) return;
  const V = isV5(), g = V ? v5geom() : null;
  const { w, h } = petSize();
  const wa = screen.getDisplayNearestPoint({ x: Math.round(V ? v5AnchorX(g) : st.x + w / 2), y: Math.round(st.y + h / 2) }).workArea;
  // V5: 발밑 기준점이 작업 표시줄 바로 위에 오도록
  const floor = V ? Math.round(wa.y + wa.height - h + (g.T.size[1] - g.T.anchor[1]) * g.k) : wa.y + wa.height - h;
  if (V && st.v.phase !== 'idle' && st.mode !== 'walk' && st.mode !== 'idle') v5Cut(); // 끌려가거나 먹는 등 다른 상태가 되면 걷기 중단
  if (V && st.v.phase === 'idle' && st.mode !== 'idle' && JSON.stringify(st.v.wear) !== JSON.stringify(data.pet.wear)) st.v.wear = { ...data.pet.wear }; // 자는 중 등에도 착용 반영
  const minX = wa.x - w * 0.2, maxX = wa.x + wa.width - w * 0.8;
  const speed = data.settings.speed;

  switch (st.mode) {
    case 'drag': break;
    case 'fall':
      st.vy += 1.4; st.y += st.vy;
      if (st.y >= floor) { st.y = floor; st.vy = 0; st.mode = 'idle'; st.timer = 45; say('으앗! 착지!', 1500); act('dizzy', 1400); }
      break;
    case 'hop': case 'alert': case 'happy': {
      st.jumpT++;
      const period = st.mode === 'alert' ? 16 : 20, height = st.mode === 'alert' ? 34 : st.mode === 'happy' ? 14 : 22;
      st.y = floor - Math.abs(Math.sin((st.jumpT / period) * Math.PI)) * height;
      const limit = st.mode === 'alert' ? (st.alarmActive ? Infinity : period * 8) : st.mode === 'happy' ? period * 3 : period;
      if (st.jumpT >= limit) { st.y = floor; pickNext(); }
      break;
    }
    case 'goto': {
      st.y = floor; const d = st.targetX - st.x;
      if (Math.abs(d) < 6) { jump('alert'); break; }
      st.dir = Math.sign(d); st.x += st.dir * Math.max(4, speed * 3);
      break;
    }
    case 'eat':
      st.y = floor; if (--st.timer <= 0) jump('happy');
      break;
    case 'sleep':
      st.y = floor;
      if (data.pet.nap && (!napping() || data.pet.energy >= 100)) { st.mode = 'idle'; st.timer = 60; endNap(); break; }
      if (!shouldSleep()) { st.mode = 'idle'; st.timer = 60; say('잘 잤다~ 🌞', 3000); }
      break;
    case 'focus':
      st.y = floor; if (focus.state !== 'focus') pickNext();
      break;
    default: {
      if (V) { v5Loco(g, wa, floor); break; }
      st.y = floor;
      if (focus.state === 'focus' || shouldSleep()) { pickNext(); break; }
      if (data.settings.followCursor) {
        const c = screen.getCursorScreenPoint(), tx = Math.max(minX, Math.min(maxX, c.x - w / 2)), d = tx - st.x;
        if (Math.abs(d) > 40) { st.mode = 'walk'; st.dir = Math.sign(d); st.x += st.dir * Math.max(2, speed * 1.8); }
        else if (st.mode === 'walk') { st.mode = 'idle'; }
        break;
      }
      if (st.mode === 'walk') {
        st.x += st.dir * speed;
        if (st.x < minX) { st.x = minX; st.dir = 1; }
        if (st.x > maxX) { st.x = maxX; st.dir = -1; }
      }
      if (--st.timer <= 0) pickNext();
    }
  }
  if (st.mode !== 'drag') pet.setPosition(ri(st.x), ri(st.y));
  st.lastAx = V ? v5AnchorX(g) : st.x + w / 2;
  const sig = st.mode + st.dir;
  const vv = V ? st.v : null;
  const vsig = V ? `${vv.phase}${vv.clip}${vv.t0}${vv.emo ? vv.emo.id + vv.emo.t0 : ''}${JSON.stringify(vv.wear)}${g.tier}${g.k}${g.left}` : '';
  if (sig + vsig !== st.sent) {
    st.sent = sig + vsig;
    toPet('pet:state', { mode: st.mode, dir: st.dir, v5: V ? { phase: vv.phase, clip: vv.clip, t0: vv.t0, emo: vv.emo, emoUntil: vv.emoUntil, wear: vv.wear, tier: g.tier, k: g.k, sp: g.sp, left: g.left } : null });
    const asleep = st.mode === 'sleep';
    if (asleep !== !!data.pet.asleep) { data.pet.asleep = asleep; broadcast('pet:data', data.pet); refreshTray(); }
  }
}

// =============== 펫 상태 / 보상 ===============
function decay(minutes, rate = 1) {
  const p = data.pet, sleeping = st.mode === 'sleep';
  p.hunger = S.clamp(p.hunger - 0.3 * minutes * rate);
  p.fun = S.clamp(p.fun - (sleeping ? 0.08 : 0.35) * minutes * rate);
  p.clean = S.clamp(p.clean - 0.12 * minutes * rate);
  p.energy = S.clamp(p.energy + (sleeping ? (p.nap ? NAP_RATE : 1.2) : -0.2) * minutes * rate);
}
function pushPet() { saveData(); broadcast('pet:data', data.pet); }
function grant(xp, coins) {
  const before = S.levelInfo(data.pet.xp).level;
  data.pet.xp += xp; data.pet.coins += coins;
  const after = S.levelInfo(data.pet.xp).level;
  if (after > before) {
    const bonus = after * 10; data.pet.coins += bonus;
    setTimeout(() => { say(`🎉 레벨 업! Lv.${after}\n보너스 꿀 ${bonus}개! 🍯`, 6000); emote('🎉', 6); jump('hop'); act('proud', 3500); playSound('melody'); }, 1500);
  }
  pushPet();
}
const COOLDOWN = { free: 60, wash: 20, play: 5 }; // 분
function cooldownLeft(key, last) { return Math.max(0, last + COOLDOWN[key] * 60000 - Date.now()); }

function petAction(type, arg) {
  const p = data.pet, now = Date.now();
  const fail = (msg) => { say(msg, 2500); return { ok: false, msg }; };
  if (st.mode === 'sleep' && !['wake', 'nap', 'buy', 'equip', 'wear', 'unwearAll', 'outfit', 'preset', 'gameReward'].includes(type)) { st.wokeUntil = now + 10 * 60000; st.mode = 'idle'; st.timer = 60; endNap(true); }
  switch (type) {
    case 'feed': {
      let food;
      if (arg === 'free') {
        const left = cooldownLeft('free', p.lastFreeMeal);
        if (left) return fail(`기본 밥은 ${Math.ceil(left / 60000)}분 뒤에 또 먹을 수 있어`);
        if (p.hunger >= 95) return fail('배불러~ 이따 먹을래');
        p.lastFreeMeal = now; food = { icon: '🥣', hunger: 25, fun: 0, energy: 0 };
      } else {
        food = S.FOODS.find((f) => f.id === arg);
        if (!food || !(p.food[arg] > 0)) return fail('그 음식은 없어…');
        if (p.hunger >= 95) return fail('배불러~ 이따 먹을래');
        p.food[arg]--;
      }
      p.hunger = S.clamp(p.hunger + food.hunger); p.fun = S.clamp(p.fun + food.fun); p.energy = S.clamp(p.energy + food.energy);
      st.mode = 'eat'; st.timer = 70; emote(food.icon, 1); setTimeout(() => emote('💕', 3), 2300);
      say(['냠냠! 맛있다 😋', '와 최고야!', '얌얌… 행복해'][Math.floor(Math.random() * 3)], 3000);
      grant(2, 0); return { ok: true };
    }
    case 'wash': {
      const left = cooldownLeft('wash', p.lastWash);
      if (left) return fail(`방금 씻었어! ${Math.ceil(left / 60000)}분 뒤에~`);
      p.lastWash = now; p.clean = 100; p.fun = S.clamp(p.fun + 5);
      emote('🫧', 8); act('wash', 2400); say('뽀득뽀득 개운해! ✨', 3000); grant(2, 0); return { ok: true };
    }
    case 'play': {
      const left = cooldownLeft('play', p.lastPlay);
      if (left) return fail('조금만 쉬었다 놀자! 헥헥');
      if (p.energy < 15) return fail('너무 졸려서 못 놀겠어… 💤');
      p.lastPlay = now; p.fun = S.clamp(p.fun + 20); p.energy = S.clamp(p.energy - 8); p.hunger = S.clamp(p.hunger - 5);
      emote('🎵', 4); act('play', 3200);
      say('신난다~! 🎾', 3000); grant(3, 1); return { ok: true };
    }
    case 'stroke': {
      p.strokes = (p.strokes || []).filter((t) => now - t < 60000);
      emote('❤️', 3); act('stroke', 2400);
      if (p.strokes.length < 4) { p.strokes.push(now); p.fun = S.clamp(p.fun + 4); }
      say(['헤헤 간지러워~', '기분 좋아 ❤️', '더 쓰다듬어줘!', '골골골…'][Math.floor(Math.random() * 4)], 2000);
      pushPet(); return { ok: true };
    }
    case 'wake': {
      const wasNap = !!p.nap;
      st.wokeUntil = now + 20 * 60000; st.mode = 'idle'; st.timer = 60; endNap(true);
      say(wasNap ? `으음… 깼어 🥱 기운 ${Math.round(p.energy)}` : '으음… 깼어 🥱', 2500); act('dizzy', 1500); pushPet(); refreshTray(); return { ok: true };
    }
    case 'nap':
      return startNap(false, Number(arg) || 0);
    case 'gift': {
      if (!gift) return { ok: false };
      gift = null; toPet('pet:gift', false);
      const c = 5 + Math.floor(Math.random() * 16);
      emote('🍯', 4); playSound('coin'); say(`선물 상자에서 꿀 ${c}개 발견! 개꿀 🍯`, 3500); act('gift', 2600);
      grant(3, c); return { ok: true, coins: c };
    }
    case 'wear': { // 3D 옷장: 부위마다 하나. 같은 부위 다른 아이템은 바꿔 입고, 같은 아이템은 벗기
      const it = ITEM3D(arg);
      if (!it || !p.owned.includes(it.id)) return { ok: false, msg: '아직 없는 아이템이에요' };
      if (!legendaryOk(it)) return { ok: false, msg: '전용 동작이 없어 쓸 수 없는 아이템이에요' };
      const on = p.wear[it.slot] !== it.id;
      p.wear = { ...p.wear, [it.slot]: on ? it.id : null };
      pushPet();
      if (on) wearReact(it); else if (it.id === 'lily6/astro') stopEncore();
      return { ok: true, on };
    }
    case 'unwearAll': {
      const hadAstro = hasAstro();
      p.wear = S.normWear({}); pushPet(); if (hadAstro) stopEncore();
      say('전부 벗었어! 가벼워 🍃', 2500); return { ok: true };
    }
    case 'outfit': { // 코디 한 번에 적용 (랜덤·프리셋). 가진 것만, 구루마는 그대로 둠
      const want = S.normWear(arg || {}), hadAstro = hasAstro();
      const next = { ...p.wear };
      for (const s of S.SLOTS3D) if (s.id !== 'cart') { const id = want[s.id], it = ITEM3D(id); next[s.id] = it && p.owned.includes(id) && legendaryOk(it) ? id : null; }
      p.wear = next; pushPet();
      if (hasAstro() && !hadAstro) v5Emote('encore'); else if (!hasAstro() && hadAstro) stopEncore(); else v5Emote('joy');
      return { ok: true, wear: p.wear };
    }
    case 'preset': { // {op:'save', name} | {op:'del', i}
      const a = arg || {};
      if (a.op === 'save') {
        if (p.presets.length >= 6) return { ok: false, msg: '프리셋은 6개까지예요' };
        p.presets.push({ name: String(a.name || `코디 ${p.presets.length + 1}`).slice(0, 20), wear: { ...p.wear, cart: null } });
      } else if (a.op === 'del') p.presets.splice(Number(a.i), 1);
      pushPet(); return { ok: true };
    }
    case 'encore': {
      if (!hasAstro()) return { ok: false, msg: '별밤 마술사 실크해트를 쓰면 공연할 수 있어요' };
      v5Emote('encore'); return { ok: true };
    }
    case 'buy': {
      const v = ITEM3D(arg);
      if (v) {
        if (p.owned.includes(v.id)) return { ok: false, msg: '이미 가지고 있어요' }; // 중복 구매·차감 방지
        if (!legendaryOk(v)) return { ok: false, msg: '아직 판매하지 않는 아이템이에요' };
        if (p.coins < v.price) return { ok: false, msg: `꿀이 ${v.price - p.coins}개 부족해요` };
        p.coins -= v.price; p.owned.push(v.id); p.wear = { ...p.wear, [v.slot]: v.id };
        pushPet(); playSound('melody');
        if (v.grade === 'legendary') { say(`✨ 레전드리 ${v.name} 획득! ✨`, 5000); emote('🌟', 8); } else { say(`${v.name} 샀다! 바로 입어볼게 ✨`, 4000); emote('✨', 4); }
        wearReact(v, true);
        return { ok: true };
      }
      const f = S.FOODS.find((x) => x.id === arg), a = S.ACCESSORIES.find((x) => x.id === arg), item = f || a;
      if (!item) return { ok: false, msg: '없는 상품' };
      if (a && p.owned.includes(a.id)) return { ok: false, msg: '이미 가지고 있어요' };
      if (p.coins < item.price) return { ok: false, msg: '꿀이 부족해요' };
      p.coins -= item.price;
      if (f) p.food[f.id] = (p.food[f.id] || 0) + 1; else { p.owned.push(a.id); p.equipped = a.id; say(`${a.name} 어때? 잘 어울려? ✨`, 3500); jump('happy'); }
      pushPet(); return { ok: true };
    }
    case 'equip':
      p.equipped = arg && p.owned.includes(arg) ? arg : null; pushPet();
      if (arg) { say('새 아이템 장착! 😎', 2500); act('proud', 2500); }
      return { ok: true };
    case 'gameReward': {
      const score = Math.max(0, Number(arg) || 0), coins = Math.min(40, Math.floor(score / 3)), xp = Math.min(30, score);
      p.fun = S.clamp(p.fun + 15); p.energy = S.clamp(p.energy - 6);
      say(`게임 재밌었다! 꿀 +${coins} 🍯`, 3500); jump('hop'); grant(xp, coins);
      return { ok: true, coins, xp };
    }
  }
  return { ok: false };
}

// 선물 이벤트
// 입었을 때 반응: 실크해트는 바로 공연, 구루마는 뿌듯, 나머지는 기쁨
function wearReact(it, bought) {
  if (it.id === 'lily6/astro') { if (!bought) say('별밤의 마술사 등장! 🎩✨', 3000); v5Emote('encore'); return; }
  if (!bought) say(it.slot === 'cart' ? '구루마 준비 완료! 어디든 끌고 갈게 🛒' : `${it.name} 어때? 잘 어울려? ✨`, 3000);
  v5Emote(it.slot === 'cart' ? 'proud' : 'joy');
}
function stopEncore() {
  const v = st.v; if (v.pend === 'encore') v.pend = null;
  if (v.emo && v.emo.id === 'encore') { v.emo = null; v5Send(); }
}
let gift = null;
function maybeGift() {
  if (gift && Date.now() > gift.until) { gift = null; toPet('pet:gift', false); }
  if (gift || st.mode === 'sleep' || focus.state === 'focus' || Math.random() > 1 / 35) return;
  gift = { until: Date.now() + 3 * 60000 };
  toPet('pet:gift', true); say('어? 뭔가 찾았어! 나 눌러봐 🎁', 6000); act('question', 2500);
}

// =============== 할 일 ===============
// v4.3: 문장으로 넣은 마감 할 일이 '오늘'에 쌓이던 것 → 마감일 칸으로 한 번만 옮김
function migrateDue(todos, settings) {
  if (settings.dueMoved) return todos;
  const today = S.ymd(new Date());
  for (const t of todos) if (!t.done && t.due && t.due > today && t.date < t.due) { t.date = t.due; t.carried = false; }
  settings.dueMoved = true;
  return todos;
}
function carryOverTodos() {
  if (!data.settings.carryOver) return 0;
  const today = S.ymd(new Date()); let n = 0;
  for (const t of data.todos) if (!t.done && S.todoLastDay(t) < today) { t.date = today; t.carried = true; n++; }
  if (n) { saveData(); broadcast('data:todos', data.todos); }
  return n;
}
let lastDay = null;
function dayCheck() {
  const today = S.ymd(new Date());
  if (today === lastDay) return; lastDay = today;
  const n = carryOverTodos();
  const cnt = data.todos.filter((t) => S.todoOn(t, today) && !t.done).length;
  setTimeout(() => say(n ? `어제 못 한 일 ${n}개를 오늘로 옮겨놨어!\n오늘 할 일은 ${cnt}개야 💪` : cnt ? `오늘 할 일 ${cnt}개! 같이 해보자 💪` : '좋은 하루! 클릭하면 일정을 알려줄게', 6000), 2500);
}

// =============== 알람 ===============
const alarmQueue = [];
function strongAlarm(a) {
  alarmQueue.push(a);
  notify(`⏰ ${a.title}`, a.time ? `${a.time} 일정이에요` : '알람');
  if (alarmWin) { alarmWin.webContents.send('alarm:update', alarmPayload()); return; }
  const wa = screen.getPrimaryDisplay().workArea, W = 380, H = 400;
  alarmWin = new BrowserWindow({
    width: W, height: H, x: Math.round(wa.x + (wa.width - W) / 2), y: Math.round(wa.y + (wa.height - H) / 2 - 60),
    frame: false, resizable: false, alwaysOnTop: true, transparent: true, backgroundColor: '#00000000', hasShadow: false, webPreferences: WEB,
  });
  alarmWin.setAlwaysOnTop(true, 'screen-saver');
  alarmWin.loadFile('alarm.html');
  alarmWin.on('closed', () => { alarmWin = null; });
  // 캐릭터가 화면 가운데로 달려와서 방방 뛴다
  st.alarmActive = true;
  if (isV5()) jump('alert');
  else if (st.mode !== 'drag') { const { w } = petSize(); st.targetX = wa.x + (wa.width - w) / 2; st.mode = 'goto'; }
  say(`⏰ ${a.title}!!`, 15000);
}
function alarmPayload() { return { alarm: alarmQueue[0], more: alarmQueue.length - 1 }; }
function nextAlarm() {
  if (alarmQueue.length && alarmWin) { alarmWin.webContents.send('alarm:update', alarmPayload()); return; }
  if (alarmWin) alarmWin.close();
  st.alarmActive = false; if (st.mode === 'alert' || st.mode === 'goto') { st.mode = 'idle'; st.timer = 60; }
}
function lightAlarm(title, body) { notify(title, body); say(`🔔 ${title}`, 10000); playSound(); jump('alert'); }

function checkReminders() {
  const now = new Date(), today = S.ymd(now);
  let changed = false;
  for (const e of S.eventsOn(data.events, today)) {
    if (!e.time || e.isDone) continue;
    const [hh, mm] = e.time.split(':').map(Number);
    const due = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm).getTime();
    const key = `${today} ${e.time}`, ev = data.events.find((x) => x.id === e.id), remind = Number(e.remind || 0) * 60000;
    if (remind > 0 && now >= due - remind && now < due && ev.lastReminded !== key) {
      ev.lastReminded = key; changed = true;
      lightAlarm(`${e.remind >= 60 ? e.remind / 60 + '시간' : e.remind + '분'} 뒤: ${e.title}`, `${e.time} 일정이 곧 시작돼요`);
    }
    if (now >= due && now - due < 10 * 60000 && ev.lastNotified !== key) {
      ev.lastNotified = key; changed = true;
      if ((e.alarm || data.settings.defaultAlarm) === 'strong') strongAlarm({ title: e.title, time: e.time, category: e.category });
      else lightAlarm(`지금: ${e.title}`, `${e.time} 일정 시간이에요!`);
    }
  }
  let tdChanged = false;
  for (const t of data.todos) {
    if (!t.time || t.done || !S.todoOn(t, today)) continue;
    const [hh, mm] = t.time.split(':').map(Number), at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm).getTime(), key = `${today} ${t.time}`;
    if (now >= at && now - at < 10 * 60000 && t.lastNotified !== key) {
      t.lastNotified = key; tdChanged = true;
      if (st.mode === 'sleep') { st.wokeUntil = Date.now() + 10 * 60000; endNap(true); st.mode = 'idle'; st.timer = 60; }
      if (data.settings.defaultAlarm === 'strong') strongAlarm({ title: t.text, time: t.time, category: t.category });
      else lightAlarm(`지금 할 시간: ${t.text}`, `${t.time}에 하기로 한 할 일이에요`);
    }
  }
  if (tdChanged) { saveData(); broadcast('data:todos', data.todos); }
  const due = data.snoozes.filter((s) => Date.now() >= s.at);
  if (due.length) { data.snoozes = data.snoozes.filter((s) => Date.now() < s.at); changed = true; due.forEach((s) => strongAlarm({ title: s.title, time: s.time, category: s.category, snoozed: true })); }
  if (changed) { saveData(); broadcast('data:events', data.events); }
}

// =============== 뽀모도로 ===============
const focus = { state: 'idle', endsAt: 0, total: 0, paused: false, left: 0 };
function focusPublic() {
  return { ...focus, now: Date.now(), todayCount: data.focusLog[S.ymd(new Date())] || 0, focusMin: data.settings.focusMin, breakMin: data.settings.breakMin };
}
function focusCmd(cmd) {
  const now = Date.now();
  if (cmd === 'focus' || cmd === 'break') {
    const min = cmd === 'break' ? data.settings.breakMin : data.settings.focusMin;
    Object.assign(focus, { state: cmd, endsAt: now + min * 60000, total: min * 60000, paused: false, left: 0 });
    if (cmd === 'focus') { st.wokeUntil = now + 2 * 3600000; if (!busy()) st.mode = 'focus'; say(`${min}분 집중 시작! 나도 옆에서 같이 할게 📖`, 4000); }
    else say(`${min}분 쉬는 시간~ 기지개 쭉! 🙆`, 4000);
  } else if (cmd === 'pause' && focus.state !== 'idle' && !focus.paused) { focus.paused = true; focus.left = focus.endsAt - now; }
  else if (cmd === 'resume' && focus.paused) { focus.paused = false; focus.endsAt = now + focus.left; }
  else if (cmd === 'stop') { focus.state = 'idle'; focus.paused = false; if (st.mode === 'focus') pickNext(); say('타이머를 멈췄어', 2000); }
  broadcast('focus:update', focusPublic()); refreshTray();
  return focusPublic();
}
function focusTick() {
  if (focus.state === 'idle' || focus.paused || Date.now() < focus.endsAt) return;
  if (focus.state === 'focus') {
    const d = S.ymd(new Date()); data.focusLog[d] = (data.focusLog[d] || 0) + 1;
    focus.state = 'idle'; st.mode = 'idle'; grant(25, 10);
    playSound('melody'); notify('집중 완료! 🍅', '+25 경험치 · 꿀 +10'); emote('🍅', 4);
    say(`집중 끝! 정말 대단해 🍅 (꿀 +10 🍯)${data.settings.autoBreak ? '\n잠깐 쉬자~' : ''}`, 7000); jump('hop');
    if (data.settings.autoBreak) setTimeout(() => focusCmd('break'), 1200); else focusCmd('noop');
  } else {
    focus.state = 'idle'; playSound('chime'); notify('쉬는 시간 끝!', '다시 집중해 볼까요?');
    say('쉬는 시간 끝! 다시 해볼까? 💪', 7000); act('idea', 2500); focusCmd('noop');
  }
}

// =============== 혼잣말 ===============
const IDLE_TALK = ['오늘도 화이팅!', '물 한 잔 마셨어?', '스트레칭 할 시간~', '나 여기 있어!', '흥얼흥얼♪', '쓰다듬어 줄래? (마우스로 문질문질)'];
function chatter() {
  if (!data.settings.chatter || !pet || st.mode === 'sleep' || focus.state === 'focus') return;
  const needs = S.needsOf(data.pet);
  if (needs.length && Math.random() < 0.7) { const n = needs[Math.floor(Math.random() * needs.length)]; say(n.text, 4500); emote(n.emoji, 2); return; }
  const today = S.ymd(new Date()), left = data.todos.filter((t) => S.todoOn(t, today) && !t.done);
  const up = S.upcoming(data.events, new Date(), 1, 3);
  const opts = [...IDLE_TALK];
  if (left.length) opts.push(`할 일 "${left[0].text}" 잊지 마! (${left.length}개 남음)`);
  if (up.length) opts.push(`다음 일정은 ${up[0].time || ''} ${up[0].title}!`);
  say(opts[Math.floor(Math.random() * opts.length)], 4500);
}

// =============== 메뉴 / 트레이 ===============
function buildMenu() {
  const p = data.pet;
  const foods = S.FOODS.filter((f) => p.food[f.id] > 0).map((f) => ({ label: `${f.icon} ${f.name} (${p.food[f.id]})`, click: () => petAction('feed', f.id) }));
  return Menu.buildFromTemplate([
    { label: '✨ 문장으로 할 일 추가', click: () => openPanel('smart') },
    { label: '📝 오늘 할 일', click: () => openPanel('today') },
    { label: '📅 달력', click: () => openPanel('calendar') },
    { label: focus.state === 'idle' ? '🍅 집중 시작' : '⏹ 집중 타이머 멈추기', click: () => focusCmd(focus.state === 'idle' ? 'focus' : 'stop') },
    ...(data.work && data.work.running ? [{ label: `⏹ 업무 기록 멈추기 (${data.work.running.label})`, click: () => Work.stop() }] : []),
    data.work && data.work.shift ? { label: `🌙 퇴근하기 (출근 ${WS.hm(data.work.shift.in)})`, click: () => Work.clockOut() } : { label: '🌞 출근하기', click: () => Work.clockIn() },
    { label: '⏱ 업무 시간', click: () => openPanel('work') },
    { type: 'separator' },
    { label: '🍚 밥 주기', submenu: [{ label: '🥣 기본 밥 (무료)', click: () => petAction('feed', 'free') }, ...foods] },
    { label: '🛁 씻기기', click: () => petAction('wash') },
    { label: '🎾 놀아주기', click: () => petAction('play') },
    st.mode === 'sleep' ? { label: `🌞 깨우기${p.nap ? ` (낮잠 ${Math.max(1, Math.ceil((p.nap.until - Date.now()) / 60000))}분 남음)` : ''}`, click: () => petAction('wake') }
      : { label: `💤 낮잠 재우기 (기운 ${Math.round(p.energy)})`, click: () => petAction('nap') },
    ...(isV5() && hasAstro() ? [{ label: '🎩 별빛 커튼콜 공연', enabled: st.mode !== 'sleep', click: () => petAction('encore') }] : []),
    { label: '🐾 돌보기 · 상점', click: () => openPanel('pet') },
    { label: '🎮 바탕화면 미니게임', click: () => openGame() },
    { type: 'separator' },
    { label: '📅 바탕화면 달력', type: 'checkbox', checked: !!widgetWins.calendar, click: () => toggleWidget('calendar') },
    { label: '📊 데일리 위젯', type: 'checkbox', checked: !!widgetWins.daily, click: () => toggleWidget('daily') },
    { label: '🔓 위젯 잠금 모두 해제', click: () => ['calendar', 'daily'].forEach((k) => { widgetCfg(k).locked = false; applyWidget(k); saveData(); }) },
    { type: 'separator' },
    { label: '🎨 캐릭터 꾸미기', click: () => openPanel('character') },
    { label: '⚙️ 설정', click: () => openPanel('settings') },
    ...(process.platform === 'win32' ? [{ label: '🖥 바탕화면 바로가기 만들기', click: () => makeShortcut() }] : []),
    { label: data.settings.followCursor ? '🖱 따라다니기 끄기' : '🖱 마우스 따라오기', click: () => setSettings({ followCursor: !data.settings.followCursor }) },
    { label: data.settings.walking ? '⏸ 제자리에 있기' : '▶ 돌아다니기', click: () => setSettings({ walking: !data.settings.walking }) },
    { label: pet && pet.isVisible() ? '🙈 숨기기' : '👀 보이기', click: () => { if (pet.isVisible()) { userHidden = true; pet.hide(); } else { userHidden = false; pet.show(); } refreshTray(); } },
    { type: 'separator' },
    { label: '종료', click: () => app.quit() },
  ]);
}
function refreshTray() { if (tray) tray.setContextMenu(buildMenu()); }
function makeTrayIcon() {
  const f = data.character.frames.idle, N = data.character.size, SZ = 16, buf = Buffer.alloc(SZ * SZ * 4);
  for (let y = 0; y < SZ; y++) for (let x = 0; x < SZ; x++) {
    const c = f[Math.floor(y * N / SZ) * N + Math.floor(x * N / SZ)], i = (y * SZ + x) * 4;
    if (c && /^#[0-9a-f]{6}$/i.test(c)) { buf[i] = parseInt(c.slice(5, 7), 16); buf[i + 1] = parseInt(c.slice(3, 5), 16); buf[i + 2] = parseInt(c.slice(1, 3), 16); buf[i + 3] = 255; }
  }
  return nativeImage.createFromBitmap(buf, { width: SZ, height: SZ });
}
// 성능 표시: 앱 전체 프로세스의 CPU·메모리 (설정에서 켰을 때만 2초마다)
let perfTimer = null;
function perfWatch() {
  clearInterval(perfTimer); perfTimer = null;
  if (!data.settings.perfOverlay) return;
  perfTimer = setInterval(() => {
    const ms = app.getAppMetrics();
    const cpu = ms.reduce((a, m) => a + (m.cpu ? m.cpu.percentCPUUsage : 0), 0), mem = ms.reduce((a, m) => a + (m.memory ? m.memory.workingSetSize : 0), 0) / 1024;
    toPet('pet:perf', { cpu, mem });
  }, 2000);
}
function setSettings(patch) {
  data.settings = { ...data.settings, ...patch };
  if ('openAtLogin' in patch) { try { app.setLoginItemSettings({ openAtLogin: !!patch.openAtLogin, path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath }); } catch {} }
  if ('scale' in patch || 'v5Size' in patch || 'v5Quality' in patch) resizePet();
  if ('perfOverlay' in patch) perfWatch();
  if ('walking' in patch && !patch.walking && st.mode === 'walk') st.mode = 'idle';
  if ('focusMin' in patch || 'breakMin' in patch) broadcast('focus:update', focusPublic());
  saveData(); broadcast('data:settings', data.settings); refreshTray();
}

// =============== IPC ===============
ipcMain.handle('data:get', () => ({ ...data, focus: focusPublic(), builtins: CHARS.list }));
ipcMain.handle('events:save', (_e, events) => {
  let n = 0;
  const added = events.length - data.events.length;
  if (added >= 2) { act('idea', 2500); say(`일정 ${added}개 정리 완료! 💡`, 3000); } else if (added === 1) v5Emote('curious');
  for (const ev of events) {
    ev.rewardedDates = ev.rewardedDates || [];
    for (const d of ev.doneDates || []) if (!ev.rewardedDates.includes(d)) { ev.rewardedDates.push(d); n++; }
  }
  data.events = events; saveData(); broadcast('data:events', data.events);
  if (n) { grant(10 * n, 3 * n); emote('✨', 4); if (S.dayItems(data, S.ymd(new Date())).every((x) => x.done || !S.countsOn(x, S.ymd(new Date())))) v5Emote('proud'); else jump('happy'); say('완료! 꿀 +3 🍯', 3000); }
  return data.events;
});
ipcMain.handle('todos:save', (_e, todos) => {
  let n = 0, postponed = null;
  const old = new Map(data.todos.map((t) => [t.id, t]));
  const added = todos.filter((t) => !old.has(t.id)).length;
  for (const t of todos) {
    if (t.done && !t.rewarded) { t.rewarded = true; n++; }
    if (t.done && old.get(t.id) && !old.get(t.id).done) setTimeout(() => Work.onTodoDone(t.id), 0);
    const o = old.get(t.id); // 미루기: 안 끝낸 할 일의 날짜를 뒤로 옮김
    if (o && !t.done && !S.isSpanTodo(t) && t.date > o.date && o.date) { t.postponed = (o.postponed || 0) + 1; if (t.postponed >= 2) postponed = t; }
  }
  data.todos = todos; saveData(); broadcast('data:todos', data.todos);
  if (n) {
    const today = S.ymd(new Date()), left = todos.filter((t) => S.todoOn(t, today) && !t.done && S.countsOn(t, today)).length;
    grant(10 * n, 3 * n); emote('✨', 4);
    const all = S.dayItems(data, today).every((x) => x.done || !S.countsOn(x, today));
    if (all) v5Emote('proud'); else jump('happy');
    say(left ? `잘했어! 꿀 +3 🍯\n남은 할 일 ${left}개` : '오늘 할 일 끝! 최고야 🎉', 4000);
  } else if (postponed) { v5Emote('annoyed'); say(`"${postponed.text}" 또 미루는 거야…? 😤\n벌써 ${postponed.postponed}번째야`, 4500); }
  else if (added) v5Emote('curious');
  return data.todos;
});
ipcMain.handle('character:save', (_e, character) => {
  data.character = fillFrames(character);
  if (character.size >= 64 && data.settings.scale < 4) setSettings({ scale: 4 }); // 고해상도는 디테일이 보이게
  saveData(); resizePet(); broadcast('data:character', data.character);
  if (tray) tray.setImage(makeTrayIcon());
  say('새 모습 어때? ✨', 3000); jump('happy'); return true;
});
ipcMain.handle('mychars:save', (_e, list) => { data.myCharacters = list; saveData(); return true; });
ipcMain.handle('settings:save', (_e, patch) => { setSettings(patch); return data.settings; });
ipcMain.handle('pet:action', (_e, type, arg) => petAction(type, arg));
ipcMain.handle('focus:cmd', (_e, cmd) => focusCmd(cmd));
ipcMain.handle('pet:summary', () => {
  const today = S.ymd(new Date()), todos = data.todos.filter((t) => S.todoOn(t, today));
  return { todos, upcoming: S.upcoming(data.events, new Date(), 2, 3), needs: S.needsOf(data.pet), gift: !!gift, sleeping: st.mode === 'sleep' };
});
ipcMain.handle('alarm:current', () => ({ ...alarmPayload(), character: data.character, equipped: data.pet.equipped, wear: data.pet.wear, settings: data.settings }));
ipcMain.on('alarm:dismiss', () => { alarmQueue.shift(); say('좋아, 힘내! 💪', 2500); nextAlarm(); });
ipcMain.on('alarm:snooze', (_e, min) => {
  const a = alarmQueue.shift();
  if (a) { data.snoozes.push({ title: a.title, time: a.time, category: a.category, at: Date.now() + min * 60000 }); saveData(); say(`${min}분 뒤에 다시 알려줄게!`, 3000); }
  nextAlarm();
});
ipcMain.on('alarm:test', () => strongAlarm({ title: '테스트 알람', time: S.hm(new Date()) }));
ipcMain.on('pet:ignore', (_e, ignore) => { if (pet) pet.setIgnoreMouseEvents(ignore, { forward: true }); });
ipcMain.on('pet:dragStart', () => { st.mode = 'drag'; hideQuick(); });
ipcMain.on('pet:dragMove', (_e, { x, y }) => { if (!pet) return; st.x = x; st.y = y; pet.setPosition(ri(x), ri(y)); });
ipcMain.on('pet:dragEnd', () => { st.mode = 'fall'; st.vy = 0; setTimeout(savePos, 1500); });
function savePos() { if (st.lastAx != null) { data.settings.petPos = { x: Math.round(st.lastAx) }; saveData(); } }
ipcMain.on('pet:openPanel', (_e, tab) => openPanel(tab));
ipcMain.on('pet:menu', () => { if (pet) buildMenu().popup({ window: pet }); });
ipcMain.on('pet:hop', () => jump('hop'));
ipcMain.on('quick:toggle', () => toggleQuick());
ipcMain.handle('shortcut:make', () => makeShortcut());
ipcMain.handle('gcal:sync', () => syncGoogle());
ipcMain.handle('gcal:done', (_e, id, done) => {
  const g = data.gEvents.find((x) => x.id === id); if (!g) return data.gEvents;
  g.doneDates = done ? [g.date] : [];
  if (done) { if (data.gDone[id] === undefined) { grant(10, 3); emote('✨', 4); jump('happy'); say('완료! 꿀 +3 🍯', 3000); } data.gDone[id] = 'r'; }
  else if (data.gDone[id]) data.gDone[id] = 0; // 0: 끈 기록(보상은 다시 안 줌)
  saveData(); broadcast('data:gevents', data.gEvents); return data.gEvents;
});
ipcMain.handle('gcal:set', (_e, gcal) => { data.settings.gcal = { ...data.settings.gcal, ...gcal }; saveData(); return syncGoogle(); });
ipcMain.on('quick:close', () => hideQuick());
ipcMain.handle('widget:toggle', (_e, kind) => toggleWidget(kind));
ipcMain.handle('widget:state', () => widgetState());
ipcMain.handle('widget:set', (_e, kind, patch) => { Object.assign(widgetCfg(kind), patch); saveData(); applyWidget(kind); return widgetCfg(kind); });
ipcMain.on('widget:ignore', (e, ignore) => { const w = BrowserWindow.fromWebContents(e.sender); if (w) w.setIgnoreMouseEvents(ignore, { forward: true }); });
ipcMain.on('game:open', () => openGame());
ipcMain.on('game:close', () => { if (gameWin) gameWin.close(); });

// =============== 시작 ===============
// 일부 그래픽 드라이버에서 투명 창이 검게 나오거나 사라지는 문제 방지
app.disableHardwareAcceleration();
let userHidden = false;
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => openPanel());
app.whenReady().then(() => {
  data = loadData();
  // 꺼져 있던 동안의 변화 (최대 12시간, 절반 속도)
  const away = Math.min(12 * 60, (Date.now() - (data.pet.lastSeen || Date.now())) / 60000);
  if (away > 1) { decay(away, 0.5); data.pet.hunger = Math.max(data.pet.hunger, 10); data.pet.fun = Math.max(data.pet.fun, 10); }
  Work.resume(data.pet.lastSeen);
  data.pet.lastSeen = Date.now();
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  createPet();
  syncShortcut();
  setTimeout(syncGoogle, 4000); setInterval(syncGoogle, 15 * 60000);
  for (const k of ['calendar', 'daily']) if (widgetCfg(k).on) openWidget(k);
  tray = new Tray(makeTrayIcon()); tray.setToolTip('도트 펫 스케줄러'); tray.on('click', () => openPanel()); refreshTray();
  if (data.pet.nap && !napping()) data.pet.nap = null; // 앱이 꺼진 사이 끝난 낮잠
  setInterval(tick, 33);
  const setPause = (p) => { paused = p; toPet('pet:pause', p); };
  powerMonitor.on('lock-screen', () => setPause(true)); powerMonitor.on('unlock-screen', () => setPause(false));
  powerMonitor.on('suspend', () => setPause(true)); powerMonitor.on('resume', () => setPause(false));
  perfWatch();
  // 감시: Win+D·화면 잠금·모니터 변경 뒤 캐릭터 창이 숨겨진 채 남지 않도록
  setInterval(() => {
    if (!pet || pet.isDestroyed()) { createPet(); return; }
    if (userHidden || gameWin) return;
    if (!pet.isVisible() || pet.isMinimized()) { pet.showInactive(); pet.setAlwaysOnTop(true, 'screen-saver'); }
    const b = pet.getBounds(), on = screen.getAllDisplays().some((d) => b.x + b.width > d.bounds.x && b.x < d.bounds.x + d.bounds.width && b.y < d.bounds.y + d.bounds.height && b.y + b.height > d.bounds.y);
    if (!on) { const wa = screen.getPrimaryDisplay().workArea; st.x = wa.x + wa.width * 0.6; st.mode = 'fall'; st.y = wa.y; }
  }, 3000);
  screen.on('display-metrics-changed', () => { resizePet(); if (pet) pet.webContents.send('data:settings', data.settings); });
  screen.on('display-removed', () => { const wa = screen.getPrimaryDisplay().workArea; st.x = wa.x + wa.width * 0.6; resizePet(); });
  setInterval(focusTick, 1000);
  setInterval(checkReminders, 10000);
  setInterval(() => Work.tick(), 15000);
  setInterval(() => { decay(1); data.pet.lastSeen = Date.now(); pushPet(); maybeGift(); dayCheck(); maybeAutoNap(); moodCheck(); }, 60000);
  setInterval(chatter, 4 * 60 * 1000);
  setTimeout(() => { checkReminders(); dayCheck(); }, 2000);
});
app.on('window-all-closed', () => { /* 트레이에 남아 계속 실행 */ });
app.on('before-quit', () => { data.pet.lastSeen = Date.now(); if (st.lastAx != null) data.settings.petPos = { x: Math.round(st.lastAx) }; try { fs.writeFileSync(DATA_FILE(), serialize()); } catch {} });
// =============== 업무 시간 ===============
const Work = require('./work.js')({
  data: () => data, save: () => saveData(), broadcast: (ch, p) => broadcast(ch, p), say: (t, ms) => say(t, ms), emote: (e, n) => emote(e, n),
  mood: (id) => v5Emote(id), grant: (xp, c) => grant(xp, c), idleSec: () => powerMonitor.getSystemIdleTime(), refreshTray: () => refreshTray(),
});
ipcMain.handle('work:cmd', (_e, cmd, arg) => {
  const f = { clockIn: () => Work.clockIn(), clockOut: () => Work.clockOut(), start: () => Work.start(arg), stop: () => Work.stop(), toggle: () => Work.toggle(arg),
    edit: () => Work.edit(arg.id, arg.patch), del: () => Work.del(arg), add: () => Work.add(arg), get: () => Work.pub() }[cmd];
  return f ? f() : Work.pub();
});
ipcMain.handle('work:csv', async () => {
  const r = await dialog.showSaveDialog(panel || undefined, { title: '업무 기록 내보내기', defaultPath: `업무기록-${S.ymd(new Date())}.csv`, filters: [{ name: 'CSV (엑셀)', extensions: ['csv'] }] });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, Work.csv()); return true;
});
// 테스트용 (PPS_DEBUG=1 일 때만)
if (process.env.PPS_DEBUG) global.__pps = { get st() { return st; }, get data() { return data; }, v5Emote, v5Stop, v5StartWalk: (dir, loops) => { const g = v5geom(); const wa = screen.getDisplayNearestPoint({ x: Math.round(v5AnchorX(g)), y: Math.round(st.y + g.h - 10) }).workArea; return v5StartWalk(g, wa, dir, loops); }, petAction, setSettings, v5geom, pet: () => pet, Work, CHARS };
