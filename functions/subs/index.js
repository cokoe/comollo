// comollo.kr KOE 자동 자막 (구글 클라우드 함수 comollo-subs, 서울)
// 글라디오가 KOE 녹음을 올리면 사이트가 이 주소를 부른다.
// 1) 글라디오 계정인지 확인  2) 녹음 파일을 받아 16kHz 한 채널로 바꿈(ffmpeg)
// 3) 구글 음성 인식(한국어, 단어별 시각)으로 받아쓰기 → 문장 단위 자막으로 자름
// 4) 5개 언어로 번역 → 글 문서의 subsAuto 칸에 저장. 다듬은 자막 파일(subs/글아이디.json)이 있으면 사이트는 그쪽을 먼저 쓴다
const functions = require('@google-cloud/functions-framework');
const admin = require('firebase-admin');
const speech = require('@google-cloud/speech');
const { Translate } = require('@google-cloud/translate').v2;
const ffmpeg = require('ffmpeg-static');
const { execFile } = require('child_process');
const fs = require('fs'); const os = require('os'); const path = require('path');
admin.initializeApp();
const db = admin.firestore();
const BUCKET = 'cokoe-kr.firebasestorage.app';
const OWNERS = ['shim.cokoe@gmail.com', 'iulius82@gmail.com'];
const ORIGINS = ['https://comollo.kr', 'https://www.comollo.kr'];
const LANGS = { en: 'en', ja: 'ja', zh: 'zh-CN', es: 'es', fr: 'fr' };
const sp = new speech.SpeechClient();
const tr = new Translate();

const sec = t => (t ? Number(t.seconds || 0) + (t.nanos || 0) / 1e9 : 0);
const run = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, { maxBuffer: 1 << 26 }, (e, so, se) => e ? no(new Error(String(se || e).slice(-400))) : ok()));

// 1분 넘는 녹음은 내용을 직접 보낼 수 없어서, 저장소(gs://)에 잠깐 올려 두고 그 주소로 보낸다
async function recognize(uri, model) {
  const [op] = await sp.longRunningRecognize({
    config: { encoding: 'FLAC', sampleRateHertz: 16000, languageCode: 'ko-KR', enableWordTimeOffsets: true, enableAutomaticPunctuation: true, ...(model ? { model } : {}) },
    audio: { uri }
  });
  const [res] = await op.promise();
  const words = [];
  for (const r of res.results || []) for (const w of (r.alternatives?.[0]?.words || [])) words.push({ s: sec(w.startTime), e: sec(w.endTime), t: w.word });
  return words;
}
// 단어들을 읽기 좋은 자막 줄로 묶는다: 문장 끝(. ? !), 쉼표+적당한 길이, 쉬는 틈, 너무 길 때 끊는다
function toCues(words) {
  const cues = []; let cur = [];
  const len = a => a.map(w => w.t).join(' ').length;
  const flush = () => { if (!cur.length) return; cues.push({ s: cur[0].s, e: cur[cur.length - 1].e, t: cur.map(w => w.t).join(' ').trim() }); cur = []; };
  words.forEach((w, i) => {
    cur.push(w);
    const next = words[i + 1], gap = next ? next.s - w.e : 9, L = len(cur);
    // 한국어 이음말 끝에서 끊기 — 단, 바로 뒤가 '있다·싶다·좋다' 같은 도움말이면 붙여 둔다
    const clause = /(고|지만|는데|니까|어서|아서|면서|며|면|듯|도록)$/.test(w.t) && !(next && /^(있|싶|계시|주|줘|보|않|말|좋|했|하)/.test(next.t));
    if (/[.?!…]$/.test(w.t) || (/,$/.test(w.t) && L >= 10) || (clause && L >= 12) || (gap > 0.8 && L >= 4) || L >= 32) flush();
  });
  flush();
  cues.forEach((c, i) => { const n = cues[i + 1]; c.e = Math.min(c.e + 0.35, n ? n.s : c.e + 0.35); c.s = Math.round(c.s * 100) / 100; c.e = Math.round(c.e * 100) / 100; });
  return cues;
}

functions.http('subs', async (req, res) => {
  const origin = req.get('origin') || '';
  if (ORIGINS.includes(origin)) res.set('Access-Control-Allow-Origin', origin);
  res.set('Vary', 'Origin');
  if (req.method === 'OPTIONS') { res.set('Access-Control-Allow-Methods', 'POST'); res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization'); res.set('Access-Control-Max-Age', '3600'); return res.status(204).send(''); }
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  let who;
  try { who = await admin.auth().verifyIdToken(String(req.get('authorization') || '').replace(/^Bearer /, '')); }
  catch (e) { return res.status(401).json({ error: 'login' }); }
  if (!who.email || who.email_verified === false || !OWNERS.includes(who.email.toLowerCase())) return res.status(403).json({ error: 'owner' });

  const postId = String(req.body?.postId || '');
  if (!/^[A-Za-z0-9]{10,40}$/.test(postId)) return res.status(400).json({ error: 'postId' });
  const ref = db.collection('comollo_posts').doc(postId);
  const p = (await ref.get()).data();
  if (!p || p.kind !== 'koe' || !p.audio?.path) return res.status(400).json({ error: 'no audio' });
  if (p.subsAutoSrc === p.audio.path && !req.body?.force) return res.json({ skipped: 'already' });
  if ((p.audio.duration || 0) > 1200) return res.status(400).json({ error: 'too long' }); // 20분 넘는 녹음은 받지 않는다

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 's-'));
  try {
    const src = path.join(dir, 'in'), out = path.join(dir, 'out.flac');
    await admin.storage().bucket(BUCKET).file(p.audio.path).download({ destination: src });
    await run(ffmpeg, ['-loglevel', 'error', '-y', '-i', src, '-ac', '1', '-ar', '16000', '-sample_fmt', 's16', out]);
    const tmp = admin.storage().bucket(BUCKET).file(`comollo-tmp/${postId}-${Date.now()}.flac`);
    await tmp.save(fs.readFileSync(out), { contentType: 'audio/flac', resumable: false });
    const uri = `gs://${BUCKET}/${tmp.name}`;
    let words;
    try {
      try { words = await recognize(uri, 'latest_long'); } catch (e) { console.warn('latest_long 실패, 기본 모델로', e.message); words = await recognize(uri, null); }
    } finally { await tmp.delete().catch(() => {}); }
    const cues = toCues(words);
    if (!cues.length) { await ref.update({ subsAutoSrc: p.audio.path, subsAutoAt: Date.now(), subsAuto: admin.firestore.FieldValue.delete() }); return res.json({ cues: 0 }); }
    const subs = { ko: cues };
    for (const [k, tl] of Object.entries(LANGS)) {
      const [out2] = await tr.translate(cues.map(c => c.t), { from: 'ko', to: tl });
      const arr = Array.isArray(out2) ? out2 : [out2];
      subs[k] = cues.map((c, i) => ({ s: c.s, e: c.e, t: arr[i] || '' }));
    }
    await ref.update({ subsAuto: subs, subsAutoSrc: p.audio.path, subsAutoAt: Date.now() });
    res.json({ cues: cues.length, words: words.length });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: String(e.message || e).slice(0, 300) });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
