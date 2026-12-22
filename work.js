// 업무 시간 기록 (메인 프로세스)
// - 출근/퇴근, 할 일·일정별 타이머 (한 번에 하나), 직접 입력 기록
// - 자리를 비우면(입력 없음) 그 시간은 빼고 멈췄다가, 돌아오면 이어서 기록
// - 오래 쉬지 않으면 스트레칭 권유, 목표 달성·퇴근 시간 지나면 알림, 30분마다 꿀 보상
const W = require('./workstats.js');

module.exports = function createWork(h) {
  // h: { data(), save(), broadcast(ch,p), say(t,ms), emote(e,n), mood(id), grant(xp,coins), idleSec(), refreshTray(), lastSeen }
  const D = () => {
    const d = h.data();
    if (!d.work) d.work = {};
    const w = d.work;
    w.sessions = w.sessions || []; w.shifts = w.shifts || {}; w.flags = w.flags || {};
    if (w.running === undefined) w.running = null;
    if (w.shift === undefined) w.shift = null;
    if (w.paused === undefined) w.paused = null;
    return w;
  };
  const S = () => h.data().settings;
  const today = () => W.ymd(new Date());
  const pub = () => { const w = D(); return { ...w, now: Date.now() }; };
  const push = () => { h.save(); h.broadcast('work:update', pub()); h.refreshTray(); };
  const flag = (k) => { const w = D(), key = today() + ':' + k; if (w.flags[key]) return false; w.flags[key] = 1; return true; };

  function clockIn(quiet) {
    const w = D(); if (w.shift) return pub();
    const now = Date.now(); w.shift = { in: now };
    const day = w.shifts[today()] = w.shifts[today()] || {}; if (!day.in) day.in = now; delete day.out;
    if (!quiet) { h.say(`출근 완료! ${W.hm(now)} 🌞\n오늘도 같이 힘내자 💪`, 4000); h.mood('joy'); }
    push(); return pub();
  }
  function clockOut() {
    const w = D(); stop(undefined, true);
    const now = Date.now();
    if (w.shift) { (w.shifts[today()] = w.shifts[today()] || {}).out = now; w.shift = null; }
    const t = W.total(W.onDay(w, today())), goal = (S().workGoal || 480) * 60000;
    h.say(`퇴근! 오늘 기록한 업무 ${W.fmt(t)} ${t >= goal ? '🏆' : '🌙'}\n수고 많았어!`, 6000);
    h.mood(t >= goal ? 'proud' : 'joy');
    push(); return pub();
  }
  // 타이머 시작: 다른 게 돌고 있으면 먼저 멈춤
  function start(item) {
    const w = D(), now = Date.now();
    if (!item || !String(item.label || '').trim()) return pub();
    if (w.running && w.running.ref && w.running.ref === item.ref) return pub();
    stop(undefined, true);
    if (!w.shift && S().workAutoClock !== false) clockIn(true);
    w.running = { start: now, label: String(item.label).trim().slice(0, 80), cat: item.cat || 'work', ref: item.ref || null };
    w.paused = null; w.lastNudge = now;
    h.say(`⏱ "${w.running.label}" 시작!`, 2500); h.mood('curious');
    push(); return pub();
  }
  // 멈춤: endAt를 주면 그 시각까지만 기록 (자리 비움 등)
  function stop(endAt, quiet) {
    const w = D(); if (!w.running) return pub();
    const r = w.running, end = Math.max(r.start, endAt || Date.now()), ms = end - r.start;
    w.running = null;
    if (ms >= 30000) w.sessions.push({ id: 's' + r.start.toString(36) + Math.random().toString(36).slice(2, 6), start: r.start, end, label: r.label, cat: r.cat, ref: r.ref });
    if (!quiet) h.say(ms >= 60000 ? `"${r.label}" ${W.fmt(ms)} 기록했어 📝` : '1분이 안 돼서 기록하지 않았어', 3000);
    prune(); push(); return pub();
  }
  function toggle(item) { const w = D(); if (w.running && item && w.running.ref && w.running.ref === item.ref) return stop(); return start(item); }
  function prune() { const w = D(), lim = Date.now() - 400 * 86400000; if (w.sessions.length > 20 && w.sessions[0].end < lim) w.sessions = w.sessions.filter((x) => x.end >= lim); }

  // 기록 고치기
  function edit(id, patch) {
    const w = D(), x = w.sessions.find((s) => s.id === id); if (!x) return pub();
    for (const k of ['start', 'end', 'label', 'cat']) if (patch[k] !== undefined) x[k] = patch[k];
    if (x.end <= x.start) x.end = x.start + 60000;
    w.sessions.sort((a, b) => a.start - b.start); push(); return pub();
  }
  function del(id) { const w = D(); w.sessions = w.sessions.filter((s) => s.id !== id); push(); return pub(); }
  function add(x) {
    const w = D(); if (!x || !(x.end > x.start)) return pub();
    w.sessions.push({ id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), start: x.start, end: x.end, label: String(x.label || '업무').slice(0, 80), cat: x.cat || 'work', ref: x.ref || null });
    w.sessions.sort((a, b) => a.start - b.start); push(); return pub();
  }

  // 15초마다
  function tick() {
    const w = D(), now = Date.now(), set = S();
    let idle = 0; try { idle = h.idleSec(); } catch {}
    const idleLim = (set.workIdleMin || 10) * 60;
    // 자리 비움: 입력이 없던 시점까지만 기록하고 멈춤
    if (w.running && idleLim > 0 && idle >= idleLim) {
      const r = w.running; stop(now - idle * 1000, true);
      w.paused = { ...r, at: now - idle * 1000 }; push();
    } else if (w.paused && idle < 20) { // 돌아옴 → 이어서
      const p = w.paused, away = now - p.at; w.paused = null;
      start(p); h.say(`어서 와! 자리 비운 ${W.fmt(away)}은 빼고\n"${p.label}" 다시 기록할게 ⏱`, 5000);
    } else if (w.paused && now - w.paused.at > 4 * 3600000) { w.paused = null; push(); }
    if (!w.running) return;
    // 쉬지 않고 오래 일하면 스트레칭
    const nudge = (set.workBreakMin || 90) * 60000;
    if (nudge > 0 && now - Math.max(w.running.start, w.lastNudge || 0) >= nudge) {
      w.lastNudge = now; h.say(`${W.fmt(nudge)}째 집중 중이야!\n잠깐 일어나서 기지개 켜자 🙆`, 6000); h.mood('sleepy');
    }
    const t = W.total(W.onDay(w, today(), now)), goal = (set.workGoal || 480) * 60000;
    // 30분마다 꿀 +2 (하루 최대 16번)
    if (set.workRewards !== false) {
      const blocks = Math.min(16, Math.floor(t / 1800000)), key = today() + ':blocks', got = w.flags[key] || 0;
      if (blocks > got) { w.flags[key] = blocks; h.grant(5 * (blocks - got), 2 * (blocks - got)); h.emote('🍯', 2); }
    }
    if (t >= goal && flag('goal')) { h.grant(20, 20); h.say(`🎯 오늘 업무 목표 ${W.fmt(goal)} 달성!\n보너스 꿀 20개 🍯`, 6000); h.mood('proud'); }
    // 퇴근 시간 30분 지나도 기록 중이면
    const [eh, em] = String(set.workEnd || '18:00').split(':').map(Number), endT = new Date(); endT.setHours(eh, em, 0, 0);
    if (w.shift && now > endT.getTime() + 30 * 60000 && flag('overtime')) { h.say('퇴근 시간이 지났어…\n오늘은 여기까지 하는 게 어때? 🌙', 6000); h.mood('sad'); }
  }
  // 앱을 끄고 오래 지났으면 그때까지만 기록
  function resume(lastSeen) {
    const w = D();
    if (w.running && lastSeen && Date.now() - lastSeen > 10 * 60000) { const r = w.running; w.running = null; if (lastSeen - r.start >= 30000) w.sessions.push({ id: 's' + r.start.toString(36), start: r.start, end: lastSeen, label: r.label, cat: r.cat, ref: r.ref }); }
    if (w.shift && W.ymd(new Date(w.shift.in)) !== today()) w.shift = null; // 전날 퇴근을 안 눌렀으면 정리
  }
  function csv() {
    const w = D(), q = (s) => `"${String(s).replace(/"/g, '""')}"`, rows = [['날짜', '시작', '끝', '분', '항목', '분류'].join(',')];
    for (const x of W.all(w)) rows.push([W.ymd(new Date(x.start)), W.hm(x.start), W.hm(x.end), Math.round((x.end - x.start) / 60000), q(x.label), x.cat || ''].join(','));
    return '\ufeff' + rows.join('\r\n');
  }
  // 할 일을 끝내면 그 할 일 타이머는 자동으로 멈춤
  function onTodoDone(id) { const w = D(); if (w.running && w.running.ref === 'td:' + id) stop(); }

  return { pub, clockIn, clockOut, start, stop, toggle, edit, del, add, tick, resume, csv, onTodoDone, state: D };
};
