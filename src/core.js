// 《열 개의 침대》 엔진 코어: 장면 데이터 문법 + 진행기(Runner) + 퍼즐 판정.
// 화면(ui.js)과 분리되어 있어 tools/simulate.js 로 무작위 플레이 검사에도 그대로 쓴다.
"use strict";

const SCENES = {};
const ORDER = [];
const CHAPTERS = {}; // 장 번호 → { n, title, scene }
const CLUES = {};    // 단서·물건 정의
const ENDINGS = {};  // 엔딩 정의 (도감용)
const ME = 7;
const CLAIMED_JOB = { 1: "가게 운영", 2: "간호사", 3: "택시 기사", 4: "대학생", 5: "회사원", 6: "주부", 7: "회사원", 8: "배달 기사", 9: "디자이너", 10: "전직 구청 공무원" };        // 주인공 밴드 번호

const PEOPLE = {
  1: { name: "강도윤", short: "도윤" },
  2: { name: "문혜리", short: "혜리" },
  3: { name: "오태석", short: "태석" },
  4: { name: "진소라", short: "소라" },
  5: { name: "백승호", short: "승호" },
  6: { name: "류미정", short: "미정" },
  7: { name: "한서진", short: "나" },
  8: { name: "남궁현", short: "현" },
  9: { name: "차은비", short: "은비" },
  10: { name: "윤재경", short: "재경" },
};
const VOICE = "진행자"; // 방송 화자 이름 (정체가 드러나기 전)

function scene(id, lines, opt) {
  if (SCENES[id]) throw new Error("중복 장면: " + id);
  SCENES[id] = Object.assign({ id, lines }, opt || {});
  ORDER.push(id);
}
function chapterDef(n, title, sceneId) { CHAPTERS[n] = { n, title, scene: sceneId }; }
function clueDef(id, name, desc, extra) { CLUES[id] = Object.assign({ id, name, desc, kind: "clue" }, extra || {}); }
function endingDef(id, title, desc, extra) { ENDINGS[id] = Object.assign({ id, title, desc }, extra || {}); }

// ---- 줄(line) 만들기 ----
const n = (text) => ({ t: "n", text });                       // 서술
const say = (who, text) => ({ t: "say", who, text });          // 대사 (who: 밴드 번호 또는 이름)
const cast = (text) => ({ t: "cast", text });                  // 천장 방송 (노이즈 연출)
const sys = (text) => ({ t: "sys", text });                    // 화면 안내
const think = (text) => ({ t: "think", text });                // 주인공 속마음
const when = (cond, ...lines) => ({ t: "when", cond, lines });
const go = (target) => ({ t: "go", target });
const chapter = (num) => ({ t: "chapter", n: num });           // 장 시작 + 자동 저장
const place = (name) => ({ t: "place", name });                // 상단 장소 표시
const clue = (id) => ({ t: "clue", id });                      // 단서 얻기
const lose = (id) => ({ t: "lose", id });                      // 단서 회수됨 처리
const flag = (name, v) => ({ t: "flag", name, v: v === undefined ? true : v });
const trust = (who, d) => ({ t: "trust", who, d });            // 보이지 않는 신뢰도
const room = (id) => ({ t: "room", id });                      // 새 공간 열기
const elim = (band, how) => ({ t: "elim", band, how });        // 탈락 (생존자 판 붉게)
const fx = (name) => ({ t: "fx", name });                      // 연출: flash, shake, dark, static
const pause = (ms) => ({ t: "pause", ms });
const end = (id) => ({ t: "end", id });
const choice = (opts) => ({ t: "choice", opts });              // [{label, to?, lines?, cond?, eff?}]
const vote = (cfg) => ({ t: "vote", cfg });                    // 고해 지목: {prompt, crimes, judge(who, crime, ev, s) → {to, why}}
const hub = (cfg) => ({ t: "hub", cfg });                      // 탐색: 조사하기·이동·단서 제시
const puzzle = (cfg) => ({ t: "puzzle", cfg });
const call = (fn) => ({ t: "call", fn });
const job = (band, text) => ({ t: "job", band, text });          // 이름 옆에 보일 직업 (자기소개 뒤, 정체가 드러나면 바뀜)
// 이름 옆 직업: 자기소개에서 밝힌 직업, 정체가 드러나면 드러난 직업 (job 줄로 바뀜)
function jobOf(band, s) {
  if (!s) return "";
  if (s.jobs && s.jobs[band]) return s.jobs[band];
  return (s.ch >= 3 || (s.flags && s.flags.introduced)) ? (CLAIMED_JOB[band] || "") : "";
}
// 화면에 보일 인물 이름표: "04 진소라 · 대학생"
function whoLabel(band, s) {
  const p = PEOPLE[band]; if (!p) return String(band);
  const j = jobOf(band, s);
  return `${String(band).padStart(2, "0")} ${p.name}` + (j ? ` · ${j}` : "");
}                      // 상태 직접 조작 (드물게)

const ROOMS = {
  white: "흰 방",
  shower: "샤워실",
  store: "창고",
  machine: "기계실",
  control: "관제실",
};

function newState() {
  const alive = {};
  for (const k of Object.keys(PEOPLE)) alive[k] = true;
  return {
    ch: 0, place: "", flags: {}, clues: {}, order: [], trust: { 2: 0, 4: 0, 6: 0, 8: 0, 10: 0 },
    alive, elimOrder: [], rooms: ["white"], room: "white", spots: {}, hints: {}, hintTotal: 0,
    retiredAt: 0, jobs: {},
  };
}

// ---- 상태 도우미 (장면 조건에서 씀) ----
const has = (s, id) => !!s.clues[id];
const used = (s, id) => !!(s.clues[id] && s.clues[id].used);
const on = (s, f) => !!s.flags[f];
const alive = (s, band) => !!s.alive[band];
const aliveList = (s) => Object.keys(s.alive).map(Number).filter((b) => s.alive[b]);
const storiesFound = (s) => Object.keys(s.flags).filter((k) => k.startsWith("story:")).length;
const secretsFound = (s) => Object.values(CLUES).filter((c) => c.secret && has(s, c.id)).length;
const secretsTotal = () => Object.values(CLUES).filter((c) => c.secret).length;
const tracesFound = (s) => Object.values(CLUES).filter((c) => c.trace && has(s, c.id)).length;
const tracesTotal = () => Object.values(CLUES).filter((c) => c.trace).length;

// 13장 엔딩 선택지 조건 (설계서 '엔딩 분기')
const ENDING_RULES = {
  together: (s) => alive(s, 4) && alive(s, 8) && (s.trust[4] || 0) >= 3,
  master: (s) => secretsTotal() > 0 && secretsFound(s) === secretsTotal(),
  corp: (s) => tracesTotal() > 0 && tracesFound(s) === tracesTotal(),
};

// ---- 입력 판정 (넉넉하게) ----
const HANGUL_PARTICLES = /(은|는|이|가|을|를|의|에게|한테|이에요|예요|이다|다|요|입니다)$/;
function norm(raw, kind) {
  let t = String(raw == null ? "" : raw).normalize("NFC").trim().toLowerCase();
  if (kind === "digits") return t.replace(/[^0-9]/g, "");
  t = t.replace(/[\s.,!?~"'“”‘’()\[\]<>《》「」:;·\-_/]/g, "");
  if (kind === "loose") t = t.replace(HANGUL_PARTICLES, "");
  return t;
}
// 영문 자판으로 친 글자를 두벌식 한글로 바꾼다 (P10 한영 메모, 입력 판정에도 사용)
const QWERTY_TO_JAMO = { q: "ㅂ", w: "ㅈ", e: "ㄷ", r: "ㄱ", t: "ㅅ", y: "ㅛ", u: "ㅕ", i: "ㅑ", o: "ㅐ", p: "ㅔ", a: "ㅁ", s: "ㄴ", d: "ㅇ", f: "ㄹ", g: "ㅎ", h: "ㅗ", j: "ㅓ", k: "ㅏ", l: "ㅣ", z: "ㅋ", x: "ㅌ", c: "ㅊ", v: "ㅍ", b: "ㅠ", n: "ㅜ", m: "ㅡ", Q: "ㅃ", W: "ㅉ", E: "ㄸ", R: "ㄲ", T: "ㅆ", O: "ㅒ", P: "ㅖ" };
const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
const JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ";
const JONG = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];
const VCOMB = { "ㅗㅏ": "ㅘ", "ㅗㅐ": "ㅙ", "ㅗㅣ": "ㅚ", "ㅜㅓ": "ㅝ", "ㅜㅔ": "ㅞ", "ㅜㅣ": "ㅟ", "ㅡㅣ": "ㅢ" };
const CCOMB = { "ㄱㅅ": "ㄳ", "ㄴㅈ": "ㄵ", "ㄴㅎ": "ㄶ", "ㄹㄱ": "ㄺ", "ㄹㅁ": "ㄻ", "ㄹㅂ": "ㄼ", "ㄹㅅ": "ㄽ", "ㄹㅌ": "ㄾ", "ㄹㅍ": "ㄿ", "ㄹㅎ": "ㅀ", "ㅂㅅ": "ㅄ" };
const isV = (j) => JUNG.includes(j);
function qwertyToHangul(str) {
  const jamo = [...String(str)].map((ch) => QWERTY_TO_JAMO[ch] || QWERTY_TO_JAMO[ch.toLowerCase()] || ch);
  let out = "";
  let i = 0;
  while (i < jamo.length) {
    const c = jamo[i];
    if (!CHO.includes(c) || !isV(jamo[i + 1])) { out += c; i++; continue; }
    let v = jamo[i + 1]; i += 2;
    if (isV(jamo[i]) && VCOMB[v + jamo[i]]) { v = VCOMB[v + jamo[i]]; i++; }
    let jong = "";
    const a = jamo[i], b = jamo[i + 1];
    if (a && CHO.includes(a) && JONG.includes(a) && !isV(b)) {
      if (b && CCOMB[a + b] && !isV(jamo[i + 2])) { jong = CCOMB[a + b]; i += 2; } else { jong = a; i++; }
    }
    out += String.fromCharCode(0xac00 + (CHO.indexOf(c) * 21 + JUNG.indexOf(v)) * 28 + JONG.indexOf(jong));
  }
  return out;
}

// ---- 퍼즐 판정 ----
// 각 방식의 정답 형식:
//  input: 글자 / quiz: 글자 배열 / assign·wires·env: {칸: 값} / grid: {줄: 칸} /
//  order: id 배열 / jugs: 물통 양 배열 / testimony: [{stmt, clue}] (라운드별)
function sameMap(a, b) {
  if (!a || !b) return false;
  const ka = Object.keys(b);
  return ka.every((k) => String(a[k]) === String(b[k]));
}
function checkText(raw, answers, kind) {
  const got = norm(raw, kind);
  if (!got) return false;
  return answers.some((a) => norm(a, kind) === got || (kind === "loose" && norm(a, "plain") === norm(raw, "plain")));
}
const PUZZLE = {
  input: (ans, c) => checkText(ans, c.answers, c.kind || "loose") || (c.qwerty && checkText(qwertyToHangul(ans), c.answers, c.kind || "loose")),
  quiz: (ans, c) => Array.isArray(ans) && c.questions.every((q, i) => checkText(ans[i], q.answers, q.kind || "loose")),
  assign: (ans, c) => sameMap(ans, c.answer),
  grid: (ans, c) => sameMap(ans, c.answer),
  wires: (ans, c) => sameMap(ans, c.answer),
  env: (ans, c) => sameMap(ans, c.answer),
  order: (ans, c) => Array.isArray(ans) && ans.join("|") === c.answer.join("|"),
  jugs: (ans, c) => Array.isArray(ans) && c.target.every((v, i) => v === null || ans[i] === v),
  testimony: (ans, c) => Array.isArray(ans) && c.rounds.every((r, i) => ans[i] && checkRound(r, ans[i])),
};
function checkRound(r, a) {
  const clueOk = [].concat(r.clue).includes(a.clue);
  const stmtOk = r.stmt === undefined || r.stmt === a.stmt;
  return clueOk && stmtOk;
}
// 시뮬레이터·힌트 3단계에서 쓰는 '정답 예시'
function solutionOf(c) {
  switch (c.type) {
    case "input": return c.answers[0];
    case "quiz": return c.questions.map((q) => q.answers[0]);
    case "order": return c.answer.slice();
    case "jugs": return c.target.map((v) => (v === null ? 0 : v));
    case "testimony": return c.rounds.map((r) => ({ stmt: r.stmt, clue: [].concat(r.clue)[0] }));
    default: return Object.assign({}, c.answer);
  }
}

// ---- 줄 묶음 번호표 (이어하기 위치 저장용) ----
let _reg = null;
function lineRegistry() {
  if (_reg) return _reg;
  const idOf = new Map(), byId = new Map();
  const add = (arr, id) => {
    if (!Array.isArray(arr) || idOf.has(arr)) return;
    idOf.set(arr, id); byId.set(id, arr);
    arr.forEach((L, k) => {
      if (!L || typeof L !== "object") return;
      const p = id + "." + k;
      if (L.t === "when") add(L.lines, p + "w");
      if (L.t === "choice") L.opts.forEach((o, j) => add(o.lines, p + "c" + j));
      if (L.t === "hub") {
        (L.cfg.spots || []).forEach((sp) => add(sp.lines, p + "s:" + sp.id));
        (L.cfg.exits || []).forEach((x) => add(x.lines, p + "x:" + (x.id || x.label)));
        for (const [key, v] of Object.entries(L.cfg.present || {})) add(v, p + "p:" + key);
      }
      if (L.t === "puzzle") { add(L.cfg.ok, p + "ok"); add(L.cfg.fail, p + "fail"); }
    });
  };
  for (const id of ORDER) add(SCENES[id].lines, id);
  _reg = { idOf, byId };
  return _reg;
}

// ---- 진행기 ----
// next()가 화면에 보일 사건(event)을 하나씩 돌려준다. 기다리는 사건에는 응답 함수로 답한다.
//  text · chapter · clue · elim · fx · place · pause · end : 보여 주고 넘어감
//  choice → choose(i) / vote → pick(band) / hub → spot(i)·move(room)·exit(i)·present(clue, band)
//  puzzle → solve(answer) (틀리면 false) · hint()
class Runner {
  constructor(save) {
    this.frames = [];
    this.queue = [];
    this.pending = null;
    this.sceneId = null;
    this.onSave = null;    // (snap, chapterStart) => void
    this.onEnd = null;
    this.ended = null;
    if (save) {
      this.s = JSON.parse(JSON.stringify(save.state));
      this._restore(save);
    } else {
      this.s = newState();
      this.jump(ORDER[0]);
    }
  }

  // 저장: 지금 읽고 있는 대사의 위치까지 (흐름 묶음마다 '어느 줄 묶음의 몇 번째 줄')
  snapshot(back) {
    const reg = lineRegistry();
    const frames = [];
    for (let k = 0; k < this.frames.length; k++) {
      const f = this.frames[k];
      const id = reg.idOf.get(f.lines);
      if (id === undefined) return null; // 함수가 만든 줄 묶음 안: 이 순간은 저장하지 않는다
      const last = k === this.frames.length - 1;
      frames.push({ a: id, i: last && back ? Math.max(0, f.i - 1) : f.i });
    }
    return { v: 2, scene: this.sceneId, frames, state: JSON.parse(JSON.stringify(this.s)), at: Date.now() };
  }
  _save(chapterStart, back) {
    if (!this.onSave) return;
    const snap = this.snapshot(back);
    if (snap) this.onSave(snap, chapterStart);
  }
  _restore(save) {
    const reg = lineRegistry();
    if (save.v === 2 && save.frames && save.frames.every((f) => reg.byId.has(f.a) && f.i <= reg.byId.get(f.a).length)) {
      this.sceneId = save.scene;
      this.frames = save.frames.map((f, k) => ({ lines: reg.byId.get(f.a), i: f.i, top: k === 0 }));
      this.pending = null;
      return;
    }
    // 예전 형식이거나 이야기가 바뀌어 위치가 맞지 않으면 그 장면 처음부터
    this._enter(SCENES[save.scene] ? save.scene : ORDER[0], save.v === 2 ? 0 : (save.i || 0));
  }

  _enter(id, i) {
    const sc = SCENES[id];
    if (!sc) throw new Error("없는 장면: " + id);
    this.sceneId = id;
    this.frames = [{ lines: sc.lines, i: i || 0, top: true }];
    this.pending = null;
  }
  jump(id) {
    if (typeof id === "function") id = id(this.s);
    this._enter(id, 0);
    this._save(false);
  }
  push(lines, ret) { this.frames.push({ lines, i: 0, ret }); }

  next() {
    for (let guard = 0; guard < 10000; guard++) {
      if (this.queue.length) return this.queue.shift();
      if (this.pending) return this.pending;
      const f = this.frames[this.frames.length - 1];
      if (!f) throw new Error("갈 곳 없이 장면이 끝남: " + this.sceneId);
      if (f.i >= f.lines.length) {
        if (f.top) throw new Error("장면 끝에 go/end 가 없음: " + this.sceneId);
        this.frames.pop();
        continue;
      }
      const L = f.lines[f.i++];
      const ev = this._exec(L, f);
      if (ev) {
        if (ev.wait) this.pending = ev;
        return ev;
      }
    }
    throw new Error("무한 반복 의심: " + this.sceneId);
  }

  _exec(L, f) {
    const s = this.s;
    switch (L.t) {
      case "n": case "say": case "cast": case "sys": case "think":
        this._save(false, true); // 이어하기는 이 대사부터
        return { type: "text", line: typeof L.text === "function" ? Object.assign({}, L, { text: L.text(s) }) : L };
      case "when":
        if (L.cond(s)) this.push(L.lines);
        return null;
      case "go":
        this.jump(L.target);
        return null;
      case "call":
        L.fn(s);
        return null;
      case "chapter": {
        s.ch = L.n;
        const c = CHAPTERS[L.n];
        this._save(true);
        return { type: "chapter", n: L.n, title: c ? c.title : "" };
      }
      case "place":
        s.place = L.name;
        return { type: "place", name: L.name };
      case "clue": {
        if (s.clues[L.id]) return null;
        if (!CLUES[L.id]) throw new Error("정의 안 된 단서: " + L.id);
        s.clues[L.id] = { used: false };
        s.order.push(L.id);
        const c = CLUES[L.id];
        return { type: "clue", clue: c, hidden: !!(c.secret || c.trace) };
      }
      case "lose":
        if (s.clues[L.id]) s.clues[L.id].used = true;
        return null;
      case "job": {
        s.jobs = s.jobs || {};
        const before = jobOf(L.band, s);
        s.jobs[L.band] = L.text;
        // 자기소개 때 처음 적힐 때도, 정체가 드러나 바뀔 때도 알림
        if (before === L.text) return null;
        return { type: "job", band: L.band, before, after: L.text };
      }
      case "flag":
        s.flags[L.name] = L.v;
        return null;
      case "trust":
        s.trust[L.who] = (s.trust[L.who] || 0) + L.d;
        return null;
      case "room":
        if (!s.rooms.includes(L.id)) s.rooms.push(L.id);
        return { type: "room", id: L.id, name: ROOMS[L.id] };
      case "elim":
        if (!s.alive[L.band]) return null;
        s.alive[L.band] = false;
        s.elimOrder.push({ band: L.band, how: L.how, ch: s.ch });
        return { type: "elim", band: L.band, how: L.how };
      case "fx":
        return { type: "fx", name: L.name };
      case "pause":
        return { type: "pause", ms: L.ms };
      case "end":
        this.ended = L.id;
        if (this.onEnd) this.onEnd(L.id, s);
        return { type: "end", id: L.id, ending: ENDINGS[L.id], wait: true };
      case "choice": {
        const options = L.opts.filter((o) => !o.cond || o.cond(s)).map((o) => ({ label: typeof o.label === "function" ? o.label(s) : o.label, raw: o }));
        if (!options.length) throw new Error("고를 선택지가 없음: " + this.sceneId);
        return { type: "choice", wait: true, options };
      }
      case "vote": {
        const people = aliveList(s).filter((b) => b !== ME && !(L.cfg.exclude || []).includes(b));
        return { type: "vote", wait: true, prompt: L.cfg.prompt, people, cfg: L.cfg };
      }
      case "hub":
        if (!f.top) throw new Error("hub 는 장면 맨 바깥에만 둘 수 있음: " + this.sceneId);
        f.i--; // 조사가 끝나 돌아오면 다시 이 탐색 화면을 보여 준다
        if (s.hubId !== L.cfg.id) { // 새 탐색은 첫 조사 지점이 있는 방에서 시작
          s.hubId = L.cfg.id;
          if (L.cfg.rooms) for (const r of L.cfg.rooms) if (!s.rooms.includes(r)) s.rooms.push(r);
          const first = (L.cfg.spots || []).find((sp) => (!sp.cond || sp.cond(s)) && s.rooms.includes(sp.room || "white"));
          s.room = first ? (first.room || "white") : "white";
          s.place = ROOMS[s.room];
          return { type: "place", name: s.place };
        }
        return this._hubEvent(L.cfg);
      case "puzzle": {
        const c = L.cfg;
        if (s.flags["solved:" + c.id]) { this.push(c.ok || []); return null; }
        return { type: "puzzle", wait: true, cfg: c, hintStage: s.hints[c.id] || 0 };
      }
      default:
        throw new Error("알 수 없는 줄: " + L.t);
    }
  }

  // ---- 탐색(hub) ----
  _hubEvent(cfg) {
    const s = this.s;
    const key = (sp) => cfg.id + ":" + sp.id;
    if (cfg.rooms) for (const r of cfg.rooms) if (!s.rooms.includes(r)) s.rooms.push(r);
    if (!s.rooms.includes(s.room)) s.room = s.rooms[0];
    const ok = (x) => !x.cond || x.cond(s);
    const spots = (cfg.spots || []).filter((sp) => (sp.room || "white") === s.room && ok(sp) && !(sp.once && s.spots[key(sp)]))
      .map((sp) => ({ id: sp.id, label: sp.label, seen: !!s.spots[key(sp)] }));
    const exits = (cfg.exits || []).filter(ok).map((x) => ({ label: x.label, id: x.id || x.label }));
    const ev = { type: "hub", wait: true, cfg, id: cfg.id, room: s.room, roomName: ROOMS[s.room], rooms: s.rooms.slice(), spots, exits, goal: typeof cfg.goal === "function" ? cfg.goal(s) : cfg.goal };
    this._save(false);
    return ev;
  }
  _hubCfg() {
    if (!this.pending || this.pending.type !== "hub") throw new Error("탐색 중이 아님");
    return this.pending.cfg;
  }
  spot(id) {
    const cfg = this._hubCfg();
    const sp = cfg.spots.find((x) => x.id === id);
    if (!sp) throw new Error("없는 조사 지점: " + id);
    this.s.spots[cfg.id + ":" + sp.id] = true;
    this.pending = null;
    this.push(sp.lines || SCENES[sp.to].lines);
  }
  move(roomId) {
    this._hubCfg();
    if (!this.s.rooms.includes(roomId)) throw new Error("열리지 않은 공간: " + roomId);
    this.s.room = roomId;
    this.pending = null;
    this.queue.push({ type: "place", name: ROOMS[roomId] });
  }
  exit(id) {
    const cfg = this._hubCfg();
    const x = cfg.exits.find((e) => (e.id || e.label) === id);
    if (!x) throw new Error("없는 출구: " + id);
    this.pending = null;
    this.frames[0].i++; // hub 줄을 지나간다
    if (x.lines) this.push(x.lines);
    else if (x.to) this.jump(x.to);
  }
  // 단서 노트에서 단서를 골라 인물에게 내밀기. 탐색 중일 때만 가능.
  present(clueId, band) {
    const cfg = this._hubCfg();
    if (!this.s.clues[clueId]) throw new Error("없는 단서: " + clueId);
    const table = cfg.present || {};
    const hit = table[clueId + "@" + band] || table[clueId + "@*"] || table["*@" + band];
    this.pending = null;
    if (hit) {
      const lines = typeof hit === "function" ? hit(this.s) : hit;
      this.push(lines);
      return true;
    }
    const who = PEOPLE[band] ? PEOPLE[band].name : "";
    this.push([n(who + "에게 「" + CLUES[clueId].name + "」을 보여 주었지만, 별다른 반응이 없다.")]);
    return false;
  }
  // 가방에서 물건을 자세히 살펴보기 (cfg.inspect). 숨은 흔적을 얻을 수 있다. 언제든 가능.
  inspect(clueId) {
    const c = CLUES[clueId];
    if (!c || !c.inspect || !this.s.clues[clueId]) return null;
    const first = !this.s.flags["insp:" + clueId];
    this.s.flags["insp:" + clueId] = true;
    let got = null;
    if (c.inspect.gives && !this.s.clues[c.inspect.gives]) {
      this.s.clues[c.inspect.gives] = { used: false };
      this.s.order.push(c.inspect.gives);
      got = CLUES[c.inspect.gives];
    }
    if (first) this._save(false);
    return { text: c.inspect.text, got };
  }
  presentTargets() { return aliveList(this.s).filter((b) => b !== ME); }

  // ---- 선택 ----
  choose(i) {
    const ev = this.pending;
    if (!ev || ev.type !== "choice") throw new Error("선택 중이 아님");
    const o = ev.options[i].raw;
    this.pending = null;
    if (o.eff) o.eff(this.s);
    if (o.lines) this.push(o.lines);
    if (o.to) this.jump(o.to);
  }
  // 고해: 사람 + 죄목 + 증거(단서 id 배열)
  pick(band, crime, ev) {
    const ev0 = this.pending;
    if (!ev0 || ev0.type !== "vote") throw new Error("지목 중이 아님");
    if (!ev0.people.includes(band)) throw new Error("지목할 수 없는 사람: " + band);
    this.pending = null;
    this.s.flags["vote:" + this.s.ch] = band;
    const cfg = ev0.cfg;
    if (!cfg.judge) return this.jump(cfg.to(band, this.s));
    const r = cfg.judge(band, crime, ev || [], this.s);
    this.s.flags.outWhy = r.why || null;
    this.s.flags.outWho = band;
    this.jump(r.to);
  }

  // ---- 퍼즐 ----
  solve(answer) {
    const ev = this.pending;
    if (!ev || ev.type !== "puzzle") throw new Error("퍼즐 중이 아님");
    const c = ev.cfg;
    const check = PUZZLE[c.type];
    if (!check) throw new Error("모르는 퍼즐 방식: " + c.type);
    if (!check(answer, c)) {
      this.s.flags["miss:" + c.id] = (this.s.flags["miss:" + c.id] || 0) + 1;
      // 기회가 한 번뿐인 퍼즐(cfg.once): 틀리면 퍼즐을 닫고 cfg.fail 로 넘어간다
      if (c.once) { this.s.flags["failed:" + c.id] = true; this.pending = null; this.push(c.fail || []); return "fail"; }
      return false;
    }
    this.s.flags["solved:" + c.id] = true;
    this.pending = null;
    this.push(c.ok || []);
    return true;
  }
  // 퍼즐 도중 포기하고 나가기 (cfg.leave 가 있을 때만): 다시 탐색으로 돌아간다
  leavePuzzle() {
    const ev = this.pending;
    if (!ev || ev.type !== "puzzle" || !ev.cfg.leave) return false;
    this.pending = null;
    this.frames.length = 1; // 탐색 화면으로 돌아감
    return true;
  }
  // 힌트 3단계: 방향 → 단서 → 정답. 퍼즐이면 그 퍼즐, 탐색이면 탐색 목표.
  hint() {
    const ev = this.pending;
    const s = this.s;
    let cfg = null;
    if (ev && (ev.type === "puzzle" || ev.type === "hub")) cfg = ev.cfg;
    if (!cfg || !cfg.hints) return null;
    const hs = typeof cfg.hints === "function" ? cfg.hints(s) : cfg.hints;
    const k = cfg.id;
    const stage = Math.min((s.hints[k] || 0) + 1, hs.length);
    if ((s.hints[k] || 0) < stage) s.hintTotal++;
    s.hints[k] = stage;
    if (ev.type === "puzzle") ev.hintStage = stage;
    return { stage, max: hs.length, text: hs[stage - 1], all: hs.slice(0, stage) };
  }

  // ---- 리타이어 ----
  retire() {
    this.s.retiredAt = this.s.ch || 1;
    this.queue = [];
    this.jump("END-RETIRE");
  }
}

if (typeof module !== "undefined") module.exports = { SCENES, ORDER, CHAPTERS, CLUES, ENDINGS, PEOPLE, Runner };
