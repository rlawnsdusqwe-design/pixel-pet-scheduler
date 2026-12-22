// 캐릭터 한 번 클릭 → 할 일 체크리스트 팝업 (옆으로 넘기면 달력)
const S = Shared, $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const md = (ds) => ds.slice(5).replace('-', '/').replace(/^0/, '');
let D = { todos: [], events: [] }, page = 0, sel = S.ymd(new Date()), cursor = new Date(), justDone = null;
const isSpan = (t) => t.start && t.due && t.start < t.due;

// 할 일·일정·구글 일정 통일 항목 (모두 한 번 클릭으로 완료)
function playQ(it) {
  const ref = (it.k === 'td' ? 'td:' : 'ev:') + it.id, r = D.work && D.work.running, on = r && r.ref === ref;
  if (it.done && !on) return '';
  return `<button class="pl ${on ? 'on' : ''}" data-play="${ref}" data-title="${esc(it.title)}" data-cat="${it.category || 'work'}" title="${on ? '기록 멈추기' : '시간 기록 시작'}">${on ? '■' : '▶'}</button>`;
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-play]'); if (!b) return;
  e.stopPropagation(); e.preventDefault();
  D.work = await api.workCmd('toggle', { ref: b.dataset.play, label: b.dataset.title, cat: b.dataset.cat }); render();
}, true);
function itemLI(it, td, ds, dday) {
  const tags = [
    dday != null ? `<span class="tag ${dday <= 1 ? 'warn' : ''}">D-${dday}</span>` : '',
    it.category ? `<span class="tag cat" style="background:${S.catOf(it.category).color}">${S.catOf(it.category).label}</span>` : '',
    it.google ? '<span class="tag">구글</span>' : '',
    it.repeat && it.repeat !== 'none' ? `<span class="tag">${S.REPEAT_LABEL[it.repeat]}</span>` : '',
    it.important && !it.done ? '<span class="tag warn">중요</span>' : '',
    it.due && !it.done ? `<span class="tag${it.due <= td ? ' warn' : ''}">${it.span ? `${md(it.start)}~${md(it.due)}` : it.due === td ? '오늘 마감' : '마감 ' + md(it.due)}</span>` : '',
  ].join('');
  const tm = it.k === 'ev' ? `<span class="tm">${it.time || '종일'}</span>` : it.time ? `<span class="tm">${it.time}</span>` : '';
  return `<li data-k="${it.k}" data-id="${it.id}" data-d="${ds}" class="${it.done ? 'done' : ''} ${justDone === it.id ? 'pop' : ''}" title="${it.done ? '눌러서 되돌리기' : '눌러서 완료'}"><span class="ck">✓</span>${tm}<div class="t">${esc(it.title)}${tags ? `<div class="meta">${tags}</div>` : ''}</div>${playQ(it)}</li>`;
}
// 다가오는 항목(2주): 할 일 + 반복 아닌 일정, 방금 끝낸 건 잠깐 남김
function upcoming(td) {
  const out = [], recent = (it) => it.done && it.ref && ((it.ref.doneAt && Date.now() - it.ref.doneAt < 8000) || justDoneAt[it.id] > Date.now() - 8000);
  for (let i = 1; i <= 14 && out.length < 8; i++) {
    const ds = S.addDays(td, i);
    for (const it of S.dayItems(D, ds)) if ((!it.done || recent(it)) && (it.k === 'td' || !it.repeat || it.repeat === 'none')) out.push({ it, ds, dd: i });
  }
  return out.slice(0, 8);
}
const justDoneAt = {};

function renderWork() {
  const r = D.work && D.work.running, el = $('#wrun');
  el.classList.toggle('on', !!r);
  if (r) el.innerHTML = `<i class="d"></i><span>${esc(r.label)}</span><b>${WorkStats.fmt(Date.now() - r.start, true)}</b><button data-w="stop">■ 멈춤</button>`;
}
$('#wrun').addEventListener('click', async (e) => { if (e.target.dataset.w === 'stop') { D.work = await api.workCmd('stop'); render(); } });
setInterval(() => { if (D.work && D.work.running && page === 0) renderWork(); }, 1000);
if (api.onWork) api.onWork((w) => { D.work = w; render(); });
function renderNap() {
  const p = D.pet; if (!p) { $('#nap').innerHTML = ''; return; }
  const e = Math.round(p.energy), col = e < 30 ? '#e2504c' : e < 60 ? '#e3a04a' : '#3cc28d';
  const bar = `<span class="eb">⚡ 기운 <i><b style="width:${e}%;background:${col}"></b></i> ${e}</span>`;
  const nap = p.nap && p.nap.until > Date.now();
  const el = $('#nap');
  el.className = 'nap' + (p.asleep ? ' zz' : e < 40 ? ' low' : '');
  if (p.asleep) el.innerHTML = `<span class="eb">💤 ${nap ? `낮잠 ${Math.max(1, Math.ceil((p.nap.until - Date.now()) / 60000))}분 남음` : '자는 중'} · ⚡${e}</span><button class="sub" data-nap="wake">🌞 깨우기</button>`;
  else el.innerHTML = `${bar}<button data-nap="nap" title="기운이 분당 4씩 차요">💤 낮잠</button>`;
}
$('#nap').addEventListener('click', async (e) => {
  const k = e.target.dataset.nap; if (!k) return;
  const r = await api.action(k === 'wake' ? 'wake' : 'nap');
  D = await api.getData(); render();
  if (r && r.ok && k === 'nap') setTimeout(() => api.quickClose(), 900);
});
function renderTodo() {
  renderWork(); renderNap();
  const now = new Date(), td = S.ymd(now);
  const list = S.dayItems(D, td), done = list.filter((t) => t.done).length;
  $('#cnt').textContent = page === 0 && list.length ? `${done}/${list.length}` : '';
  $('#prog').style.width = list.length ? (done / list.length * 100) + '%' : '0%';
  $('#list').innerHTML = list.length ? list.map((it) => itemLI(it, td, td)).join('') : '<div class="empty">오늘 할 일이 없어요. 아래에 바로 적어 보세요 ✏️</div>';
  const up = upcoming(td);
  $('#dues').innerHTML = up.length ? '<h2>다가오는 할 일 <small>눌러서 완료</small></h2><ul>' + up.map((u) => itemLI(u.it, td, u.ds, u.dd)).join('') + '</ul>' : '';
  $('#evs').innerHTML = '';
}

function renderCal() {
  const td = S.ymd(new Date()), first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  $('#mLabel').textContent = `${first.getFullYear()}년 ${first.getMonth() + 1}월`;
  const start = new Date(first); start.setDate(1 - first.getDay());
  const weeks = Math.ceil((first.getDay() + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7);
  let h = DOW.map((d) => `<div class="dow">${d}</div>`).join('');
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), ds = S.ymd(d);
    const items = S.dayItems(D, ds).filter((x) => !x.done), evs = items, tds = [];
    const spans = D.todos.filter((t) => isSpan(t) && !t.done && t.start <= ds && ds <= t.due);
    const cats = [...new Set(evs.map((e) => e.category))].slice(0, 3);
    const dots = cats.map((c) => `<i style="background:${S.catOf(c).color}"></i>`).join('') + (tds.length ? '<i class="td"></i>' : '');
    const sp = spans.length ? `<span class="span ${spans.some((t) => t.start === ds) || d.getDay() === 0 ? 'f' : ''} ${spans.some((t) => t.due === ds) || d.getDay() === 6 ? 'l' : ''}"></span>` : '';
    const cls = ['c', d.getMonth() !== first.getMonth() && 'o', d.getDay() === 0 && 'sun', ds === td && 't', ds === sel && 's'].filter(Boolean).join(' ');
    h += `<div class="${cls}" data-d="${ds}"><span class="n">${d.getDate()}</span><span class="dots">${dots}</span>${sp}</div>`;
  }
  $('#mgrid').innerHTML = h;
  // 선택한 날
  const d = S.parseYmd(sel), items = S.dayItems(D, sel);
  const spans = D.todos.filter((t) => isSpan(t) && t.date !== sel && t.start <= sel && sel <= t.due).map((t) => ({ k: 'td', id: t.id, title: t.text, done: !!t.done, category: t.category, due: t.due, start: t.start, span: true }));
  const all = [...items, ...spans], left = all.filter((x) => !x.done).length;
  $('#dayh').innerHTML = `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})${sel === td ? ' · 오늘' : ''}<span>${all.length ? `남은 ${left} / ${all.length}` : ''}</span>`;
  $('#dayList').innerHTML = all.map((it) => itemLI(it, td, sel)).join('') || '<div class="empty">비어 있는 날이에요</div>';
  if (page === 1) $('#cnt').textContent = '';
}
function paintSrc() {
  const v = (D.settings && D.settings.calSource) || 'both', has = (((D.settings && D.settings.gcal) || {}).urls || []).length;
  $('#qSrc').style.display = has ? '' : 'none';
  $$('#qSrc button').forEach((b) => b.classList.toggle('on', b.dataset.s === v));
}
$('#qSrc').addEventListener('click', async (e) => {
  const s = e.target.dataset.s; if (!s) return;
  D.settings = await api.saveSettings({ calSource: s }); render();
});
function render() {
  paintSrc();
  $('#title').textContent = page === 0 ? (() => { const n = new Date(); return `오늘 할 일 · ${n.getMonth() + 1}/${n.getDate()} (${DOW[n.getDay()]})`; })() : '달력';
  renderTodo(); renderCal();
}

// ---- 페이지 넘기기 ----
function go(p) {
  page = Math.max(0, Math.min(1, p));
  $('#pages').classList.toggle('p1', page === 1);
  $$('.tabs button').forEach((b) => b.classList.toggle('on', +b.dataset.p === page));
  $$('.pager i').forEach((b) => b.classList.toggle('on', +b.dataset.p === page));
  render();
}
$$('.tabs button, .pager i').forEach((b) => b.addEventListener('click', () => go(+b.dataset.p)));
// 마우스·터치로 옆으로 끌어서 넘기기
let sw = null;
$('#vp').addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || e.target.closest('input,button')) return;
  sw = { x: e.clientX, y: e.clientY, dx: 0, on: false, id: e.pointerId };
});
window.addEventListener('pointermove', (e) => {
  if (!sw) return;
  sw.dx = e.clientX - sw.x;
  if (!sw.on && Math.abs(sw.dx) > 12 && Math.abs(sw.dx) > Math.abs(e.clientY - sw.y)) { sw.on = true; $('#pages').classList.add('drag'); $('#vp').setPointerCapture(sw.id); }
  if (sw.on) {
    const w = $('#vp').clientWidth, base = -page * w, dx = Math.max(-w, Math.min(w, sw.dx));
    $('#pages').style.transform = `translateX(${(base + dx * ((page === 0 && dx > 0) || (page === 1 && dx < 0) ? 0.25 : 1)) / 2 / w * 100}%)`;
  }
});
window.addEventListener('pointerup', () => {
  if (!sw) return;
  const s = sw; sw = null;
  if (!s.on) return;
  $('#pages').classList.remove('drag'); $('#pages').style.transform = '';
  window.swiped = Date.now();
  if (s.dx < -50) go(1); else if (s.dx > 50) go(0); else go(page);
});
// 트랙패드 가로 스크롤로도 넘기기
let wheelAcc = 0, wheelT;
$('#vp').addEventListener('wheel', (e) => {
  if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
  e.preventDefault(); wheelAcc += e.deltaX; clearTimeout(wheelT); wheelT = setTimeout(() => (wheelAcc = 0), 200);
  if (wheelAcc > 60) { wheelAcc = 0; go(1); } else if (wheelAcc < -60) { wheelAcc = 0; go(0); }
}, { passive: false });

// ---- 한 번 클릭으로 완료 ----
async function toggle(k, id, ds) {
  const r = S.toggleItem(D, k, id, ds); if (!r) return;
  const nowDone = r === 'todos' ? D.todos.find((x) => x.id === id).done : r === 'events' ? (D.events.find((x) => x.id === id).doneDates || []).includes(ds) : r.done;
  justDone = nowDone ? id : null; if (nowDone) justDoneAt[id] = Date.now();
  render();
  if (r === 'todos') D.todos = await api.saveTodos(D.todos);
  else if (r === 'events') D.events = await api.saveEvents(D.events);
  else D.gEvents = await api.gcalDone(r.google, r.done);
  setTimeout(() => (justDone = null), 400); render();
  setTimeout(render, 8500); // 다가오는 목록에서 끝낸 항목 정리
}
document.addEventListener('click', (e) => {
  if (window.swiped && Date.now() - window.swiped < 250) return; // 넘기기 직후 클릭 무시
  const li = e.target.closest('li[data-id]'); if (li) return toggle(li.dataset.k, li.dataset.id, li.dataset.d);
  const c = e.target.closest('.c[data-d]'); if (c) { sel = c.dataset.d; renderCal(); }
});
$('#mPrev').onclick = () => { cursor = new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1); renderCal(); };
$('#mNext').onclick = () => { cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1); renderCal(); };
$('#mToday').onclick = () => { cursor = new Date(); sel = S.ymd(cursor); renderCal(); };
$('#addIn').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing) return;
  const text = e.target.value.trim(); if (!text) return;
  e.target.value = '';
  let p = null; try { p = window.SmartParse && (SmartParse.parse(text) || [])[0]; } catch {}
  const t = { id: S.uid(), text, date: S.ymd(new Date()), done: false, order: Date.now() };
  if (p) {
    if (p.time || p.date || p.due) t.text = p.title || text;
    if (p.time) t.time = p.time;
    if (p.date) t.date = p.date; else if (p.due) { t.date = p.due; t.due = p.due; }
    if (p.catBy) t.category = p.category; if (p.important) t.important = true;
  }
  D.todos.push(t);
  api.saveTodos(D.todos).then((v) => { D.todos = v; render(); });
});
$('#close').onclick = () => api.quickClose();
$('#full').onclick = () => { api.openPanel(page === 1 ? 'calendar' : 'today'); api.quickClose(); };
$('#smart').onclick = () => { api.openPanel('smart'); api.quickClose(); };
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') api.quickClose();
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
  if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(0);
});

api.onTodos((v) => { D.todos = v; render(); });
api.onEvents((v) => { D.events = v; render(); });
api.onGEvents((v) => { D.gEvents = v; render(); });
api.onSettings((v) => { D.settings = v; render(); });
if (api.onPet) api.onPet((p) => { D.pet = p; if (page === 0) renderNap(); });
api.onQuickShow(({ tail }) => {
  document.documentElement.style.setProperty('--tail', tail + 'px');
  sel = S.ymd(new Date()); cursor = new Date();
  api.getData().then((d) => { D = d; go(0); $('#p0').scrollTop = 0; });
  const c = $('.card'); c.style.animation = 'none'; void c.offsetWidth; c.style.animation = '';
});
api.getData().then((d) => { D = d; render(); });
setInterval(render, 60000);
