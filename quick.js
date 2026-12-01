// 캐릭터 한 번 클릭 → 할 일 체크리스트 팝업 (옆으로 넘기면 달력)
const S = Shared, $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const md = (ds) => ds.slice(5).replace('-', '/').replace(/^0/, '');
let D = { todos: [], events: [] }, page = 0, sel = S.ymd(new Date()), cursor = new Date(), justDone = null;
const isSpan = (t) => t.start && t.due && t.start < t.due;

function todoLI(t, td, dday) {
  const tags = [
    dday != null ? `<span class="tag ${dday <= 1 ? 'warn' : ''}">D-${dday}</span>` : '',
    t.category ? `<span class="tag cat" style="background:${S.catOf(t.category).color}">${S.catOf(t.category).label}</span>` : '',
    t.important && !t.done ? '<span class="tag warn">중요</span>' : '',
    t.due && !t.done ? `<span class="tag${t.due <= td ? ' warn' : ''}">${isSpan(t) ? `${md(t.start)}~${md(t.due)}` : t.due === td ? '오늘 마감' : '마감 ' + md(t.due)}</span>` : '',
  ].join('');
  return `<li data-id="${t.id}" class="${t.done ? 'done' : ''} ${justDone === t.id ? 'pop' : ''}" title="${t.done ? '눌러서 되돌리기' : '눌러서 완료'}"><span class="ck">✓</span><div class="t">${esc(t.text)}${tags ? `<div class="meta">${tags}</div>` : ''}</div></li>`;
}
const sortTodos = (a, b) => (a.done - b.done) || (b.important ? 1 : 0) - (a.important ? 1 : 0) || (a.order || 0) - (b.order || 0);

function renderTodo() {
  const now = new Date(), td = S.ymd(now);
  const list = D.todos.filter((t) => t.date === td).sort(sortTodos);
  const done = list.filter((t) => t.done).length;
  $('#cnt').textContent = page === 0 && list.length ? `${done}/${list.length}` : '';
  $('#prog').style.width = list.length ? (done / list.length * 100) + '%' : '0%';
  $('#list').innerHTML = list.length ? list.map((t) => todoLI(t, td)).join('') : '<div class="empty">오늘 할 일이 없어요. 아래에 바로 적어 보세요 ✏️</div>';
  const lim = S.addDays(td, 14);
  // 다가오는 할 일도 한 번 클릭으로 완료 (방금 끝낸 건 잠깐 남겨 둠)
  const recent = (t) => t.done && t.doneAt && Date.now() - t.doneAt < 8000;
  const dues = D.todos.filter((t) => (!t.done || recent(t)) && t.date > td && t.date <= lim).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(0, 8);
  $('#dues').innerHTML = dues.length ? '<h2>다가오는 할 일 · 마감 <small>눌러서 완료</small></h2><ul>' + dues.map((t) => {
    const dd = Math.round((S.parseYmd(t.date) - S.parseYmd(td)) / 86400000);
    return todoLI(t, td, dd);
  }).join('') + '</ul>' : '';
  const evs = S.upcoming(S.visibleEvents(D), now, 2, 3);
  $('#evs').innerHTML = evs.length ? '<h2>다음 일정</h2>' + evs.map((e) => {
    const day = e.occDate && e.occDate !== td ? '내일 ' : '';
    return `<div class="row"><span class="k">${day}${e.time || '종일'}</span><span class="x">${esc(e.title)}</span></div>`;
  }).join('') : '';
}

function renderCal() {
  const td = S.ymd(new Date()), first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  $('#mLabel').textContent = `${first.getFullYear()}년 ${first.getMonth() + 1}월`;
  const start = new Date(first); start.setDate(1 - first.getDay());
  const weeks = Math.ceil((first.getDay() + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7);
  let h = DOW.map((d) => `<div class="dow">${d}</div>`).join('');
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), ds = S.ymd(d);
    const evs = S.eventsOn(S.visibleEvents(D), ds), tds = D.todos.filter((t) => t.date === ds && !t.done && !isSpan(t));
    const spans = D.todos.filter((t) => isSpan(t) && !t.done && t.start <= ds && ds <= t.due);
    const cats = [...new Set(evs.map((e) => e.category))].slice(0, 3);
    const dots = cats.map((c) => `<i style="background:${S.catOf(c).color}"></i>`).join('') + (tds.length ? '<i class="td"></i>' : '');
    const sp = spans.length ? `<span class="span ${spans.some((t) => t.start === ds) || d.getDay() === 0 ? 'f' : ''} ${spans.some((t) => t.due === ds) || d.getDay() === 6 ? 'l' : ''}"></span>` : '';
    const cls = ['c', d.getMonth() !== first.getMonth() && 'o', d.getDay() === 0 && 'sun', ds === td && 't', ds === sel && 's'].filter(Boolean).join(' ');
    h += `<div class="${cls}" data-d="${ds}"><span class="n">${d.getDate()}</span><span class="dots">${dots}</span>${sp}</div>`;
  }
  $('#mgrid').innerHTML = h;
  // 선택한 날
  const d = S.parseYmd(sel), evs = S.eventsOn(S.visibleEvents(D), sel);
  const tds = D.todos.filter((t) => (t.date === sel && !isSpan(t)) || (isSpan(t) && t.start <= sel && sel <= t.due)).sort(sortTodos);
  $('#dayh').innerHTML = `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})${sel === td ? ' · 오늘' : ''}<span>일정 ${evs.length} · 할 일 ${tds.length}</span>`;
  $('#dayList').innerHTML = (evs.map((e) => `<li class="ev ${e.isDone ? 'done' : ''}"><span class="bar" style="background:${S.catOf(e.category).color}"></span><span class="tm">${e.time || '종일'}</span><div class="t">${esc(e.title)}${e.google ? ' <span class="tag">구글</span>' : ''}</div></li>`).join('')
    + tds.map((t) => todoLI(t, td)).join('')) || '<div class="empty">비어 있는 날이에요</div>';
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
async function toggle(id) {
  const t = D.todos.find((x) => x.id === id); if (!t) return;
  t.done = !t.done; t.doneAt = t.done ? Date.now() : null; justDone = t.done ? id : null;
  render();
  D.todos = await api.saveTodos(D.todos); setTimeout(() => (justDone = null), 400); render();
  setTimeout(render, 8500); // 다가오는 목록에서 끝낸 항목 정리
}
document.addEventListener('click', (e) => {
  if (window.swiped && Date.now() - window.swiped < 250) return; // 넘기기 직후 클릭 무시
  const li = e.target.closest('li[data-id]'); if (li) return toggle(li.dataset.id);
  const c = e.target.closest('.c[data-d]'); if (c) { sel = c.dataset.d; renderCal(); }
});
$('#mPrev').onclick = () => { cursor = new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1); renderCal(); };
$('#mNext').onclick = () => { cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1); renderCal(); };
$('#mToday').onclick = () => { cursor = new Date(); sel = S.ymd(cursor); renderCal(); };
$('#addIn').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing) return;
  const text = e.target.value.trim(); if (!text) return;
  e.target.value = '';
  D.todos.push({ id: S.uid(), text, date: S.ymd(new Date()), done: false, order: Date.now() });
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
api.onQuickShow(({ tail }) => {
  document.documentElement.style.setProperty('--tail', tail + 'px');
  sel = S.ymd(new Date()); cursor = new Date();
  api.getData().then((d) => { D = d; go(0); $('#p0').scrollTop = 0; });
  const c = $('.card'); c.style.animation = 'none'; void c.offsetWidth; c.style.animation = '';
});
api.getData().then((d) => { D = d; render(); });
setInterval(render, 60000);
