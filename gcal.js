// 구글 캘린더 (읽기 전용) — 구글 캘린더 '비공개 주소(iCal 형식)'를 받아 일정으로 펼침
// 반복(RRULE: 매일/매주/매월/매년, INTERVAL·COUNT·UNTIL·BYDAY·BYMONTHDAY), 제외일(EXDATE), 수정된 회차(RECURRENCE-ID) 지원
const S = require('./shared.js');

function unfold(text) { return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, ''); }
const unesc = (v) => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

function parseProps(lines) {
  const o = {};
  for (const l of lines) {
    const i = l.indexOf(':'); if (i < 0) continue;
    const head = l.slice(0, i), val = l.slice(i + 1);
    const [name, ...params] = head.split(';');
    const p = {}; for (const x of params) { const [k, v] = x.split('='); p[k.toUpperCase()] = v; }
    const key = name.toUpperCase();
    (o[key] = o[key] || []).push({ val, p });
  }
  return o;
}

// 시간대 tz의 벽시계 시각 → 실제 Date
function zoned(y, mo, d, h, mi, s, tz) {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  if (!tz) return new Date(y, mo - 1, d, h, mi, s);
  try {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const part = (t) => { const o = {}; for (const x of f.formatToParts(new Date(t))) o[x.type] = +x.value; return Date.UTC(o.year, o.month - 1, o.day, o.hour % 24, o.minute, o.second); };
    const off = part(guess) - guess;
    return new Date(guess - off);
  } catch { return new Date(y, mo - 1, d, h, mi, s); }
}
function parseDT(prop) {
  if (!prop) return null;
  const v = prop.val.trim(), m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
  if (!m) return null;
  if (!m[4] || prop.p.VALUE === 'DATE') return { allDay: true, date: new Date(+m[1], +m[2] - 1, +m[3]) };
  const dt = m[7] ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])) : zoned(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6], prop.p.TZID);
  return { allDay: false, date: dt };
}
const DAYS = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

// 반복 규칙을 [from, to] 구간 안의 시작 시각 목록으로
function expand(start, rule, from, to) {
  const r = {}; for (const kv of rule.split(';')) { const [k, v] = kv.split('='); r[k] = v; }
  const freq = r.FREQ, step = Math.max(1, +r.INTERVAL || 1), count = r.COUNT ? +r.COUNT : Infinity;
  const until = r.UNTIL ? (parseDT({ val: r.UNTIL, p: {} }) || {}).date : null;
  const byday = r.BYDAY ? r.BYDAY.split(',').map((x) => ({ n: parseInt(x, 10) || 0, d: DAYS[x.slice(-2)] })) : null;
  const bymd = r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number) : null;
  const out = []; let n = 0;
  const push = (d) => { if (d < start) return true; if (until && d > until) return false; if (++n > count) return false; if (d >= from && d <= to) out.push(d); return d <= to; };
  const at = (base, y, m, day) => new Date(y, m, day, base.getHours(), base.getMinutes(), base.getSeconds());
  for (let i = 0; i < 3000; i++) {
    let cands = [];
    if (freq === 'DAILY') cands = [new Date(start.getFullYear(), start.getMonth(), start.getDate() + i * step, start.getHours(), start.getMinutes())];
    else if (freq === 'WEEKLY') {
      const ws = new Date(start.getFullYear(), start.getMonth(), start.getDate() - start.getDay() + i * 7 * step, start.getHours(), start.getMinutes());
      const days = byday ? byday.map((b) => b.d) : [start.getDay()];
      cands = days.sort((a, b) => a - b).map((d) => new Date(ws.getFullYear(), ws.getMonth(), ws.getDate() + d, ws.getHours(), ws.getMinutes()));
    } else if (freq === 'MONTHLY') {
      const y = start.getFullYear(), m = start.getMonth() + i * step;
      if (byday) {
        for (const b of byday) {
          const days = []; const last = new Date(y, m + 1, 0).getDate();
          for (let d = 1; d <= last; d++) if (new Date(y, m, d).getDay() === b.d) days.push(d);
          const pick = b.n > 0 ? [days[b.n - 1]] : b.n < 0 ? [days[days.length + b.n]] : days;
          for (const d of pick) if (d) cands.push(at(start, y, m, d));
        }
      } else for (const d of bymd || [start.getDate()]) { const c = at(start, y, m, d); if (c.getMonth() === ((m % 12) + 12) % 12) cands.push(c); }
      cands.sort((a, b) => a - b);
    } else if (freq === 'YEARLY') {
      const c = at(start, start.getFullYear() + i * step, start.getMonth(), start.getDate());
      if (c.getDate() === start.getDate()) cands = [c];
    } else { cands = [start]; }
    let cont = true;
    for (const c of cands) if (!push(c)) { cont = false; break; }
    if (!cont || freq === undefined || !['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq)) break;
  }
  return out;
}

// ICS 텍스트 → 일정 목록 (이 앱의 일정 모양: date/time/dur, repeat 'none')
function parseICS(text, opts = {}) {
  const now = opts.now || new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - 2, 1), to = new Date(now.getFullYear(), now.getMonth() + 7, 0, 23, 59);
  const blocks = unfold(text).split('BEGIN:VEVENT').slice(1).map((b) => parseProps(b.split('END:VEVENT')[0].split('\n').filter(Boolean)));
  const one = (k, o) => (o[k] && o[k][0]) || null;
  const overrides = {}; // uid → { 원래회차키: 수정본 }
  for (const o of blocks) { const rid = one('RECURRENCE-ID', o); if (rid) { const uid = one('UID', o).val; const d = parseDT(rid); (overrides[uid] = overrides[uid] || {})[+d.date] = o; } }
  const out = [], cat = opts.category || 'etc', tag = opts.tag || 'g';
  const make = (o, st, en, allDay) => {
    if ((one('STATUS', o) || {}).val === 'CANCELLED') return;
    const title = unesc((one('SUMMARY', o) || { val: '(제목 없음)' }).val).trim() || '(제목 없음)';
    const uid = (one('UID', o) || { val: S.uid() }).val;
    const base = { title, repeat: 'none', category: cat, google: true, source: tag, location: unesc((one('LOCATION', o) || { val: '' }).val), remind: 0, doneDates: [] };
    if (allDay) { // 여러 날짜 종일 일정은 하루씩
      const days = Math.max(1, Math.round((en - st) / 86400000));
      for (let k = 0; k < Math.min(days, 60); k++) { const d = new Date(st.getFullYear(), st.getMonth(), st.getDate() + k); if (d >= from && d <= to) out.push({ ...base, id: `${tag}:${uid}:${S.ymd(d)}`, date: S.ymd(d), time: '', dur: null }); }
    } else {
      const dur = Math.max(0, Math.round((en - st) / 60000));
      out.push({ ...base, id: `${tag}:${uid}:${+st}`, date: S.ymd(st), time: S.hm(st), dur: dur || null });
    }
  };
  for (const o of blocks) {
    if (one('RECURRENCE-ID', o)) continue;
    const s = parseDT(one('DTSTART', o)); if (!s) continue;
    const e = parseDT(one('DTEND', o));
    const len = e ? e.date - s.date : (s.allDay ? 86400000 : 0);
    const uid = (one('UID', o) || {}).val, rr = one('RRULE', o);
    if (!rr) { if (s.date <= to && +s.date + len >= +from) make(o, s.date, new Date(+s.date + len), s.allDay); continue; }
    const ex = new Set(); for (const x of o.EXDATE || []) for (const v of x.val.split(',')) { const d = parseDT({ val: v, p: x.p }); if (d) ex.add(s.allDay ? S.ymd(d.date) : +d.date); }
    for (const st of expand(s.date, rr.val, new Date(+from - len), to)) {
      if (ex.has(s.allDay ? S.ymd(st) : +st)) continue;
      const ov = overrides[uid] && overrides[uid][+st];
      if (ov) { const os = parseDT(one('DTSTART', ov)), oe = parseDT(one('DTEND', ov)); make(ov, os.date, oe ? oe.date : new Date(+os.date + len), os.allDay); }
      else make(o, st, new Date(+st + len), s.allDay);
    }
  }
  return out;
}

module.exports = { parseICS };
