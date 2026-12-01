// 큰 달력 (월/주) + 날짜 상세 + 일정 폼
const Cal = (() => {
  let view = 'month', sel = today(), cursor = S.parseYmd(today()), editingId = null;

  $('#fCat').innerHTML = S.CATEGORIES.map((c) => `<option value="${c.id}">${c.label}</option>`).join('');
  // 보기: 내 일정 / 구글 / 둘 다
  const srcSeg = $('#calSrc');
  const paintSrc = () => { const v = App.d.settings.calSource || 'both'; srcSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.s === v)); };
  srcSeg.addEventListener('click', (e) => {
    const s = e.target.dataset.s; if (!s) return;
    if (s !== 'mine' && !((App.d.settings.gcal || {}).urls || []).length) { toast('설정 → 구글 캘린더에서 먼저 연결해 주세요'); showTab('settings'); return; }
    api.saveSettings({ calSource: s }).then((v) => { App.d.settings = v; paintSrc(); App.emit('events'); });
  });
  App.on('settings', paintSrc);
  $('#calLegend').innerHTML = S.CATEGORIES.map((c) => `<span><i style="background:${c.color}"></i>${c.label}</span>`).join('') + '<span class="lg-todo">⚑ 마감 할 일</span>';

  function chip(e) {
    const c = S.catOf(e.category).color, showTime = view === 'week' && e.time;
    return `<span class="chip ${e.isDone ? 'done' : ''}" data-ev="${e.id}" title="${e.time ? e.time + ' ' : ''}${esc(e.title)}" style="background:color-mix(in srgb, ${c} 14%, transparent);box-shadow:inset 2px 0 0 ${c}">${e.google ? '<i class="g">G</i>' : ''}${showTime ? `<b>${e.time}</b>` : ''}${esc(e.title)}</span>`;
  }
  function todoChip(t) {
    if (t.gap) return '<span class="chip span gap">&nbsp;</span>';
    if (t.seg) return spanChip(t);
    const c = S.catOf(t.category).color;
    return `<span class="chip todo ${t.done ? 'done' : ''} ${t.due === t.date ? 'due' : ''}" data-td="${t.id}" title="할 일${t.due ? ' · 마감 ' + t.due.slice(5).replace('-', '/') : ''} · ${esc(t.text)}" style="border-color:${c}"><i>${t.done ? '✓' : t.due === t.date ? '⚑' : '·'}</i>${esc(t.text)}</span>`;
  }
  const isSpan = (t) => t.start && t.due && t.start < t.due;
  // 기간 할 일은 시작~끝 모든 칸에 이어진 막대로, 나머지는 해당 날짜에
  // 한 주(7칸) 안에서 기간 막대가 같은 줄에 오도록 줄 번호를 매김
  let lanes = { map: {}, n: 0 };
  function layoutWeek(days) {
    const a = days[0], b = days[days.length - 1];
    const sp = App.d.todos.filter((t) => isSpan(t) && t.start <= b && t.due >= a)
      .sort((x, y) => (x.start < y.start ? -1 : x.start > y.start ? 1 : x.due > y.due ? -1 : 1));
    const ends = [], map = {};
    for (const t of sp) { let l = ends.findIndex((e) => e < t.start); if (l < 0) l = ends.length; ends[l] = t.due; map[t.id] = l; }
    lanes = { map, n: ends.length };
  }
  const todosOn = (ds) => {
    const slots = Array.from({ length: lanes.n }, () => ({ gap: true }));
    for (const t of App.d.todos) if (isSpan(t) && t.start <= ds && ds <= t.due && lanes.map[t.id] != null) slots[lanes.map[t.id]] = { ...t, seg: ds };
    while (slots.length && slots[slots.length - 1].gap) slots.pop();
    const one = App.d.todos.filter((t) => !isSpan(t) && t.date === ds).sort((a, b) => a.done - b.done);
    return [...slots, ...one];
  };
  function spanChip(t) {
    const ds = t.seg, c = S.catOf(t.category).color, first = ds === t.start, last = ds === t.due;
    const label = first || S.parseYmd(ds).getDay() === 0 || (view === 'week' && ds === weekStartOf(sel));
    const cls = ['chip', 'span', first && 'first', last && 'last', t.done && 'done'].filter(Boolean).join(' ');
    return `<span class="${cls}" data-td="${t.id}" title="${t.start.slice(5).replace('-', '/')} ~ ${t.due.slice(5).replace('-', '/')} · ${esc(t.text)}" style="background:color-mix(in srgb, ${c} 26%, transparent);box-shadow:inset 0 -2px 0 ${c}">${label ? esc(t.text) : '&nbsp;'}${last && !label ? '' : ''}</span>`;
  }
  const weekStartOf = (ds) => { const d = S.parseYmd(ds); d.setDate(d.getDate() - d.getDay()); return S.ymd(d); };
  function todoCount(ds) {
    const t = App.d.todos.filter((x) => x.date === ds && !isSpan(x)); if (!t.length) return '';
    return `<span class="tc">${t.filter((x) => x.done).length}/${t.length}</span>`;
  }
  function renderGrid() {
    const tdy = today();
    if (view === 'month') {
      const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
      $('#calLabel').textContent = `${first.getFullYear()}년 ${first.getMonth() + 1}월`;
      const start = new Date(first); start.setDate(1 - first.getDay());
      const weeks = Math.ceil((first.getDay() + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7);
      let h = DOW.map((d) => `<div class="dow">${d}</div>`).join('');
      for (let i = 0; i < weeks * 7; i++) {
        const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), ds = S.ymd(d);
        if (i % 7 === 0) layoutWeek(Array.from({ length: 7 }, (_, k) => S.ymd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + k))));
        const MAXC = document.body.classList.contains('cal-big') ? 6 : 3;
        const evs = [...todosOn(ds).map((t) => ({ todo: t })), ...S.eventsOn(S.visibleEvents(App.d), ds)], shown = evs.slice(0, MAXC);
        const cls = ['cell', d.getMonth() !== first.getMonth() && 'other', ds === tdy && 'today', ds === sel && 'sel'].filter(Boolean).join(' ');
        h += `<div class="${cls}" data-d="${ds}"><span class="num">${d.getDate()}</span>${todoCount(ds)}
          ${shown.map((e) => (e.todo ? todoChip(e.todo) : chip(e))).join('')}${evs.length > MAXC ? `<span class="chip-more">+${evs.length - MAXC}개 더</span>` : ''}</div>`;
      }
      $('#calGrid').innerHTML = `<div class="mgrid">${h}</div>`;
    } else {
      const s = S.parseYmd(sel); s.setDate(s.getDate() - s.getDay());
      const e = new Date(s); e.setDate(e.getDate() + 6);
      $('#calLabel').textContent = `${s.getMonth() + 1}/${s.getDate()} ~ ${e.getMonth() + 1}/${e.getDate()}`;
      let h = '';
      layoutWeek(Array.from({ length: 7 }, (_, k) => S.ymd(new Date(s.getFullYear(), s.getMonth(), s.getDate() + k))));
      for (let i = 0; i < 7; i++) {
        const d = new Date(s.getFullYear(), s.getMonth(), s.getDate() + i), ds = S.ymd(d);
        const cls = ['wcol', ds === tdy && 'today', ds === sel && 'sel'].filter(Boolean).join(' ');
        h += `<div class="${cls}" data-d="${ds}"><div class="wh">${DOW[i]}<b>${d.getDate()}</b></div>${todoCount(ds)}
          ${todosOn(ds).map(todoChip).join('')}${S.eventsOn(S.visibleEvents(App.d), ds).map(chip).join('')}</div>`;
      }
      $('#calGrid').innerHTML = `<div class="wgrid">${h}</div>`;
    }
  }
  function renderDay() {
    $('#dayTitle').textContent = fmtDate(sel) + (sel === today() ? ' · 오늘' : '');
    const evs = S.eventsOn(S.visibleEvents(App.d), sel);
    $('#dayEvents').innerHTML = evs.length ? evs.map((e) => `
      <div class="ev ${e.isDone ? 'done' : ''}" data-id="${e.id}">
        <span class="bar" style="background:${S.catOf(e.category).color}"></span>
        <input type="checkbox" data-act="done" ${e.isDone ? 'checked' : ''}>
        <span class="time">${e.time || '종일'}${e.dur ? `<small>~${endHM(e.time, e.dur)}</small>` : ''}</span>
        <span class="title">${esc(e.title)}${e.google ? '<span class="tag gtag">구글</span>' : ''}${e.auto ? '<span class="tag">자동</span>' : ''}
          ${e.repeat && e.repeat !== 'none' ? `<span class="tag">${S.REPEAT_LABEL[e.repeat]}</span>` : ''}
          ${!e.google && (e.alarm || App.d.settings.defaultAlarm) === 'strong' && e.time ? '<span class="tag">알람</span>' : ''}</span>
      </div>`).join('') : '<div class="empty">일정이 없습니다</div>';
    renderDayTodos();
    if (!editingId) $('#fDate').value = sel;
  }
  const renderDayTodos = mountTodoBox($('#dayTodos'), () => sel);
  function render() { if (App.tab !== 'calendar') return; renderGrid(); renderDay(); }

  function select(ds) {
    sel = ds; const d = S.parseYmd(ds);
    if (view === 'month' && (d.getMonth() !== cursor.getMonth() || d.getFullYear() !== cursor.getFullYear())) cursor = new Date(d.getFullYear(), d.getMonth(), 1);
    if (!editingId) $('#fDate').value = ds;
    render();
  }
  function resetForm() {
    editingId = null; $('#evForm').reset();
    $('#fDate').value = sel; $('#fRemind').value = '10'; $('#fAlarm').value = App.d.settings.defaultAlarm; $('#fCat').value = 'personal';
    $('#formTitle').textContent = '새 일정'; $('#fSubmit').textContent = '추가'; $('#fDur').value = '';
    $('#fCancel').hidden = true; $('#fDelete').hidden = true;
  }
  function edit(id) {
    const ev = App.d.events.find((x) => x.id === id); if (!ev) { if (String(id).startsWith('g')) toast('구글 캘린더 일정은 구글에서 수정해 주세요'); return; }
    editingId = id;
    $('#fTitle').value = ev.title; $('#fDate').value = ev.date; $('#fTime').value = ev.time || '';
    $('#fRepeat').value = ev.repeat || 'none'; $('#fCat').value = ev.category || 'etc';
    $('#fRemind').value = String(ev.remind || 0); $('#fDur').value = ev.dur ? String(ev.dur) : ''; $('#fAlarm').value = ev.alarm || App.d.settings.defaultAlarm;
    $('#formTitle').textContent = '일정 수정'; $('#fSubmit').textContent = '저장';
    $('#fCancel').hidden = false; $('#fDelete').hidden = false;
    $('#fTitle').focus();
  }

  $('#calGrid').addEventListener('click', (e) => {
    const c = e.target.closest('[data-d]'); if (!c) return;
    select(c.dataset.d);
    if (document.body.classList.contains('cal-big')) $('.day-panel').classList.add('open');
    const ch = e.target.closest('[data-ev]'); if (ch) edit(ch.dataset.ev);
  });
  $('#calGrid').addEventListener('dblclick', (e) => { if (e.target.closest('[data-d]') && !e.target.closest('[data-ev]')) { resetForm(); $('#fTitle').focus(); } });
  $('#dayEvents').addEventListener('click', (e) => {
    const row = e.target.closest('.ev'); if (!row) return;
    const ev = App.d.events.find((x) => x.id === row.dataset.id);
    if (!ev) { e.target.checked = false; return toast('구글 캘린더 일정은 구글에서 수정해 주세요'); }
    if (e.target.dataset.act === 'done') {
      ev.doneDates = ev.doneDates || [];
      if (e.target.checked) ev.doneDates.push(sel); else ev.doneDates = ev.doneDates.filter((x) => x !== sel);
      App.saveEvents();
    } else edit(ev.id);
  });
  $('#calPrev').onclick = () => { if (view === 'month') cursor.setMonth(cursor.getMonth() - 1); else sel = S.addDays(sel, -7); render(); };
  $('#calNext').onclick = () => { if (view === 'month') cursor.setMonth(cursor.getMonth() + 1); else sel = S.addDays(sel, 7); render(); };
  $('#calToday').onclick = () => { cursor = S.parseYmd(today()); select(today()); };
  $('#calView').addEventListener('click', (e) => {
    const v = e.target.dataset.v; if (!v) return; view = v;
    $$('#calView button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    cursor = S.parseYmd(sel); render();
  });
  // 크게 보기: 사이드바·상세 패널을 접고 달력이 창 전체를 사용
  function setBig(on) {
    document.body.classList.toggle('cal-big', on); $('#calExpand').classList.toggle('on', on);
    $('#calExpand').textContent = on ? '기본 보기' : '크게 보기'; $('.day-panel').classList.remove('open'); render();
  }
  $('#calExpand').onclick = () => setBig(!document.body.classList.contains('cal-big'));
  $('#dayClose').onclick = () => $('.day-panel').classList.remove('open');
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !document.body.classList.contains('cal-big') || !$('#smartModal').hidden) return;
    if ($('.day-panel').classList.contains('open')) $('.day-panel').classList.remove('open'); else setBig(false);
  });
  App.on('tab:today', () => document.body.classList.contains('cal-big') && setBig(false));
  $('#fCancel').onclick = resetForm;
  $('#fDelete').onclick = () => {
    const ev = App.d.events.find((x) => x.id === editingId); if (!ev) return;
    if (!confirm(`"${ev.title}" 일정을 삭제할까요?${ev.repeat && ev.repeat !== 'none' ? '\n(반복 일정 전체가 삭제돼요)' : ''}`)) return;
    App.d.events = App.d.events.filter((x) => x !== ev); resetForm(); App.saveEvents(); toast('삭제했어요');
  };
  $('#evForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = { title: $('#fTitle').value.trim(), date: $('#fDate').value, time: $('#fTime').value, repeat: $('#fRepeat').value,
      category: $('#fCat').value, remind: Number($('#fRemind').value), alarm: $('#fAlarm').value, dur: $('#fDur').value ? Number($('#fDur').value) : null };
    if (!v.title || !v.date) return;
    if (editingId) Object.assign(App.d.events.find((x) => x.id === editingId), v, { lastNotified: null, lastReminded: null });
    else App.d.events.push({ id: S.uid(), ...v, doneDates: [] });
    toast(editingId ? '수정했어요' : '일정을 추가했어요');
    sel = v.date; resetForm(); App.saveEvents();
  });
  ['events', 'todos', 'settings', 'tab:calendar'].forEach((n) => App.on(n, render));
  return { select, edit, resetForm, render };
})();
