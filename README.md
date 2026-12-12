# comollo.kr

글라디오(심규혁)의 시선과 목소리가 남는 개인 홈페이지.
*Whoever has ears, let them hear.* (Mt 11:15)

- **POV**: 사진 밑에 글을 붙이는 공간. 목록에서는 4줄까지만 보이고 '더 보기'로 글 하나 페이지로 간다. 제목 왼쪽 꼬몰로 얼굴을 누르면 그 자리에서 펼쳐지고 색이 든다(숨은 기능).
- **KOE**: 내 생각과 경험이 목소리를 입은 공간. 턴테이블에서 재생되고, 재생하면 라벨의 꼬몰로가 색연필로 칠해진다.
- **방명록**: 위쪽 가운데 꼬몰로를 누르면 열린다(`#/guest`). 누구나 이름(20자)·글(300자)을 남기고, 글라디오는 글마다 목소리로 답한다. 목소리 답은 왼쪽에 빈티지 카세트가 돌고 오른쪽으로 파형이 흐른다. 꼬몰로를 3초 누르기·빠르게 5번 누르기(숨은 문)는 그대로.
- 메뉴 글씨: POV·KOE는 Special Elite, 밑의 시선·목소리는 Black And White Picture(타자기 느낌).
- 컴퓨터에서는 웹페이지, 휴대폰에서는 '홈 화면에 추가'로 앱처럼 쓴다.

## 쓰기
- 로그인: 숨은 주소 `#/login` (구글 또는 이메일). 글은 config.js의 OWNERS 계정만 쓸 수 있다.
- 로그인하면 ＋가 보인다. 사진·글·녹음(또는 녹음 파일)과 공개·비공개를 고르고 올린다.
- 글 하나 페이지와 KOE 화면에서 수정·삭제.

## 저장
- Firebase 프로젝트 cokoe-kr (COKOE 앱들과 같은 프로젝트)
- 글: Firestore `comollo_posts`, 방명록: `comollo_guest` (목소리 답 파일은 Storage `comollo/guest_{글 아이디}/…`)
- 사진·녹음: Storage `comollo/{글 아이디}/…` (사진은 올릴 때 긴 변 2000px JPG로 줄임)
- 보안 규칙: `rules/firestore.rules` (프로젝트 전체 규칙 = Co.Casting 규칙 + comollo 칸), `rules/storage.rules`

## 파일
- `index.html`, `style.css`, `app.js`, `config.js` — 사이트 전체 (만드는 과정 없이 그대로 올라감)
- `manifest.webmanifest`, `sw.js`, `img/` — 홈 화면 앱용 아이콘과 설정
- 배포: GitHub Pages (main 브랜치 맨 위 폴더). 정식 공개 때 `CNAME` 파일(comollo.kr)을 추가하고 index.html의 `noindex`를 뺀다.
