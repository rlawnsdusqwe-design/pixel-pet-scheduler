// 업무 시간 계산 (메인·패널·위젯 공용)
// 기록 하나: { id, start, end, label, cat, ref }  — ref: 'td:<할 일 id>' | 'ev:<일정 id>' | null(직접 입력)
(function (root) {
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dayStart = (ds) => { const [y, m, d] = ds.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
  const addDays = (ds, n) => { const [y, m, d] = ds.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };

  // 진행 중인 타이머까지 포함한 기록 목록
  function all(work, now = Date.now()) {
    const s = (work && work.sessions) || [];
    return work && work.running ? [...s, { id: 'running', start: work.running.start, end: now, label: work.running.label, cat: work.running.cat, ref: work.running.ref, live: true }] : s;
  }
  // 그날(00:00~24:00)에 걸친 부분만 잘라서
  function onDay(work, ds, now = Date.now()) {
    const a = dayStart(ds), b = a + 86400000, out = [];
    for (const x of all(work, now)) { const s = Math.max(a, x.start), e = Math.min(b, x.end); if (e > s) out.push({ ...x, s, e, ms: e - s }); }
    return out.sort((p, q) => p.s - q.s);
  }
  const total = (list) => list.reduce((t, x) => t + x.ms, 0);
  function group(list, key) {
    const m = new Map();
    for (const x of list) { const k = key(x); const g = m.get(k) || { key: k, ms: 0, n: 0, label: x.label, cat: x.cat, ref: x.ref }; g.ms += x.ms; g.n++; m.set(k, g); }
    return [...m.values()].sort((a, b) => b.ms - a.ms);
  }
  const byCat = (list) => group(list, (x) => x.cat || 'etc');
  const byTask = (list) => group(list, (x) => x.ref || 'label:' + x.label);
  // 할 일·일정 하나에 쓴 전체 시간
  function spentOn(work, ref, now = Date.now()) { let t = 0; for (const x of all(work, now)) if (x.ref === ref) t += x.end - x.start; return t; }
  // 최근 n일 합계 [{ds, ms}]
  function days(work, endDs, n, now = Date.now()) { const out = []; for (let i = n - 1; i >= 0; i--) { const ds = addDays(endDs, -i); out.push({ ds, ms: total(onDay(work, ds, now)) }); } return out; }
  function fmt(ms, clock) {
    const m = Math.floor(ms / 60000), h = Math.floor(m / 60);
    if (clock) { const s = Math.floor(ms / 1000); return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; }
    return h ? `${h}시간${m % 60 ? ' ' + (m % 60) + '분' : ''}` : `${m}분`;
  }
  const hm = (t) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

  const api = { all, onDay, total, byCat, byTask, spentOn, days, fmt, hm, ymd, addDays, dayStart };
  root.WorkStats = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
