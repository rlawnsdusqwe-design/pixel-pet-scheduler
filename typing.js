// 미니게임: 타자 속도전 — 랜덤 단어 100개를 최대한 빨리 정확하게
(() => {
  const $ = (s) => document.getElementById(s);
  const POOL = ('사과 바나나 포도 딸기 수박 참외 복숭아 귤 레몬 자두 꿀단지 벌꿀 오소리 릴리 간식 주먹밥 우유 쿠키 생선구이 케이크 ' +
    '하늘 바다 구름 바람 햇살 노을 무지개 별빛 달빛 소나기 눈사람 단풍 봄날 여름 가을 겨울 새벽 아침 점심 저녁 ' +
    '회의 보고서 일정 마감 기획안 발표 자료 메일 결재 출장 계약 고객 프로젝트 회의실 팀장님 업무 회식 출근 퇴근 야근 ' +
    '공부 시험 숙제 독서 연필 지우개 공책 책상 의자 칠판 도서관 강의 수업 복습 예습 영어 수학 과학 역사 음악 ' +
    '운동 산책 달리기 수영 요가 자전거 등산 축구 야구 농구 배구 탁구 테니스 줄넘기 스트레칭 헬스장 ' +
    '컴퓨터 키보드 마우스 모니터 노트북 스마트폰 충전기 이어폰 스피커 카메라 프린터 달력 시계 알람 메모 ' +
    '고양이 강아지 토끼 다람쥐 펭귄 코끼리 기린 호랑이 사자 여우 너구리 거북이 앵무새 돌고래 고래 ' +
    '행복 사랑 우정 용기 희망 감사 미소 웃음 친구 가족 선물 편지 약속 추억 여행 휴가 주말 소풍 ' +
    '김치찌개 된장국 비빔밥 떡볶이 김밥 라면 냉면 불고기 삼겹살 짜장면 짬뽕 만두 붕어빵 호떡 팥빙수 ' +
    '자동차 기차 비행기 지하철 버스 택시 배낭 우산 모자 장갑 목도리 운동화 안경 지갑 열쇠 ' +
    '집중 정리 계획 목표 성공 도전 노력 성장 변화 시작 완료 확인 준비 연습 기록 습관 루틴 체크').split(' ');
  const N = 100;
  let ty = null, best = 0;
  try { best = Number(localStorage.getItem('typingBest') || 0); } catch {}

  // 한글 타수: 초성1 + 중성(겹모음 2) + 종성(겹받침 2)
  const DV = new Set([9, 10, 11, 14, 15, 16, 19]), DJ = new Set([3, 5, 6, 9, 10, 11, 12, 13, 14, 15, 18]);
  function strokes(w) {
    let n = 0;
    for (const ch of w) {
      const c = ch.charCodeAt(0) - 0xac00;
      if (c < 0 || c > 11171) { n++; continue; }
      const jung = Math.floor((c % 588) / 28), jong = c % 28;
      n += 1 + (DV.has(jung) ? 2 : 1) + (jong ? (DJ.has(jong) ? 2 : 1) : 0);
    }
    return n;
  }
  function shuffle() {
    const a = POOL.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    const out = []; while (out.length < N) out.push(...a); return out.slice(0, N);
  }
  function start() {
    $('start').hidden = true; $('end').hidden = true; $('typing').hidden = false; document.body.classList.add('typing-on');
    ty = { words: shuffle(), i: 0, errors: 0, strokes: 0, t0: 0, done: false };
    $('tyIn').value = ''; paint(); setTimeout(() => $('tyIn').focus(), 30);
    cancelAnimationFrame(ty.raf); tick();
  }
  const elapsed = () => (ty.t0 ? (performance.now() - ty.t0) / 1000 : 0);
  const cpm = () => { const s = elapsed(); return s > 0.5 ? Math.round(ty.strokes / s * 60) : 0; };
  function paint() {
    const w = ty.words;
    $('tyWord').textContent = w[ty.i] || '';
    $('tyNext').textContent = w.slice(ty.i + 1, ty.i + 5).join('   ');
    $('tyCount').textContent = `${ty.i} / ${N}`;
    $('tyBar').style.width = (ty.i / N * 100) + '%';
    $('tyCpm').textContent = `${cpm()}타`;
    $('tyAcc').textContent = `${ty.i + ty.errors ? Math.round(ty.i / (ty.i + ty.errors) * 100) : 100}%`;
  }
  function tick() {
    if (!ty || ty.done) return;
    $('tyTime').textContent = `${elapsed().toFixed(1)}초`;
    if (Math.floor(performance.now() / 250) % 2 === 0) $('tyCpm').textContent = `${cpm()}타`;
    ty.raf = requestAnimationFrame(tick);
  }
  function submit() {
    if (!ty || ty.done) return;
    const v = $('tyIn').value.trim(); if (!v) return;
    const want = ty.words[ty.i];
    if (v === want) {
      ty.strokes += strokes(want); ty.i++; $('tyIn').value = '';
      $('tyWord').classList.remove('ok'); void $('tyWord').offsetWidth; $('tyWord').classList.add('ok');
      Sound.play('pop', 0.25);
      if (window.Typing.onWord) window.Typing.onWord(true);
      if (ty.i >= N) return finish();
    } else {
      ty.errors++; $('tyIn').select();
      $('tyBox').classList.remove('bad'); void $('tyBox').offsetWidth; $('tyBox').classList.add('bad');
      Sound.play('beep', 0.2);
      if (window.Typing.onWord) window.Typing.onWord(false);
    }
    paint();
  }
  async function finish() {
    ty.done = true;
    const sec = elapsed(), speed = Math.round(ty.strokes / sec * 60), acc = Math.round(N / (N + ty.errors) * 100);
    const isBest = speed * acc / 100 > best;
    if (isBest) { best = Math.round(speed * acc / 100); try { localStorage.setItem('typingBest', best); } catch {} }
    const score = Math.round(speed / 4 * acc / 100);
    const r = await api.action('gameReward', score);
    $('typing').hidden = true; document.body.classList.remove('typing-on');
    $('endTitle').textContent = `${speed}타 · ${sec.toFixed(1)}초`;
    $('endText').innerHTML = `정확도 ${acc}% (오타 ${ty.errors}번)${isBest ? '<br>🏆 최고 기록!' : `<br>최고 기록 ${best}타`}` + (r && r.ok ? `<br>꿀 +${r.coins} · 경험치 +${r.xp}` : '');
    $('end').hidden = false; $('again').dataset.mode = 'typing';
  }
  $('tyIn').addEventListener('keydown', (e) => {
    if (!ty) return;
    if (!ty.t0 && e.key.length === 1 || !ty.t0 && e.key === 'Process') ty.t0 = performance.now();
    if (e.key === 'Enter' || (e.key === ' ' && !e.isComposing)) { e.preventDefault(); setTimeout(submit, 0); }
    if (e.key === 'Escape') { e.stopPropagation(); api.gameClose(); }
  });
  // 한글 입력기에서 띄어쓰기가 조합을 끝내며 들어오는 경우
  $('tyIn').addEventListener('input', () => { if (ty && !ty.t0) ty.t0 = performance.now(); if (/\s$/.test($('tyIn').value)) submit(); });
  $('tyQuit').onclick = () => api.gameClose();
  $('tyRestart').onclick = start;
  window.Typing = { start, get on() { return !!ty && !ty.done; }, onWord: null, best: () => best };
})();
