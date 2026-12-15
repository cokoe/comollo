// comollo.kr 설정
// Firebase 웹 설정값은 공개돼도 괜찮은 값이다. 실제 보호는 Firebase 보안 규칙(rules/ 폴더)으로 한다.
export const firebaseConfig = {
  apiKey: "AIzaSyDOQRAJ_WKeTD64tD8hEAcTkzaH4is0oP8",
  authDomain: "cokoe-kr.firebaseapp.com",
  projectId: "cokoe-kr",
  storageBucket: "cokoe-kr.firebasestorage.app",
  messagingSenderId: "1026364918133",
  appId: "1:1026364918133:web:9a6f4fb6bd4519203eeb3c"
};

// 글을 쓸 수 있는 사람(글라디오 계정). 보안 규칙의 isComolloOwner()와 똑같이 맞춘다.
export const OWNERS = ['shim.cokoe@gmail.com', 'iulius82@gmail.com'];

// Firestore 칸 이름과 Storage 폴더 이름
export const COLL = 'comollo_posts';
export const FOLDER = 'comollo';
// 방명록 칸 이름 (누구나 쓰고, 목소리 답·지우기는 글라디오만)
export const COLL_G = 'comollo_guest';
// 방명록 켜기 — true면 매주 일요일 밤 10시~월요일 밤 12시(한국 시간)에 선착순 다섯 자리가 열린다.
// 닫힌 시간에는 안내와 남은 시간만 보인다. false면 방문자에게 완전히 닫히고 꼬몰로 버튼은 홈으로 간다.
export const GUEST_OPEN = true;
// 한마디(글 방명록) 칸 이름 — 언제나 열려 있음, 지우기는 글라디오만
export const COLL_B = 'comollo_board';
// POV·KOE 글마다 다는 댓글 칸 이름 — 200자, 대댓글 한 단계, 지우기는 글라디오만
export const COLL_C = 'comollo_comments';
// 방문자 수 칸 이름 (누구나 1씩만 올리고, 숫자는 글라디오만 본다)
export const COLL_S = 'comollo_stats';

export const FIREBASE_VERSION = '11.0.2';

// 새 글 알림(웹 푸시): 공개해도 되는 웹 푸시 키와 알림 보내는 서버 주소
export const COLL_P = 'comollo_push';
export const VAPID_KEY = 'BLiyVoQ36RqhvtzaymCHbsZqGmJJ9TQK6HBZfU-kj0284vthhI65UkhE8HzMvoDtgrvFyYqeaY2miTHlyqK0fYU';
export const NOTIFY_URL = 'https://comollo-notify-1026364918133.asia-northeast3.run.app';
// KOE 자동 자막 서버 (구글 음성 인식 + 번역)
export const SUBS_URL = 'https://comollo-subs-1026364918133.asia-northeast3.run.app';
