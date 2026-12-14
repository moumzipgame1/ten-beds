// 문 밖으로 나간 사람 세기 (Firebase Firestore, REST)
// 누군가 문 밖으로 나갈 때마다(주인공·다른 인물 모두, 지목·리타이어·문) stats/ten-beds 문서의 n 을 1 올린다.
// 보안 규칙이 "1씩 올리기"만 허용한다. 연결이 안 되면 숫자만 안 보이고 게임은 그대로.
const DOOR = (() => {
  const PROJECT = "seryn-onboarding";   // Firebase 프로젝트 ID (《온보딩》과 같은 프로젝트, 비어 있으면 꺼짐)
  const KEY = "AIzaSyA8-MGweBNch69FOFpxgpK2CxsLuvaIfl4";   // 웹 API 키 (공개용)
  const on = !!PROJECT && !/[?&]lab\b/.test(location.search);
  const base = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
  const docName = `projects/${PROJECT}/databases/(default)/documents/stats/ten-beds`;
  const wait = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);

  // 지금까지 나간 사람 수 (실패하면 null)
  async function get() {
    if (!on) return null;
    try {
      const r = await wait(fetch(`${base}/stats/ten-beds?key=${KEY}`), 6000);
      if (r.status === 404) return 0;
      if (!r.ok) return null;
      const j = await r.json();
      return Number(j.fields && j.fields.n && j.fields.n.integerValue) || 0;
    } catch (e) { return null; }
  }
  // 한 명 더하고 몇 번째인지 돌려줌 (실패하면 null)
  async function add() {
    if (!on) return null;
    try {
      const r = await wait(fetch(`${base}:commit?key=${KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ writes: [{ transform: { document: docName, fieldTransforms: [{ fieldPath: "n", increment: { integerValue: "1" } }] } }] }),
      }), 8000);
      if (!r.ok) return null;
      const j = await r.json();
      return Number(j.writeResults[0].transformResults[0].integerValue) || null;
    } catch (e) { return null; }
  }
  return { on, get, add };
})();
