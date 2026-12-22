// 업무 시간 탭: 출근·퇴근, 지금 기록 중인 일, 오늘 타임라인·기록, 분류·항목별 합계, 이번 주
(() => {
  const WS = window.WorkStats;
  const work = () => App.d.work || {};
  const catOpts = (sel) => S.CATEGORIES.map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${c.label}</option>`).join('');
  $('#wCat').innerHTML = catOpts('work'); $('#waC').innerHTML = catOpts('work');
  $('#wsGoal').innerHTML = [2, 3, 4, 5, 6, 7, 8, 9, 10].map((h) => `<option value="${h * 60}">${h}시간</option>`).join('');
  const cmd = async (c, arg) => { App.d.work = await api.workCmd(c, arg); App.emit('work'); return App.d.work; };
  const toMs = (ds, hhmm) => { const [h, m] = hhmm.split(':').map(Number); return WS.dayStart(ds) + (h * 60 + m) * 60000; };

  function renderNow() {
    const w = work(), now = Date.now();
    $('#workLive').hidden = !w.running;
    if (App.tab !== 'work') return;
    // 출근
    const day = (w.shifts || {})[today()] || {};
    if (w.shift) { $('#wShiftLabel').textContent = `출근 ${WS.hm(w.shift.in)} · 근무 ${WS.fmt(Math.max(0, now - w.shift.in))}`; $('#wShiftSub').textContent = `퇴근 예정 ${App.d.settings.workEnd || '18:00'}`; $('#wClock').textContent = '퇴근하기'; $('#wClock').className = ''; }
    else { $('#wShiftLabel').textContent = day.out ? `오늘 퇴근 ${WS.hm(day.out)}` : '아직 출근 전'; $('#wShiftSub').textContent = day.in ? `출근 ${WS.hm(day.in)} · 근무 ${WS.fmt((day.out || now) - day.in)}` : '출근하면 근무 시간이 기록돼요'; $('#wClock').textContent = '출근하기'; $('#wClock').className = 'primary'; }
    // 기록 중
    const r = w.running, p = w.paused, box = $('#wRun');
    box.classList.toggle('on', !!(r || p)); box.classList.toggle('paused', !r && !!p);
    if (r) box.innerHTML = `<span class="dot"></span><div class="lb"><b>${esc(r.label)}</b><span class="muted">${S.catOf(r.cat).label} · ${WS.hm(r.start)}부터</span></div><span class="clk">${WS.fmt(now - r.start, true)}</span><button id="wStop">■ 멈추기</button>`;
    else if (p) box.innerHTML = `<span class="dot"></span><div class="lb"><b>${esc(p.label)}</b><span class="muted">자리 비움으로 잠깐 멈춤 · 돌아오면 이어서 기록해요</span></div><button class="primary" id="wResume">▶ 지금 이어서</button>`;
    $('#wStart').style.display = r ? 'none' : '';
  }
  function render() {
    renderNow();
    if (App.tab !== 'work') return;
    const w = work(), now = Date.now(), td = today(), list = WS.onDay(w, td, now), tot = WS.total(list);
    const goal = (App.d.settings.workGoal || 480) * 60000;
    $('#wSub').textContent = `${fmtDate(td)} · 이번 달 ${WS.fmt(monthTotal(w, now))}`;
    $('#wTotal').textContent = WS.fmt(tot);
    $('#wGoalTxt').textContent = `목표 ${WS.fmt(goal)} · ${Math.min(100, Math.round(tot / goal * 100))}%`;
    $('#wGoalBar').style.width = Math.min(100, tot / goal * 100) + '%';
    const cats = WS.byCat(list), maxC = Math.max(1, ...cats.map((c) => c.ms));
    $('#wCats').innerHTML = cats.map((c) => `<div class="r"><span>${S.catOf(c.key).label}</span><i style="width:${Math.max(3, c.ms / maxC * 100)}%;background:${S.catOf(c.key).color}"></i><b>${WS.fmt(c.ms)}</b></div>`).join('') || '<p class="muted">아직 기록이 없어요</p>';
    $('#wTasks').innerHTML = WS.byTask(list).slice(0, 8).map((t) => `<div class="r"><i class="tag cat" style="background:${S.catOf(t.cat).color}">${S.catOf(t.cat).label}</i><span>${esc(t.label)}</span><small>${t.n}번</small><b>${WS.fmt(t.ms)}</b></div>`).join('') || '<p class="muted">할 일 옆 ▶를 눌러 시작해 보세요</p>';
    // 타임라인: 기록이 있는 범위 (최소 8시~20시)
    const shift = (w.shifts || {})[td] || {}, base = WS.dayStart(td);
    const hrs = list.flatMap((x) => [(x.s - base) / 3600000, (x.e - base) / 3600000]).concat(shift.in ? [(shift.in - base) / 3600000] : []);
    const h0 = Math.max(0, Math.min(8, Math.floor(Math.min(...hrs, 24)))), h1 = Math.min(24, Math.max(20, Math.ceil(Math.max(...hrs, 0))));
    const X = (t) => (((t - base) / 3600000 - h0) / (h1 - h0) * 100).toFixed(3) + '%';
    let tl = '';
    if (shift.in) tl += `<div class="sh" style="left:${X(shift.in)};right:calc(100% - ${X(shift.out || (w.shift ? now : shift.in))})"></div>`;
    for (const x of list) tl += `<div class="b ${x.live ? 'live' : ''}" title="${WS.hm(x.s)}–${WS.hm(x.e)} ${esc(x.label)}" style="left:${X(x.s)};width:calc(${X(x.e)} - ${X(x.s)});background:${S.catOf(x.cat).color}"></div>`;
    for (let hh = h0; hh <= h1; hh += h1 - h0 > 12 ? 3 : 2) tl += `<span class="tk" style="left:${((hh - h0) / (h1 - h0) * 100)}%">${hh}시</span>`;
    if (now > base && now < base + 86400000) tl += `<div class="nowl" style="left:${X(now)}"></div>`;
    $('#wTl').innerHTML = tl;
    $('#wTlNote').textContent = list.length ? `기록 ${list.length}개` : '';
    if (!$('#wList .edit')) $('#wList').innerHTML = list.slice().reverse().map((x) => `<li data-id="${x.id}"><i class="ci" style="background:${S.catOf(x.cat).color}"></i><span class="tm">${WS.hm(x.s)} – ${x.live ? '지금' : WS.hm(x.e)}</span><span class="lb">${esc(x.label)}</span><span class="du">${WS.fmt(x.ms)}</span>${x.live ? '' : '<button class="ghost" data-w="edit" title="고치기">✏️</button><button class="ghost" data-w="del" title="지우기">🗑️</button>'}</li>`).join('') || '<li class="muted">오늘 기록이 없어요</li>';
    // 이번 주
    const wk = WS.days(w, td, 7, now), maxW = Math.max(goal, ...wk.map((d) => d.ms));
    const wkTot = wk.reduce((a, d) => a + d.ms, 0), worked = wk.filter((d) => d.ms > 0).length;
    $('#wWeekTxt').textContent = `합계 ${WS.fmt(wkTot)}${worked ? ` · 하루 평균 ${WS.fmt(wkTot / worked)}` : ''}`;
    $('#wWeek').innerHTML = wk.map((d) => { const dt = S.parseYmd(d.ds); return `<div class="c ${d.ds === td ? 't' : ''}" title="${d.ds} ${WS.fmt(d.ms)}"><em>${d.ms ? (d.ms / 3600000).toFixed(1) + 'h' : ''}</em><div class="bw"><i style="height:${d.ms / maxW * 100}%"></i></div><span>${'일월화수목금토'[dt.getDay()]}</span></div>`; }).join('') + `<div class="goal" style="bottom:${20 + goal / maxW * 110}px" title="목표 ${WS.fmt(goal)}"></div>`;
    // 설정
    const s = App.d.settings;
    if (document.activeElement && document.activeElement.closest('.w-set')) return;
    $('#wsGoal').value = s.workGoal || 480; $('#wsEnd').value = s.workEnd || '18:00'; $('#wsIdle').value = s.workIdleMin != null ? s.workIdleMin : 10; $('#wsBreak').value = s.workBreakMin != null ? s.workBreakMin : 90;
    $('#wsAuto').checked = s.workAutoClock !== false; $('#wsReward').checked = s.workRewards !== false;
  }
  function monthTotal(w, now) { const d = new Date(now), first = WS.ymd(new Date(d.getFullYear(), d.getMonth(), 1)); return WS.days(w, today(), d.getDate(), now).filter((x) => x.ds >= first).reduce((a, x) => a + x.ms, 0); }

  $('#wClock').onclick = () => cmd(work().shift ? 'clockOut' : 'clockIn');
  const go = () => { const l = $('#wLabel').value.trim(); if (!l) { $('#wLabel').focus(); return toast('무슨 일을 하는지 적어 주세요'); } cmd('start', { label: l, cat: $('#wCat').value }); $('#wLabel').value = ''; };
  $('#wGo').onclick = go;
  $('#wLabel').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) go(); });
  $('#wRun').addEventListener('click', (e) => { if (e.target.id === 'wStop') cmd('stop'); if (e.target.id === 'wResume') { const p = work().paused; if (p) cmd('start', p); } });
  $('#wCsv').onclick = async () => { if (await api.workCsv()) toast('엑셀에서 열 수 있는 CSV로 저장했어요'); };
  $('#waGo').onclick = () => {
    const s = $('#waS').value, e = $('#waE').value, l = $('#waL').value.trim();
    if (!s || !e || !l) return toast('시작·끝 시간과 항목을 적어 주세요');
    const a = toMs(today(), s), b = toMs(today(), e);
    if (b <= a) return toast('끝 시간이 시작보다 늦어야 해요');
    cmd('add', { start: a, end: b, label: l, cat: $('#waC').value }); $('#waL').value = ''; toast('기록을 추가했어요');
  };
  $('#wList').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-id]'), k = e.target.dataset.w; if (!li || !k) return;
    const id = li.dataset.id, x = (work().sessions || []).find((s) => s.id === id); if (!x) return;
    if (k === 'del') { cmd('del', id); toast('기록을 지웠어요'); }
    if (k === 'edit') {
      li.classList.add('edit');
      li.innerHTML = `<input type="time" class="es" value="${WS.hm(x.start)}"><span class="muted">–</span><input type="time" class="ee" value="${WS.hm(x.end)}"><input class="el grow" value="${esc(x.label)}" maxlength="80"><select class="ec">${catOpts(x.cat)}</select><button class="primary" data-w="save">저장</button><button data-w="cancel">취소</button>`;
    }
    if (k === 'cancel') render();
    if (k === 'save') {
      const ds = WS.ymd(new Date(x.start)), a = toMs(ds, li.querySelector('.es').value), b = toMs(ds, li.querySelector('.ee').value);
      if (b <= a) return toast('끝 시간이 시작보다 늦어야 해요');
      cmd('edit', { id, patch: { start: a, end: b, label: li.querySelector('.el').value.trim() || x.label, cat: li.querySelector('.ec').value } });
    }
  });
  const saveSet = (patch) => api.saveSettings(patch).then((s) => { App.d.settings = s; render(); });
  $('#wsGoal').onchange = (e) => saveSet({ workGoal: Number(e.target.value) });
  $('#wsEnd').onchange = (e) => saveSet({ workEnd: e.target.value });
  $('#wsIdle').onchange = (e) => saveSet({ workIdleMin: Number(e.target.value) });
  $('#wsBreak').onchange = (e) => saveSet({ workBreakMin: Number(e.target.value) });
  $('#wsAuto').onchange = (e) => saveSet({ workAutoClock: e.target.checked });
  $('#wsReward').onchange = (e) => saveSet({ workRewards: e.target.checked });

  if (api.onWork) api.onWork((w) => { App.d.work = w; App.emit('work'); });
  ['work', 'tab:work', 'settings'].forEach((n) => App.on(n, render));
  setInterval(() => { if (work().running || work().shift) { if (App.tab === 'work') render(); else renderNow(); } }, 1000);
  window.Work = { cmd, work };
})();
