// 할 일 목록 컴포넌트 (할 일·일정·구글 일정 통일, 모두 체크 가능) + 오늘 탭
function itemTags(it, td) {
  const md = (s) => s.slice(5).replace('-', '/');
  return [
    it.category ? `<span class="tag cat" style="background:${S.catOf(it.category).color}">${S.catOf(it.category).label}</span>` : '',
    it.google ? '<span class="tag gtag">구글</span>' : '',
    it.repeat && it.repeat !== 'none' ? `<span class="tag">${S.REPEAT_LABEL[it.repeat]}</span>` : '',
    it.auto ? '<span class="tag">자동</span>' : '',
    it.important && !it.done ? '<span class="tag warn">중요</span>' : '',
    it.due && !it.done ? `<span class="tag${it.due <= td ? ' warn' : ''}"${it.span ? ' data-act="span" title="눌러서 기간 바꾸기"' : ''}>${it.span ? `기간 ${md(it.start)}~${md(it.due)}` : '마감 ' + md(it.due)}</span>` : '',
    it.carried && !it.done ? '<span class="tag">이월</span>' : '',
  ].join('');
}
const workRef = (it) => (it.k === 'td' ? 'td:' + it.id : 'ev:' + it.id);
function playBtn(it) {
  const w = App.d.work || {}, r = w.running, on = r && r.ref === workRef(it);
  if (it.done && !on) return '';
  return on ? `<button class="play on" data-act="timer" title="기록 멈추기">■ <span class="pt" data-since="${r.start}">${WorkStats.fmt(Date.now() - r.start, true)}</span></button>`
    : '<button class="play" data-act="timer" title="이 일에 쓰는 시간 기록 시작">▶</button>';
}
function itemRow(it, td) {
  const spent = window.WorkStats && App.d.work ? WorkStats.spentOn(App.d.work, workRef(it)) : 0;
  const tags = itemTags(it, td) + (spent >= 60000 ? `<span class="tag spent">⏱ ${WorkStats.fmt(spent)}</span>` : '');
  const tm = it.k === 'ev' ? `<span class="itm">${it.time || '종일'}${it.dur && it.time ? `<small>~${endHM(it.time, it.dur)}</small>` : ''}</span>`
    : it.time ? `<span class="itm tclk" data-act="time" title="눌러서 시간 바꾸기">${it.time}</span>` : '';
  const btns = it.k === 'td'
    ? `${!it.done && !it.time ? '<button class="ghost" data-act="time" title="세부 시간 정하기">⏰</button>' : ''}${it.span ? '<button class="ghost" data-act="span" title="기간 수정">✏️</button>' : !it.done ? '<button class="ghost" data-act="tomorrow" title="내일로 미루기">⏭</button>' : ''}<button class="ghost" data-act="del" title="지우기">🗑️</button>`
    : it.google ? '' : '<button class="ghost" data-act="edit" title="시간·반복 수정">✏️</button>';
  return `<li data-k="${it.k}" data-id="${it.id}" data-title="${esc(it.title)}" data-cat="${it.category || 'work'}" class="${it.done ? 'done' : ''}" title="${it.done ? '눌러서 되돌리기' : '눌러서 완료'}">
      <span class="ck" data-act="toggle">✓</span>${tm}
      <span class="tmain"><span class="text" ${it.k === 'td' ? 'title="더블클릭해서 수정"' : ''}>${esc(it.title)}</span>${tags || it.note ? `<span class="tmeta">${tags}${it.note ? `<span class="tnote" title="${esc(it.note)}">${esc(it.note)}</span>` : ''}</span>` : ''}</span>
      ${playBtn(it)}${btns}
    </li>`;
}
function todoListHTML(date) {
  const items = S.dayItems(App.d, date), td = today();
  return `<div class="todo-add"><input placeholder="할 일 추가 (Enter) · '3시 보고서', '1/5~1/9 출장'도 돼요" maxlength="120"><button class="small" data-act="add">추가</button></div>
    <ul class="todos">${items.map((it) => itemRow(it, td)).join('') || '<div class="empty">할 일이 없습니다</div>'}</ul>`;
}
// 체크 공통: 할 일·내 일정·구글 일정
async function toggleItemUI(k, id, ds) {
  const r = S.toggleItem(App.d, k, id, ds); if (!r) return;
  if (r === 'todos') await App.saveTodos();
  else if (r === 'events') await App.saveEvents();
  else { App.d.gEvents = await api.gcalDone(r.google, r.done); App.emit('events'); }
}
function mountTodoBox(el, getDate) {
  const render = () => {
    const prev = $('.todo-add input', el), keep = prev && document.activeElement === prev ? prev.value : null;
    el.innerHTML = todoListHTML(getDate());
    if (keep !== null) { const i = $('.todo-add input', el); i.value = keep; i.focus(); }
  };
  const add = () => {
    const inp = $('.todo-add input', el), text = inp.value.trim(); if (!text) return;
    inp.value = '';
    const p = (SmartParse.parse(text) || [])[0];
    if (p && p.span) { // '1/5~1/9 출장' → 기간
      App.d.todos.push({ id: S.uid(), text: p.title || text, date: p.start, start: p.start, due: p.due, time: p.time || undefined, done: false, order: Date.now(), category: p.catBy ? p.category : undefined, important: p.important || undefined });
      App.saveTodos(); toast(`${p.start.slice(5).replace('-', '/')} ~ ${p.due.slice(5).replace('-', '/')} · ${p.title || text} 추가`);
    } else if (p && p.time && (!p.repeat || p.repeat === 'none') && !p.dur) { // 시간만 있으면 시간 정한 할 일
      App.d.todos.push({ id: S.uid(), text: p.title || text, date: getDate(), time: p.time, done: false, order: Date.now(), category: p.catBy ? p.category : undefined });
      App.saveTodos(); toast(`${p.time} · ${p.title || text} 추가`);
    } else if (p && p.time) { // 반복·길이가 있으면 일정
      App.d.events.push({ id: S.uid(), title: p.title || text, date: getDate(), time: p.time, dur: p.dur || null, repeat: p.repeat || 'none', category: p.category || 'etc',
        remind: p.remind != null ? p.remind : 10, alarm: App.d.settings.defaultAlarm, doneDates: [] });
      App.saveEvents(); toast(`${p.time} · ${p.title || text} 추가`);
    } else {
      App.d.todos.push({ id: S.uid(), text, date: getDate(), done: false, order: Date.now(), category: p && p.catBy ? p.category : undefined });
      App.saveTodos();
    }
  };
  el.addEventListener('keydown', (e) => {
    if (e.target.matches('.todo-add input') && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); }
    if (e.target.matches('.text[contenteditable=true]') && e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
  });
  let textTimer = null;
  el.addEventListener('click', (e) => {
    if (e.target.dataset.act === 'add') return add();
    const li = e.target.closest('li[data-id]'); if (!li || e.target.closest('[contenteditable=true], .tpick')) return;
    const k = li.dataset.k, id = li.dataset.id, act = e.target.closest('[data-act]') ? e.target.closest('[data-act]').dataset.act : 'toggle';
    if (act === 'toggle') {
      // 제목 글자는 더블클릭(수정)과 구분하려고 잠깐 기다림
      if (e.target.closest('.text') && k === 'td') { clearTimeout(textTimer); textTimer = setTimeout(() => toggleItemUI(k, id, getDate()), 240); return; }
      return toggleItemUI(k, id, getDate());
    }
    if (act === 'timer') return Work.cmd('toggle', { ref: (k === 'td' ? 'td:' : 'ev:') + id, label: li.dataset.title, cat: li.dataset.cat });
    if (act === 'edit') { showTab('calendar'); Cal.select(getDate()); Cal.edit(id); return; }
    if (act === 'span') { const ds = getDate(); showTab('calendar'); Cal.select(ds); Cal.editTodo(id); return; }
    const t = App.d.todos.find((x) => x.id === id); if (!t) return;
    if (act === 'time') return pickTime(li, t);
    if (act === 'del') App.d.todos = App.d.todos.filter((x) => x !== t);
    if (act === 'tomorrow') { t.date = S.addDays(t.date < today() ? today() : t.date, 1); t.carried = false; toast('내일로 옮겼어요'); }
    App.saveTodos();
  });
  // 할 일 세부 시간: 줄 안에서 바로 시간 고르기 (비우면 시간 없음)
  function pickTime(li, t) {
    if ($('.tpick', li)) return;
    const box = document.createElement('span'); box.className = 'tpick';
    const nx = new Date(Date.now() + 3600000), def = t.time || `${S.pad(nx.getHours())}:00`;
    box.innerHTML = `<input type="time" value="${def}" step="300"><button class="small primary" data-t="ok">확인</button>${t.time ? '<button class="small ghost" data-t="clr">시간 빼기</button>' : ''}`;
    $('.tmain', li).after(box);
    const inp = $('input', box); inp.focus(); try { inp.showPicker(); } catch {}
    let closed = false;
    const done = (v) => {
      if (closed) return; closed = true;
      if (v === undefined) return render();
      t.time = v || undefined; delete t.lastNotified;
      App.saveTodos(); toast(v ? `${v}에 하기로 했어요 · 그때 알려줄게요 ⏰` : '시간을 뺐어요');
    };
    box.addEventListener('click', (e) => { e.stopPropagation(); const k = e.target.dataset.t; if (k === 'ok') done(inp.value); if (k === 'clr') done(''); });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); done(inp.value); } if (e.key === 'Escape') { e.stopPropagation(); done(undefined); } });
    box.addEventListener('focusout', () => setTimeout(() => { if (!box.contains(document.activeElement)) done(inp.value === (t.time || '') || (!t.time && inp.value === def) ? undefined : inp.value); }, 150));
  }
  el.addEventListener('dblclick', (e) => {
    const span = e.target.closest('li[data-k=td] .text'); if (!span) return;
    clearTimeout(textTimer);
    span.contentEditable = 'true'; span.focus();
    document.getSelection().selectAllChildren(span);
    span.addEventListener('blur', () => {
      const t = App.d.todos.find((x) => x.id === span.closest('li').dataset.id), v = span.textContent.trim();
      span.contentEditable = 'false';
      if (t && v && v !== t.text) { t.text = v; App.saveTodos(); } else render();
    }, { once: true });
  });
  App.on('todos', render); App.on('events', render);
  let lastRun = ''; App.on('work', () => { const r = (App.d.work || {}).running, k = r ? r.ref + r.start : ''; if (k !== lastRun) { lastRun = k; render(); } });
  return render;
}

// ---------- 오늘 탭 ----------
const renderTodayTodos = mountTodoBox($('#todayTodos'), today);
// 다가오는 항목(2주): 할 일 + 반복 아닌 일정
function upcomingItems(d, days = 14) {
  const out = [];
  for (let i = 1; i <= days; i++) {
    const ds = S.addDays(d, i);
    for (const it of S.dayItems(App.d, ds)) if (!it.done && (!it.span || it.start === ds) && (it.k === 'td' || !it.repeat || it.repeat === 'none')) out.push({ ...it, ds, dd: i });
  }
  return out;
}
function renderToday() {
  const d = today(), all = S.dayItems(App.d, d), items = all.filter((t) => S.countsOn(t, d)), done = items.filter((t) => t.done).length;
  $('#todayTitle').textContent = fmtDate(d);
  $('#todaySub').textContent = items.length ? `할 일 ${items.length - done}개 남음` : all.length ? '기간으로 잡아 둔 일이 진행 중이에요' : '오늘은 비어 있어요';
  $('#todayProgressText').textContent = items.length ? `${done} / ${items.length} 완료` : '';
  $('#todayProgress').style.width = items.length ? (done / items.length * 100) + '%' : '0%';
  const past = App.d.todos.filter((t) => !t.done && S.todoLastDay(t) < d);
  const n = $('#carryNotice'); n.hidden = !past.length;
  if (past.length) n.innerHTML = `<span>지난 날 완료하지 못한 할 일 ${past.length}개</span><button class="small" id="carryBtn">오늘로 가져오기</button>`;
  renderTodayTodos();
  const up = upcomingItems(d).slice(0, 12);
  const ub = $('#todayUpcoming'); ub.hidden = !up.length;
  ub.innerHTML = up.length ? `<h3>다가오는 할 일 <small>2주 · 눌러서 완료</small></h3>` + up.map((it) => `
    <div class="up" data-d="${it.ds}" data-k="${it.k}" data-id="${it.id}"><span class="ck" data-act="toggle">✓</span><span class="dday ${it.dd <= 1 ? 'warn' : ''}">D-${it.dd}</span>
      <span class="ut">${it.time ? `<b>${it.time}</b> ` : ''}${esc(it.title)}</span>${it.category ? `<span class="tag cat" style="background:${S.catOf(it.category).color}">${S.catOf(it.category).label}</span>` : ''}
      <span class="muted">${it.span ? `${it.start.slice(5).replace('-', '/')}~${it.due.slice(5).replace('-', '/')}` : it.ds.slice(5).replace('-', '/') + (it.due === it.ds ? ' 마감' : '')}</span></div>`).join('') : '';
  const f = App.d.focus;
  $('#todayFocusCount').textContent = `오늘 ${f.todayCount}회 완료`;
  $('#todayFocusBtn').textContent = f.state === 'idle' ? `${App.d.settings.focusMin}분 집중 시작` : '진행 중 · 중지';
  $('#todayStats').innerHTML = statBars(App.d.pet);
}
$('#todayUpcoming').addEventListener('click', (e) => {
  const r = e.target.closest('.up'); if (!r) return;
  if (e.target.closest('.ck')) { toggleItemUI(r.dataset.k, r.dataset.id, r.dataset.d); toast('완료했어요 ✨'); return; }
  showTab('calendar'); Cal.select(r.dataset.d);
});
$('#carryNotice').addEventListener('click', (e) => {
  if (e.target.id !== 'carryBtn') return;
  App.d.todos.forEach((t) => { if (!t.done && S.todoLastDay(t) < today()) { t.date = today(); t.carried = true; } });
  App.saveTodos();
});
$('#todayAddEvent').onclick = () => { Cal.select(today()); Cal.resetForm(); showTab('calendar'); $('#fTitle').focus(); };
$('#todayFocusBtn').onclick = () => api.focus(App.d.focus.state === 'idle' ? 'focus' : 'stop');
$('#todayFocusGo').onclick = () => showTab('focus');
$('#todayPetCard').onclick = () => showTab('pet');
['todos', 'events', 'pet', 'focus', 'tab:today'].forEach((n) => App.on(n, () => App.tab === 'today' && renderToday()));

setInterval(() => { for (const el of document.querySelectorAll('.play.on .pt')) el.textContent = WorkStats.fmt(Date.now() - Number(el.dataset.since), true); }, 1000);
