// 퍼즐 입력 화면 13가지. 각 함수는 (root, cfg, api) 를 받아 root 안에 화면을 그린다.
// api.submit(answer) → 맞으면 true (창은 ui.js 가 닫음) / api.msg(text, ok) / api.clues() → 가진 단서 id 목록
"use strict";

const PZ_UI = (() => {
  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  };
  // "~~글자~~" 를 줄 그은 글씨로 바꾼다
  const rich = (t) => String(t).split(/(~~[^~]+~~)/).filter(Boolean).map((part) => part.startsWith("~~") ? h("s", { class: "struck" }, part.slice(2, -2)) : part);
  const rc = (el, ...k) => el.replaceChildren(...k.flat().filter((x) => x != null));
  const btn = (label, on, cls) => h("button", { type: "button", class: cls || "", onclick: on }, label);
  const rulesBox = (rules) => (rules && rules.length ? h("ol", { class: "pzRules" }, rules.map((r) => h("li", {}, r))) : null);
  const submitRow = (...b) => h("div", { class: "pzBtns" }, ...b);

  // ---- 배정 (P1 침대, P4 투표 등): 칸마다 값 하나 ----
  function assign(root, c, api) {
    const val = {};
    if (c.layout === "beds") return beds(root, c, api, val);
    const slotLabel = c.slotLabel || ((k) => k);
    const valueLabel = c.valueLabel || ((v) => v);
    const wrap = h("div", { class: "assign" });
    const draw = () => {
      rc(wrap, ...c.slots.map((k) => h("div", { class: "aRow" },
        h("span", {}, slotLabel(k)),
        h("div", { class: "opts" }, c.values.map((v) => btn(valueLabel(v), () => { val[k] = v; draw(); }, val[k] === v ? "on" : ""))))));
    };
    draw();
    root.append(rulesBox(c.rules), wrap, submitRow(btn("확인", () => {
      if (c.slots.some((k) => val[k] === undefined)) return api.msg("아직 비어 있는 칸이 있어요.");
      api.submit(Object.assign({}, val));
    }, "go")));
  }
  function beds(root, c, api, val) {
    let pick = null;
    const room = h("div", { class: "bedroom" });
    const pad = h("div", { class: "numPad" });
    const draw = () => {
      const row = (pre) => h("div", { class: "bedRow" }, [1, 2, 3, 4, 5].map((i) => {
        const k = pre + i;
        return btn(val[k] || "?", () => { pick = k; draw(); }, "bed" + (val[k] ? "" : " empty") + (pick === k ? " pick" : ""));
      }));
      rc(room, 
        h("span", { class: "wallTag tagTop" }, "벽 · 스피커는 윗줄 가운데 위"),
        h("span", { class: "wallTag tagLeft" }, "창고 문"),
        row("A"), row("B"),
        h("span", { class: "wallTag tagRight" }, "샤워실 문"),
        h("span", { class: "wallTag tagBottom" }, "거울"));
      const usedBy = {};
      for (const [k, v] of Object.entries(val)) usedBy[v] = k;
      rc(pad, ...c.values.map((v) => btn(v, () => {
        if (!pick) return api.msg("먼저 침대를 누르세요.");
        if (usedBy[v]) delete val[usedBy[v]];
        val[pick] = v; pick = null; api.msg(""); draw();
      }, usedBy[v] ? "taken" : "")));
      pad.classList.toggle("hidden", !pick);
    };
    draw();
    root.append(rulesBox(c.rules), room, pad, submitRow(
      btn("모두 지우기", () => { for (const k of Object.keys(val)) delete val[k]; pick = null; draw(); }),
      btn("이 배치로 확인", () => {
        if (c.slots.some((k) => !val[k])) return api.msg("열 개를 모두 채워야 해요.");
        api.submit(Object.assign({}, val));
      }, "go")));
  }

  // ---- 시간표 (P5) ----
  function grid(root, c, api) {
    const val = {};
    if ((c.times || []).length > 1) return gridT(root, c, api, val);
    const rowLabel = c.rowLabel || ((k) => k);
    const wrap = h("div", { class: "assign" });
    const draw = () => rc(wrap, 
      h("div", { class: "aRow" }, h("span", { class: "roundTag" }, "시각"), h("span", { class: "roundTag" }, (c.times || []).join(" · "))),
      ...c.rows.map((k) => h("div", { class: "aRow" }, h("span", {}, rowLabel(k)),
        h("div", { class: "opts" }, c.cols.map((v) => btn(v, () => { val[k] = v; draw(); }, val[k] === v ? "on" : ""))))));
    draw();
    root.append(rulesBox(c.rules), wrap, submitRow(btn("시간표 확정", () => {
      if (c.rows.some((k) => !val[k])) return api.msg("모든 사람의 자리를 채우세요.");
      api.submit(Object.assign({}, val));
    }, "go")));
  }

  // 시각이 여러 칸인 시간표: 사람마다 시각별로 자리를 고른다 (답 키: "사람|시각번호")
  function gridT(root, c, api, val) {
    const rowLabel = c.rowLabel || ((k) => k);
    const wrap = h("div", { class: "assign gridT" });
    const draw = () => rc(wrap, ...c.rows.map((k) => h("div", { class: "gtRow" },
      h("p", { class: "gtWho" }, rowLabel(k)),
      ...c.times.map((t, ti) => h("div", { class: "aRow" }, h("span", { class: "roundTag" }, t),
        h("div", { class: "opts" }, c.cols.map((v) => btn(v, () => { val[k + "|" + ti] = v; draw(); }, val[k + "|" + ti] === v ? "on" : ""))))))));
    draw();
    root.append(rulesBox(c.rules), wrap, submitRow(btn("시간표 확정", () => {
      if (c.rows.some((k) => c.times.some((t, ti) => !val[k + "|" + ti]))) return api.msg("모든 칸을 채우세요.");
      api.submit(Object.assign({}, val));
    }, "go")));
  }

  // ---- 환경 조작 (P2) ----
  function env(root, c, api) {
    const st = Object.assign({}, c.start);
    const mirror = h("div", { class: "mirror" }, c.reveal || "7");
    const ctl = h("div", { class: "assign" });
    const draw = () => rc(ctl, ...c.controls.map((x) => h("div", { class: "aRow" }, h("span", {}, x.label),
      h("div", { class: "opts" }, x.options.map((o) => btn(o, () => { st[x.id] = o; mirror.classList.remove("fog"); draw(); }, st[x.id] === o ? "on" : ""))))));
    draw();
    root.append(mirror, ctl, submitRow(btn("기다리기", () => {
      if (api.submit(Object.assign({}, st), true)) { mirror.classList.add("fog"); }
    }, "go")));
  }

  // ---- 물통 (P6) ----
  function jugs(root, c, api) {
    let v = c.start.slice(), sel = null, moves = 0;
    const box = h("div", { class: "jugs" });
    const info = h("p", { class: "scale" });
    const maxCap = Math.max(...c.caps);
    const draw = () => {
      rc(box, ...c.caps.map((cap, i) => {
        const jug = h("div", { class: "jug", style: `height:${40 + 110 * cap / maxCap}px` },
          h("span", { class: "lab" }, cap + "L" + (i === 0 ? " · 저울" : "")),
          h("div", { class: "water", style: `height:${(v[i] / cap) * 100}%` }));
        return h("div", { class: "jugBox" + (sel === i ? " sel" : "") }, jug, h("div", { class: "amt" }, v[i] + "L"),
          btn(sel === null ? "이 통에서 붓기" : sel === i ? "취소" : "여기에 붓기", () => {
            if (sel === null) { if (!v[i]) return api.msg("빈 통이에요."); sel = i; api.msg(""); }
            else if (sel === i) sel = null;
            else {
              if (c.maxMoves && moves >= c.maxMoves) { sel = null; draw(); return api.msg("저울 바늘이 굳었다. [처음으로]를 눌러 다시 해 보자."); }
              const amt = Math.min(v[sel], c.caps[i] - v[i]);
              v[sel] -= amt; v[i] += amt; sel = null; moves++;
            }
            draw();
          }));
      }));
      info.textContent = "옮겨 부은 횟수 " + moves + (c.maxMoves ? " / " + c.maxMoves : "");
    };
    draw();
    root.append(box, info, submitRow(
      btn("처음으로", () => { v = c.start.slice(); sel = null; moves = 0; draw(); api.msg(""); }),
      btn("저울에 올리기", () => api.submit(v.slice()), "go")));
  }

  // ---- 순서 (P8, P13): 두 개를 눌러 자리 바꾸기 ----
  function order(root, c, api) {
    const cur = c.shuffle.slice();
    const out = []; // 빼 둔 조각 (c.discard 일 때)
    let pick = null;
    const byId = Object.fromEntries(c.pieces.map((p) => [p.id, p]));
    const list = h("div", { class: "order" + (c.layout === "files" ? " files" : "") });
    const tray = h("div", { class: "order tray" });
    const draw = () => {
      rc(list, ...cur.map((id, i) => btn([h("span", { class: "k" }, String(i + 1)), h("span", {}, rich(byId[id].text))], () => {
        if (pick === null) pick = i;
        else if (pick === i) pick = null;
        else { [cur[pick], cur[i]] = [cur[i], cur[pick]]; pick = null; }
        draw();
      }, pick === i ? "pick" : "")));
      if (!c.discard) return;
      rc(tray, h("p", { class: "secTitle" }, "빼 둔 조각"),
        pick !== null ? btn("▼ 고른 조각을 빼 두기", () => { out.push(cur.splice(pick, 1)[0]); pick = null; draw(); }, "seen") : null,
        ...out.map((id, i) => btn([h("span", { class: "k" }, "↺"), h("span", {}, rich(byId[id].text))], () => { cur.push(out.splice(i, 1)[0]); pick = null; draw(); })),
        !out.length && pick === null ? h("p", { class: "sheetP" }, "조각을 누른 뒤 여기로 빼 둘 수 있어요.") : null);
    };
    draw();
    root.append(list, c.discard ? tray : null, submitRow(btn("이 순서로 확인", () => api.submit(cur.slice()), "go")));
  }

  // ---- 선 잇기 (P9) ----
  function wires(root, c, api) {
    const link = {};
    let pick = null;
    const L = h("div", { class: "col" }), R = h("div", { class: "col" });
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    const mid = h("div", {}, svg);
    const wrap = h("div", { class: "wires" }, L, mid, R);
    const colors = ["#a35a5a", "#a39a5a", "#5a7ea3", "#5aa37a", "#b8b29a", "#666"];
    const draw = () => {
      rc(L, ...c.left.map((x) => btn(x.label + (link[x.id] ? " →" : ""), () => { pick = x.id; draw(); }, pick === x.id ? "pick" : "")));
      rc(R, ...c.right.map((y) => btn(y.label, () => {
        if (!pick) return api.msg("왼쪽 전선부터 누르세요.");
        for (const k of Object.keys(link)) if (link[k] === y.id) delete link[k];
        link[pick] = y.id; pick = null; api.msg(""); draw();
      })));
      requestAnimationFrame(() => {
        const H = Math.max(L.offsetHeight, 10);
        svg.setAttribute("viewBox", `0 0 60 ${H}`); svg.style.height = H + "px";
        rc(svg, );
        c.left.forEach((x, i) => {
          if (!link[x.id]) return;
          const j = c.right.findIndex((y) => y.id === link[x.id]);
          const a = L.children[i], b = R.children[j];
          const y1 = a.offsetTop + a.offsetHeight / 2 - L.offsetTop, y2 = b.offsetTop + b.offsetHeight / 2 - R.offsetTop;
          const p = document.createElementNS(svgNS, "path");
          p.setAttribute("d", `M0 ${y1} C30 ${y1} 30 ${y2} 60 ${y2}`);
          p.setAttribute("stroke", colors[i % colors.length]); p.setAttribute("stroke-width", "3"); p.setAttribute("fill", "none");
          svg.append(p);
        });
      });
    };
    draw();
    root.append(rulesBox(c.rules), wrap, submitRow(
      btn("모두 풀기", () => { for (const k of Object.keys(link)) delete link[k]; draw(); }),
      btn("전원 넣기", () => {
        if (c.left.some((x) => !link[x.id])) return api.msg("이어지지 않은 전선이 있어요.");
        api.submit(Object.assign({}, link));
      }, "go")));
  }

  // ---- 글자 입력 (P7, P10) ----
  const KEYS = [["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"], ["a", "s", "d", "f", "g", "h", "j", "k", "l"], ["z", "x", "c", "v", "b", "n", "m"]];
  function input(root, c, api) {
    if (c.layout === "transcript" && c.lines) root.append(h("pre", { class: "transcript" }, c.lines.join("\n")));
    if (c.layout === "keyboard") root.append(h("div", { class: "kbd", "aria-label": "두벌식 자판" },
      KEYS.map((row) => h("div", {}, row.map((k) => h("span", {}, k.toUpperCase(), h("i", {}, QWERTY_TO_JAMO[k])))))));
    const inp = h("input", { class: "pzIn", type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: c.placeholder || "답을 입력하세요", enterkeyhint: "done" });
    const go = () => { if (!inp.value.trim()) return api.msg("답을 입력하세요."); api.submit(inp.value); };
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    root.append(inp, submitRow(btn("확인", go, "go")));
    setTimeout(() => inp.focus(), 50);
  }

  // ---- 연속 질문 (P12) ----
  function quiz(root, c, api) {
    const got = [];
    let i = 0;
    const box = h("div", { class: "pz" });
    const draw = () => {
      const q = c.questions[i];
      const inp = h("input", { class: "pzIn", type: "text", autocomplete: "off", enterkeyhint: "done" });
      const go = () => {
        if (!inp.value.trim()) return;
        if (!checkText(inp.value, q.answers, q.kind || "loose")) return api.msg(c.wrong || "틀렸다.");
        got[i] = inp.value; i++; api.msg("");
        if (i >= c.questions.length) api.submit(got.slice());
        else draw();
      };
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
      rc(box, h("p", { class: "roundTag" }, `질문 ${i + 1} / ${c.questions.length}`),
        h("p", { class: "sheetP", style: "color:var(--ink);font-family:var(--serif);font-size:16px" }, q.q), inp, submitRow(btn("대답하기", go, "go")));
      setTimeout(() => inp.focus(), 50);
    };
    draw();
    root.append(box);
  }

  // ---- 진술 반박 (P3, P11): 말 하나 + 단서 하나 ----
  function testimony(root, c, api) {
    const done = [];
    let r = 0, stmt = null, clueId = null;
    const box = h("div", { class: "pz" });
    const draw = () => {
      const R = c.rounds[r];
      const own = api.clues().filter((id) => !c.pool || c.pool.includes(id));
      rc(box, 
        c.rounds.length > 1 ? h("p", { class: "roundTag" }, `반박 ${r + 1} / ${c.rounds.length}`) : null,
        h("div", { class: "stmts" }, R.statements.map((st, i) => btn([h("span", { class: "who" }, PEOPLE[st.who] ? PEOPLE[st.who].name : st.who), st.text], () => { stmt = i; draw(); }, stmt === i ? "pick" : ""))),
        h("p", { class: "secTitle" }, "내밀 단서"),
        h("div", { class: "list" }, own.map((id) => btn([h("b", {}, CLUES[id].name)], () => { clueId = id; draw(); }, "clueItem" + (clueId === id ? " sel" : "")))),
        submitRow(btn("이 말에 이 단서를 내민다", () => {
          if (stmt === null && R.stmt !== undefined) return api.msg("먼저 거짓이 섞인 말을 고르세요.");
          if (!clueId) return api.msg("내밀 단서를 고르세요.");
          const a = { stmt: R.statements.length === 1 ? 0 : stmt, clue: clueId };
          if (!checkRound(R, a)) { api.msg(c.wrong || "통하지 않았다."); return; }
          done.push(a); r++; stmt = null; clueId = null;
          if (r >= c.rounds.length) api.submit(done.slice());
          else { api.msg("통했다. 상대의 표정이 흔들린다.", true); draw(); }
        }, "go")));
    };
    draw();
    root.append(box);
  }

  return { assign, grid, env, jugs, order, wires, input, quiz, testimony };
})();
