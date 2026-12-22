const cv = document.getElementById('pet'), ctx = cv.getContext('2d');
const bubble = document.getElementById('bubble'), chip = document.getElementById('chip'), giftEl = document.getElementById('gift');
let character, settings, petData, focus, mode = 'idle', dir = 1, tickN = 0, blinkUntil = 0, cssH = 0;
let act = { anim: null, until: 0 };
let v5s = null, v5Key = '', v5Draws = 0, v5Timer = null; // 릴리 V5 상태 (메인 프로세스가 보냄)
const isV5 = () => !!(character && character.v5 && v5s && window.V5);

// 리그 캐릭터(릴리): 상황마다 전용 모션
function rigAnim() {
  if (mode === 'drag') return 'drag';
  if (mode === 'fall') return 'fall';
  if (Date.now() < act.until) return act.anim;
  switch (mode) {
    case 'walk': case 'goto': return 'walk';
    case 'alert': return 'alarm';
    case 'hop': return 'wave';
    case 'happy': return 'cheer';
    case 'eat': return 'eat';
    case 'sleep': return 'sleep';
    case 'focus': return 'focus';
    default: {
      const needs = petData ? Shared.needsOf(petData) : [];
      if (needs.length && Math.floor(Date.now() / 5000) % 3 === 0)
        return needs.some((n) => n.key === 'clean') ? 'angry' : needs.some((n) => n.key === 'fun') ? 'sad' : 'needy';
      return 'idle';
    }
  }
}

function frameName() {
  const t = Math.floor(tickN / 6) % 2;
  switch (mode) {
    case 'walk': case 'goto': return t ? 'walk1' : 'walk2';
    case 'alert': return t ? 'surprised' : 'happy';
    case 'hop': return 'wave';
    case 'happy': return 'happy';
    case 'eat': return Math.floor(tickN / 5) % 2 ? 'eat' : 'idle';
    case 'sleep': return 'sleep';
    case 'drag': case 'fall': return 'surprised';
    default:
      if (Date.now() < blinkUntil) return 'blink';
      return petData && Shared.needsOf(petData).length && Math.floor(tickN / 50) % 2 ? 'sad' : 'idle';
  }
}
function layout() {
  if (!character || !settings) return;
  if (isV5()) return layoutV5();
  cv.classList.remove('v5'); cv.style.left = ''; v5geo = ''; for (const el of [bubble, chip, giftEl]) el.style.left = '';
  Render.fit(cv, 32 * settings.scale, character.rig && character.rig.hd ? 0 : character.size);
  cssH = parseFloat(cv.style.height);
  chip.style.bottom = (cssH + 2) + 'px';
  giftEl.style.bottom = (cssH - 4) + 'px';
  bubble.style.bottom = Math.round(cssH * (character.sprite ? 0.86 : 1) + 14) + 'px'; // 스프라이트는 머리 위 여백만큼 내림
}
// ---------- 릴리 V5 ----------
let v5geo = '';
function layoutV5() {
  const T = V5.M.tiers[v5s.tier], k = v5s.k, sp = v5s.sp;
  const key = [v5s.tier, k, sp, v5s.left].join('|');
  if (key !== v5geo) {
    v5geo = key;
    cv.classList.add('v5');
    cv.width = Math.round(T.wide[0] * sp); cv.height = Math.round(T.size[1] * sp); // 실제 화면 픽셀 = 시트 픽셀 × sp (100%면 1:1 복사)
    cv.style.width = T.wide[0] * k + 'px'; cv.style.height = T.size[1] * k + 'px'; cv.style.left = v5s.left + 'px';
    v5Key = '';
  }
  cssH = T.size[1] * k;
  const headX = v5s.left + (dir < 0 ? T.anchor[0] : T.wide[0] - T.anchor[0]) * k;
  for (const el of [bubble, chip, giftEl]) el.style.left = headX + 'px';
  bubble.style.bottom = Math.round(cssH - 14 * k + 8) + 'px';
  chip.style.bottom = Math.round(cssH - 6 * k) + 'px';
  giftEl.style.bottom = Math.round(cssH - 20 * k) + 'px';
}
// 지금 그릴 동작과 프레임 번호
function v5Frame(now) {
  const tier = v5s.tier, fps = V5.fps(tier), sec = (t0) => Math.max(0, (now - t0) / 1000);
  const N = (c) => V5.count(tier, c);
  if (mode === 'drag' || mode === 'fall') return { clip: 'surprise', i: V5.M.clips.surprise.peak >> (tier === 'eco' ? 1 : 0) };
  if (mode === 'sleep') return { clip: 'sleepy', i: V5.sleepFrame(tier, now / 1000) };
  if (mode === 'eat') return { clip: 'joy', i: Math.floor(now / 1000 * fps) % N('joy') };
  if (mode === 'alert' && !(v5s.emo && now < v5s.emoUntil)) return { clip: 'surprise', i: Math.floor(now / 1000 * fps) % N('surprise') };
  const ph = v5s.phase, cart = v5s.clip === 'pull';
  if (ph === 'in' || ph === 'out') {
    const c = cart ? 'grab' : 'turn', n = N(c), i = Math.min(Math.floor(sec(v5s.t0) * fps), n - 1);
    return { clip: c, i: ph === 'out' ? n - 1 - i : i };
  }
  if (ph === 'move') return { clip: v5s.clip, i: Math.floor(sec(v5s.t0) * fps) % N(v5s.clip) };
  if (v5s.emo && now < v5s.emoUntil + 400) { const c = v5s.emo.id, n = N(c); return { clip: c, i: Math.min(Math.floor(sec(v5s.emo.t0) * fps), n - 1) }; }
  return { clip: 'idle', i: Math.floor(now / 1000 * fps) % N('idle') };
}
let v5Held = null, v5Released = 0;
let v5WearSig = '';
function drawV5() {
  const now = Date.now(), tier = v5s.tier, wear = v5s.wear || {};
  let { clip, i } = v5Frame(now);
  const park = !(mode === 'drag' || mode === 'fall');
  if (!V5.need(tier, clip, wear, { park })) { // 시트가 아직 준비 안 됐으면 기본 자세로 (대개 수십 ms)
    if (!V5.need(tier, 'idle', wear, { park })) return;
    clip = 'idle'; i = Math.floor(now / 1000 * V5.fps(tier)) % V5.count(tier, 'idle');
  }
  const flip = dir > 0, key = `${tier}|${clip}|${i}|${flip}|${JSON.stringify(wear)}|${park}|${cv.width}`;
  if (key === v5Key) return; // 같은 프레임은 다시 그리지 않음
  v5Key = key;
  V5.draw(ctx, tier, clip, i, wear, { scale: v5s.sp, flip, park });
  v5Draws++;
  const ws = JSON.stringify(wear);
  if (clip !== v5Held || ws !== v5WearSig) { v5Held = clip; v5WearSig = ws; v5Trim(); }
}
// 메모리: 지금 동작 + 기본 자세 + (걷기 준비) 만 남기고 나머지 시트는 해제. 다음 이동 동작은 미리 디코딩
function v5Trim() {
  const tier = v5s.tier, wear = v5s.wear || {}, cart = !!wear.cart;
  const keep = V5.files(tier, ['idle', v5Held, ...(settings && settings.walking ? (cart ? ['grab', 'pull'] : ['turn', 'walk']) : [])].filter(Boolean), wear);
  if (mode === 'sleep') for (const f of V5.files(tier, ['sleepy'], wear)) keep.add(f);
  if (settings && settings.walking && v5s.phase === 'idle') for (const c of cart ? ['grab', 'pull'] : ['turn', 'walk']) V5.need(tier, c, wear);
  const astro = V5.norm(wear).head === 'lily6/astro'; // 실크해트: 공연 시트를 미리 준비해 두면 바로 시작
  if (astro && mode !== 'sleep') { for (const f of V5.files(tier, ['encore'], wear)) keep.add(f); if (v5s.phase === 'idle') V5.need(tier, 'encore', wear); }
  V5.release(keep, 8000);
}
setInterval(() => { if (isV5() && v5Held) v5Trim(); }, 10000); // 다 쓴 감정 시트는 주기적으로 해제
function v5Loop() {
  clearTimeout(v5Timer);
  if (!isV5()) return;
  const period = 1000 / V5.fps(v5s.tier);
  if (!document.hidden && !paused) { try { drawV5(); } catch (e) { console.error(e); } }
  v5Timer = setTimeout(v5Loop, period - (Date.now() % period) + 1);
}
let paused = false;
// 성능 표시 (설정에서 켬)
let perfLast = { t: performance.now(), d: 0 }, perfMain = null;
setInterval(() => {
  const el = document.getElementById('perf');
  if (!settings || !settings.perfOverlay) { el.style.display = 'none'; return; }
  const t = performance.now(), fps = (v5Draws - perfLast.d) / ((t - perfLast.t) / 1000); perfLast = { t, d: v5Draws };
  const st = window.V5 ? V5.stats() : { sheets: 0, bytes: 0 }, heap = performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0;
  el.textContent = `${isV5() ? `V5 ${v5s.tier} · 그리기 ${fps.toFixed(1)}fps` : '도트 캐릭터'}\n시트 ${st.sheets}장 · ${(st.bytes / 1048576).toFixed(1)}MB · JS ${heap.toFixed(0)}MB` +
    (perfMain ? `\nCPU ${perfMain.cpu.toFixed(1)}% · 메모리 ${perfMain.mem.toFixed(0)}MB (앱 전체)` : '');
  el.style.display = 'block';
}, 1000);

function draw() {
  if (!character) return;
  if (isV5()) return;
  const bob = (mode === 'walk' || mode === 'goto') && Math.floor(tickN / 6) % 2 ? 2 : (mode === 'sleep' && Math.floor(tickN / 12) % 2 ? 1 : 0);
  if (character.rig || character.sprite) return Render.renderPet(ctx, character, rigAnim(), { flip: dir < 0, acc: petData && petData.equipped });
  Render.renderPet(ctx, character, frameName(), { flip: dir < 0, bob, acc: petData && petData.equipped });
}
setInterval(() => {
  tickN++;
  if ((mode === 'idle' || mode === 'focus') && Math.random() < 0.012) blinkUntil = Date.now() + 160;
  if (mode === 'sleep' && tickN % 38 === 0 && !paused) spawnEmote('💤', 1);
  if (mode === 'focus' && tickN % 90 === 0) spawnEmote(['📖', '✏️', '💡'][Math.floor(Math.random() * 3)], 1);
  draw();
}, 40);

// ---- 이모티콘 ----
function spawnEmote(emoji, count = 1) {
  for (let i = 0; i < count; i++) setTimeout(() => {
    const el = document.createElement('div'); el.className = 'emote'; el.textContent = emoji;
    const hx = isV5() ? parseFloat(bubble.style.left) || window.innerWidth / 2 : window.innerWidth / 2;
    el.style.left = (hx - 10 + (Math.random() - 0.5) * 60) + 'px';
    el.style.bottom = (cssH * 0.6 + Math.random() * 20) + 'px';
    document.body.appendChild(el); setTimeout(() => el.remove(), 1700);
  }, i * 140);
}

// ---- 말풍선 ----
let bubbleTimer;
function say(text, ms = 4000) {
  bubble.textContent = text; bubble.classList.add('show');
  clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => bubble.classList.remove('show'), ms);
}
bubble.addEventListener('click', () => { bubble.classList.remove('show'); api.openPanel('today'); });


// ---- 집중 타이머 칩 ----
let workState = null;
function updateChip() {
  if (!focus || focus.state === 'idle') {
    const r = workState && workState.running;
    if (!r) { chip.style.display = 'none'; return; }
    const s = Math.floor((Date.now() - r.start) / 1000), lb = r.label.length > 10 ? r.label.slice(0, 10) + '…' : r.label;
    chip.textContent = `⏱ ${lb} ${Math.floor(s / 3600)}:${Shared.pad(Math.floor(s / 60) % 60)}:${Shared.pad(s % 60)}`;
    chip.style.background = '#e5484d'; chip.style.display = 'block'; return;
  }
  const left = Math.max(0, focus.paused ? focus.left : focus.endsAt - Date.now()), s = Math.ceil(left / 1000);
  chip.textContent = `${focus.state === 'focus' ? '집중' : '휴식'} ${Shared.pad(Math.floor(s / 60))}:${Shared.pad(s % 60)}${focus.paused ? ' · 일시정지' : ''}`;
  chip.style.background = focus.state === 'focus' ? '#4f5bd5' : '#1f9d6b';
  chip.style.display = 'block';
}
setInterval(updateChip, 500);

// ---- 마우스: 투명 부분은 클릭 통과 / 드래그 / 클릭 / 쓰다듬기 ----
function hitCanvas(e) {
  const r = cv.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX >= r.right || e.clientY < r.top || e.clientY >= r.bottom) return false;
  const x = Math.floor((e.clientX - r.left) / r.width * cv.width), y = Math.floor((e.clientY - r.top) / r.height * cv.height);
  const d = ctx.getImageData(Math.max(0, x - 1), Math.max(0, y - 1), 3, 3).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true;
  return false;
}
function hitBubble(e) {
  if (!bubble.classList.contains('show')) return false;
  const b = bubble.getBoundingClientRect();
  return e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom;
}
let ignoring = true, drag = null, stroke = { lastX: null, dirX: 0, flips: [], cool: 0 };
window.addEventListener('mousemove', (e) => {
  if (drag) {
    if (!drag.moved && Math.hypot(e.screenX - drag.sx, e.screenY - drag.sy) > 5) { drag.moved = true; api.dragStart(); cv.classList.add('dragging'); }
    if (drag.moved) api.dragMove({ x: e.screenX - drag.ox, y: e.screenY - drag.oy });
    return;
  }
  const onPet = hitCanvas(e), want = !(onPet || hitBubble(e));
  if (want !== ignoring) { ignoring = want; api.setIgnore(want); }
  // 쓰다듬기: 캐릭터 위에서 좌우로 문지르기
  if (onPet && e.buttons === 0) {
    if (stroke.lastX !== null) {
      const d = e.clientX - stroke.lastX, s = Math.sign(d);
      if (Math.abs(d) > 1 && s !== stroke.dirX) { if (stroke.dirX !== 0) stroke.flips.push(Date.now()); stroke.dirX = s; }
    }
    stroke.lastX = e.clientX;
    stroke.flips = stroke.flips.filter((t) => Date.now() - t < 2600);
    // 좌우로 3번 이상 왕복해서 문질렀을 때만 (방향 전환 6번)
    if (stroke.flips.length >= 6 && Date.now() > stroke.cool) { stroke.flips = []; stroke.cool = Date.now() + 1800; api.action('stroke'); }
  } else stroke.lastX = null;
});
cv.addEventListener('mousedown', (e) => { if (e.button === 0) drag = { sx: e.screenX, sy: e.screenY, ox: e.clientX, oy: e.clientY, moved: false }; });
let clickCount = 0, clickTimer;
window.addEventListener('mouseup', () => {
  if (!drag) return;
  const moved = drag.moved; drag = null; cv.classList.remove('dragging');
  if (moved) return api.dragEnd();
  clickCount++; clearTimeout(clickTimer);
  clickTimer = setTimeout(async () => {
    const n = clickCount; clickCount = 0;
    if (n >= 2) { api.quickClose(); return api.openPanel('today'); }
    if (giftEl.style.display === 'block') return api.action('gift');
    if (mode !== 'sleep') api.hop();
    api.quickToggle();
  }, 260);
});
cv.addEventListener('contextmenu', (e) => { e.preventDefault(); api.petMenu(); });

// ---- 메인 프로세스 연결 ----
if (api.onWork) api.onWork((w) => { workState = w; updateChip(); });
api.onState((s) => {
  const wasV5 = isV5();
  mode = s.mode; dir = s.dir; v5s = s.v5 || null;
  if (isV5()) { layoutV5(); v5Key = ''; if (!wasV5) v5Loop(); else drawV5(); } else if (wasV5) { v5Key = ''; layout(); }
});
if (api.onPause) api.onPause((p) => { paused = p; if (!p) { v5Key = ''; v5Loop(); } });
if (api.onPerf) api.onPerf((m) => { perfMain = m; });
document.addEventListener('visibilitychange', () => { if (!document.hidden && isV5()) { v5Key = ''; v5Loop(); } });
if (window.V5) V5.onLoaded = () => { v5Key = ''; };
api.onBubble(({ text, ms }) => say(text, ms));
api.onEmote(({ emoji, count }) => spawnEmote(emoji, count));
api.onSound(({ type, volume }) => Sound.play(type, volume));
api.onGift((v) => { giftEl.style.display = v ? 'block' : 'none'; });
api.onCharacter((c) => { character = c; layout(); });
api.onAct(({ anim, ms }) => { act = { anim, until: Date.now() + ms }; });
api.onSettings((s) => { settings = s; layout(); });
window.matchMedia('(resolution: 1dppx)').addEventListener('change', layout);
window.addEventListener('resize', layout);
api.onPet((p) => { petData = p; });
api.onFocus((f) => { focus = f; f.endsAt += Date.now() - f.now; updateChip(); });
api.getData().then((d) => {
  character = d.character; settings = d.settings; petData = d.pet; focus = d.focus; workState = d.work;
  layout(); draw(); updateChip();
});
