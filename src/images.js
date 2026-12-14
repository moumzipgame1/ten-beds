// 《열 개의 침대》 사진 목록. 파일은 img/ 폴더(빌드 때 dist/img 로 복사). 없는 사진은 그냥 글만 나온다.
const IMG = {
  title: "img/title.webp",
  place: { // 상단 장소 이름 → 배경 사진
    "흰 방": "img/place-white.webp",
    "샤워실": "img/place-shower.webp",
    "창고": "img/place-storage.webp",
    "기계실": "img/place-machine.webp",
    "관제실": "img/place-control.webp",
    "문 앞": "img/place-door.webp",
  },
  end: { // 리타이어는 탈락 사진을 같이 쓴다 (사용자 결정 12/14)
    solo: "img/end-solo.webp", together: "img/end-together.webp", retire: "img/end-out.webp",
    out: "img/end-out.webp", master: "img/end-master.webp", corp: "img/end-corp.webp",
  },
  item: { // 가방의 물건 (kind: "item") 14개
    band: "img/item-band.webp", rules: "img/item-rules.webp", ration: "img/item-ration.webp",
    transcript: "img/item-transcript.webp", article: "img/item-article.webp", receipt: "img/item-receipt.webp",
    sora_card: "img/item-sora-card.webp", key: "img/item-key.webp", memo: "img/item-memo.webp",
    close_order: "img/item-close-order.webp", seungho_phone: "img/item-seungho-phone.webp",
    jaekyung_note: "img/item-jaekyung-note.webp", eunbi_note: "img/item-eunbi-note.webp", last_words: "img/item-last-words.webp",
  },
};
