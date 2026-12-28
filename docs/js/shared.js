// 메인 프로세스와 화면(렌더러)에서 같이 쓰는 날짜/일정/게임 데이터
(function (root) {
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // ---------- 일정 ----------
  function occursOn(ev, dateStr) {
    if (dateStr < ev.date) return false;
    if (ev.repeat === 'daily') return true;
    if (ev.repeat === 'weekly') return parseYmd(dateStr).getDay() === parseYmd(ev.date).getDay();
    if (ev.repeat === 'weekdays') { const w = parseYmd(dateStr).getDay(); return w > 0 && w < 6; }
    if (ev.repeat === 'monthly') return parseYmd(dateStr).getDate() === parseYmd(ev.date).getDate();
    return ev.date === dateStr;
  }
  function eventsOn(events, dateStr) {
    return events.filter((e) => occursOn(e, dateStr))
      .map((e) => ({ ...e, occDate: dateStr, isDone: (e.doneDates || []).includes(dateStr) }))
      .sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
  }
  function upcoming(events, now = new Date(), days = 7, limit = 5) {
    const out = [], nowHM = hm(now);
    for (let i = 0; i < days && out.length < limit; i++) {
      const ds = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i));
      for (const e of eventsOn(events, ds)) {
        if (e.isDone || (i === 0 && e.time && e.time < nowHM)) continue;
        out.push(e); if (out.length >= limit) break;
      }
    }
    return out;
  }
  const REPEAT_LABEL = { none: '', daily: '매일', weekdays: '평일', weekly: '매주', monthly: '매월' };
  const CATEGORIES = [
    { id: 'work', label: '업무', color: '#5b8def' },
    { id: 'personal', label: '개인', color: '#ff7a90' },
    { id: 'study', label: '공부', color: '#9b5de5' },
    { id: 'health', label: '운동', color: '#3fae6a' },
    { id: 'etc', label: '기타', color: '#f0a030' },
  ];
  const catOf = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[4];

  // ---------- 성장 ----------
  const needFor = (lv) => 40 + lv * 20; // lv → lv+1 에 필요한 경험치
  function levelInfo(xp) {
    let lv = 1, rest = xp;
    while (rest >= needFor(lv)) { rest -= needFor(lv); lv++; }
    return { level: lv, cur: rest, need: needFor(lv) };
  }

  // ---------- 상점 ----------
  const FOODS = [
    { id: 'rice', name: '주먹밥', icon: '🍙', price: 10, hunger: 30, fun: 0, energy: 0 },
    { id: 'milk', name: '우유', icon: '🥛', price: 8, hunger: 15, fun: 0, energy: 12 },
    { id: 'cookie', name: '쿠키', icon: '🍪', price: 12, hunger: 10, fun: 15, energy: 0 },
    { id: 'fish', name: '생선구이', icon: '🐟', price: 20, hunger: 45, fun: 5, energy: 5 },
    { id: 'cake', name: '딸기케이크', icon: '🍰', price: 30, hunger: 20, fun: 35, energy: 5 },
  ];
  // 릴리 3D 옷장 (V5·V6). 부위(slot)마다 하나씩, 부위가 다르면 함께 착용.
  //  - layer: manifest clips[].layers의 키 (V5 아이템), key: manifest clips[].extras의 키 (V6 아이템)
  //  - 레전드리는 motion(전용 동작 클립)이 manifest에 있어야만 상점에 나옴 (V5.legendaryOk / main 검사)
  //  - 새 아이템: 시트를 manifest에 넣고 여기 한 줄 추가. V6 아이템 ID는 저장 시 'lily6/' 접두어 (기존 도트 ID와 겹치지 않게)
  const GRADES = { common: { label: '일반', order: 0 }, rare: { label: '희귀', order: 1 }, epic: { label: '에픽', order: 2 }, legendary: { label: '레전드리', order: 3 } };
  const SLOTS3D = [{ id: 'head', label: '머리' }, { id: 'face', label: '얼굴' }, { id: 'neck', label: '목' }, { id: 'body', label: '복장' }, { id: 'cart', label: '특수' }];
  const V5_ITEMS = [
    { id: 'lily6/suit', key: 'suit', slot: 'body', name: '첫 출근 정장', price: 20, grade: 'common', desc: '기본 넥타이가 달린 정장. 목 장식을 하면 넥타이를 빼고 입어요' },
    { id: 'lily6/bud', key: 'bud', slot: 'head', name: '아침 이슬 새싹', price: 150, grade: 'common', desc: '이슬 맺힌 새싹 한 쌍' },
    { id: 'lily6/round', key: 'round', slot: 'face', name: '밤샘 독서 안경', price: 150, grade: 'common', desc: '동그란 뿔테 독서 안경' },
    { id: 'lily6/bow', key: 'bow', slot: 'neck', name: '체리 나비넥타이', price: 150, grade: 'common', desc: '체리빛 나비넥타이' },
    { id: 'lily6/berry', key: 'berry', slot: 'head', name: '딸기 생크림', price: 200, grade: 'rare', desc: '생크림 위에 딸기를 올린 머리 장식' },
    { id: 'lily6/skipper', key: 'skipper', slot: 'head', name: '항구의 선장', price: 200, grade: 'rare', desc: '항구를 누비는 선장 모자' },
    { id: 'lily6/baker', key: 'baker', slot: 'body', name: '꿀빵집 앞치마', price: 200, grade: 'rare', desc: '꿀빵집 일꾼의 앞치마' },
    { id: 'lily6/parcel', key: 'parcel', slot: 'body', name: '새벽 배송 조끼', price: 200, grade: 'rare', desc: '새벽 배송 기사의 형광 조끼' },
    { id: 'v5_beret', layer: 'hat', slot: 'head', name: '단풍 베레모', price: 300, grade: 'epic', desc: '가을 단풍빛 베레모. 모든 동작에서 함께 흔들려요' },
    { id: 'v5_scarf', layer: 'scarf', slot: 'neck', name: '물빛 스카프', price: 300, grade: 'epic', desc: '맑은 물빛 스카프. 별 배지가 달려 있어요' },
    { id: 'lily6/regent', key: 'regent', slot: 'head', name: '꿀방울 왕관', price: 300, grade: 'epic', desc: '꿀방울이 맺힌 금빛 왕관' },
    { id: 'lily6/luna', key: 'luna', slot: 'neck', name: '달빛 펜던트', price: 300, grade: 'epic', desc: '은은한 달빛 펜던트' },
    { id: 'lily6/astro', key: 'astro', slot: 'head', name: '별밤 마술사 실크해트', price: 500, grade: 'legendary', motion: ['encore'], motionName: '별빛 커튼콜', desc: '착용하면 인사 → 양팔 펼치기 → 별 소환 → 윙크 공연 "별빛 커튼콜". 우클릭 메뉴에서 다시 공연' },
    { id: 'v5_cart', slot: 'cart', name: '레전드리 구루마', price: 500, grade: 'legendary', motion: ['grab', 'pull'], motionName: '구루마 끌기', desc: '물류 현장의 평판 끌차. 차면 걷기 대신 구루마를 끌고 다녀요' },
  ];
  // 예전 저장 형식 {hat:true, scarf:true, cart:true} → 부위별 아이템 {head, face, neck, body, cart}
  function normWear(w) {
    w = w || {}; const out = { head: null, face: null, neck: null, body: null, cart: null };
    const byId = (id) => V5_ITEMS.find((x) => x.id === id);
    for (const s of SLOTS3D) { const it = byId(w[s.id]); if (it && it.slot === s.id) out[s.id] = it.id; }
    if (w.hat === true && !out.head) out.head = 'v5_beret';
    if (w.scarf === true && !out.neck) out.neck = 'v5_scarf';
    if (w.cart === true) out.cart = 'v5_cart';
    return out;
  }

  // 액세서리 도트 (32칸 기준 1칸 단위). slot: top=머리 위, side=머리 옆, face=눈 높이
  const ACCESSORIES = [
    { id: 'sprout', name: '새싹', price: 30, slot: 'top', colors: { k: '#2b2b3a', g: '#5cc46a', d: '#3a9a4a' },
      rows: ['kk...kk', 'kgk.kgk', 'kggkggk', '.kkdkk.', '..kdk..', '..kdk..'] },
    { id: 'flower', name: '꽃핀', price: 40, slot: 'side', colors: { k: '#2b2b3a', p: '#ff8fb1', y: '#ffd84a' },
      rows: ['..kkk..', '.kpppk.', 'kppyppk', 'kpyyypk', 'kppyppk', '.kpppk.', '..kkk..'] },
    { id: 'ribbon', name: '리본', price: 50, slot: 'side', colors: { k: '#2b2b3a', r: '#ff4f6d', w: '#ff98a9' },
      rows: ['.kk....kk.', 'kwrk..kwrk', 'krrrkkrrrk', 'krrk..krrk', '.kk....kk.'] },
    { id: 'party', name: '파티 모자', price: 70, slot: 'top', colors: { k: '#2b2b3a', b: '#5bc0eb', p: '#ff7a90', y: '#ffd84a' },
      rows: ['....y....', '...yyy...', '...kbk...', '...kpk...', '..kbbbk..', '..kpppk..', '.kbbbbbk.', '.kpppppk.', 'kkkkkkkkk'] },
    { id: 'straw', name: '밀짚모자', price: 90, slot: 'top', colors: { k: '#2b2b3a', s: '#f2d27a', r: '#e2504c' },
      rows: ['....kkkkkk....', '...kssssssk...', '...krrrrrrk...', 'kkksssssssskkk', 'kssssssssssssk', '.kkkkkkkkkkkk.'] },
    { id: 'glasses', name: '선글라스', price: 100, slot: 'face', colors: { k: '#2b2b3a', d: '#3a3a55', w: '#9aa0c8' },
      rows: ['kkkkkkkk......kkkkkkkk', 'kdddwddkkkkkkkkdddwddk', 'kddddddk......kddddddk', '.kkkkkk........kkkkkk.'] },
    { id: 'crown', name: '왕관', price: 200, slot: 'top', colors: { k: '#2b2b3a', y: '#ffcc33', r: '#ff4f6d', b: '#5bc0eb' },
      rows: ['.k...k...k.', 'kyk.kyk.kyk', 'kyykyyykyyk', 'kyryybyyryk', 'kyyyyyyyyyk', 'kkkkkkkkkkk'] },
  ];

  // 펫 상태 문구
  function needsOf(p) {
    const out = [];
    if (p.hunger < 30) out.push({ key: 'hunger', text: '배고파… 밥 줘 🍙', emoji: '🍙' });
    if (p.fun < 30) out.push({ key: 'fun', text: '심심해~ 놀아줘! 🎾', emoji: '💭' });
    if (p.clean < 30) out.push({ key: 'clean', text: '몸이 근질근질해… 🫧', emoji: '💦' });
    if (p.energy < 25) out.push({ key: 'energy', text: '졸려… 💤', emoji: '💤' });
    return out;
  }

  // 캐릭터 표시 크기: 도트 1칸이 실제 화면에서 정수 픽셀이 되도록 맞춤 (Windows 125%/150% 배율 대응)
  // scale: 설정값(32px 단위), size: 캐릭터 격자(32/64/128), dpr: 화면 배율
  function petDisplay(scale, size, dpr) {
    dpr = dpr || 1;
    const want = 32 * scale * dpr;                       // 원하는 실제 픽셀 폭
    let dev = size ? size * Math.max(1, Math.round(want / size)) : Math.round(want); // 격자 크기의 정수배 (0 = 일러스트: 그대로)
    let smooth = !size;
    if (dev > want * 1.3 && want < size) { dev = Math.round(want); smooth = true; } // 격자보다 작게 보일 땐 부드럽게 축소
    const px = dev / 128;                                // 128 논리 좌표 → 실제 픽셀 배율
    return { px, smooth, cssW: dev / dpr, cssH: (168 * px) / dpr, backW: Math.round(128 * px), backH: Math.round(168 * px) };
  }
  // 보기 선택: mine(내 일정) / google / both
  const visibleEvents = (d) => { const src = (d.settings && d.settings.calSource) || 'both', g = d.gEvents || [];
    return src === 'mine' ? d.events : src === 'google' ? g : g.length ? [...d.events, ...g] : d.events; };
  // 할 일·일정·구글 일정을 한 목록으로: 모두 체크 가능, 시간 있는 건 시간 순
  const isSpanTodo = (t) => !!(t.start && t.due && t.start < t.due);
  // 기간 할 일은 시작~끝 매일 보이고, 끝날을 넘기면 옮겨진 날(date)에 보임
  const todoOn = (t, ds) => (isSpanTodo(t) ? (t.start <= ds && ds <= t.due) || (t.date > t.due && t.date === ds) : t.date === ds);
  const todoLastDay = (t) => (isSpanTodo(t) && t.due > t.date ? t.due : t.date);
  // 아직 끝날이 안 된 기간 할 일은 '오늘 다 했는지' 셀 때 빼 줌
  const countsOn = (t, ds) => !(isSpanTodo(t) && !t.done && ds < t.due);
  function dayItems(d, ds) {
    const evs = eventsOn(visibleEvents(d), ds).map((e) => ({ k: 'ev', id: e.id, title: e.title, time: e.time || '', dur: e.dur, done: e.isDone, category: e.category,
      repeat: e.repeat, google: !!e.google, auto: !!e.auto, ref: e }));
    const tds = (d.todos || []).filter((t) => todoOn(t, ds)).map((t) => ({ k: 'td', id: t.id, title: t.text, time: t.time || '', done: !!t.done, category: t.category,
      due: t.due, start: t.start, span: isSpanTodo(t), important: t.important, carried: t.carried && !(isSpanTodo(t) && ds <= t.due), note: t.note, order: t.order || 0, ref: t }));
    const rank = (x) => (x.time ? 0 : x.k === 'ev' ? 1 : 2);
    return [...evs, ...tds].sort((a, b) => (a.done - b.done) || (rank(a) - rank(b)) || (a.time || '').localeCompare(b.time || '') || (b.important ? 1 : 0) - (a.important ? 1 : 0) || (a.order || 0) - (b.order || 0));
  }
  // 체크 토글: 데이터를 바꾸고 무엇을 저장해야 하는지 돌려줌 ('todos' | 'events' | { google, done })
  function toggleItem(d, k, id, ds) {
    if (k === 'td') { const t = d.todos.find((x) => x.id === id); if (!t) return null; t.done = !t.done; t.doneAt = t.done ? Date.now() : null; return 'todos'; }
    const ev = d.events.find((x) => x.id === id);
    if (ev) { ev.doneDates = ev.doneDates || []; if (ev.doneDates.includes(ds)) ev.doneDates = ev.doneDates.filter((x) => x !== ds); else ev.doneDates.push(ds); return 'events'; }
    const g = (d.gEvents || []).find((x) => x.id === id); if (!g) return null;
    const done = !(g.doneDates || []).length; g.doneDates = done ? [g.date] : []; return { google: id, done };
  }
  root.Shared = { visibleEvents, dayItems, toggleItem, isSpanTodo, todoOn, todoLastDay, countsOn, petDisplay, pad, ymd, hm, parseYmd, addDays, clamp, uid, occursOn, eventsOn, upcoming, REPEAT_LABEL,
    CATEGORIES, catOf, levelInfo, FOODS, ACCESSORIES, V5_ITEMS, GRADES, SLOTS3D, normWear, needsOf };
  if (typeof module !== 'undefined') module.exports = root.Shared;
})(typeof window !== 'undefined' ? window : globalThis);
