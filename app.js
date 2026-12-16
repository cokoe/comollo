// comollo.kr — 글라디오의 시선(POV)과 목소리(KOE)가 남는 곳
import { firebaseConfig, OWNERS, COLL, FOLDER, COLL_G, COLL_B, COLL_C, GUEST_OPEN, COLL_S, COLL_P, VAPID_KEY, NOTIFY_URL, SUBS_URL, FIREBASE_VERSION as V } from './config.js?v=20261217c';

const CDN = `https://www.gstatic.com/firebasejs/${V}/`;
const [appM, authM, fs, stM] = await Promise.all([
  import(CDN + 'firebase-app.js'), import(CDN + 'firebase-auth.js'),
  import(CDN + 'firebase-firestore.js'), import(CDN + 'firebase-storage.js')
]);
const fbApp = appM.initializeApp(firebaseConfig);
const auth = authM.getAuth(fbApp);
const db = fs.getFirestore(fbApp);
let storage = null;
const st = () => (storage ||= stM.getStorage(fbApp));

// ---------- 작은 도구 ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// 지우기 확인 창 (2026-12-14): 브라우저 기본 confirm 창이 화면만 어둡게 하고 안 보이는 일이 있어 페이지 안 창으로 바꿈
function ask(msg, ok = '지우기') {
  return new Promise(res => {
    const d = document.createElement('dialog'); d.className = 'askbox';
    d.innerHTML = `<p>${esc(msg).replace(/\n/g, '<br>')}</p><div class="ask-acts"><button type="button" class="ask-no">취소</button><button type="button" class="ask-ok">${esc(ok)}</button></div>`;
    document.body.appendChild(d);
    const done = v => { d.close(); d.remove(); res(v); };
    d.querySelector('.ask-no').onclick = () => done(false);
    d.querySelector('.ask-ok').onclick = () => done(true);
    d.addEventListener('cancel', e => { e.preventDefault(); done(false); });
    d.addEventListener('click', e => { if (e.target === d) done(false); });
    d.showModal(); d.querySelector('.ask-no').focus();
  });
}
const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
function when(p) {
  const d = p.createdAt?.toDate ? p.createdAt.toDate() : new Date();
  const z = n => String(n).padStart(2, '0');
  return { date: `${d.getFullYear()}. ${z(d.getMonth() + 1)}. ${z(d.getDate())}`, dow: DOW[d.getDay()] };
}
// 글을 올린 시각: 02:34am
function clock(p) {
  const d = p.createdAt?.toDate ? p.createdAt.toDate() : null;
  if (!d) return '';
  const h = d.getHours() % 12 || 12;
  return String(h).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + (d.getHours() < 12 ? 'am' : 'pm');
}
// 방명록·한마디에 남긴 시각: 글라디오에게만 보임
const ownClock = p => isOwner && clock(p) ? `<span class="g-clock">${clock(p)}</span>` : '';
// 자막 언어와 파일 (자막은 저장소 subs/글아이디.json 에 둔다)
const SUB_LANGS = [['ko', '한국어'], ['en', 'English'], ['ja', '日本語'], ['zh', '中文'], ['es', 'Español'], ['fr', 'Français']];
// 남이 쓴 글이 지금 보는 언어와 다르면 '번역' 단추 → 구글 번역 새 창 (한국어로 보면 외국어 글에, 외국어로 보면 한국어 글에)
// 구글 번역으로 제목·본문을 5개 언어로 (글라디오가 글을 올릴 때만 불림)
// 번역 키는 공개 파일에 두지 않고, 주인만 읽을 수 있는 comollo_secret/translate 문서에 둔다
let trKey = null;
async function autoTranslate(title, body) {
  if (!title && !body) return null;
  if (!trKey) { const d = await fs.getDoc(fs.doc(db, 'comollo_secret', 'translate')); trKey = d.exists() ? d.data().key : null; }
  if (!trKey) return null;
  // 문단(빈 줄로 나뉜 덩어리) 단위로 통째로 보낸다 — 한 문장이 여러 줄에 걸쳐도 뜻이 이어지게.
  // 문단 안의 줄바꿈은 띄어쓰기로 잇고, 번역문은 문장이 끝날 때마다 줄을 바꾼다. 빈 줄은 원문 그대로.
  const parts = String(body || '').split(/(\n[ \t]*\n[\s]*)/);
  const idx = []; const q = [title || ' '];
  parts.forEach((t, i) => {
    if (i % 2) return;
    const para = t.split('\n').map(l => l.trim()).filter(Boolean).join(' ');
    if (para) { idx.push(i); q.push(para); }
  });
  const breakLines = (t, k) => (k === 'ja' || k === 'zh')
    ? t.replace(/([。！？!?…]+[」』”"）)]?)(?=\S)/g, '$1\n')
    : t.replace(/([.!?…]+["'”’»)]?)\s+(?=\S)/g, '$1\n');
  const targets = { en: 'en', ja: 'ja', zh: 'zh-CN', es: 'es', fr: 'fr' };
  const out = {};
  await Promise.all(Object.entries(targets).map(async ([k, tl]) => {
    const t = [];
    for (let i = 0; i < q.length; i += 100) {
      const r = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${trKey}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: q.slice(i, i + 100), source: 'ko', target: tl, format: 'text' })
      });
      if (!r.ok) throw new Error('translate ' + r.status);
      t.push(...(await r.json()).data.translations.map(x => x.translatedText));
    }
    const res = parts.map((x, i) => (i % 2) ? x : '');
    idx.forEach((pi, j) => { res[pi] = breakLines(t[j + 1], k); });
    out[k] = { title: title ? t[0] : '', body: res.join('') };
  }));
  return out;
}
const TR_WORD = { ko: '번역', en: 'Translate', ja: '翻訳', zh: '翻译', es: 'Traducir', fr: 'Traduire' };
function trLink(text) {
  const t = String(text || ''), lang = typeof subLang === 'string' ? subLang : 'ko';
  const hangul = /[가-힣]/.test(t), letters = /[A-Za-z\u3040-\u30ff\u4e00-\u9fff\u00c0-\u024f\u0400-\u04ff]/.test(t);
  const need = lang === 'ko' ? (!hangul && letters) : hangul;
  if (!need) return '';
  const tl = lang === 'zh' ? 'zh-CN' : lang;
  return `<a class="tr-link" href="https://translate.google.com/?sl=auto&tl=${tl}&op=translate&text=${encodeURIComponent(t)}" target="_blank" rel="noopener">${TR_WORD[lang] || '번역'} ↗</a>`;
}
let subLang = (() => { try { const v = localStorage.getItem('subLang'); if (v) return v; } catch (e) {} const n = (navigator.language || 'ko').slice(0, 2); return SUB_LANGS.some(([c]) => c === n) ? n : 'ko'; })();
const subCache = {};
// 글 번역: 저장소 trans/posts.json  { 글아이디: { en: { title, body }, … } }
let TR = {};
async function loadTR() { try { const r = await fetch('trans/posts.json', { cache: 'no-cache' }); if (r.ok) TR = await r.json(); } catch (e) {} }
// 번역: 글라디오가 다듬은 번역(trans/posts.json)이 먼저, 없으면 Firebase 확장이 자동으로 만든 기계 번역(p.translated)
const mtOf = p => {
  if (!p?.translated || subLang === 'ko') return null;
  const t = p.translated[subLang];
  return t && (t.title || t.body) ? { title: t.title ?? p.title ?? '', body: t.body ?? '' } : null;
};
const trOf = p => (subLang !== 'ko' && (TR[p?.id]?.[subLang] || mtOf(p))) || null;
const tTitle = p => trOf(p)?.title ?? p?.title ?? '';
const tBody = p => trOf(p)?.body ?? p?.body ?? '';
function setLang(c) { subLang = c; try { localStorage.setItem('subLang', c); } catch (e) {} document.documentElement.lang = c; paintSiteLangs(); pushRefresh(true); }
// 오른쪽 위 언어 버튼: 누르면 6개 언어가 펼쳐짐
function paintLangPick() {
  const cur = document.getElementById('lang-cur'), menu = document.getElementById('lang-menu'), btn = document.getElementById('lang-btn');
  if (!cur || !menu || !btn) return;
  cur.textContent = (SUB_LANGS.find(([c]) => c === subLang) || SUB_LANGS[0])[1];
  menu.innerHTML = SUB_LANGS.map(([c, n]) => `<button type="button" role="menuitemradio" aria-checked="${c === subLang}" data-pick-lang="${c}" class="${c === subLang ? 'on' : ''}">${n}</button>`).join('');
  menu.querySelectorAll('[data-pick-lang]').forEach(b => b.addEventListener('click', () => {
    menu.hidden = true; btn.setAttribute('aria-expanded', 'false');
    if (b.dataset.pickLang === subLang) return;
    setLang(b.dataset.pickLang); render();
  }));
  if (!btn.dataset.bound) {
    btn.dataset.bound = '1';
    btn.addEventListener('click', e => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute('aria-expanded', String(!menu.hidden)); });
    document.addEventListener('click', e => { if (!menu.hidden && !e.target.closest('#lang-pick')) { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); } });
  }
}
function paintSiteLangs() {
  paintLangPick();
  const box = document.getElementById('site-langs'); if (!box) return;
  box.innerHTML = SUB_LANGS.map(([c, n]) => `<button type="button" data-site-lang="${c}" class="${c === subLang ? 'on' : ''}" aria-pressed="${c === subLang}">${n}</button>`).join('');
  box.querySelectorAll('[data-site-lang]').forEach(b => b.addEventListener('click', () => { if (b.dataset.siteLang === subLang) return; setLang(b.dataset.siteLang); render(); }));
}
// 다듬은 자막 파일(subs/글아이디.json)이 먼저, 없으면 올릴 때 자동으로 만든 자막(글의 subsAuto)
const autoSubs = p => { const a = p?.subsAuto; if (!a || !a.ko?.length) return null; const o = {}; for (const [k, v] of Object.entries(a)) o[k] = v.map(c => [c.s, c.e, c.t]); return o; };
async function loadSubs(id, p) {
  if (id in subCache) return subCache[id];
  try { const r = await fetch(`subs/${id}.json`, { cache: 'no-cache' }); subCache[id] = r.ok ? await r.json() : null; }
  catch (e) { subCache[id] = null; }
  if (!subCache[id]) subCache[id] = autoSubs(p);
  return subCache[id];
}
const mmss = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
// own: 글라디오에게만 올린 시각(07:42pm)을 요일 옆에 보여 준다 (POV 한 글 화면)
const dateHTML = (p, own) => { const w = when(p); return `<div class="date">${w.date}<span class="dow">${w.dow}</span>${own && isOwner && clock(p) ? `<span class="dow tm">${clock(p)}</span>` : ''}${p.isPublic ? '' : '<span class="lock">비공개</span>'}</div>`; };
const ICON = {
  share: '<svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  play: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2 L14 8 L4 14 Z" fill="#111"/></svg>',
  pause: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2" width="3" height="12" fill="#111"/><rect x="10" y="2" width="3" height="12" fill="#111"/></svg>',
  camera: '<svg width="32" height="32" viewBox="0 0 28 28" aria-hidden="true"><rect x="3" y="7" width="22" height="16" rx="2" stroke="#6b6b6b" stroke-width="1.2" fill="none"/><circle cx="14" cy="15" r="4.5" stroke="#6b6b6b" stroke-width="1.2" fill="none"/><path d="M10 7 L11.5 4 H16.5 L18 7" stroke="#6b6b6b" stroke-width="1.2" fill="none"/></svg>',
  upload: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 14V3M5.5 7.5 10 3l4.5 4.5M3 15v2h14v-2" stroke="#6b6b6b" stroke-width="1.3" fill="none"/></svg>'
};

// ---------- 로그인 상태 ----------
let user = null;
let isOwner = false;
let authReady = false;

authM.onAuthStateChanged(auth, u => {
  user = u;
  isOwner = !!(u && u.emailVerified !== false && OWNERS.includes((u.email || '').toLowerCase()));
  $('#write-fab').hidden = !isOwner;
  $('#tab-plus').hidden = !isOwner;
  const first = !authReady;
  authReady = true;
  if (first && !isOwner) countVisit();
  // 로그인 상태가 바뀌면 화면을 다시 그린다 (비공개 글이 보이거나 사라짐)
  if (first || !document.body.classList.contains('writing')) render();
});

// ---------- 방문자 수 (글라디오만 본다) ----------
// 한 기기에서 하루에 한 번만 센다. 날짜는 한국 시간 기준. 글라디오(로그인)는 세지 않는다.
const kstDay = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }).replace(/-/g, '');
async function countVisit() {
  const day = kstDay();
  try { if (localStorage.getItem('visitDay') === day) return; localStorage.setItem('visitDay', day); } catch (e) { return; }
  const inc = { n: fs.increment(1) };
  try {
    await fs.setDoc(fs.doc(db, COLL_S, 'd-' + day), inc, { merge: true });
    await fs.setDoc(fs.doc(db, COLL_S, 'total'), inc, { merge: true });
  } catch (e) { /* 규칙이 아직 없으면 조용히 넘어간다 */ }
  // 들어온 곳·언어·시간(한국 시각)도 하루 단위로 센다 — 숫자만 남기고 누가 왔는지는 남기지 않는다
  const hour = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', hour12: false }).slice(0, 2);
  for (const k of ['s-' + day + '-' + visitSource(), 'l-' + day + '-' + visitLang(), 'h-' + day + '-' + hour]) {
    try { await fs.setDoc(fs.doc(db, COLL_S, k), inc, { merge: true }); } catch (e) { /* 규칙이 아직 없으면 조용히 */ }
  }
}
// 들어온 곳: 주소 끝 ?f=x 같은 표시 → 앞 페이지(리퍼러) → 앱 안 브라우저 → 홈 화면 앱 → 직접
const SRC_LABEL = { x: 'X', ig: '인스타', kakao: '카톡', search: '검색', yt: '유튜브', app: '홈 화면 앱', direct: '직접', etc: '기타' };
function visitSource() {
  try {
    const f = new URLSearchParams(location.search).get('f');
    if (f && SRC_LABEL[f]) return f;
    const r = (document.referrer && !document.referrer.startsWith(location.origin)) ? new URL(document.referrer).hostname : '';
    const ua = navigator.userAgent || '';
    if (/(^|\.)(t\.co|x\.com|twitter\.com)$/.test(r) || /Twitter/i.test(ua)) return 'x';
    if (/instagram\.com$/.test(r) || /Instagram/i.test(ua)) return 'ig';
    if (/kakao/.test(r) || /KAKAOTALK/i.test(ua)) return 'kakao';
    if (/youtube\.com$|youtu\.be$/.test(r)) return 'yt';
    if (/google\.|naver\.com$|daum\.net$|bing\.com$|yahoo\./.test(r)) return 'search';
    if (r) return 'etc';
    if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return 'app';
  } catch (e) {}
  return 'direct';
}
const LANG_LABEL = { ko: '한국어', en: '영어', ja: '일본어', zh: '중국어', es: '스페인어', fr: '프랑스어', etc: '기타' };
const visitLang = () => { const l = (navigator.language || 'ko').slice(0, 2).toLowerCase(); return LANG_LABEL[l] ? l : 'etc'; };
// 글마다 조회수(POV: 열어 본 수, KOE: 재생한 수) — 같은 휴대폰·같은 글은 하루 한 번만, 글라디오는 세지 않음. 숫자는 글라디오만 봄
async function countPost(id) {
  if (isOwner || !id) return;
  const k = 'pv:' + id + ':' + kstDay();
  try { if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch (e) { return; }
  try { await fs.setDoc(fs.doc(db, COLL_S, 'p-' + id), { n: fs.increment(1) }, { merge: true }); } catch (e) { /* 규칙이 아직 없으면 조용히 */ }
}
let viewMap = null;
async function loadViews(force) {
  if (!isOwner) return {};
  if (viewMap && !force) return viewMap;
  try { const snap = await fs.getDocs(fs.collection(db, COLL_S)); viewMap = {}; snap.docs.forEach(d => { if (d.id.startsWith('p-')) viewMap[d.id.slice(2)] = d.data().n || 0; }); }
  catch (e) { viewMap = {}; }
  return viewMap;
}
async function paintViews(icon) {
  if (!isOwner) return;
  const m = await loadViews(true);
  document.querySelectorAll('[data-views]').forEach(el => { el.textContent = `${icon || 'VIEW'} ${(m[el.dataset.views] || 0).toLocaleString('en-US')}`; el.classList.toggle('tw', (icon || 'VIEW') === 'VIEW'); el.hidden = false; });
}
async function paintStats() {
  const box = document.getElementById('site-stats'); if (!box) return;
  if (!isOwner) { box.hidden = true; box.textContent = ''; return; }
  try {
    const [t, d] = await Promise.all([fs.getDoc(fs.doc(db, COLL_S, 'total')), fs.getDoc(fs.doc(db, COLL_S, 'd-' + kstDay()))]);
    const n = x => (x.exists() ? x.data().n || 0 : 0).toLocaleString('en-US');
    box.innerHTML = `TOTAL <b>${n(t)}</b><span>·</span>TODAY <b>${n(d)}</b><button type="button" class="ss-more" aria-expanded="false">들어온 곳 ▾</button><div class="ss-pop" hidden></div>`;
    box.hidden = false;
    const btn = box.querySelector('.ss-more'), pop = box.querySelector('.ss-pop');
    btn.onclick = async () => {
      const open = pop.hidden; pop.hidden = !open; btn.setAttribute('aria-expanded', String(open));
      if (open) { pop.textContent = '불러오는 중…'; pop.innerHTML = await statsDetail(); }
    };
  } catch (e) { box.textContent = 'TOTAL — · TODAY —'; box.hidden = false; }
}

// 운영자에게만: 오늘과 최근 7일의 들어온 곳·언어·시간대
async function statsDetail() {
  try {
    const snap = await fs.getDocs(fs.collection(db, COLL_S));
    let pushN = null; try { pushN = (await fs.getDocs(fs.collection(db, COLL_P))).docs.length; } catch (e) {}
    const days = [...Array(7)].map((_, i) => new Date(Date.now() - i * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }).replace(/-/g, ''));
    const today = days[0], pick = { s: [{}, {}], l: [{}, {}], h: [{}, {}] };
    snap.docs.forEach(d => {
      const m = d.id.match(/^([slh])-(\d{8})-(\w+)$/); if (!m || !days.includes(m[2])) return;
      const v = d.data().n || 0, g = pick[m[1]];
      g[1][m[3]] = (g[1][m[3]] || 0) + v;
      if (m[2] === today) g[0][m[3]] = (g[0][m[3]] || 0) + v;
    });
    const line = (o, lab) => { const e = Object.entries(o).sort((a, b) => b[1] - a[1]); return e.length ? e.map(([k, v]) => `${lab ? (lab[k] || k) : k + '시'} <b>${v.toLocaleString('en-US')}</b>`).join('<i>·</i>') : '<span class="ss-none">아직 없음</span>'; };
    const top = o => { const e = Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 3); return e.length ? e.map(([k, v]) => `${k}시 <b>${v}</b>`).join('<i>·</i>') : '<span class="ss-none">아직 없음</span>'; };
    return `${pushN === null ? '' : `<div class="ss-push">새 글 알림 받는 기기 <b>${pushN.toLocaleString('en-US')}</b>대</div>`}<div class="ss-h">오늘</div>
      <div class="ss-r"><span>들어온 곳</span><p>${line(pick.s[0], SRC_LABEL)}</p></div>
      <div class="ss-r"><span>언어</span><p>${line(pick.l[0], LANG_LABEL)}</p></div>
      <div class="ss-r"><span>많은 시간</span><p>${top(pick.h[0])}</p></div>
      <div class="ss-h">최근 7일</div>
      <div class="ss-r"><span>들어온 곳</span><p>${line(pick.s[1], SRC_LABEL)}</p></div>
      <div class="ss-r"><span>언어</span><p>${line(pick.l[1], LANG_LABEL)}</p></div>
      <div class="ss-r"><span>많은 시간</span><p>${top(pick.h[1])}</p></div>
      <div class="ss-note">하루에 기기 한 대를 한 번만 셉니다. 들어온 곳 기록은 2026년 12월부터.</div>`;
  } catch (e) { return '불러오지 못했어요'; }
}

// ---------- 데이터 ----------
const col = () => fs.collection(db, COLL);
async function loadPosts(kind) {
  const q = isOwner
    ? fs.query(col(), fs.where('kind', '==', kind))
    : fs.query(col(), fs.where('kind', '==', kind), fs.where('isPublic', '==', true));
  const snap = await fs.getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.toMillis?.() ?? Date.now()) - (a.createdAt?.toMillis?.() ?? Date.now()));
}
async function loadPost(id) {
  const s = await fs.getDoc(fs.doc(db, COLL, id));
  return s.exists() ? { id: s.id, ...s.data() } : null;
}

// ---------- 화면 전환 ----------
const view = $('#view');
let audio = null; // KOE 재생기
function stopAudio() { if (audio) { audio.pause(); audio.src = ''; audio = null; } }
let recorder = null, recStream = null;
function stopRecorder() {
  try { if (recorder) { recorder.onstop = null; if (recorder.state === 'recording') recorder.stop(); } recStream?.getTracks().forEach(t => t.stop()); } catch (e) {}
  recorder = null; recStream = null;
}

window.addEventListener('hashchange', render);

async function render() {
  if (!authReady) return;
  stopAudio(); stopRecorder();
  const h = location.hash.replace(/^#\/?/, '');
  const [page, id] = h.split('/');
  const writing = page === 'write' || page === 'edit' || page === 'login';
  document.body.classList.toggle('writing', writing);
  $('#site-head').hidden = writing;
  $('.site-foot').hidden = writing;
  $('#tab-bar').hidden = writing;
  $('#write-fab').hidden = writing || !isOwner;
  const nav = page === 'koe' ? 'koe' : 'pov';
  $$('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === nav && !writing && page !== 'guest'));
  // 방명록에서는 꼬몰로에 색이 들고, 한 번 더 누르면 홈으로
  const mark = $('#mark'), inGuest = page === 'guest', guestOn = GUEST_OPEN || isOwner;
  mark.classList.toggle('on', inGuest && guestOn);
  mark.setAttribute('href', inGuest || !guestOn ? '#/' : '#/guest');
  mark.setAttribute('aria-label', inGuest || !guestOn ? '처음으로' : '방명록');
  if (!inGuest) clearInterval(gTimer);
  view.innerHTML = '';
  window.scrollTo(0, 0);
  if (!writing) { await loadTR(); paintSiteLangs(); paintStats(); document.documentElement.lang = subLang; }
  try {
    if (page === 'koe') await renderKoe(id);
    else if (page === 'p' && id) await renderSingle(id);
    else if (page === 'guest') await renderGuest();
    else if (page === 'tag' && id) await renderTag(id);
    else if (page === 'write') renderWrite(null);
    else if (page === 'edit' && id) await renderEdit(id);
    else if (page === 'login') { if (isOwner || sessionStorage.getItem('pinOk')) renderLogin(); else { location.replace('#/'); } }
    else await renderPov();
  } catch (e) {
    console.error(e);
    view.innerHTML = `<p class="empty">지금은 불러오지 못했습니다.<br>잠시 뒤 다시 열어 주세요.</p>`;
  }
}

// ---------- 새 글 알림 (웹 푸시) ----------
// 종을 눌러 허락한 기기만 받는다. 아이폰은 홈 화면에 추가한 앱에서만 된다.
const PUSH_TX = {
  ko: { on: '새 글 알림을 받고 있어요.', off: '끄기', offDone: '알림을 껐어요.', ask: '새 시선·목소리가 올라오면 알려 드릴까요?', yes: '알림 받기', ios: '아이폰에서는 홈 화면에 추가한 뒤에 알림을 받을 수 있어요.', iosHow: '아래 공유 버튼 → ‘홈 화면에 추가’ → 홈 화면의 comollo를 열고 이 종을 눌러 주세요.', no: '이 브라우저에서는 알림을 받을 수 없어요.', denied: '알림이 막혀 있어요. 휴대폰·브라우저 설정에서 이 사이트의 알림을 허용해 주세요.', wait: '잠시만요…', fail: '켜지 못했어요. 잠시 뒤 다시 눌러 주세요.', done: '이제 새 글이 올라오면 알려 드려요.' },
  en: { on: "You're getting new-post alerts.", off: 'Turn off', offDone: 'Alerts are off.', ask: 'Get a notification when a new post or voice goes up?', yes: 'Turn on', ios: 'On iPhone, add this site to your Home Screen first.', iosHow: 'Tap Share → “Add to Home Screen”, open comollo from your Home Screen, then tap this bell.', no: "This browser can't receive notifications.", denied: 'Notifications are blocked. Allow them for this site in your settings.', wait: 'One moment…', fail: "Couldn't turn on. Please try again.", done: "You'll be notified of new posts." }
};
const ptx = k => (PUSH_TX[subLang] || PUSH_TX.en)[k];
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const STANDALONE = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const pushCan = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const pushId = () => { try { return localStorage.getItem('pushId') || ''; } catch (e) { return ''; } };
const pushOn = () => !!pushId() && pushCan() && Notification.permission === 'granted';
let msgM = null;
async function pushToken() {
  msgM ||= await import(CDN + 'firebase-messaging.js');
  const m = msgM.getMessaging(fbApp);
  const reg = await navigator.serviceWorker.register('sw.js');
  await navigator.serviceWorker.ready;
  return msgM.getToken(m, { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg });
}
async function pushSave(token) {
  const id = await sha(token);
  await fs.setDoc(fs.doc(db, COLL_P, id), { token, lang: subLang, createdAt: fs.serverTimestamp() });
  try { localStorage.setItem('pushId', id); localStorage.setItem('pushDay', kstDay()); } catch (e) {}
}
// 켜 둔 기기는 하루에 한 번(또는 언어를 바꿀 때) 토큰을 새로 적어 둔다 — 토큰은 가끔 바뀐다
async function pushRefresh(force) {
  if (!pushOn()) return;
  try { if (!force && localStorage.getItem('pushDay') === kstDay()) return; } catch (e) {}
  try { const t = await pushToken(); if (t) { const old = pushId(); await pushSave(t); if (old && old !== pushId()) fs.deleteDoc(fs.doc(db, COLL_P, old)).catch(() => {}); } } catch (e) { console.warn('push refresh', e); }
}
function paintBell(msg) {
  const btn = document.getElementById('bell-btn'), pop = document.getElementById('bell-pop');
  if (!btn || !pop) return;
  btn.classList.toggle('on', pushOn());
  if (pop.hidden) return;
  let html;
  if (msg) html = `<p>${msg}</p>`;
  else if (pushOn()) html = `<p>🔔 ${ptx('on')}</p><div class="bp-acts"><button type="button" data-push="off">${ptx('off')}</button></div>`;
  else if (IOS && !STANDALONE) html = `<p><b>${ptx('ios')}</b></p><p class="bp-how">${ptx('iosHow')}</p>`;
  else if (!pushCan()) html = `<p>${ptx('no')}</p>`;
  else if (Notification.permission === 'denied') html = `<p>${ptx('denied')}</p>`;
  else html = `<p>${ptx('ask')}</p><div class="bp-acts"><button type="button" class="bp-yes" data-push="on">${ptx('yes')}</button></div>`;
  pop.innerHTML = html;
  pop.querySelector('[data-push="on"]')?.addEventListener('click', pushEnable);
  pop.querySelector('[data-push="off"]')?.addEventListener('click', pushDisable);
}
async function pushEnable() {
  paintBell(ptx('wait'));
  try {
    const perm = await Notification.requestPermission(); // 단추를 누른 바로 그 순간에 물어야 아이폰에서도 뜬다
    if (perm !== 'granted') { paintBell(perm === 'denied' ? ptx('denied') : ''); return; }
    const t = await pushToken();
    if (!t) throw new Error('no token');
    await pushSave(t);
    paintBell(ptx('done'));
  } catch (e) { console.error('push on', e); paintBell(ptx('fail')); }
}
async function pushDisable() {
  const id = pushId();
  try { msgM ||= await import(CDN + 'firebase-messaging.js'); await msgM.deleteToken(msgM.getMessaging(fbApp)); } catch (e) {}
  if (id) await fs.deleteDoc(fs.doc(db, COLL_P, id)).catch(() => {});
  try { localStorage.removeItem('pushId'); localStorage.removeItem('pushDay'); } catch (e) {}
  paintBell(ptx('offDone'));
}
function bindBell() {
  const btn = document.getElementById('bell-btn'), pop = document.getElementById('bell-pop');
  if (!btn || !pop || btn.dataset.bound) return;
  btn.dataset.bound = '1';
  btn.addEventListener('click', e => {
    e.stopPropagation(); pop.hidden = !pop.hidden; btn.setAttribute('aria-expanded', String(!pop.hidden));
    const lm = document.getElementById('lang-menu'); if (lm) lm.hidden = true;
    paintBell();
  });
  document.addEventListener('click', e => { if (!pop.hidden && !e.target.closest('#bell-pop') && !e.target.closest('#bell-btn')) { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); } });
  paintBell();
}
async function requestSubs(id, force) {
  try {
    const tok = await auth.currentUser?.getIdToken(); if (!tok) return null;
    delete subCache[id];
    const r = await fetch(SUBS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ postId: id, force: !!force }) });
    return await r.json().catch(() => ({ error: r.status }));
  } catch (e) { console.warn('subs', e); return { error: String(e.message || e) }; }
}
// 글라디오가 공개 글을 올리면 알림 서버에 '보내 줘'라고 부탁한다 (서버가 주인인지, 이미 보냈는지 다시 확인)
async function notifyNewPost(id) {
  try {
    const tok = await auth.currentUser?.getIdToken();
    if (!tok) return null;
    const r = await fetch(NOTIFY_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ postId: id }) });
    return r.ok ? await r.json() : null;
  } catch (e) { console.warn('notify', e); return null; }
}

// ---------- POV 목록 ----------
function faceHTML(id) {
  return `<button class="face" type="button" data-face="${id}" aria-label="글 펼치기" aria-expanded="false"><span><img src="img/face-sketch.png" alt=""><img class="c" src="img/face-color.png" alt=""></span></button>`;
}
// 글 하나의 사진들 (예전 글은 photo 하나, 새 글은 photos 여러 장 — photo는 늘 첫 장)
const photosOf = p => (p?.photos?.length ? p.photos : (p?.photo?.url ? [p.photo] : []));
function photoHTML(p, link) {
  const ph = photosOf(p);
  if (!ph.length) return '';
  const one = (x, i) => { const ar = x.w && x.h ? `aspect-ratio:${x.w}/${x.h}` : ''; return `<img class="photo" src="${esc(x.url)}" alt="" ${i ? 'loading="lazy"' : ''} style="${ar}">`; };
  if (ph.length === 1) { const img = one(ph[0], 0); return link ? `<a href="#/p/${p.id}" tabindex="-1">${img}</a>` : img; }
  // 여러 장: 옆으로 넘기는 사진첩 (첫 장 비율에 맞춘 틀)
  const f = ph[0], ar = f.w && f.h ? `aspect-ratio:${f.w}/${f.h}` : 'aspect-ratio:4/5';
  return `<div class="pics" data-pics style="${ar}">
    <div class="pics-track">${ph.map((x, i) => `<div class="pic">${one(x, i)}</div>`).join('')}</div>
    <button class="pics-nav prev" type="button" aria-label="이전 사진" hidden>‹</button>
    <button class="pics-nav next" type="button" aria-label="다음 사진">›</button>
    <span class="pics-n"><b>1</b> / ${ph.length}</span>
    <div class="pics-dots">${ph.map((_, i) => `<i${i ? '' : ' class="on"'}></i>`).join('')}</div>
  </div>`;
}
function bindPics(root) {
  $$('[data-pics]', root).forEach(box => {
    const tr = box.querySelector('.pics-track'), n = tr.children.length;
    const dots = [...box.querySelectorAll('.pics-dots i')], num = box.querySelector('.pics-n b');
    const prev = box.querySelector('.prev'), next = box.querySelector('.next');
    const at = () => Math.round(tr.scrollLeft / Math.max(1, tr.clientWidth));
    const paint = () => { const i = at(); dots.forEach((d, k) => d.classList.toggle('on', k === i)); num.textContent = i + 1; prev.hidden = i <= 0; next.hidden = i >= n - 1; };
    tr.addEventListener('scroll', () => requestAnimationFrame(paint), { passive: true });
    const go = d => tr.scrollTo({ left: (at() + d) * tr.clientWidth, behavior: 'smooth' });
    prev.addEventListener('click', () => go(-1)); next.addEventListener('click', () => go(1));
    box.tabIndex = 0;
    box.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); });
  });
}
async function renderPov() {
  const posts = await loadPosts('pov');
  if (!posts.length) {
    view.innerHTML = `<p class="empty">${isOwner ? '아직 남긴 시선이 없습니다.<br>＋를 눌러 첫 사진과 글을 남겨 보세요.' : '아직 남긴 시선이 없습니다.'}</p>`;
    return;
  }
  // 첫 화면: 가장 최신 글을 통째로, 그 아래에 모든 글 목록 (KOE처럼)
  povView(posts[0], posts);
}

// ---------- POV 글 하나 (위에 글 전체, 아래에 목록 — 목록을 누르면 그 글이 위로) ----------
async function renderSingle(id) {
  const [p, list] = await Promise.all([loadPost(id).catch(() => null), loadPosts('pov').catch(() => [])]); // 글과 목록을 한꺼번에
  if (!p || p.kind !== 'pov') { view.innerHTML = `<div class="wrap single"><a class="back" href="#/">← POV</a><p class="empty">볼 수 없는 글입니다.</p></div>`; return; }
  povView(p, list.length ? list : [p]);
}
// ---------- 글 주소 공유 ----------
// 휴대폰은 공유 창(카톡·문자 등), 컴퓨터는 주소 복사. 비공개 글에는 단추가 없다
const shareLabel = () => (subLang === 'ko' ? '공유' : subLang === 'ja' ? '共有' : subLang === 'zh' ? '分享' : subLang === 'es' ? 'Compartir' : subLang === 'fr' ? 'Partager' : 'Share');
// ---------- 꼬리표 (#해시태그) ----------
// 글마다 5개까지. '#' 없이 저장하고, 누르면 같은 꼬리표가 붙은 POV·KOE 글을 모아 본다
const parseTags = v => [...new Set(String(v || '').split(/[\s,]+/).map(t => t.replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 20)).filter(Boolean))].slice(0, 5);
const tagsOf = p => Array.isArray(p?.tags) ? p.tags.filter(t => typeof t === 'string' && t) : [];
const tagsHTML = p => { const t = tagsOf(p); return t.length ? `<div class="tags">${t.map(x => `<a class="tag" href="#/tag/${encodeURIComponent(x)}">#${esc(x)}</a>`).join('')}</div>` : ''; };
async function renderTag(name) {
  const tag = decodeURIComponent(name || '');
  document.title = '#' + tag + ' · comollo';
  const [pov, koe] = await Promise.all([loadPosts('pov'), loadPosts('koe')]);
  const list = [...pov, ...koe].filter(p => tagsOf(p).includes(tag))
    .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  view.innerHTML = `<div class="wrap tag-page">
    <h1 class="tag-head">#${esc(tag)}</h1>
    ${list.length ? `<section class="list pov-list" aria-label="#${esc(tag)}">${list.map(x => { const w = when(x); return `
      <a class="row" href="#/${x.kind === 'koe' ? 'koe' : 'p'}/${x.id}">
        <span class="dot"></span>
        ${x.photo?.url ? `<span class="th-wrap"><img class="th" src="${esc(x.photo.url)}" alt="" loading="lazy"></span>` : `<span class="th none tag-koe">KOE</span>`}
        <span class="t">${esc(tTitle(x) || '제목 없음')}</span>
        <span class="l">${x.isPublic ? '' : '비공개'}</span>
        <span class="d">${w.date}</span>
      </a>`; }).join('')}</section>` : `<p class="empty">아직 이 꼬리표가 붙은 글이 없어요.</p>`}
  </div>`;
}
const shareBtn = (p, kind) => p?.isPublic === false ? '' : `<span class="share-set">${isOwner ? xBtn(p, kind) : ''}<button type="button" class="share-btn" data-share="${kind}:${p.id}" aria-label="이 글 주소 공유">${ICON.share}<span>${shareLabel()}</span></button></span>`;
// 글라디오에게만: 제목·첫 문단·주소가 채워진 X 글쓰기 창을 연다. 주소 끝 ?f=x 로 X에서 온 방문을 센다
function xBtn(p, kind) {
  const first = String(p.body || '').replace(/\r/g, '').trim().split(/\n\s*\n/)[0] || '';
  const tail = kind === 'koe' ? '끝까지 듣기는 홈페이지에서!' : '누르시면 홈페이지에서 사진과 글을 보실 수 있어요!';
  const text = [p.title || '', first.length > 140 ? first.slice(0, 140) + '…' : first, tail].filter(Boolean).join('\n\n');
  const url = `https://comollo.kr/${kind === 'koe' ? 'koe' : 'p'}/${p.id}?f=x`;
  const tg = tagsOf(p);
  const href = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}${tg.length ? '&hashtags=' + encodeURIComponent(tg.join(',')) : ''}`;
  return `<a class="share-btn x-btn" href="${href}" target="_blank" rel="noopener" aria-label="X에 올리기"><b>𝕏</b></a>`;
}
function flash(msg) {
  let t = document.getElementById('flash');
  if (!t) { t = document.createElement('div'); t.id = 'flash'; t.className = 'flash'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('on'); clearTimeout(flash.t); flash.t = setTimeout(() => t.classList.remove('on'), 1800);
}
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-share]'); if (!b) return;
  const [kind, id] = b.dataset.share.split(':');
  const url = `${location.origin}/${kind === 'koe' ? 'koe' : 'p'}/${id}`; // # 없는 깔끔한 주소 (404.html 이 사이트 안 주소로 넘겨 준다)
  const title = (document.title || 'comollo');
  if (navigator.share && matchMedia('(pointer:coarse)').matches) {
    try { await navigator.share({ title, url }); return; } catch (err) { if (err && err.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); flash(subLang === 'ko' ? '주소를 복사했어요' : 'Link copied'); }
  catch (err) { window.prompt(subLang === 'ko' ? '이 주소를 복사해 주세요' : 'Copy this link', url); }
});

function povView(p, list) {
  // 편집기에서 비운 줄은 빈 줄로 살린다 (여러 번 비우면 한 칸으로)
  const paras = String(tBody(p)).replace(/\n{3,}/g, '\n\n').replace(/^\s+|\s+$/g, '').split('\n');
  document.title = (tTitle(p) ? tTitle(p) + ' · ' : '') + 'comollo';
  view.innerHTML = `<div class="wrap single pov-one">
    ${photoHTML(p, false)}
    <div class="meta-row">${dateHTML(p, true)}${shareBtn(p, 'p')}</div>${isOwner ? `<span class="views" data-views="${p.id}" hidden></span>` : ''}
    <div class="title-row"><span class="face still" aria-hidden="true"><span><img class="c" src="img/face-color.png" alt=""></span></span>${tTitle(p) ? `<h1 class="post-title">${esc(tTitle(p))}</h1>` : ''}</div>
    <div class="body">${paras.map(t => t.trim() ? `<p>${esc(t)}</p>` : '<p class="br" aria-hidden="true"></p>').join('')}</div>
    ${tagsHTML(p)}
    ${isOwner ? `<div class="owner-tools"><a href="#/edit/${p.id}">수정</a><button type="button" id="del">삭제</button></div>` : ''}
    <section class="cmts" id="p-cmts"></section>
  </div>
  ${list.length > 1 ? `<section class="list pov-list" aria-label="시선 목록">${list.map(x => { const w = when(x); return `
    <a class="row${x.id === p.id ? ' sel' : ''}" href="#/p/${x.id}"${x.id === p.id ? ' aria-current="page"' : ''}>
      <span class="dot"></span>
      ${x.photo?.url ? `<span class="th-wrap"><img class="th" src="${esc(x.photo.url)}" alt="" loading="lazy">${photosOf(x).length > 1 ? `<i class="th-n">${photosOf(x).length}</i>` : ''}</span>` : '<span class="th none"></span>'}
      <span class="t">${esc(tTitle(x) || '제목 없음')}</span>
      <span class="l">${x.isPublic ? '' : '비공개'}</span>
      <span class="d">${w.date}<span class="dow" style="margin-left:8px">${w.dow}</span></span>
      ${isOwner ? `<span class="views" data-views="${x.id}" hidden></span>` : ''}
    </a>`; }).join('')}</section>` : ''}`;
  $('#del')?.addEventListener('click', () => removePost(p));
  bindPics(view);
  renderComments($('#p-cmts'), p.id);
  countPost(p.id); paintViews('VIEW');
}

// ---------- 댓글 (POV·KOE 글마다, 200자, 대댓글 한 단계) ----------
const CMT_MAX = 200;
const FAKE_NAMES = ['글라디오', 'gladio', '심규혁', 'comollo', '꼬몰로'];
// 한 번 본 댓글은 휴대폰에 기억해 두었다가 바로 보여 주고, 뒤에서 새 댓글을 받아 바뀐 게 있을 때만 다시 그린다
async function renderComments(box, postId) {
  if (!box) return;
  box.dataset.post = postId;
  const key = 'cmc:' + postId;
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) {}
  const revive = arr => arr.map(c => ({ ...c, createdAt: c.at ? { toMillis: () => c.at, toDate: () => new Date(c.at) } : null }));
  if (cached) drawComments(box, postId, revive(cached));
  else box.innerHTML = '<p class="c-empty">댓글 불러오는 중…</p>';
  let all;
  try {
    all = (await fs.getDocs(fs.query(fs.collection(db, COLL_C), fs.where('postId', '==', postId)))).docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (e) {
    console.error(e);
    if (!cached && box.dataset.post === postId) box.innerHTML = `<p class="c-empty">${e?.code === 'permission-denied' ? '댓글은 곧 열려요.' : '댓글을 불러오지 못했습니다.'}</p>`;
    return;
  }
  if (box.dataset.post !== postId) return; // 그새 다른 글로 넘어갔으면 그만
  const slim = all.map(c => ({ id: c.id, postId: c.postId, parent: c.parent || '', name: c.name || '', text: c.text, owner: !!c.owner, at: c.createdAt?.toMillis ? c.createdAt.toMillis() : Date.now() }));
  const sig = JSON.stringify(slim);
  try { localStorage.setItem(key, sig); } catch (e) {}
  if (cached && JSON.stringify(cached) === sig) return; // 바뀐 게 없으면 그대로 둔다
  if (box.contains(document.activeElement) && document.activeElement.value) return; // 쓰는 중이면 방해하지 않기
  drawComments(box, postId, all);
}
function drawComments(box, postId, all) {
  const ms = c => c.createdAt?.toMillis ? c.createdAt.toMillis() : Date.now();
  all.sort((a, b) => ms(a) - ms(b));
  const tops = all.filter(c => !c.parent), kids = id => all.filter(c => c.parent === id);
  const item = (c, reply) => `<div class="c-item${reply ? ' c-reply' : ''}${c.owner ? ' c-owner' : ''}" data-c="${c.id}">
      <div class="c-meta"><b>${reply ? '<i class="c-arrow">↳</i>' : ''}${esc(c.owner ? '글라디오' : (c.name || '손님'))}${c.owner ? ' <img class="c-badge" src="img/face-color.png" alt="">' : ''}</b><span>${when(c).date} ${clock(c)}</span></div>
      <p class="c-text">${esc(c.text)}</p>
      <div class="c-acts">${trLink(c.text)}${reply ? '' : `<button type="button" data-creply="${c.id}">답글</button>`}${isOwner ? `<button type="button" class="c-del" data-cdel="${c.id}">지우기</button>` : ''}</div>
      ${reply ? '' : `<div class="c-slot" id="cs-${c.id}"></div>`}
    </div>`;
  box.innerHTML = `<div class="c-head"><span class="en">comments</span><span class="ko">댓글</span>${all.length ? `<span class="c-n">${all.length}</span>` : ''}</div>
    <div class="c-list">${tops.length ? tops.map(c => item(c) + kids(c.id).map(k => item(k, true)).join('')).join('') : '<p class="c-empty">첫 댓글을 남겨 주세요.</p>'}</div>
    <div class="c-new" id="c-new"></div>`;
  formInto($('#c-new', box), '');
  $$('[data-creply]', box).forEach(b => b.addEventListener('click', () => {
    const slot = $('#cs-' + b.dataset.creply, box);
    if (slot.innerHTML) { slot.innerHTML = ''; return; }
    $$('.c-slot', box).forEach(x => x.innerHTML = '');
    formInto(slot, b.dataset.creply);
    $('textarea', slot)?.focus();
  }));
  $$('[data-cdel]', box).forEach(b => b.addEventListener('click', async () => {
    if (!(await ask('이 댓글을 지울까요? 달린 답글도 함께 지워집니다.'))) return;
    try {
      for (const k of kids(b.dataset.cdel)) await fs.deleteDoc(fs.doc(db, COLL_C, k.id));
      await fs.deleteDoc(fs.doc(db, COLL_C, b.dataset.cdel));
      renderComments(box, postId);
    } catch (e) { console.error(e); }
  }));
  function formInto(el, parent) {
    el.innerHTML = `<form class="c-form" autocomplete="off">
      ${isOwner ? '<span class="c-as">글라디오로 남겨요</span>' : '<input name="n" maxlength="20" placeholder="이름 (적지 않아도 돼요)">'}
      <textarea name="t" maxlength="${CMT_MAX}" rows="2" placeholder="${parent ? '답글 남기기' : '댓글 남기기'}"></textarea>
      <input class="g-trap" name="hp" tabindex="-1" aria-hidden="true">
      <div class="c-row"><span class="c-count">0 / ${CMT_MAX}</span><button class="c-send" type="submit" disabled>${parent ? '답글' : '남기기'}</button></div>
      <span class="c-msg"></span>
    </form>`;
    const f = $('form', el), t = f.t, send = $('.c-send', f), msg = $('.c-msg', f);
    t.addEventListener('input', () => { $('.c-count', f).textContent = `${t.value.length} / ${CMT_MAX}`; send.disabled = !t.value.trim(); });
    f.addEventListener('submit', async e => {
      e.preventDefault();
      if (f.hp.value) return; // 자동 글쓰기 기계 거르기
      const name = isOwner ? '글라디오' : (f.n.value.trim().slice(0, 20));
      if (!isOwner && FAKE_NAMES.includes(name.toLowerCase())) { msg.textContent = '다른 이름을 적어 주세요.'; return; }
      const last = +localStorage.getItem('cLast') || 0;
      if (!isOwner && Date.now() - last < 30000) { msg.textContent = '조금 뒤에 다시 남겨 주세요.'; return; }
      const text = t.value.trim().slice(0, CMT_MAX); if (!text) return;
      send.disabled = true; msg.textContent = '';
      const data = { postId, parent, name, text, createdAt: fs.serverTimestamp() };
      if (isOwner) data.owner = true;
      try {
        await fs.addDoc(fs.collection(db, COLL_C), data);
        try { localStorage.setItem('cLast', String(Date.now())); } catch (e) {}
        renderComments(box, postId);
      } catch (err) { console.error(err); msg.textContent = '남기지 못했습니다. 잠시 뒤 다시 해 주세요.'; send.disabled = false; }
    });
  }
}

// ---------- KOE ----------
async function renderKoe(selId) {
  document.title = 'KOE · comollo';
  const posts = await loadPosts('koe');
  if (!posts.length) {
    view.innerHTML = `<p class="empty">${isOwner ? '아직 남긴 목소리가 없습니다.<br>＋를 눌러 첫 목소리를 남겨 보세요.' : '아직 남긴 목소리가 없습니다.'}</p>`;
    return;
  }
  let cur = posts.find(p => p.id === selId) || posts[0];
  view.innerHTML = `<div class="koe">
    <section class="stage">
      <div class="tt" id="tt" aria-hidden="true">
        <div class="tt-disc"><div class="tt-label"><img src="img/comollo-sketch.png" alt=""><img class="c" src="img/comollo-color.png" alt=""></div></div>
        <div class="tt-pivot"></div><div class="tt-arm"></div>
      </div>
      <div class="stage-info">
        <div class="meta-row"><div id="k-date"></div><span id="k-share"></span></div>
        <h1 id="k-title"></h1>
        <p id="k-text"></p>
        <div id="k-tags"></div>
        <span class="k-time" id="k-time"></span>${isOwner ? '<span class="views k-views" id="k-views" hidden></span>' : ''}
        <div class="player">
          <button class="play" id="k-play" type="button" aria-label="재생">${ICON.play}</button>
          <div class="bar-wrap">
            <div class="bar" id="k-bar" role="slider" aria-label="재생 위치" tabindex="0"><i id="k-fill"></i></div>
            <div class="times"><span id="k-now">0:00</span><span id="k-dur">0:00</span></div>
          </div>
        </div>
        <div class="subs" id="k-subs" hidden>
          <p class="sub-line" id="k-sub" aria-live="polite"></p>
          <div class="sub-langs" id="k-langs" role="group" aria-label="자막 언어"></div>
        </div>
        ${isOwner ? `<div class="owner-tools" style="margin-top:8px"><a href="#" id="k-edit">수정</a><button type="button" id="k-del">삭제</button><button type="button" id="k-subs-auto">자동 자막 다시 만들기</button></div>` : ''}
        <section class="cmts" id="k-cmts"></section>
      </div>
    </section>
    <section class="list">${posts.map(p => { const w = when(p); return `
      <button class="row" type="button" data-id="${p.id}">
        <span class="dot"></span>
        <span class="t">${esc(tTitle(p) || '제목 없음')}</span>
        <span class="l">${p.isPublic ? '' : '비공개'}</span>
        <span class="d">${w.date}<span class="dow" style="margin-left:8px">${w.dow}</span></span>
        <span class="r">${mmss(p.audio?.duration)}</span>
        ${isOwner ? `<span class="views" data-views="${p.id}" hidden></span>` : ''}
      </button>`; }).join('')}</section>
  </div>`;

  const tt = $('#tt'), playBtn = $('#k-play'), fill = $('#k-fill');
  const dur = () => (audio && isFinite(audio.duration) && audio.duration > 0) ? audio.duration : (cur.audio?.duration || 0);
  const paint = () => {
    if (!fill.isConnected) return; // 다른 화면으로 넘어간 뒤면 그만
    const d = dur(), t = audio ? audio.currentTime : 0;
    fill.style.width = d ? Math.min(100, t / d * 100) + '%' : '0%';
    $('#k-now').textContent = mmss(t); $('#k-dur').textContent = mmss(d);
    showSub();
  };
  // ---- 자막: subs/글아이디.json 이 있으면 목소리에 맞춰 한 줄씩 ----
  let subs = null;
  const subBox = $('#k-subs'), subLine = $('#k-sub'), langBox = $('#k-langs');
  function paintLangs() {
    const have = SUB_LANGS.filter(([c]) => subs?.[c]?.length);
    if (!have.length) { subBox.hidden = true; return; }
    if (!have.some(([c]) => c === subLang)) subLang = have[0][0];
    subBox.hidden = false;
    langBox.innerHTML = have.map(([c, n]) => `<button type="button" data-lang="${c}" class="${c === subLang ? 'on' : ''}" aria-pressed="${c === subLang}">${n}</button>`).join('');
    $$('[data-lang]', langBox).forEach(b => b.addEventListener('click', () => { setLang(b.dataset.lang); paintLangs(); paintKoeText(cur); $$('.row').forEach(r => { const q = posts.find(x => x.id === r.dataset.id); $('.t', r).textContent = tTitle(q) || '제목 없음'; }); }));
    showSub(true);
  }
  function paintKoeText(p) { $('#k-title').textContent = tTitle(p); $('#k-text').textContent = tBody(p); const kt = $('#k-tags'); if (kt) kt.innerHTML = tagsHTML(p); }
  function showSub(force) {
    const cues = subs?.[subLang]; if (!cues?.length) return;
    const t = audio ? audio.currentTime : 0, started = audio && (t > 0 || !audio.paused);
    const c = cues.find(q => t >= q[0] && t < q[1]);
    const txt = started ? (c ? c[2] : '') : cues[0][2];
    subLine.classList.toggle('idle', !started);
    if (force || subLine.textContent !== txt) subLine.textContent = txt;
  }
  const setPlaying = on => {
    tt.classList.toggle('on', on);
    playBtn.innerHTML = on ? ICON.pause : ICON.play;
    playBtn.setAttribute('aria-label', on ? '일시정지' : '재생');
  };
  function select(p, autoplay) {
    stopAudio(); setPlaying(false);
    cur = p;
    history.replaceState(null, '', '#/koe/' + p.id);
    $('#k-date').innerHTML = dateHTML(p);
    $('#k-share').innerHTML = shareBtn(p, 'koe');
    paintKoeText(p);
    $('#k-time').textContent = clock(p);
    if ($('#k-views')) { $('#k-views').dataset.views = p.id; paintViews('▶\uFE0E'); }
    if ($('#k-edit')) $('#k-edit').href = '#/edit/' + p.id;
    $$('.row').forEach(r => r.classList.toggle('sel', r.dataset.id === p.id));
    subs = null; subBox.hidden = true; subLine.textContent = '';
    loadSubs(p.id, p).then(x => { if (cur !== p) return; subs = x; paintLangs(); });
    renderComments($('#k-cmts'), p.id);
    audio = new Audio(p.audio?.url || '');
    audio.preload = 'metadata';
    audio.addEventListener('timeupdate', paint);
    audio.addEventListener('seeked', paint);
    audio.addEventListener('loadedmetadata', paint);
    audio.addEventListener('play', () => { setPlaying(true); countPost(p.id); });
    audio.addEventListener('pause', () => setPlaying(false));
    audio.addEventListener('ended', () => { setPlaying(false); paint(); });
    paint();
    if (autoplay) audio.play().catch(() => {});
  }
  playBtn.addEventListener('click', () => {
    if (!audio) return select(cur, true);
    if (audio.paused) { if (audio.ended) audio.currentTime = 0; audio.play().catch(() => {}); } else audio.pause();
  });
  const seek = x => { if (!audio) return; const r = $('#k-bar').getBoundingClientRect(); const d = dur(); if (d) audio.currentTime = Math.max(0, Math.min(1, (x - r.left) / r.width)) * d; paint(); };
  // 재생 막대: 누르거나 끌어서 원하는 위치로 (휴대폰 손가락으로도)
  const bar = $('#k-bar');
  bar.addEventListener('pointerdown', e => {
    if (!audio) return;
    e.preventDefault(); bar.setPointerCapture(e.pointerId); bar.classList.add('drag'); seek(e.clientX);
    const mv = ev => seek(ev.clientX);
    const up = () => { bar.classList.remove('drag'); bar.removeEventListener('pointermove', mv); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up); };
    bar.addEventListener('pointermove', mv); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
  });
  $('#k-bar').addEventListener('keydown', e => { if (!audio) return; if (e.key === 'ArrowRight') audio.currentTime += 5; if (e.key === 'ArrowLeft') audio.currentTime -= 5; paint(); });
  $$('.row').forEach(r => r.addEventListener('click', () => select(posts.find(p => p.id === r.dataset.id), true)));
  $('#k-del')?.addEventListener('click', () => removePost(cur));
  // 글라디오만: 자동 자막을 다시 만든다 (구글 음성 인식, 1분쯤). 다듬은 자막 파일이 있으면 화면에는 그 파일이 계속 보인다
  $('#k-subs-auto')?.addEventListener('click', async e => {
    const b = e.currentTarget, p = cur; if (!p) return;
    b.disabled = true; b.textContent = '자막 만드는 중… (1분쯤)';
    const r = await requestSubs(p.id, true);
    b.disabled = false; b.textContent = '자동 자막 다시 만들기';
    if (r && r.cues) {
      try { const d = await fs.getDoc(fs.doc(db, COLL, p.id)); if (d.exists()) p.subsAuto = d.data().subsAuto; } catch (_) {}
      delete subCache[p.id];
      flash(`자동 자막 ${r.cues}줄을 만들었어요`);
      if (cur === p) select(p, false);
    } else flash('자막을 만들지 못했어요' + (r && r.error ? ` (${r.error})` : ''));
  });
  select(cur, false);
}

// ---------- 방명록 (꼬몰로를 누르면 열림) ----------
// 누구나 이름·글을 남기고, 글라디오는 글마다 목소리로 답한다.
// 목소리 답은 왼쪽에 빈티지 카세트가 돌고, 오른쪽으로 파형이 흐른다.
// 목소리 답의 작은 레코드판 (호박 오렌지, 가운데 스케치 꼬몰로) — 재생하면 돈다
const CASSETTE = `<svg class="cas" viewBox="0 0 44 44" aria-hidden="true">
  <defs><radialGradient id="vshine" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
  <g class="reel">
    <circle cx="22" cy="22" r="20.5" fill="#d9692b" stroke="#1d1d1d" stroke-opacity=".5" stroke-width=".6"/>
    <circle cx="22" cy="22" r="19" fill="none" stroke="#000" stroke-opacity=".18" stroke-width=".35"/><circle cx="22" cy="22" r="17" fill="none" stroke="#000" stroke-opacity=".18" stroke-width=".35"/><circle cx="22" cy="22" r="15" fill="none" stroke="#000" stroke-opacity=".18" stroke-width=".35"/><circle cx="22" cy="22" r="13" fill="none" stroke="#000" stroke-opacity=".18" stroke-width=".35"/><circle cx="22" cy="22" r="11.5" fill="none" stroke="#000" stroke-opacity=".18" stroke-width=".35"/>
    <circle cx="22" cy="22" r="20.5" fill="url(#vshine)"/>
    <circle cx="22" cy="22" r="8.2" fill="#fff6ea" stroke="#3a332a" stroke-width=".5"/>
    <image href="img/face-sketch.png" x="16.2" y="16.2" width="11.6" height="11.6"/>
    <circle cx="22" cy="22" r="1" fill="#2b2620"/>
  </g>
</svg>`;

// 녹음 파일에서 파형(막대 높이 160개)을 뽑는다
async function wavePeaks(blob, n = 160) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    const buf = await new Promise((res, rej) => blob.arrayBuffer().then(ab => { const p = ctx.decodeAudioData(ab, res, rej); if (p?.then) p.then(res, rej); }, rej));
    const ch = buf.getChannelData(0), step = Math.floor(ch.length / n) || 1, out = [];
    // 구간마다 소리 크기(RMS)를 잰다 — 버튼 소리 같은 순간 큰 소리에 덜 휘둘린다
    for (let i = 0; i < n; i++) { let sum = 0, c = 0; for (let j = i * step, e = Math.min(ch.length, j + step); j < e; j += 2) { sum += ch[j] * ch[j]; c++; } out.push(Math.sqrt(sum / (c || 1))); }
    ctx.close?.();
    return out.map(v => Math.round(v * 10000) / 10000);
  } catch (e) { return null; }
}
// 파형 높이 고르기: 가장 큰 15%는 넘치게 두고, 나머지 목소리가 잘 보이도록 맞춘다 (이미 올린 답에도 적용)
const normCache = new WeakMap();
function normPeaks(peaks) {
  if (normCache.has(peaks)) return normCache.get(peaks);
  const sorted = [...peaks].sort((a, b) => a - b), ref = Math.max(sorted[Math.floor(sorted.length * 0.85)] || 0, 1e-4);
  const out = peaks.map(v => Math.pow(Math.min(1, v / ref), 0.7));
  normCache.set(peaks, out); return out;
}
// 파형이 없을 때 쓰는 대신 모양 (글마다 늘 같은 모양)
function fakePeaks(seed, n = 160) {
  let h = 0; for (const c of String(seed)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const out = []; for (let i = 0; i < n; i++) { h = (h * 1103515245 + 12345) >>> 0; out.push(0.25 + (h % 1000) / 1000 * 0.75 * (0.6 + 0.4 * Math.sin(i / 7))); }
  return out;
}
// 파형 그리기: 재생 위치가 늘 왼쪽 30% 자리에 있고, 파형이 오른쪽에서 왼쪽으로 흘러간다
function drawWave(cv, peaks, prog) {
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  if (!W) return;
  if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  peaks = normPeaks(peaks);
  const step = 3, bw = 1.8, ph = Math.round(W * 0.3), off = prog * peaks.length * step, mid = H / 2;
  g.fillStyle = '#e4e4e4'; g.fillRect(0, mid - 0.5, W, 1);
  for (let i = 0; i < peaks.length; i++) {
    const x = ph + i * step - off;
    if (x < -step || x > W) continue;
    const h = Math.max(2, peaks[i] * (H - 6));
    g.fillStyle = x < ph ? '#222' : '#c2c2c2';
    g.fillRect(x, mid - h / 2, bw, h);
  }
  g.fillStyle = '#c4302b'; g.fillRect(ph, 3, 1, H - 6);
}

// 방문자용: 12월 20일 일요일부터 쌓인 자리만 (그 전 글은 '열려 있는 동안만 공개'로 받았으니 글라디오만 봄)
const PUBLIC_FROM = '20261220';
const loadGuestPublic = async () => (await fs.getDocs(fs.query(fs.collection(db, COLL_G), fs.where('week', '>=', PUBLIC_FROM), fs.limit(500)))).docs.map(d => ({ id: d.id, ...d.data() }));
const loadGuest = async () => (await fs.getDocs(fs.query(fs.collection(db, COLL_G), fs.orderBy('createdAt', 'desc'), fs.limit(200))))
  .docs.map(d => ({ id: d.id, ...d.data() }));

// 방명록 시간표: 매주 일요일 밤 10시 ~ 월요일 밤 12시(한국 시간), 선착순 다섯 자리
const KST = 9 * 3600e3, SLOTS = 5;
const ymd = d => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
function guestWin(now = Date.now()) {
  const k = new Date(now + KST), dow = k.getUTCDay(), h = k.getUTCHours();
  const open = (dow === 0 && h >= 22) || dow === 1;
  const back = dow === 0 ? (h >= 22 ? 0 : 7) : dow;           // 가장 최근(또는 지금) 문이 열린 일요일
  const sun = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate() - back));
  const ahead = dow === 0 && h < 22 ? 0 : 7 - dow;             // 다음에 문이 열릴 일요일
  const next = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate() + ahead, 22) - KST;
  return { open, key: ymd(sun), next, month: ymd(k).slice(0, 6) };
}
const leftText = ms => { const m = Math.max(0, Math.ceil(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), mm = m % 60; return `${d ? d + '일 ' : ''}${d || h ? h + '시간 ' : ''}${mm}분`; };
let gTimer = 0;

// 한마디: 목소리 자리와 따로, 언제나 열려 있는 글 방명록
async function renderBoard() {
  const box = $('#g-board'); if (!box) return;
  box.innerHTML = `<div class="g-head g-bhead"><span class="en">NOTES</span><span class="ko">한마디</span></div>
    <p class="g-bnote">언제든 한마디 남겨 주세요. 남긴 글은 누구나 볼 수 있어요.</p>
    <form class="g-form" id="b-form" autocomplete="off">
      <input id="b-name" maxlength="20" placeholder="이름 (적지 않아도 돼요)">
      <textarea id="b-text" maxlength="300" rows="2" placeholder="남기고 싶은 말"></textarea>
      <input class="g-trap" id="b-hp" tabindex="-1" aria-hidden="true">
      <div class="g-row"><span class="g-count" id="b-count">0 / 300</span><button class="g-send" id="b-send" type="submit" disabled>남기기</button></div>
      <span class="g-msg" id="b-msg"></span>
    </form>
    <div id="b-list"><p class="g-empty">불러오는 중…</p></div>`;
  const text = $('#b-text'), send = $('#b-send'), msg = $('#b-msg');
  text.addEventListener('input', () => { $('#b-count').textContent = `${text.value.length} / 300`; send.disabled = !text.value.trim(); });
  $('#b-form').addEventListener('submit', async e => {
    e.preventDefault();
    if ($('#b-hp').value) return; // 자동 글쓰기 기계 거르기
    const last = +localStorage.getItem('bLast') || 0;
    if (Date.now() - last < 60000) { msg.textContent = '조금 뒤에 다시 남겨 주세요.'; return; }
    const t = text.value.trim(); if (!t) return;
    send.disabled = true; msg.textContent = '';
    try {
      await fs.addDoc(fs.collection(db, COLL_B), { name: $('#b-name').value.trim().slice(0, 20), text: t.slice(0, 300), createdAt: fs.serverTimestamp() });
      try { localStorage.setItem('bLast', String(Date.now())); } catch (e) {}
      text.value = ''; $('#b-count').textContent = '0 / 300';
      msg.textContent = '남겨 주셔서 고맙습니다.';
      paint();
    } catch (e) { console.error(e); msg.textContent = '남기지 못했습니다. 잠시 뒤 다시 해 주세요.'; send.disabled = false; }
  });
  async function paint() {
    const list = $('#b-list'); if (!list) return;
    let items;
    try { items = (await fs.getDocs(fs.query(fs.collection(db, COLL_B), fs.orderBy('createdAt', 'desc'), fs.limit(100)))).docs.map(d => ({ id: d.id, ...d.data() })); }
    catch (e) {
      console.error(e);
      if (e?.code === 'permission-denied') $('#b-form').hidden = true;
      list.innerHTML = `<p class="g-empty">${e?.code === 'permission-denied' ? '한마디 칸은 곧 열려요.' : '지금은 불러오지 못했습니다.'}</p>`; return;
    }
    if (!items.length) { list.innerHTML = '<p class="g-empty">아직 남긴 한마디가 없습니다.<br>첫 인사를 남겨 주세요.</p>'; return; }
    list.innerHTML = `<div class="g-list b-list">${items.map(g => `<article class="g-item b-item">
        <div class="g-meta"><b>${esc(g.name || '손님')}</b><span>${when(g).date}</span>${ownClock(g)}${isOwner ? `<button type="button" class="b-del" data-bdel="${g.id}">지우기</button>` : ''}</div>
        <p class="g-text">${esc(g.text)}</p>${trLink(g.text)}
        <button type="button" class="b-cbtn" data-bc="${g.id}" aria-expanded="false">댓글<span class="b-cn" id="bcn-${g.id}"></span></button>
        <section class="cmts mini" id="bc-${g.id}" hidden></section>
      </article>`).join('')}</div>`;
    // 한마디마다 댓글: 누르면 펼쳐짐 (POV·KOE 댓글과 같은 칸을 'note-글번호'로 씀)
    $$('[data-bc]').forEach(b => b.addEventListener('click', () => {
      const box = $('#bc-' + b.dataset.bc), open = box.hidden;
      box.hidden = !open; b.setAttribute('aria-expanded', String(open)); b.classList.toggle('on', open);
      if (open && !box.dataset.post) renderComments(box, 'note-' + b.dataset.bc);
    }));
    // 댓글 수: 한 번에 세어서 표시
    fs.getDocs(fs.query(fs.collection(db, COLL_C), fs.where('postId', '>=', 'note-'), fs.where('postId', '<', 'note.'))).then(snap => {
      const n = {}; snap.docs.forEach(d => { const k = d.data().postId.slice(5); n[k] = (n[k] || 0) + 1; });
      Object.entries(n).forEach(([k, c]) => { const el = $('#bcn-' + k); if (el) el.textContent = ' ' + c; });
    }).catch(e => console.error(e));
    $$('[data-bdel]').forEach(b => b.addEventListener('click', async () => {
      if (!(await ask('이 한마디를 지울까요?'))) return;
      try { await fs.deleteDoc(fs.doc(db, COLL_B, b.dataset.bdel)); paint(); } catch (e) { console.error(e); }
    }));
  }
  paint();
}

async function renderGuest() {
  document.title = 'Sunday Event Page · comollo';
  clearInterval(gTimer);
  const W = guestWin();
  const NOTICE = `<div class="g-notice">
      <b>일요일 밤 10시, 다섯 자리</b>
      <p>먼저 남겨 주신 다섯 분께 글라디오가 목소리로 답해요.<br>월요일을 힘내실 수 있게.</p>
      <ul><li>월요일 밤 12시에 닫혀요</li><li>남긴 글과 목소리 답은 이 페이지에 계속 남아요</li><li>한 주에 한 자리만 남길 수 있어요</li><li>자리를 잡은 다음 주는 한 주 쉬어 가요</li></ul>
    </div>`;
  if (!GUEST_OPEN && !isOwner) { view.innerHTML = '<p class="empty">방명록은 잠시 닫혀 있어요.</p>'; return; }
  const waiting = !W.open && !isOwner; // 방문자가 닫힌 시간에 들어온 경우
  // 일요일 밤(열린 시간)에는 이벤트가 위, 그 밖에는 한마디(NOTES)가 위
  // 이벤트가 위에 오는 건 일요일 밤 10시 ~ 월요일 오전 10시(출근·등굣길에 목소리 답 듣게). 그 뒤엔 NOTES가 위 (글쓰기는 월요일 밤 12시까지 그대로)
  const kNow = new Date(Date.now() + KST);
  const evTop = W.open && (kNow.getUTCDay() === 0 || kNow.getUTCHours() < 10);
  const EVENT = `<section class="g-event${evTop ? '' : ' second'}">
    <div class="g-head"><span class="en">Sunday Event Page</span>${W.open || waiting ? '' : '<span class="g-closed">닫힌 시간 · 글라디오만 보여요</span>'}</div>
    ${NOTICE}
    ${waiting ? `<p class="g-wait">다음 문이 열리기까지<br><b id="g-left">${leftText(W.next - Date.now())}</b></p>` : ''}
    <div id="g-list"><p class="g-empty">불러오는 중…</p></div>
    <div id="g-arch"></div>
  </section>`;
  const BOARD = `<section class="g-board${evTop ? '' : ' first'}" id="g-board"></section>`;
  view.innerHTML = `<div class="guest">
    ${evTop ? EVENT + BOARD : BOARD + EVENT}
    <div id="g-old"></div>
  </div>`;
  renderBoard();
  if (waiting) gTimer = setInterval(() => {
    const el = $('#g-left'); if (!el) return clearInterval(gTimer);
    if (W.next - Date.now() <= 0) { clearInterval(gTimer); renderGuest(); return; }
    el.textContent = leftText(W.next - Date.now());
  }, 20000);

  let items = [], formMsg = '';
  const slotId = n => `w${W.key}-${n}`;
  const prevKey = (() => { const k = W.key; return ymd(new Date(Date.UTC(+k.slice(0, 4), +k.slice(4, 6) - 1, +k.slice(6, 8) - 7))); })();
  const normName = v => String(v || '').replace(/\s+/g, '').toLowerCase();
  const wkOf = g => (g.id.match(/^w(\d{8})-[1-5]$/) || [])[1] || '';
  async function paintList() {
    const box = $('#g-list');
    // 열린 시간엔 이번 주 자리까지 모두, 닫힌 시간엔 12월 20일부터 쌓인 것만
    try { items = isOwner || W.open ? await loadGuest() : await loadGuestPublic(); } catch (e) {
      console.error(e);
      box.innerHTML = `<p class="g-empty">${e?.code === 'permission-denied' ? (waiting ? '' : '방명록은 곧 열려요.') : '지금은 방명록을 열지 못했습니다.'}</p>`; return;
    }
    const week = new Map(items.filter(g => wkOf(g) === W.key).map(g => [+g.id.slice(-1), g]));
    if (waiting) box.innerHTML = '';
    else {
      const lastW = (() => { try { return localStorage.getItem('gWeek') || ''; } catch (e) { return ''; } })();
      const used = lastW === W.key;
      const rested = !used && lastW === prevKey; // 지난주에 자리를 잡은 휴대폰은 이번 주 쉬어 가기
      const canWrite = W.open && (isOwner || (!used && !rested));
      let formShown = false;
      const slots = [];
      for (let n = 1; n <= SLOTS; n++) {
        const g = week.get(n);
        if (g) { slots.push(itemHtml(g, n)); continue; }
        if (canWrite && !formShown) {
          formShown = true;
          slots.push(`<article class="g-item g-slot"><div class="g-meta"><b>${n}번째 자리</b><span>비어 있어요</span></div>
            <form class="g-form" id="g-form" autocomplete="off">
              <input id="g-name" maxlength="20" placeholder="이름 (적지 않아도 돼요)">
              <textarea id="g-text" maxlength="300" rows="3" placeholder="남기고 싶은 말"></textarea>
              <input class="g-trap" id="g-hp" tabindex="-1" aria-hidden="true">
              <div class="g-row"><span class="g-count" id="g-count">0 / 300</span><button class="g-send" id="g-send" type="submit" disabled>남기기</button></div>
              <span class="g-msg" id="g-msg">${formMsg}</span>
            </form></article>`);
        } else slots.push(`<article class="g-item g-slot vacant"><div class="g-meta"><b>${n}번째 자리</b><span>비어 있어요</span></div></article>`);
      }
      const full = week.size >= SLOTS;
      box.innerHTML = `<div class="g-list">${slots.join('')}</div>
        ${full && W.open ? '<p class="g-empty">이번 주 다섯 자리가 모두 찼어요.<br>다음 일요일 밤 10시에 만나요 🎃</p>'
          : W.open && !canWrite ? `<p class="g-empty">${formMsg || (rested ? '지난주에 함께해 주셨어요.<br>이번 주는 쉬어 가고, 다음 주에 또 만나요 🎃' : '이번 주에는 이미 남겨 주셨어요.<br>다음 일요일 밤 10시에 또 만나요 🎃')}</p>` : ''}`;
    }
    // 지난 일요일들: 주별로 최신순 (방문자는 12월 20일부터 쌓인 것만)
    const past = items.filter(g => { const k = wkOf(g); return k && (waiting || k !== W.key) && (isOwner || k >= PUBLIC_FROM); });
    const weeks = [...new Set(past.map(wkOf))].sort().reverse();
    const wkLabel = k => `${+k.slice(4, 6)}월 ${+k.slice(6, 8)}일 일요일`;
    $('#g-arch').innerHTML = weeks.length ? `<div class="g-archhead">지난 일요일</div>` + weeks.map(k => `
      <div class="g-week"><div class="g-weekhead">${wkLabel(k)}${k < PUBLIC_FROM ? ' <span class="g-closed">글라디오만 보여요</span>' : ''}</div>
      <div class="g-list">${past.filter(g => wkOf(g) === k).sort((a, b) => wkOf(a) === wkOf(b) ? +a.id.slice(-1) - +b.id.slice(-1) : 0).map(g => itemHtml(g, +g.id.slice(-1))).join('')}</div></div>`).join('') : '';
    // 글라디오에게만: 일요일 자리 전에 받은 글
    const old = items.filter(g => !wkOf(g));
    $('#g-old').innerHTML = isOwner && old.length ? `<div class="g-oldhead">지난 글 · 글라디오만 보여요</div><div class="g-list">${old.map(g => itemHtml(g)).join('')}</div>` : '';
    bindForm(week);
    bindItems();
  }
  function itemHtml(g, n) {
    const w = when(g);
    return `<article class="g-item" data-g="${g.id}">
      <div class="g-meta"><b>${n ? `<i class="g-n">${n}</i>` : ''}${esc(g.name || '손님')}</b><span>${w.date}</span>${ownClock(g)}</div>
      <p class="g-text">${esc(g.text)}</p>${trLink(g.text)}
      ${g.reply?.url ? `<div class="vr" role="button" tabindex="0" aria-label="글라디오의 목소리 답 듣기" data-vr="${g.id}">
        ${CASSETTE}<div class="wave-box"><canvas class="wave"></canvas><span class="wave-knob" aria-hidden="true"></span></div>
        <div class="vr-side"><span class="vr-t">${mmss(g.reply.duration)}</span><span class="vr-by">목소리 답</span></div>
      </div>` : n ? `<div class="vr idle" aria-hidden="true">${CASSETTE}<span class="vr-wait">목소리 답을 기다리는 중</span></div>` : ''}
      ${isOwner ? `<div class="g-tools">
        <button type="button" data-rec="${g.id}">${g.reply?.url ? '다시 녹음' : '목소리로 답하기'}</button>
        ${g.reply?.url ? `<button type="button" data-unreply="${g.id}">답 지우기</button>` : ''}
        <button type="button" data-gdel="${g.id}">글 지우기</button>
      </div><div class="g-rec" id="rec-${g.id}" hidden></div>` : ''}
    </article>`;
  }
  function bindForm(week) {
    const form = $('#g-form'); if (!form) return;
    const text = $('#g-text'), send = $('#g-send'), msg = $('#g-msg');
    text.addEventListener('input', () => { $('#g-count').textContent = `${text.value.length} / 300`; send.disabled = !text.value.trim(); });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if ($('#g-hp').value) return; // 자동 글쓰기 기계 거르기
      const t = text.value.trim(); if (!t) return;
      const nm = normName($('#g-name').value);
      if (!isOwner && nm && nm !== '손님' && items.some(g => wkOf(g) === prevKey && normName(g.name) === nm)) {
        msg.textContent = '지난주에 함께해 주신 이름이에요. 이번 주는 쉬어 가고, 다음 주에 또 만나요 🎃'; return;
      }
      send.disabled = true; msg.textContent = '남기는 중…';
      const data = { name: $('#g-name').value.trim().slice(0, 20), text: t.slice(0, 300), week: W.key, createdAt: fs.serverTimestamp() };
      let got = 0;
      for (let n = 1; n <= SLOTS && !got; n++) {
        if (week.has(n)) continue;
        try { await fs.setDoc(fs.doc(db, COLL_G, slotId(n)), data); got = n; }
        catch (err) { if (err?.code !== 'permission-denied') { console.error(err); break; } } // 그새 다른 분이 앉은 자리면 다음 자리로
      }
      if (got) {
        if (!isOwner) try { localStorage.setItem('gWeek', W.key); } catch (e) {}
        formMsg = '남겨 주셔서 고맙습니다. 목소리 답을 기다려 주세요.';
      } else formMsg = '아쉽게도 자리가 찼거나, 지금은 남길 수 없어요.';
      paintList();
    });
  }
  function bindItems() {
    $$('[data-vr]').forEach(el => {
      const g = items.find(x => x.id === el.dataset.vr);
      const cv = $('canvas', el), peaks = g.reply.peaks?.length ? g.reply.peaks : fakePeaks(g.id);
      el._draw = p => drawWave(cv, peaks, p);
      el._draw(0);
      const go = () => { if (el._scrubbed) { el._scrubbed = false; return; } playReply(el, g); };
      el.addEventListener('click', go);
      // 파형을 옆으로 끌면 테이프처럼 앞뒤로 감기 (왼쪽으로 끌면 앞으로, 오른쪽으로 끌면 뒤로)
      cv.style.touchAction = 'pan-y';
      cv.addEventListener('pointerdown', e => {
        const x0 = e.clientX; let t0 = null, moved = false;
        const mv = ev => {
          const dx = ev.clientX - x0;
          if (!moved && Math.abs(dx) < 6) return;
          if (!moved) {
            moved = true; el.classList.add('scrub');
            try { cv.setPointerCapture(e.pointerId); } catch (_) {}
            if (playing !== el || !audio) playReply(el, g);
            t0 = audio.currentTime;
          }
          const d = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (g.reply.duration || 0);
          if (!d) return;
          const full = (normPeaks(peaks).length || 160) * 3; // 파형 전체 길이(픽셀)
          audio.currentTime = Math.max(0, Math.min(d - 0.05, t0 - dx / full * d));
          el._draw(audio.currentTime / d);
          $('.vr-t', el).textContent = `${mmss(audio.currentTime)} / ${mmss(d)}`;
        };
        const up = () => {
          cv.removeEventListener('pointermove', mv); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up);
          if (moved) { el._scrubbed = true; el.classList.remove('scrub'); if (audio?.paused) audio.play().catch(() => {}); }
        };
        cv.addEventListener('pointermove', mv); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      });
      el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });
    $$('[data-rec]').forEach(b => b.addEventListener('click', () => openRec(items.find(x => x.id === b.dataset.rec))));
    $$('[data-unreply]').forEach(b => b.addEventListener('click', () => unreply(items.find(x => x.id === b.dataset.unreply))));
    $$('[data-gdel]').forEach(b => b.addEventListener('click', () => delGuest(items.find(x => x.id === b.dataset.gdel))));
  }

  let playing = null, raf = 0;
  function playReply(el, g) {
    if (playing === el && audio) { if (audio.paused) audio.play().catch(() => {}); else audio.pause(); return; }
    stopAudio(); cancelAnimationFrame(raf);
    $$('.vr.on').forEach(x => x.classList.remove('on'));
    if (playing && playing !== el) { playing._draw(0); $('.vr-t', playing).textContent = mmss(items.find(x => x.id === playing.dataset.vr)?.reply?.duration); }
    playing = el;
    audio = new Audio(g.reply.url);
    const dur = () => (isFinite(audio?.duration) && audio.duration > 0 ? audio.duration : g.reply.duration || 0);
    const loop = () => { if (!audio) return; const d = dur(); el._draw(d ? audio.currentTime / d : 0); $('.vr-t', el).textContent = `${mmss(audio.currentTime)} / ${mmss(d)}`; if (!audio.paused) raf = requestAnimationFrame(loop); };
    audio.addEventListener('play', () => { el.classList.add('on'); loop(); });
    audio.addEventListener('pause', () => { el.classList.remove('on'); cancelAnimationFrame(raf); });
    audio.addEventListener('ended', () => { el.classList.remove('on'); el._draw(0); $('.vr-t', el).textContent = mmss(dur()); });
    audio.play().catch(() => {});
  }

  // 글라디오: 목소리로 답하기
  function openRec(g) {
    $$('.g-rec').forEach(x => { if (x.id !== 'rec-' + g.id) { x.hidden = true; x.innerHTML = ''; } });
    stopRecorder();
    const box = $('#rec-' + g.id);
    if (!box.hidden) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    const R = { blob: null, mime: '', ext: '', dur: 0 };
    let tick = null;
    const paint = (rec = false, sec = 0) => {
      box.innerHTML = `<button class="rec-btn ${rec ? 'on' : ''}" type="button" data-r aria-label="${rec ? '녹음 멈추기' : '녹음 시작'}"><span></span></button>
        <span class="note" data-n>${rec ? '● ' + mmss(sec) : R.blob ? '녹음됨 ' + mmss(R.dur) + ' · 다시 누르면 새로 녹음' : '눌러서 녹음'}</span>
        <label>파일 올리기<input type="file" accept="audio/*,.wav,.mp3,.m4a,.aac" data-f></label>
        ${R.blob && !rec ? `<div class="vr vr-prev" role="button" tabindex="0" aria-label="올리기 전에 들어 보기" data-prev>
          ${CASSETTE}<canvas class="wave"></canvas>
          <div class="vr-side"><span class="vr-t">${mmss(R.dur)}</span><span class="vr-by">미리 듣기</span></div>
        </div>` : ''}
        <button class="g-send" type="button" data-up ${R.blob && !rec ? '' : 'disabled'}>답 올리기</button>`;
      $('[data-r]', box).addEventListener('click', () => { stopPrev(); toggle(); });
      if (R.blob && !rec) setupPrev();
      $('[data-f]', box).addEventListener('change', e => { const f = e.target.files[0]; if (!f) return; const ext = (f.name.split('.').pop() || 'mp3').toLowerCase().slice(0, 5); const a = new Audio(); const u = URL.createObjectURL(f); a.preload = 'metadata'; const done = () => { Object.assign(R, { blob: f, mime: f.type || 'audio/' + ext, ext, dur: isFinite(a.duration) ? a.duration : 0, peaks: null }); stopPrev(); URL.revokeObjectURL(u); paint(); }; a.onloadedmetadata = done; a.onerror = done; a.src = u; });
      $('[data-up]', box).addEventListener('click', up);
    };
    // 올리기 전에 내 목소리 답을 들어 보기 (실제로 보일 카세트·파형 그대로)
    let prevAudio = null, prevUrl = '', prevRaf = 0;
    function stopPrev() { cancelAnimationFrame(prevRaf); if (prevAudio) { prevAudio.pause(); prevAudio = null; } }
    async function setupPrev() {
      const el = $('[data-prev]', box); if (!el) return;
      const cv = $('canvas', el), t = $('.vr-t', el);
      if (!R.peaks) R.peaks = (await wavePeaks(R.blob)) || fakePeaks(g.id);
      const draw = p => drawWave(cv, R.peaks, p);
      draw(0);
      const go = () => {
        if (prevAudio) { if (prevAudio.paused) prevAudio.play().catch(() => {}); else prevAudio.pause(); return; }
        stopAudio(); $$('.vr.on').forEach(x => x.classList.remove('on'));
        if (prevUrl) URL.revokeObjectURL(prevUrl);
        prevUrl = URL.createObjectURL(R.blob);
        prevAudio = new Audio(prevUrl);
        const d = () => (isFinite(prevAudio?.duration) && prevAudio.duration > 0 ? prevAudio.duration : R.dur || 0);
        const loop = () => { if (!prevAudio) return; draw(d() ? prevAudio.currentTime / d() : 0); t.textContent = `${mmss(prevAudio.currentTime)} / ${mmss(d())}`; if (!prevAudio.paused) prevRaf = requestAnimationFrame(loop); };
        prevAudio.addEventListener('play', () => { el.classList.add('on'); loop(); });
        prevAudio.addEventListener('pause', () => { el.classList.remove('on'); cancelAnimationFrame(prevRaf); });
        prevAudio.addEventListener('ended', () => { el.classList.remove('on'); draw(0); t.textContent = mmss(d()); prevAudio = null; });
        prevAudio.play().catch(() => {});
      };
      el.addEventListener('click', go);
      el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    }
    async function toggle() {
      if (recorder && recorder.state === 'recording') { recorder.stop(); return; }
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
      catch (e) { $('[data-n]', box).textContent = '마이크를 쓸 수 없습니다. 마이크 사용을 허용해 주세요.'; return; }
      const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(m => window.MediaRecorder?.isTypeSupported?.(m)) || '';
      const chunks = [], t0 = Date.now();
      recorder = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 128000 } : undefined); recStream = stream;
      recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
      recorder.onstop = () => { clearInterval(tick); stream.getTracks().forEach(t => t.stop()); const type = recorder?.mimeType || mime || 'audio/webm'; Object.assign(R, { blob: new Blob(chunks, { type }), mime: type.split(';')[0], ext: type.includes('mp4') ? 'm4a' : 'webm', dur: (Date.now() - t0) / 1000, peaks: null }); recorder = null; recStream = null; paint(); };
      recorder.start(1000); paint(true, 0);
      tick = setInterval(() => { const n = $('[data-n]', box); if (n) n.textContent = '● ' + mmss((Date.now() - t0) / 1000); }, 500);
    }
    async function up() {
      const btn = $('[data-up]', box); btn.disabled = true; btn.textContent = '파형 만드는 중…';
      try {
        stopPrev();
        const peaks = R.peaks || await wavePeaks(R.blob);
        const path = `${FOLDER}/guest_${g.id}/reply-${Date.now()}.${R.ext}`;
        const r = stM.ref(st(), path);
        btn.textContent = '올리는 중…';
        await stM.uploadBytes(r, R.blob, { contentType: R.mime, cacheControl: 'public,max-age=31536000' });
        const url = await stM.getDownloadURL(r);
        await fs.updateDoc(fs.doc(db, COLL_G, g.id), { reply: { url, path, duration: Math.round(R.dur * 10) / 10, mime: R.mime, peaks: peaks || [], at: fs.serverTimestamp() } });
        if (g.reply?.path) await stM.deleteObject(stM.ref(st(), g.reply.path)).catch(() => {});
        paintList();
      } catch (e) { console.error(e); btn.disabled = false; btn.textContent = '답 올리기'; $('[data-n]', box).textContent = '올리지 못했습니다. 다시 눌러 주세요.'; }
    }
    paint();
  }
  async function unreply(g) {
    if (!(await ask('이 목소리 답을 지울까요? 되돌릴 수 없습니다.'))) return;
    try { await fs.updateDoc(fs.doc(db, COLL_G, g.id), { reply: fs.deleteField() }); if (g.reply?.path) await stM.deleteObject(stM.ref(st(), g.reply.path)).catch(() => {}); stopAudio(); paintList(); }
    catch (e) { alert('지우지 못했습니다.'); }
  }
  async function delGuest(g) {
    if (!(await ask(`'${g.name || '손님'}'의 글을 지울까요? 되돌릴 수 없습니다.`))) return;
    try { if (g.reply?.path) await stM.deleteObject(stM.ref(st(), g.reply.path)).catch(() => {}); await fs.deleteDoc(fs.doc(db, COLL_G, g.id)); stopAudio(); paintList(); }
    catch (e) { alert('지우지 못했습니다.'); }
  }
  window.addEventListener('resize', () => $$('[data-vr]').forEach(el => el !== playing && el._draw?.(0)), { once: true });
  paintList();
}

// ---------- 삭제 ----------
async function removePost(p) {
  if (!isOwner) return;
  if (!(await ask(`'${p.title || '이 글'}'을(를) 지울까요?\n사진·녹음 파일도 함께 지워지고 되돌릴 수 없습니다.`))) return;
  try {
    for (const m of [...new Map([...photosOf(p), p.photo, p.audio].filter(Boolean).map(m => [m.path, m])).values()]) if (m?.path) await stM.deleteObject(stM.ref(st(), m.path)).catch(() => {});
    await fs.deleteDoc(fs.doc(db, COLL, p.id));
    location.hash = p.kind === 'koe' ? '#/koe' : '#/';
  } catch (e) { alert('지우지 못했습니다. 잠시 뒤 다시 해 주세요.'); }
}

// ---------- 로그인 (숨은 주소 #/login) ----------
// 구글은 앱 안 브라우저(웹뷰)에서 로그인을 막는다
const INAPP = /NAVER\(inapp|; ?NAVER|KAKAOTALK|Instagram|FBAN|FBAV|FB_IAB|Line\/|DaumApps|everytimeApp|; wv\)/i.test(navigator.userAgent);
function renderLogin() {
  document.title = '로그인 · comollo';
  view.innerHTML = `<div class="write"><div class="write-top"><a href="#/">닫기</a><img src="img/comollo-sketch.png" alt="꼬몰로" style="width:48px;height:48px;object-fit:contain"><span style="min-width:72px"></span></div>
    <div class="login">
      ${user ? `<p class="note">${esc(user.email || '')} 계정으로 들어와 있습니다.${isOwner ? '' : '<br>이 계정은 글을 쓸 수 없습니다.'}</p>
        ${isOwner ? '<a class="btn-solid" href="#/write" style="display:flex;align-items:center;justify-content:center">글쓰기</a>' : ''}
        <button class="btn-line" id="out" type="button">로그아웃</button>`
      : `${INAPP ? '<p class="note" style="line-height:1.7">지금은 앱 안의 브라우저(네이버·카카오톡·인스타그램 등)라 구글 로그인이 막혀 있습니다.<br>화면 메뉴에서 <b>다른 브라우저로 열기</b>(사파리·크롬·웨일)를 눌러 주세요.</p>' : ''}<button class="btn-solid" id="g" type="button">구글로 들어가기</button>
        <label class="field-wrap"><span>이메일</span><input class="field" id="em" type="email" autocomplete="username"></label>
        <label class="field-wrap"><span>비밀번호</span><input class="field" id="pw" type="password" autocomplete="current-password"></label>
        <button class="btn-line" id="e" type="button">이메일로 들어가기</button>`}
      <p class="err" id="lerr" hidden></p>
    </div></div>`;
  const err = m => { const el = $('#lerr'); el.textContent = m; el.hidden = !m; };
  $('#out')?.addEventListener('click', async () => { await authM.signOut(auth); location.hash = '#/'; });
  $('#g')?.addEventListener('click', async () => {
    err('');
    try { await authM.signInWithPopup(auth, new authM.GoogleAuthProvider()); location.hash = '#/login'; render(); }
    catch (e) { err(e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment' ? '이 화면에서는 구글 창을 열 수 없습니다. 이메일로 들어가 주세요.' : '들어가지 못했습니다. 다시 해 주세요.'); }
  });
  $('#e')?.addEventListener('click', async () => {
    err('');
    try { await authM.signInWithEmailAndPassword(auth, $('#em').value.trim(), $('#pw').value); render(); }
    catch (e) { err('이메일이나 비밀번호가 맞지 않습니다.'); }
  });
}

// ---------- 쓰기 / 수정 ----------
async function renderEdit(id) {
  if (!isOwner) { location.hash = '#/login'; return; }
  const p = await loadPost(id);
  if (!p) { view.innerHTML = '<p class="empty">글을 찾지 못했습니다.</p>'; return; }
  renderWrite(p);
}

function renderWrite(edit) {
  if (!isOwner) { location.hash = '#/login'; return; }
  document.title = (edit ? '수정' : '쓰기') + ' · comollo';
  const S = {
    kind: edit?.kind || (sessionStorage.getItem('lastKind') === 'koe' ? 'koe' : 'pov'),
    isPublic: edit ? edit.isPublic !== false : true,
    pics: photosOf(edit).map(x => ({ ...x, prev: x.url })), // 고른 사진들: 이미 올린 것은 {url,path,w,h}, 새 것은 {blob,w,h}
    photoMsg: '',
    audio: null, audioMime: '', audioExt: '', audioDur: edit?.audio?.duration || 0, audioUrl: edit?.audio?.url || '',
    busy: false
  };
  view.innerHTML = `<div class="write">
    <div class="write-top">
      <a href="${edit ? (edit.kind === 'koe' ? '#/koe/' + edit.id : '#/p/' + edit.id) : (S.kind === 'koe' ? '#/koe' : '#/')}">취소</a>
      <img src="img/comollo-sketch.png" alt="꼬몰로" style="width:48px;height:48px;object-fit:contain">
      <button class="btn-solid" id="post" type="button">${edit ? '저장' : '올리기'}</button>
    </div>
    ${edit ? '' : `<div class="seg" role="group" aria-label="종류"><button type="button" data-k="pov">POV</button><button type="button" data-k="koe">KOE</button></div>`}
    <div class="write-body">
      <div class="col" id="media"></div>
      <div class="col">
        <label class="field-wrap"><span>제목</span><input class="field" id="w-title" type="text" maxlength="80" value="${esc(edit?.title || '')}"></label>
        <label class="field-wrap"><span id="w-body-label"></span><textarea class="field" id="w-body">${esc(edit?.body || '')}</textarea></label>
        <label class="field-wrap"><span>꼬리표</span><input class="field" id="w-tags" type="text" maxlength="120" placeholder="#죠죠 #녹음실 (5개까지)" value="${esc(tagsOf(edit).map(t => '#' + t).join(' '))}"></label>
        <div style="display:flex;flex-direction:column;gap:10px;margin-top:12px">
          <div class="scope" role="group" aria-label="공개 범위"><button type="button" data-s="1">공개</button><button type="button" data-s="0">비공개</button></div>
          <span class="note" id="w-scope-note"></span>
        </div>
        <p class="err" id="w-err" hidden></p>
      </div>
    </div>
  </div>`;

  const err = m => { const e = $('#w-err'); e.textContent = m || ''; e.hidden = !m; };

  function paintKind() {
    $$('[data-k]').forEach(b => { b.classList.toggle('on', b.dataset.k === S.kind); b.setAttribute('aria-pressed', b.dataset.k === S.kind); });
    const pov = S.kind === 'pov';
    $('#w-title').placeholder = pov ? '이 사진의 제목' : '이번 목소리의 제목';
    $('#w-body-label').textContent = pov ? '사진 밑에 붙일 글' : '짧은 글';
    $('#w-body').placeholder = pov ? '지금 보고 있는 것에 대해' : '녹음과 함께 남길 한두 줄';
    $('#w-body').rows = pov ? (matchMedia('(max-width:720px)').matches ? 6 : 14) : 3;
    pov ? paintPhoto() : paintAudio();
  }
  function paintScope() {
    $$('[data-s]').forEach(b => { const on = (b.dataset.s === '1') === S.isPublic; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $('#w-scope-note').textContent = S.isPublic ? '누구나 볼 수 있어요' : '나만 볼 수 있어요 · 나중에 공개로 바꿀 수 있어요';
  }

  // 사진 (여러 장, 최대 PIC_MAX장 — 첫 장이 대표 사진)
  const PIC_MAX = 10;
  function paintPhoto() {
    stopRecorder();
    const mobile = matchMedia('(max-width:720px)').matches;
    if (!S.pics.length) {
      $('#media').innerHTML = `<label class="drop photo-drop" id="pdrop">
        ${ICON.camera}<span>${mobile ? '사진 찍기 · 고르기' : '사진을 끌어다 놓거나 눌러서 고르기'}<br><small>여러 장 한꺼번에 골라도 돼요 (최대 ${PIC_MAX}장)</small></span>
        <input type="file" accept="image/*" multiple id="pfile" aria-label="사진 고르기">
      </label>`;
    } else {
      $('#media').innerHTML = `<div class="pic-grid" id="pdrop">
        ${S.pics.map((x, i) => `<div class="pg-item">
          <img src="${esc(x.prev)}" alt="${i + 1}번째 사진">
          ${i === 0 ? '<span class="pg-cover">대표</span>' : ''}
          <span class="pg-no">${i + 1}</span>
          <button type="button" class="pg-x" data-px="${i}" aria-label="${i + 1}번째 사진 빼기">×</button>
          <div class="pg-move">${i > 0 ? `<button type="button" data-pm="${i}" data-d="-1" aria-label="앞으로">‹</button>` : '<span></span>'}${i < S.pics.length - 1 ? `<button type="button" data-pm="${i}" data-d="1" aria-label="뒤로">›</button>` : '<span></span>'}</div>
        </div>`).join('')}
        ${S.pics.length < PIC_MAX ? `<label class="pg-add">＋<span>사진 더하기</span><input type="file" accept="image/*" multiple id="pfile" aria-label="사진 더 고르기"></label>` : ''}
      </div>
      <span class="note">${S.photoMsg || `${S.pics.length}장 · 첫 장이 목록에 보이는 대표 사진이에요 · ‹ › 로 순서를 바꿀 수 있어요`}</span>`;
    }
    const drop = $('#pdrop');
    $('#pfile')?.addEventListener('change', e => { takePhotos([...e.target.files]); e.target.value = ''; });
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); takePhotos([...e.dataTransfer.files]); });
    $$('[data-px]').forEach(b => b.addEventListener('click', e => { e.preventDefault(); const x = S.pics.splice(+b.dataset.px, 1)[0]; if (x?.blob) URL.revokeObjectURL(x.prev); S.photoMsg = ''; paintPhoto(); }));
    $$('[data-pm]').forEach(b => b.addEventListener('click', e => { e.preventDefault(); const i = +b.dataset.pm, j = i + +b.dataset.d; [S.pics[i], S.pics[j]] = [S.pics[j], S.pics[i]]; S.photoMsg = ''; paintPhoto(); }));
  }
  async function takePhotos(files) {
    err('');
    files = files.filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|heic|heif|webp|gif)$/i.test(f.name));
    const room = PIC_MAX - S.pics.length;
    S.photoMsg = files.length > room ? `최대 ${PIC_MAX}장까지라서 ${files.length - room}장은 빼고 넣었어요.` : '';
    let bad = 0;
    for (const file of files.slice(0, Math.max(0, room))) {
      try {
        const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
        const max = 2000, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
        const c = document.createElement('canvas');
        c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
        c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.86));
        S.pics.push({ blob, w: c.width, h: c.height, prev: URL.createObjectURL(blob) });
      } catch (e) { bad++; }
    }
    paintPhoto();
    if (bad) err(`${bad}장은 열 수 없었습니다. JPG나 PNG 사진으로 다시 골라 주세요.`);
  }

  // 녹음
  let tick = null;
  function paintAudio(recording = false, sec = 0) {
    const has = !!(S.audio || S.audioUrl);
    $('#media').innerHTML = `
      <div class="rec-box">
        <button class="rec-btn ${recording ? 'on' : ''}" id="rec" type="button" aria-label="${recording ? '녹음 멈추기' : '녹음 시작'}"><span></span></button>
        <span class="rec-text ${recording ? 'on' : ''}" id="rec-text">${recording ? '● ' + mmss(sec) : has ? '녹음됨 ' + mmss(S.audioDur) + ' · 다시 누르면 새로 녹음' : '눌러서 녹음'}</span>
      </div>
      ${has && !recording ? `<audio class="audio-preview" controls src="${esc(S.audioUrl)}"></audio>` : ''}
      <label class="drop" style="min-height:72px;flex-direction:row">${ICON.upload}<span>또는 녹음 파일 올리기 (wav · mp3 · m4a)</span><input type="file" accept="audio/*,.wav,.mp3,.m4a,.aac" id="afile" aria-label="녹음 파일 고르기"></label>`;
    $('#rec').addEventListener('click', toggleRec);
    $('#afile').addEventListener('change', e => e.target.files[0] && takeAudioFile(e.target.files[0]));
  }
  function setAudio(blob, mime, ext, dur) {
    S.audio = blob; S.audioMime = mime; S.audioExt = ext; S.audioDur = dur;
    if (S.audioUrl.startsWith('blob:')) URL.revokeObjectURL(S.audioUrl);
    S.audioUrl = URL.createObjectURL(blob);
  }
  async function toggleRec() {
    err('');
    if (recorder && recorder.state === 'recording') { recorder.stop(); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    catch (e) { err('마이크를 쓸 수 없습니다. 브라우저에서 마이크 사용을 허용해 주세요.'); return; }
    const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(m => window.MediaRecorder?.isTypeSupported?.(m)) || '';
    const chunks = [];
    recorder = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 128000 } : undefined);
    recStream = stream;
    const t0 = Date.now();
    recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      clearInterval(tick);
      stream.getTracks().forEach(t => t.stop());
      const type = recorder?.mimeType || mime || 'audio/webm';
      const ext = type.includes('mp4') ? 'm4a' : 'webm';
      setAudio(new Blob(chunks, { type }), type.split(';')[0], ext, (Date.now() - t0) / 1000);
      recorder = null; recStream = null;
      paintAudio(false);
    };
    recorder.start(1000);
    paintAudio(true, 0);
    tick = setInterval(() => { const s = (Date.now() - t0) / 1000; const el = $('#rec-text'); if (el) el.textContent = '● ' + mmss(s); }, 500);
  }
  function takeAudioFile(file) {
    err('');
    if (file.size > 150 * 1024 * 1024) { err('파일이 너무 큽니다 (150MB까지). mp3나 m4a로 바꿔서 올려 주세요.'); return; }
    const ext = (file.name.split('.').pop() || 'mp3').toLowerCase().slice(0, 5);
    const a = new Audio(); a.preload = 'metadata';
    const url = URL.createObjectURL(file);
    a.onloadedmetadata = () => { setAudio(file, file.type || 'audio/' + ext, ext, isFinite(a.duration) ? a.duration : 0); URL.revokeObjectURL(url); paintAudio(false); };
    a.onerror = () => { setAudio(file, file.type || 'audio/' + ext, ext, 0); URL.revokeObjectURL(url); paintAudio(false); };
    a.src = url;
  }

  // 올리기
  function upload(path, blob, mime, onPct) {
    return new Promise((res, rej) => {
      const r = stM.ref(st(), path);
      const task = stM.uploadBytesResumable(r, blob, { contentType: mime, cacheControl: 'public,max-age=31536000' });
      task.on('state_changed', s => onPct(s.bytesTransferred / s.totalBytes), rej, async () => res({ url: await stM.getDownloadURL(r), path }));
    });
  }
  async function post() {
    if (S.busy) return;
    err('');
    const title = $('#w-title').value.trim(), body = $('#w-body').value.trim();
    const pov = S.kind === 'pov';
    if (pov && !S.pics.length) return err('사진을 골라 주세요.');
    if (!pov && !S.audio && !edit?.audio) return err('녹음하거나 녹음 파일을 골라 주세요.');
    if (!pov && !title) return err('제목을 적어 주세요.');
    if (recorder) return err('녹음을 먼저 멈춰 주세요.');
    S.busy = true;
    const btn = $('#post'); btn.disabled = true;
    const show = x => { btn.textContent = '올리는 중 ' + Math.round(x * 100) + '%'; };
    try {
      const ref = edit ? fs.doc(db, COLL, edit.id) : fs.doc(col());
      const stamp = Date.now();
      const data = { kind: S.kind, title, body, tags: parseTags($('#w-tags').value), isPublic: S.isPublic, updatedAt: fs.serverTimestamp() };
      const old = [];
      if (pov) {
        // 새로 고른 사진만 올리고, 이미 있던 사진은 그대로 둔다. 뺀 사진은 저장 뒤에 지운다
        const fresh = S.pics.filter(x => x.blob), total = fresh.length;
        const out = []; let done = 0;
        for (const [i, x] of S.pics.entries()) {
          if (!x.blob) { out.push({ url: x.url, path: x.path, w: x.w, h: x.h }); continue; }
          const up = await upload(`${FOLDER}/${ref.id}/photo-${stamp}-${i + 1}.jpg`, x.blob, 'image/jpeg', f => show((done + f) / total));
          done++; out.push({ ...up, w: x.w, h: x.h });
        }
        data.photos = out; data.photo = out[0];
        const keep = new Set(out.map(x => x.path));
        for (const x of photosOf(edit)) if (x.path && !keep.has(x.path)) old.push(x.path);
      }
      if (!pov && S.audio) {
        data.audio = { ...(await upload(`${FOLDER}/${ref.id}/audio-${stamp}.${S.audioExt}`, S.audio, S.audioMime, show)), duration: Math.round(S.audioDur * 10) / 10, mime: S.audioMime };
        if (edit?.audio?.path) old.push(edit.audio.path);
      }
      btn.textContent = '저장하는 중…';
      if (edit) await fs.updateDoc(ref, data);
      else await fs.setDoc(ref, { ...data, createdAt: fs.serverTimestamp() });
      // 올리는 순간 5개 언어로 기계 번역해 함께 저장 (실패해도 글은 그대로 올라감)
      btn.textContent = '번역하는 중…';
      try { const tr = await autoTranslate(title, body); if (tr) await fs.updateDoc(ref, { translated: tr, translatedAt: fs.serverTimestamp() }); } catch (e) { console.error('번역 실패', e); }
      // 새로 공개한 글이면 알림 보내기 (예전 글을 고칠 때는 보내지 않음 — 비공개였다가 공개로 바꿀 때만)
      if (S.isPublic && (!edit || edit.isPublic === false)) { btn.textContent = '알림 보내는 중…'; await notifyNewPost(ref.id); }
      // 새 녹음이면 자동 자막을 부탁해 둔다 (구글 음성 인식 → 5개 언어 번역, 30초~1분 뒤 붙음). 기다리지 않는다
      if (!pov && S.audio) requestSubs(ref.id);
      for (const p of old) await stM.deleteObject(stM.ref(st(), p)).catch(() => {});
      sessionStorage.setItem('lastKind', S.kind);
      location.hash = pov ? '#/p/' + ref.id : '#/koe/' + ref.id;
    } catch (e) {
      console.error(e);
      err('올리지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.');
      btn.disabled = false; btn.textContent = edit ? '저장' : '올리기'; S.busy = false;
    }
  }

  $$('[data-k]').forEach(b => b.addEventListener('click', () => { if (recorder) return; S.kind = b.dataset.k; paintKind(); }));
  $$('[data-s]').forEach(b => b.addEventListener('click', () => { S.isPublic = b.dataset.s === '1'; paintScope(); }));
  $('#post').addEventListener('click', post);
  paintKind(); paintScope();
}

// ---------- 숨은 문: 꼬몰로를 3초 누르면 숫자 네 자리 ----------
// 숫자는 로그인 화면을 여는 '숨은 문'일 뿐이고, 실제 열쇠는 구글 계정이다.
// 숫자 자체는 코드에 남기지 않고 바꿔 쓴 값(해시)만 둔다.
const PIN_HASH = '15ab8b06b59e851653efba22bb0f4aaeaad52c0656eac7a33306466ab0ed4f49';
const pinEl = $('#pin'), pinInput = $('#pin-input'), pinMsg = $('#pin-msg'), dots = $$('.pin-dots span');
let pinFails = 0, pinLockUntil = 0;
async function sha(t) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
function paintDots() { const n = pinInput.value.length; dots.forEach((d, i) => d.classList.toggle('on', i < n)); }
let pinOpenedAt = 0;
function openPin() { pinOpenedAt = Date.now(); pinInput.value = ''; pinMsg.textContent = ''; paintDots(); pinEl.hidden = false; setTimeout(() => pinInput.focus(), 30); }
function closePin() { pinEl.hidden = true; pinInput.blur(); }
// 손가락을 떼는 순간 생기는 '누름'으로 바로 닫히지 않게, 열린 직후 잠깐은 바깥 누름을 무시한다
pinEl.addEventListener('click', e => { if (e.target === pinEl && Date.now() - pinOpenedAt > 900) closePin(); else pinInput.focus(); });
pinInput.addEventListener('keydown', e => { if (e.key === 'Escape') closePin(); });
pinInput.addEventListener('input', async () => {
  pinInput.value = pinInput.value.replace(/\D/g, '').slice(0, 4);
  paintDots();
  if (pinInput.value.length < 4) return;
  if (Date.now() < pinLockUntil) { pinMsg.textContent = '잠시 뒤 다시 해 주세요'; pinInput.value = ''; paintDots(); return; }
  if (await sha('comollo:' + pinInput.value) === PIN_HASH) {
    pinFails = 0;
    sessionStorage.setItem('pinOk', '1');
    closePin();
    location.hash = isOwner ? '#/write' : '#/login';
  } else {
    pinFails++;
    if (pinFails >= 5) { pinLockUntil = Date.now() + 60000; pinFails = 0; }
    const box = $('.pin-dots'); box.classList.remove('no'); void box.offsetWidth; box.classList.add('no');
    setTimeout(() => { pinInput.value = ''; paintDots(); }, 300);
  }
});
(() => {
  // 3초 꾹 누르기 (사파리·크롬·웨일·네이버 앱 등 어디서나 되도록 터치와 마우스를 따로 받는다)
  // 길게 누르기가 막힌 브라우저를 위해, 꼬몰로를 빠르게 5번 눌러도 열린다
  const mark = $('#mark');
  let timer = null, fired = false, sx = 0, sy = 0, taps = [];
  const start = (x, y) => { fired = false; sx = x; sy = y; clearTimeout(timer); timer = setTimeout(() => { fired = true; navigator.vibrate?.(20); openPin(); }, 3000); };
  const cancel = () => { clearTimeout(timer); timer = null; };
  mark.addEventListener('touchstart', e => { const t = e.touches[0]; start(t.clientX, t.clientY); }, { passive: true });
  mark.addEventListener('touchmove', e => { const t = e.touches[0]; if (Math.hypot(t.clientX - sx, t.clientY - sy) > 12) cancel(); }, { passive: true });
  ['touchend', 'touchcancel'].forEach(ev => mark.addEventListener(ev, cancel));
  mark.addEventListener('mousedown', e => { if (e.button === 0) start(e.clientX, e.clientY); });
  ['mouseup', 'mouseleave'].forEach(ev => mark.addEventListener(ev, cancel));
  mark.addEventListener('click', e => {
    if (fired) { e.preventDefault(); fired = false; return; }
    const now = Date.now();
    taps = taps.filter(t => now - t < 2500); taps.push(now);
    if (taps.length >= 5) { taps = []; e.preventDefault(); openPin(); }
  });
  mark.addEventListener('contextmenu', e => e.preventDefault());
})();

// ---------- 홈 화면 앱 ----------
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
bindBell(); setTimeout(() => pushRefresh(false), 4000);
