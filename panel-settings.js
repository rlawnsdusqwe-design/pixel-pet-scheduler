// 설정 탭
(() => {
  $('#sSound').innerHTML = Object.entries(Sound.SOUNDS).filter(([k]) => !['coin', 'pop'].includes(k)).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  function render() {
    const s = App.d.settings;
    $('#sScale').value = s.scale; $('#scaleV').textContent = `${32 * s.scale}px`;
    const v5 = !!App.d.character.v5;
    $$('.v5only').forEach((e) => (e.hidden = !v5)); $$('.pxonly').forEach((e) => (e.hidden = v5));
    $$('#sV5Q button').forEach((b) => b.classList.toggle('on', b.dataset.q === (s.v5Quality || 'high')));
    $('#sV5Size').value = s.v5Size || 100;
    $('#v5SizeV').textContent = `${s.v5Size || 100}% · 실제 ${Math.round((s.v5Quality === 'eco' ? 156 : 312) * (s.v5Size || 100) / 100)}px (걷는 속도도 크기에 맞춰 바뀌어요)`;
    $('#sPerf').checked = !!s.perfOverlay;
    $('#sSpeed').value = s.speed; $('#speedV').textContent = `${s.speed}× (기본 1.5)`;
    $('#sWalk').checked = s.walking; $('#sFollow').checked = s.followCursor; $('#sChat').checked = s.chatter;
    $('#sSleep').checked = s.sleepEnabled; $('#sAutoNap').checked = s.autoNap !== false; $('#sSleepStart').value = s.sleepStart; $('#sSleepEnd').value = s.sleepEnd;
    $('#sSound').value = s.sound; $('#sVolume').value = s.volume; $('#sDefAlarm').value = s.defaultAlarm;
    $('#sDayStart').value = s.dayStart; $('#sDayEnd').value = s.dayEnd;
    $('#sCarry').checked = s.carryOver; $('#sAutoBreak').checked = s.autoBreak; $('#sLogin').checked = s.openAtLogin;
    paintG();
  }
  const save = (patch) => api.saveSettings(patch).then((s) => { App.d.settings = s; App.emit('settings'); });
  const bind = (id, key, ev = 'change', conv = (el) => el.value) => $(id).addEventListener(ev, (e) => save({ [key]: conv(e.target) }));
  const num = (el) => Number(el.value), chk = (el) => el.checked;
  $('#sV5Q').addEventListener('click', (e) => { const q = e.target.dataset.q; if (q) save({ v5Quality: q }); });
  bind('#sV5Size', 'v5Size', 'change', num); bind('#sPerf', 'perfOverlay', 'change', chk);
  bind('#sScale', 'scale', 'input', num); bind('#sSpeed', 'speed', 'input', num);
  bind('#sWalk', 'walking', 'change', chk); bind('#sFollow', 'followCursor', 'change', chk); bind('#sChat', 'chatter', 'change', chk);
  bind('#sSleep', 'sleepEnabled', 'change', chk); bind('#sAutoNap', 'autoNap', 'change', chk); bind('#sSleepStart', 'sleepStart'); bind('#sSleepEnd', 'sleepEnd');
  bind('#sSound', 'sound'); bind('#sVolume', 'volume', 'change', num); bind('#sDefAlarm', 'defaultAlarm');
  bind('#sDayStart', 'dayStart'); bind('#sDayEnd', 'dayEnd');
  $('#sShortcut').onclick = async () => toast((await api.makeShortcut()) ? '바탕화면에 바로가기를 만들었어요' : '바로가기를 만들지 못했어요 (Windows 전용)');
  // ---- 구글 캘린더 ----
  const gRows = $('#gcalRows');
  const rowHTML = (u = {}) => `<div class="gcal-row"><input class="gn" placeholder="이름 (예: 회사)" value="${esc(u.name || '')}" maxlength="20"><input class="gu" placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" value="${esc(u.url || '')}"><select class="gc">${S.CATEGORIES.map((c) => `<option value="${c.id}" ${c.id === (u.category || 'work') ? 'selected' : ''}>${c.label}</option>`).join('')}</select><button class="ghost gx" title="빼기">✕</button></div>`;
  function paintG() {
    const g = App.d.settings.gcal || {}, st = g.status;
    if (!gRows.dataset.init) { gRows.innerHTML = (g.urls && g.urls.length ? g.urls : [{}]).map(rowHTML).join(''); gRows.dataset.init = 1; }
    $('#gcalStatus').textContent = !st ? '아직 연결된 캘린더가 없어요' : st.ok ? `✅ ${new Date(st.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} 동기화 · 일정 ${st.count}개` : `⚠️ ${st.error}`;
  }
  App.on('settings', paintG);
  $('#gcalAdd').onclick = () => gRows.insertAdjacentHTML('beforeend', rowHTML());
  gRows.addEventListener('click', (e) => { const r = e.target.closest('.gx') && e.target.closest('.gcal-row'); if (r) r.outerHTML = ''; });
  $('#gcalSave').onclick = async () => {
    const urls = [...gRows.querySelectorAll('.gcal-row')].map((r) => ({ name: r.querySelector('.gn').value.trim(), url: r.querySelector('.gu').value.trim(), category: r.querySelector('.gc').value })).filter((u) => u.url);
    if (urls.some((u) => !/^(https?|webcal):\/\//i.test(u.url))) return toast('주소는 https:// 로 시작해야 해요');
    $('#gcalStatus').textContent = '연결하는 중…';
    const st = await api.gcalSet({ urls });
    if (urls.length && st && st.ok) await api.saveSettings({ calSource: 'both' });
    toast(!urls.length ? '구글 캘린더 연결을 해제했어요' : st && st.ok ? `구글 일정 ${st.count}개를 불러왔어요` : '연결하지 못했어요. 주소를 확인해 주세요');
  };
  $('#gcalSync').onclick = async () => { $('#gcalStatus').textContent = '동기화하는 중…'; const st = await api.gcalSync(); toast(st && st.ok ? `구글 일정 ${st.count}개` : '동기화 실패'); };
  bind('#sCarry', 'carryOver', 'change', chk); bind('#sAutoBreak', 'autoBreak', 'change', chk); bind('#sLogin', 'openAtLogin', 'change', chk);
  $('#sSoundTest').onclick = () => Sound.play($('#sSound').value, Number($('#sVolume').value));
  $('#sAlarmTest').onclick = () => api.alarmTest();
  ['settings', 'character', 'tab:settings'].forEach((n) => App.on(n, () => App.tab === 'settings' && render()));
})();
