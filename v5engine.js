// 릴리 3D (V5·V6 렌더 스프라이트) 재생 엔진 — 바탕화면 캐릭터·패널 미리보기 공용
// - 실시간 3D 연산 없이 투명 WebP 시트를 잘라 그림
// - 지금 필요한 시트만 디코딩해 메모리에 두고, 안 쓰는 시트는 바로 해제 (ImageBitmap.close)
// - 시트 파일은 한 번만 읽음 (매 프레임 다시 읽지 않음)
(function (root) {
  const M = root.V5_MANIFEST;
  const BASE = 'v5/';
  const SH = root.Shared || {};
  const ITEMS = SH.V5_ITEMS || [];
  const item = (id) => id && ITEMS.find((x) => x.id === id);
  // 부위 합성 순서 (manifest.wardrobe.order: base → body → neck → head → face)
  const ORDER = ((M.wardrobe && M.wardrobe.order) || ['base', 'body', 'neck', 'head', 'face']).filter((p) => p !== 'base');
  const WEAR_LAYERS = ORDER; // 예전 이름 호환
  const EMOTIONS = ['idle', 'joy', 'annoyed', 'surprise', 'sleepy', 'curious', 'proud', 'sad'];
  const SPECIAL = ['encore']; // 전용 동작 (감정·랜덤 행동 목록에서 제외)

  const cache = new Map(); // file → { bmp, used, loading }
  let bytes = 0, onLoaded = null;

  const tierOf = (t) => (M.tiers[t] ? t : 'high');
  const count = (tier, clip) => M.clips[clip].layers.base[tier].count;
  const fps = (tier) => M.tiers[tier].fps;
  const isMove = (clip) => clip === 'turn' || clip === 'walk' || clip === 'grab' || clip === 'pull';
  const norm = (w) => (SH.normWear ? SH.normWear(w) : w || {});
  // 레전드리는 전용 동작 클립이 manifest에 모두 있어야 함
  const legendaryOk = (it) => !!it && (it.grade !== 'legendary' || (Array.isArray(it.motion) && it.motion.length > 0 && it.motion.every((c) => M.clips[c])));

  // 아이템 하나가 이 동작에서 쓰는 시트 (없으면 null → 그리지 않음)
  function sheetOf(c, it, wear, tier) {
    if (!it) return null;
    if (it.layer) return c.layers[it.layer] ? c.layers[it.layer][tier] : null;
    const ex = c.extras || {};
    let key = it.key;
    if (key === 'suit' && wear.neck && ex.suitPlain) key = 'suitPlain'; // 목 장식이 있으면 넥타이 없는 정장
    return ex[key] ? ex[key][tier] : null;
  }
  // 이 동작에서 그릴 레이어 목록 [{a: 시트정보, part}]
  function layers(tier, clip, wear0 = {}, opt = {}) {
    const c = M.clips[clip], L = c.layers, out = [], wear = norm(wear0);
    const cartClip = clip === 'grab' || clip === 'pull';
    if (!cartClip && !isMove(clip) && wear.cart && opt.park !== false && M.park) out.push({ a: M.park[tier], part: 'park' });
    out.push({ a: L.base[tier], part: 'base' });
    for (const part of ORDER) {
      let it = item(wear[part]);
      if (clip === 'encore' && part === 'head') it = item('lily6/astro'); // 공연 중엔 실크해트만
      const a = sheetOf(c, it, wear, tier);
      if (a) out.push({ a, part });
    }
    if (cartClip && L.cart) out.push({ a: L.cart[tier], part: 'cart' });
    return out;
  }
  function readBlob(url) {
    return new Promise((res, rej) => {
      const x = new XMLHttpRequest(); x.open('GET', url); x.responseType = 'blob';
      x.onload = () => (x.response && x.response.size ? res(x.response) : rej(new Error('empty ' + url))); x.onerror = () => rej(new Error('load ' + url)); x.send();
    });
  }
  function load(file) {
    let e = cache.get(file);
    if (e) { e.used = performance.now(); return e; }
    e = { bmp: null, used: performance.now(), loading: true };
    cache.set(file, e);
    // 파일 → Blob → ImageBitmap (이미지 태그를 거치지 않아 디코딩 사본이 따로 남지 않음)
    readBlob(BASE + file).then((blob) => createImageBitmap(blob)).then((bmp) => {
      if (cache.get(file) !== e) { bmp.close(); return; } // 그사이 해제됨
      e.bmp = bmp; e.loading = false; bytes += bmp.width * bmp.height * 4;
      if (onLoaded) onLoaded(file);
    }).catch(() => { e.loading = false; e.failed = true; });
    return e;
  }
  // 필요한 시트를 준비. 모두 준비됐으면 true
  function need(tier, clip, wear, opt) {
    let ok = true;
    for (const { a } of layers(tier, clip, wear, opt)) { const e = load(a.file); if (!e.bmp) ok = false; }
    return ok;
  }
  // keep: 유지할 파일 목록 — 나머지는 해제 (ms 동안 안 쓴 것만)
  function release(keep, ms = 0) {
    const now = performance.now();
    for (const [f, e] of cache) {
      if (keep.has(f) || now - e.used < ms) continue;
      if (e.bmp) { bytes -= e.bmp.width * e.bmp.height * 4; e.bmp.close(); }
      cache.delete(f);
    }
  }
  const files = (tier, clips, wear, opt) => { const s = new Set(); for (const c of clips) for (const { a } of layers(tier, c, wear, opt)) s.add(a.file); return s; };

  // 한 프레임 합성: 캔버스는 투명하게 지우고 같은 시점의 레이어를 순서대로 그림
  // o: { scale: 시트 1px → 캔버스 px, flip: 오른쪽 보기(전체 좌우 반전), ox, oy: 캔버스 위 시작점 }
  function draw(ctx, tier, clip, i, wear, o = {}) {
    const T = M.tiers[tier], s = o.scale || 1, W = T.wide[0];
    const ls = layers(tier, clip, wear, o);
    for (const { a } of ls) { const e = cache.get(a.file); if (!e || !e.bmp) return false; }
    if (o.clear !== false) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); }
    const ox = o.ox || 0, oy = o.oy || 0;
    if (o.flip) ctx.setTransform(-s, 0, 0, s, ox + W * s, oy); else ctx.setTransform(s, 0, 0, s, ox, oy);
    ctx.imageSmoothingEnabled = s !== 1;
    if (s !== 1) ctx.imageSmoothingQuality = s < 0.6 ? 'high' : 'medium';
    for (const { a } of ls) {
      const e = cache.get(a.file); e.used = performance.now();
      const j = i % a.count;
      ctx.drawImage(e.bmp, (j % a.cols) * a.w, Math.floor(j / a.cols) * a.h, a.w, a.h, a.x, a.y, a.w, a.h);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return true;
  }
  // 잠든 모습: 졸림 동작 중 눈 감고 콧방울 부는 구간을 천천히 오가며 반복
  function sleepFrame(tier, sec) {
    const N = count(tier, 'sleepy'), a = Math.round(N * 0.6), b = Math.round(N * 0.82), span = b - a;
    const k = Math.floor(sec * fps(tier) / 2) % (span * 2);
    return a + (k < span ? k : span * 2 - k);
  }
  // 예전 동작 이름 → V5 동작 (패널·알람·게임 미리보기용)
  const ALIAS = { blink: 'idle', focus: 'idle', walk1: 'walk', walk2: 'walk', happy: 'joy', cheer: 'joy', wave: 'joy', eat: 'joy', gift: 'joy', play: 'joy', stroke: 'joy', wash: 'joy',
    surprised: 'surprise', alarm: 'surprise', drag: 'surprise', fall: 'surprise', dizzy: 'surprise', needy: 'sad', angry: 'annoyed', question: 'curious', idea: 'curious', sleep: 'sleep' };
  const clipName = (n) => (M.clips[n] ? n : ALIAS[n] || 'idle');

  root.V5 = { M, EMOTIONS, SPECIAL, WEAR_LAYERS, ITEMS, item, legendaryOk, norm, tierOf, count, fps, layers, need, release, files, draw, sleepFrame, clipName, isMove,
    stats: () => ({ sheets: [...cache.values()].filter((e) => e.bmp).length, bytes }), set onLoaded(f) { onLoaded = f; } };
})(typeof window !== 'undefined' ? window : globalThis);
