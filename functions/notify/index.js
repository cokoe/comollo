// comollo.kr 새 글 알림 서버 (구글 클라우드 함수 comollo-notify)
// 글라디오가 공개 글을 올리면 사이트가 이 주소를 부른다.
// 1) 부른 사람이 글라디오 계정인지 확인  2) 그 글이 공개이고 아직 알림을 안 보냈는지 확인
// 3) 알림 받기를 켠 모든 기기에 보내고, 더는 없는 기기는 목록에서 지운다
const functions = require('@google-cloud/functions-framework');
const admin = require('firebase-admin');
admin.initializeApp();
const db = admin.firestore();

const OWNERS = ['shim.cokoe@gmail.com', 'iulius82@gmail.com'];
const ORIGINS = ['https://comollo.kr', 'https://www.comollo.kr'];
const LABEL = {
  ko: { pov: '새 시선', koe: '새 목소리' }, en: { pov: 'New POV', koe: 'New voice' },
  ja: { pov: '新しい視線', koe: '新しい声' }, zh: { pov: '新视线', koe: '新声音' },
  es: { pov: 'Nueva mirada', koe: 'Nueva voz' }, fr: { pov: 'Nouveau regard', koe: 'Nouvelle voix' }
};

functions.http('notify', async (req, res) => {
  const origin = req.get('origin') || '';
  if (ORIGINS.includes(origin)) res.set('Access-Control-Allow-Origin', origin);
  res.set('Vary', 'Origin');
  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'POST');
    res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.set('Access-Control-Max-Age', '3600');
    return res.status(204).send('');
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });

  // 1) 글라디오인지
  let who;
  try { who = await admin.auth().verifyIdToken(String(req.get('authorization') || '').replace(/^Bearer /, '')); }
  catch (e) { return res.status(401).json({ error: 'login' }); }
  if (!who.email || who.email_verified === false || !OWNERS.includes(who.email.toLowerCase())) return res.status(403).json({ error: 'owner' });

  // 2) 공개 글이고 아직 안 보냈는지 (동시에 두 번 불려도 한 번만 가도록 거래로 표시)
  const postId = String(req.body?.postId || '');
  if (!/^[A-Za-z0-9]{10,40}$/.test(postId)) return res.status(400).json({ error: 'postId' });
  const ref = db.collection('comollo_posts').doc(postId);
  let post;
  try {
    post = await db.runTransaction(async tx => {
      const s = await tx.get(ref);
      if (!s.exists) throw new Error('none');
      const p = s.data();
      if (p.isPublic !== true) throw new Error('private');
      if (p.notifiedAt) throw new Error('already');
      tx.update(ref, { notifiedAt: admin.firestore.FieldValue.serverTimestamp() });
      return p;
    });
  } catch (e) { return res.json({ skipped: e.message }); }

  // 3) 언어별로 묶어 보내기
  const kind = post.kind === 'koe' ? 'koe' : 'pov';
  const url = kind === 'koe' ? `./#/koe/${postId}` : `./#/p/${postId}`;
  const subs = (await db.collection('comollo_push').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(x => typeof x.token === 'string');
  const groups = {};
  for (const x of subs) (groups[LABEL[x.lang] ? x.lang : 'ko'] ||= []).push(x);
  let sent = 0, failed = 0; const dead = [];
  for (const [lang, list] of Object.entries(groups)) {
    const t = (lang !== 'ko' && post.translated?.[lang === 'zh' ? 'zh' : lang]?.title) || post.title || '';
    const label = LABEL[lang][kind];
    for (let i = 0; i < list.length; i += 500) {
      const chunk = list.slice(i, i + 500);
      const r = await admin.messaging().sendEachForMulticast({
        tokens: chunk.map(x => x.token),
        webpush: {
          headers: { Urgency: 'high', TTL: '86400' },
          data: { title: 'comollo', body: t ? `${label} · ${t}` : label, url, tag: 'comollo-' + postId }
        }
      });
      r.responses.forEach((x, k) => {
        if (x.success) { sent++; return; }
        failed++;
        const c = x.error?.code || '';
        if (c.includes('registration-token-not-registered') || c.includes('invalid-registration-token') || c.includes('invalid-argument')) dead.push(chunk[k].id);
      });
    }
  }
  await Promise.all(dead.map(id => db.collection('comollo_push').doc(id).delete().catch(() => {})));
  await ref.update({ notifySent: sent, notifyFailed: failed }).catch(() => {});
  res.json({ sent, failed, removed: dead.length, total: subs.length });
});
