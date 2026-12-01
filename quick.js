// 캐릭터 한 번 클릭 → 간단 할 일 체크리스트 팝업
const S = Shared, $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const md = (ds) => ds.slice(5).replace('-', '/').replace(/^0/, '');
let D = { todos: [], events: [] };

function render() {
  const now = new Date(), td = S.ymd(now);
  $('#title').textContent = `오늘 할 일 · ${now.getMonth() + 1}/${now.getDate()} (${DOW[now.getDay()]})`;
  const list = D.todos.filter((t) => t.date === td).sort((a, b) => (a.done - b.done) || (b.important ? 1 : 0) - (a.important ? 1 : 0) || (a.order || 0) - (b.order || 0));
  const done = list.filter((t) => t.done).length;
  $('#cnt').textContent = list.length ? `${done}/${list.length}` : '';
  $('#prog').style.width = list.length ? (done / list.length * 100) + '%' : '0%';
  $('#list').innerHTML = list.length ? list.map((t) => {
    const span = t.start && t.due && t.start < t.due;
    const tags = [
      t.category ? `<span class="tag cat" style="background:${S.catOf(t.category).color}">${S.catOf(t.category).label}</span>` : '',
      t.important && !t.done ? '<span class="tag warn">중요</span>' : '',
      t.due && !t.done ? `<span class="tag${t.due <= td ? ' warn' : ''}">${span ? `${md(t.start)}~${md(t.due)}` : t.due === td ? '오늘 마감' : '마감 ' + md(t.due)}</span>` : '',
    ].join('');
    return `<li data-id="${t.id}" class="${t.done ? 'done' : ''}"><input type="checkbox" ${t.done ? 'checked' : ''}><div class="t">${esc(t.text)}${tags ? `<div class="meta">${tags}</div>` : ''}</div></li>`;
  }).join('') : '<div class="empty">오늘 할 일이 없어요. 아래에 바로 적어 보세요 ✏️</div>';

  // 다가오는 마감 (2주)
  const lim = S.addDays(td, 14);
  const dues = D.todos.filter((t) => !t.done && t.date > td && t.date <= lim).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 4);
  $('#dues').innerHTML = dues.length ? '<h2>다가오는 할 일 · 마감</h2>' + dues.map((t) => {
    const dd = Math.round((S.parseYmd(t.date) - S.parseYmd(td)) / 86400000);
    return `<div class="row"><span class="k ${dd <= 1 ? 'warn' : ''}">D-${dd}</span><span class="x">${esc(t.text)}</span></div>`;
  }).join('') : '';

  // 다음 일정
  const evs = S.upcoming(D.events, now, 2, 3);
  $('#evs').innerHTML = evs.length ? '<h2>다음 일정</h2>' + evs.map((e) => {
    const day = e.occDate && e.occDate !== td ? '내일 ' : '';
    return `<div class="row"><span class="k">${day}${e.time || '종일'}</span><span class="x">${esc(e.title)}</span></div>`;
  }).join('') : '';
}

async function save() { D.todos = await api.saveTodos(D.todos); render(); }

$('#list').addEventListener('click', (e) => {
  const li = e.target.closest('li'); if (!li) return;
  const t = D.todos.find((x) => x.id === li.dataset.id); if (!t) return;
  t.done = e.target.matches('input') ? e.target.checked : !t.done;
  t.doneAt = t.done ? Date.now() : null;
  save();
});
$('#addIn').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing) return;
  const text = e.target.value.trim(); if (!text) return;
  e.target.value = '';
  D.todos.push({ id: S.uid(), text, date: S.ymd(new Date()), done: false, order: Date.now() });
  save();
});
$('#close').onclick = () => api.quickClose();
$('#full').onclick = () => { api.openPanel('today'); api.quickClose(); };
$('#smart').onclick = () => { api.openPanel('smart'); api.quickClose(); };
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') api.quickClose(); });

api.onTodos((v) => { D.todos = v; render(); });
api.onEvents((v) => { D.events = v; render(); });
api.onQuickShow(({ tail }) => {
  document.documentElement.style.setProperty('--tail', tail + 'px');
  api.getData().then((d) => { D = d; render(); $('main').scrollTop = 0; });
  const c = $('.card'); c.style.animation = 'none'; void c.offsetWidth; c.style.animation = '';
});
api.getData().then((d) => { D = d; render(); });
setInterval(render, 60000);
