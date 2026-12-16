// 무작위 플레이를 많이 돌려 막힌 길, 오류, 안 닿는 장면·엔딩, 이어하기 오류를 찾는다.
// 사용: node tools/simulate.js [횟수]
const fs = require("fs");
const vm = require("vm");
const path = require("path");
const src = path.join(__dirname, "..", "src");
const ctx = { console, Math, JSON, Object, Array, String, Number, Date, Error, setTimeout };
vm.createContext(ctx);
vm.runInContext(["core.js", "story.js", "story2.js", "story3.js", "story4.js", "story5.js", "lab.js"].map((f) => fs.readFileSync(path.join(src, f), "utf8")).join("\n") +
  "\nthis.__api = { SCENES, ORDER, CHAPTERS, CLUES, ENDINGS, Runner, PUZZLE, solutionOf, ENDING_RULES, qwertyToHangul, checkText };", ctx);
const api = ctx.__api;
const { SCENES, ORDER, ENDINGS, Runner, solutionOf } = api;
const rand = (k) => Math.floor(Math.random() * k);

const problems = [];
const bad = (m) => { if (problems.length < 200) problems.push(m); };

// 1) 정적 검사: 모든 퍼즐의 '정답 예시'가 판정을 통과하는지, 힌트가 3단계인지
function walk(lines, fn, sid) {
  for (const L of lines) {
    fn(L, sid);
    if (L.t === "when") walk(L.lines, fn, sid);
    if (L.t === "choice") for (const o of L.opts) if (o.lines) walk(o.lines, fn, sid);
    if (L.t === "hub") {
      for (const sp of L.cfg.spots || []) if (sp.lines) walk(sp.lines, fn, sid);
      for (const x of L.cfg.exits || []) if (x.lines) walk(x.lines, fn, sid);
      for (const v of Object.values(L.cfg.present || {})) if (Array.isArray(v)) walk(v, fn, sid);
    }
    if (L.t === "puzzle" && L.cfg.ok) walk(L.cfg.ok, fn, sid);
  }
}
const puzzles = new Map();
for (const id of ORDER) walk(SCENES[id].lines, (L, sid) => {
  if (L.t === "go" && typeof L.target === "string" && !SCENES[L.target]) bad(`${sid}: 없는 장면으로 go → ${L.target}`);
  if (L.t === "clue" && !api.CLUES[L.id]) bad(`${sid}: 정의 안 된 단서 ${L.id}`);
  if (L.t === "end" && !ENDINGS[L.id]) bad(`${sid}: 정의 안 된 엔딩 ${L.id}`);
  if (L.t === "puzzle") puzzles.set(L.cfg.id, L.cfg);
}, id);
for (const [id, c] of puzzles) {
  if (!api.PUZZLE[c.type]) { bad(`퍼즐 ${id}: 모르는 방식 ${c.type}`); continue; }
  if (!api.PUZZLE[c.type](solutionOf(c), c)) bad(`퍼즐 ${id}: 정답 예시가 판정을 통과하지 못함`);
  if (!c.once && (!c.hints || c.hints.length !== 3)) bad(`퍼즐 ${id}: 힌트가 3단계가 아님`);
  if (c.type === "jugs") { // 물통: 실제로 도달 가능한지 너비 우선 탐색
    const key = (v) => v.join(","); const seen = new Set([key(c.start)]); const q = [c.start]; let ok = false;
    while (q.length && !ok) { const v = q.shift(); if (api.PUZZLE.jugs(v, c)) ok = true;
      for (let i = 0; i < v.length; i++) for (let j = 0; j < v.length; j++) if (i !== j) { const w = v.slice(); const a = Math.min(w[i], c.caps[j] - w[j]); w[i] -= a; w[j] += a; if (!seen.has(key(w))) { seen.add(key(w)); q.push(w); } } }
    if (!ok) bad(`퍼즐 ${id}: 물통 목표에 닿을 수 없음`);
  }
}
// 넉넉한 입력 판정 확인
const t = api.checkText;
if (!t(" 진아 여기! ", ["진아여기"], "loose")) bad("입력 판정: 띄어쓰기·문장부호를 못 넘김");
if (api.qwertyToHangul("wlsdk aldksgo") !== "진아 미안해") bad("한영 변환 오류: " + api.qwertyToHangul("wlsdk aldksgo"));

// 2) 무작위 플레이
const N = +(process.argv[2] || 3000);
const endings = {}; const scenesSeen = new Set();
function play(r, budget, opts) {
  let steps = 0;
  const curious = rand(2) === 0; // 절반은 구석구석 뒤지는 플레이어 (숨은 단서 확인용)
  while (steps++ < budget) {
    scenesSeen.add(r.sceneId);
    const e = r.next();
    switch (e.type) {
      case "choice": r.choose(rand(e.options.length)); break;
      case "vote": { // 대부분은 맞게, 가끔은 틀리게 지목 (탈락 엔딩 확인)
        const ok = e.cfg.correct(r.s).filter((x) => e.people.includes(x.who));
        if (ok.length && rand(8)) { const x = ok[rand(ok.length)]; r.pick(x.who, x.crime, x.ev.slice()); }
        else { const cr = e.cfg.crimes[rand(e.cfg.crimes.length)].id; r.pick(e.people[rand(e.people.length)], cr, r.s.order.slice(0, 2)); }
        if (!ok.length) bad("고해에서 맞는 답이 없음 @" + r.sceneId);
        break; }
      case "hub": {
        const k = curious ? [0,0,0,1,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,4,2,3][rand(31)] : rand(10);
        if (rand(6) === 0) { const its = r.s.order.filter((id) => api.CLUES[id].inspect); if (its.length) r.inspect(its[rand(its.length)]); }
        if (opts.retire && rand(6000) === 0) { r.retire(); break; }
        if (k < 1 && e.rooms.length > 1) r.move(e.rooms[rand(e.rooms.length)]);
        else if (k < 2 && r.s.order.length) r.present(r.s.order[rand(r.s.order.length)], r.presentTargets()[rand(r.presentTargets().length)]);
        else if (k < 4 && e.exits.length) r.exit(e.exits[rand(e.exits.length)].id);
        else if (e.spots.length) r.spot(e.spots[rand(e.spots.length)].id);
        else if (e.exits.length) r.exit(e.exits[rand(e.exits.length)].id);
        else if (e.rooms.length > 1) r.move(e.rooms[rand(e.rooms.length)]);
        else throw new Error("탐색에서 할 일이 없음 @" + r.sceneId);
        break;
      }
      case "puzzle":
        if (rand(3) === 0) r.hint();
        if (e.cfg.leave && rand(3) === 0) { r.leavePuzzle(); break; }
        if (e.cfg.once) { if (rand(4) === 0) { if (r.solve(e.cfg.answer ? e.cfg.answer.slice().reverse() : "__wrong__") !== "fail") throw new Error("한 번뿐인 퍼즐이 실패하지 않음: " + e.cfg.id); break; } }
        else if (rand(3) === 0 && r.solve("__wrong__")) throw new Error("오답이 통과함: " + e.cfg.id);
        if (!r.solve(solutionOf(e.cfg))) throw new Error("정답이 통과 못 함: " + e.cfg.id);
        break;
      case "end": return e.id;
      default: break;
    }
  }
  throw new Error("끝나지 않음 (무한 반복?) @" + r.sceneId);
}
for (let run = 0; run < N; run++) {
  const saves = [];
  const r = new Runner();
  r.onSave = (snap) => saves.push(JSON.parse(JSON.stringify(snap)));
  if (run % 3 === 0) r.jump("LAB"); // 시험장도 돌린다
  try {
    const id = play(r, 150000, { retire: true });
    endings[id] = (endings[id] || 0) + 1;
  } catch (err) { bad("플레이: " + err.message); continue; }
  if (run % 10 === 0 && saves.length) { // 이어하기 점검
    const snap = saves[rand(saves.length)];
    try { play(new Runner(JSON.parse(JSON.stringify(snap))), 150000, { retire: true }); }
    catch (err) { bad("이어하기(" + snap.scene + "): " + err.message); }
  }
}
const unseen = ORDER.filter((id) => !scenesSeen.has(id));
console.log("퍼즐", puzzles.size, "개 확인 · 무작위 플레이", N, "회");
console.log("엔딩:", JSON.stringify(endings));
console.log("닿지 않은 장면:", unseen.length ? unseen : "없음");
console.log("문제:", problems.length ? [...new Set(problems)].slice(0, 30) : "없음");
process.exitCode = problems.length ? 1 : 0;
