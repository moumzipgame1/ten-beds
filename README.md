# 열 개의 침대

흰 방에서 깨어난 열 사람. 목에는 번호가 뜬 밴드, 천장에서는 규칙을 읽는 목소리.
이 방을 나갈 수 있는 사람은 진실을 가진 사람뿐입니다.

데스게임 공포 텍스트 미스터리 웹 게임입니다. 글을 눌러 읽어 나가고, 방을 조사하고, 단서를 사람에게 내밀고, 퍼즐을 풉니다.

- 플레이: https://moumzipgame1.github.io/ten-beds/
- 분량: 약 2시간, 13장, 엔딩 6종
- 저장: 장이 시작될 때 브라우저에 자동 저장

## 구성

- `index.html`, `img/` : 배포되는 게임 (GitHub Pages)
- `src/` : 원본 소스 (장면 데이터, 엔진, 화면)
- `tools/build.py` : `src/`를 한 파일짜리 `dist/index.html`로 묶고 사진을 `dist/img/`로 복사
- `tools/simulate.js` : 무작위 플레이 검사 (`node tools/simulate.js 3000`)
