// 《열 개의 침대》 퍼즐 시험장 (개발용, 엔딩 도감에서 열 수 있음). 실제 게임의 퍼즐 설정(PZ)을 그대로 불러온다.
"use strict";

PZ.P1 = SCENES["C1-P1"].lines[0].cfg;
const LAB_NAMES = {
  P1: "내 침대 찾기 (논리 배치)", P2: "김 서린 거울 (환경 조작)", P3: "거짓 자기소개 (진술 반박)", P4: "표의 흐름 (투표 추리)",
  P5: "그 사이의 20분 (시간표)", P6: "물 나누기 (저울 계산)", P7: "방송 녹취록 (세로 읽기)", P8: "찢어진 기사 (조각 맞추기)",
  P9: "거울 뒤 배선 (선 잇기)", P10: "한영 메모 (글자 변환)", P11: "백승호 대질 (증거 반박 3회)", P12: "보안 질문 (기억 확인)",
  P13: "영상 파일 정렬 (순서 재배열)",
};
// 시험장에서 단서 반박 퍼즐을 풀 수 있게, 퍼즐에 쓰이는 단서를 모두 쥐여 준다.
const LAB_CLUES = Object.keys(CLUES).filter((id) => !CLUES[id].secret && !CLUES[id].trace);

scene("LAB", [
  place("퍼즐 시험장"),
  sys("개발용 시험장입니다. 실제 게임의 퍼즐 13개와 연출을 바로 눌러 볼 수 있어요. 여기서 본 엔딩은 도감에 남지 않습니다."),
  call((s) => { s.ch = s.ch || 1; s.flags.introduced = true; for (const id of LAB_CLUES) if (!s.clues[id]) { s.clues[id] = { used: false }; s.order.push(id); } }),
  go("LAB-HUB"),
]);
scene("LAB-HUB", [
  hub({
    id: "lab",
    goal: "퍼즐과 연출 시험",
    hints: ["퍼즐 안에서 [힌트]를 누르면 3단계 힌트를 볼 수 있어요.", "[가방]에서 단서를 사람에게 내밀어 볼 수 있어요.", "엔딩 선택 미리보기에서 숨은 엔딩 조건을 확인할 수 있어요."],
    spots: [
      ...Object.keys(LAB_NAMES).map((k) => ({ id: "L" + k, label: k + " " + LAB_NAMES[k],
        lines: [puzzle(Object.assign({}, PZ[k], { id: "LAB-" + k, leave: true, ok: [sys("풀었습니다.")] }))] })),
      { id: "fx-cast", label: "연출: 진행자 방송", lines: [fx("static"), cast("자, 그럼 정리해 볼까요."), cast("다음 고해까지 남은 시간은… 알려 드리지 않겠습니다.")] },
      { id: "fx-elim", label: "연출: 탈락", lines: [n("문 너머에서 짧은 소리. 그리고 정적."), elim(1, "vote"), fx("flash"), n("01이 붉게 꺼진다. 아무도 그 문을 보지 않는다.")] },
      { id: "fx-job", label: "연출: 정체 판명", lines: [n("태석이 셔츠 목깃을 움켜쥔다."), job(3, "청람빌딩 경비원"), n("태석의 얼굴이 무너진다.")] },
      { id: "fx-trust", label: "소라 신뢰도 +1", lines: [trust(4, 1), sys("소라의 신뢰가 쌓였습니다.")] },
      { id: "secret-all", label: "숨은 단서·기업 흔적 모두 얻기", lines: [clue("s_habit"), clue("s_acrostic"), clue("s_band7"), clue("s_wiring"), clue("s_memo"), clue("t_contract"), clue("t_payment"), clue("t_message"), clue("t_logo")] },
      { id: "vote", label: "고해 지목 미리보기 (백승호 · 경보기 · 경보 해제 기록)", lines: [confession("고해 시간입니다. 그날 밤의 죄를, 증거와 함께 지목하십시오.", {
        crimes: [{ id: "alarm", text: "서버 테스트를 하려고 화재경보기를 꺼 두었다" }, { id: "eunbi", text: "차은비를 탈락시켰다" }, { id: "lock", text: "비상구를 잠가 두게 했다" }],
        sols: [{ who: 5, crime: "alarm", ev: ["alarm_log"], to: "LAB-HUB" }],
      })] },
      { id: "ending", label: "마지막 장 엔딩 선택 미리보기", lines: [go("LAB-13")] },
    ],
    exits: [{ id: "title", label: "시험장 나가기 (리타이어 엔딩)", lines: [call((s) => { s.retiredAt = 1; }), go("END-RETIRE")] }],
    present: {
      "doyun_watch@1": [say(1, "…그 얘기는 그만합시다.")],
    },
  }),
]);
scene("LAB-13", [
  cast("당신에게는 문을 열어 드릴 수 있습니다."),
  choice([
    { label: "혼자 나간다", lines: [go("END-SOLO")] },
    { label: "모두를 데리고 나가겠다", cond: ENDING_RULES.together, lines: [go("END-TOGETHER")] },
    { label: "온, 이제 내가 네 주인이야", cond: ENDING_RULES.master, lines: [go("END-MASTER")] },
    { label: "이들에게 지시한 사람은 누구지?", cond: ENDING_RULES.corp, lines: [go("END-CORP")] },
    { label: "(조건 확인) 같이 탈출: 소라 신뢰 3 + 소라·현 생존 / 숨은 단서 5 / 기업 흔적 4", lines: [go("LAB-HUB")] },
  ]),
]);
