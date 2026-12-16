// 화면: 진행기(Runner)가 돌려주는 사건을 받아 그리고, 플레이어의 응답을 돌려준다.
"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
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
  const btn = (label, on, cls) => h("button", { type: "button", class: cls || "", onclick: on }, label);
  const rc = (el, ...k) => el.replaceChildren(...k.flat().filter((x) => x != null));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- 저장 ----------
  const KEY = "tenbeds.v1";
  const store = (() => {
    let d;
    try { d = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { d = {}; }
    d.chapters = d.chapters || {};
    d.endings = d.endings || {};
    d.opts = Object.assign({ sound: true, speed: 22 }, d.opts || {});
    return {
      d,
      write() { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* 사생활 보호 모드 등 */ } },
    };
  })();
  FX.enabled = store.d.opts.sound;

  // ---------- 상태 ----------
  let R = null;        // Runner
  let gen = 0;         // 진행 흐름 번호 (리타이어 등으로 흐름을 끊을 때 증가)
  let tapResolve = null;
  let typing = null;   // { finish() }
  let lab = false;
  const DOOR_HOW = ["vote", "retire", "door"];
  let myDoor = null;   // 주인공이 나갈 때 받은 번호 (Promise)

  // ---------- 타이틀 ----------
  function showTitle() {
    gen++;
    closeSheet(); $("card").classList.add("hidden");
    $("game").classList.add("hidden");
    $("title").classList.remove("hidden");
    FX.stopDrone();
    $("btnContinue").classList.toggle("hidden", !store.d.save);
    setScene(null, false);
    if (IMG.title) $("titleBg").style.backgroundImage = `url("${IMG.title}")`;
    const seen = Object.keys(ENDINGS).filter((k) => store.d.endings[k]).length;
    $("endingCount").textContent = seen ? `본 엔딩 ${seen} / ${Object.keys(ENDINGS).length}` : "";
    showDoorCount();
  }
  function showDoorCount() {
    const el = $("doorCount");
    if (typeof DOOR === "undefined" || !DOOR.on) return;
    DOOR.get().then((n) => { if (n) { el.textContent = `문 밖으로 나간 사람 ${n.toLocaleString()}명`; el.classList.add("on"); } });
  }
  $("btnNew").onclick = () => {
    if (store.d.save) confirmBox("새로 시작할까요?", "이어하던 기록이 지워집니다. 장별 기록과 엔딩 도감은 남습니다.", "지우고 새로 시작", () => start(null));
    else start(null);
  };
  $("btnContinue").onclick = () => start(store.d.save);
  $("btnBook").onclick = () => openBook();

  // ---------- 장소 사진 ----------
  // 장소가 바뀌면 사진이 잠깐 또렷하게 보였다가 글 뒤로 어둡게 가라앉는다. 사진 없는 곳은 비운다.
  let sceneSrc = null;
  function setScene(name, reveal) {
    const src = (name && IMG.place[name]) || null;
    const el = $("scene");
    if (src === sceneSrc) return false;
    sceneSrc = src;
    el.classList.remove("on", "reveal");
    if (!src) { el.style.backgroundImage = ""; return false; }
    el.style.backgroundImage = `url("${src}")`;
    void el.offsetWidth; // 애니메이션 다시 시작
    el.classList.add(reveal && !lab ? "reveal" : "on");
    return reveal && !lab;
  }
  async function revealPlace(name) {
    if (!setScene(name, true)) return;
    $("feed").classList.add("veiled");
    await sleep(2200);
    $("feed").classList.remove("veiled");
  }
  const preloadImgs = () => Object.values(IMG.place).forEach((u) => { const i = new Image(); i.src = u; });

  // ---------- 게임 시작 ----------
  function start(save, jumpTo) {
    $("title").classList.add("hidden");
    $("game").classList.remove("hidden");
    rc($("feed"), );
    rc($("actions"), );
    lab = jumpTo === "LAB";
    sceneSrc = null; setScene(null, false); preloadImgs();
    R = new Runner(save);
    R.onSave = (snap, chStart) => {
      if (lab) return;
      store.d.save = snap;
      if (chStart) store.d.chapters[snap.state.ch] = snap;
      store.write();
    };
    R.onEnd = (id) => {
      if (!lab || id === "retire") store.d.endings[id] = store.d.endings[id] || Date.now();
      if (!lab) delete store.d.save;
      store.write();
    };
    if (jumpTo) R.jump(jumpTo);
    else if (!save) { store.d.save = R.snapshot(); store.write(); }
    if (save) { $("chLabel").textContent = chLabel(R.s.ch); $("place").textContent = R.s.place || ""; setScene(R.s.place, false); addLine({ t: "sys" }).querySelector(".body").textContent = "— 이어서 —"; }
    drawBoard();
    if (FX.enabled) FX.startDrone();
    run();
  }
  const chLabel = (n) => (n ? `${n}장` : "");

  // ---------- 생존자 판 ----------
  function drawBoard(dying) {
    rc($("board"), ...Object.keys(PEOPLE).map((k) => {
      const b = +k;
      const cls = ["band"];
      if (b === ME) cls.push("me");
      if (!R.s.alive[b]) cls.push("out");
      if (dying === b) cls.push("dying");
      const j = jobOf(b, R.s);
      const revealed = !!(j && R.s.jobs && R.s.jobs[b] && CLAIMED_JOB[b] && R.s.jobs[b] !== CLAIMED_JOB[b]);
      return h("span", { class: cls.join(" "), title: whoLabel(b, R.s) + (R.s.alive[b] ? "" : " (탈락)") },
        h("span", { class: "bhead" }, h("span", { class: "bn" }, String(b).padStart(2, "0")), h("span", { class: "bname" }, PEOPLE[b].name)),
        h("span", { class: "bjob" + (revealed ? " revealed" : "") }, j || ""));
    }));
  }

  // ---------- 본문 ----------
  function addLine(L) {
    const feed = $("feed");
    for (const old of feed.querySelectorAll(".ln:not(.old)")) old.classList.add("old");
    while (feed.children.length > 80) feed.firstChild.remove();
    let el;
    if (L.t === "say") {
      const who = typeof L.who === "number" ? whoLabel(L.who, R.s) : L.who;
      el = h("p", { class: "ln say" }, h("span", { class: "who" }, who), h("span", { class: "body" }));
    } else if (L.t === "sys" && /^\d{2}$/.test(L.text)) {
      el = h("p", { class: "ln sysBig" }, h("span", { class: "body" }));
    } else {
      el = h("p", { class: "ln " + L.t }, h("span", { class: "body" }));
    }
    feed.append(el);
    return el;
  }
  // 줄 전체 자리를 먼저 잡고(보이지 않게) 스크롤을 내린 뒤, 그 자리에 글자를 찍는다
  function typeLine(L) {
    const el = addLine(L);
    const body = el.querySelector(".body");
    const text = L.text;
    const speed = store.d.opts.speed * (L.t === "cast" ? 1.6 : 1);
    const shown = h("span", {}), rest = h("span", { class: "ghost" }, text);
    rc(body, shown, rest);
    const f = $("feed");
    const need = f.scrollHeight - f.clientHeight - f.scrollTop > 4;
    scrollFeed();
    if (!speed) { shown.textContent = text; rest.textContent = ""; return Promise.resolve(); }
    if (L.t === "cast") el.classList.add("typing");
    return new Promise((resolve) => {
      let i = 0, timer = null;
      const finish = () => { clearTimeout(timer); shown.textContent = text; rest.textContent = ""; el.classList.remove("typing"); typing = null; resolve(); };
      typing = { finish };
      const stepT = () => {
        i++;
        shown.textContent = text.slice(0, i);
        rest.textContent = text.slice(i);
        if (i >= text.length) return finish();
        const ch = text[i - 1];
        timer = setTimeout(stepT, /[.?!…]/.test(ch) ? speed * 9 : /[,]/.test(ch) ? speed * 4 : speed);
      };
      timer = setTimeout(stepT, need ? 320 : 0); // 스크롤이 끝난 다음 찍기 시작
    });
  }
  function scrollFeed() { const f = $("feed"); f.scrollTop = f.scrollHeight; }
  if (window.ResizeObserver) new ResizeObserver(scrollFeed).observe($("feed")); // 아래 버튼이 늘어나도 마지막 줄이 보이게
  // '눌러서 계속'은 본문 위에 겹쳐 띄워서, 나타나고 사라질 때 본문이 움직이지 않게 한다
  function waitTap() {
    const t = $("tapHint");
    t.style.bottom = ($("menubar").offsetHeight + $("actions").offsetHeight + 6) + "px";
    t.classList.remove("hidden");
    return new Promise((r) => { tapResolve = r; });
  }
  function tap() {
    if (typing) { typing.finish(); return; }
    if (tapResolve) { const r = tapResolve; tapResolve = null; $("tapHint").classList.add("hidden"); r(); }
  }
  $("feed").addEventListener("click", tap);
  $("tapHint").addEventListener("click", tap);
  document.addEventListener("keydown", (e) => {
    if (!$("sheetWrap").classList.contains("hidden") || !$("confirmWrap").classList.contains("hidden")) {
      if (e.key === "Escape") { closeSheet(); $("confirmWrap").classList.add("hidden"); }
      return;
    }
    if (!$("card").classList.contains("hidden")) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("card").click(); } return; }
    if ((e.key === "Enter" || e.key === " ") && !$("game").classList.contains("hidden") && document.activeElement.tagName !== "BUTTON") { e.preventDefault(); tap(); }
  });

  // ---------- 진행 루프 ----------
  async function run() {
    const my = ++gen;
    const alive = () => my === gen;
    setMenu(null);
    try {
      for (;;) {
        if (!alive()) return;
        const ev = R.next();
        switch (ev.type) {
          case "text":
            await typeLine(ev.line);
            if (!alive()) return;
            await waitTap();
            break;
          case "chapter":
            $("chLabel").textContent = chLabel(ev.n);
            await showCard(h("div", {}, h("p", { class: "cn" }, `CHAPTER ${String(ev.n).padStart(2, "0")}`), h("p", { class: "ct" }, ev.title), h("p", { class: "cs" }, "눌러서 계속")));
            rc($("feed"), );
            toast("자동 저장되었습니다");
            break;
          case "place":
            $("place").textContent = ev.name;
            await revealPlace(ev.name);
            if (!alive()) return;
            break;
          case "job": { // 정체가 드러나 직업이 바뀔 때 알림
            FX.tick();
            drawBoard();
            document.querySelectorAll(".jobPop").forEach((x) => x.remove()); // 앞의 알림은 바로 치운다
            const reveal = !!ev.before;
            const box = h("div", { class: "jobPop" + (reveal ? "" : " intro") },
              h("p", { class: "jpTag" }, reveal ? "정체 판명" : "자기소개"),
              h("p", { class: "jpWho" }, String(ev.band).padStart(2, "0") + " " + PEOPLE[ev.band].name),
              h("p", { class: "jpJob" }, reveal ? h("s", {}, ev.before) : null, reveal ? h("span", { class: "jpArrow" }, "↓") : null, h("b", {}, ev.after)));
            document.body.append(box);
            setTimeout(() => box.classList.add("gone"), 2600);
            setTimeout(() => box.remove(), 3200);
            await sleep(500);
            break;
          }
          case "clue":
            FX.tick();
            toast(h("span", {}, ev.clue.kind === "item" ? "물건 " : "단서 ", h("b", {}, ev.clue.name)));
            badge(true);
            break;
          case "room":
            addLine({ t: "room", text: "" }).querySelector(".body").textContent = `새 공간이 열렸다 · ${ev.name}`;
            break;
          case "elim": {
            drawBoard(ev.band);
            // 문 밖으로 나간 사람(지목·리타이어·문)만 센다. 방 안에서 죽은 경우(kill·band)는 세지 않음
            if (DOOR_HOW.includes(ev.how) && !lab && typeof DOOR !== "undefined" && DOOR.on) {
              const p = DOOR.add();
              if (ev.band === 7) myDoor = p;
            }
            const el = addLine({ t: "elim" });
            el.querySelector(".body").textContent = `${String(ev.band).padStart(2, "0")} ── 신호 끊김`;
            scrollFeed();
            await sleep(400);
            break;
          }
          case "fx":
            FX.play(ev.name);
            await sleep(ev.name === "dark" ? 700 : 250);
            break;
          case "pause":
            await sleep(ev.ms);
            break;
          case "choice":
            await askChoice(ev);
            break;
          case "vote":
            await askVote(ev);
            break;
          case "hub":
            await showHub(ev);
            break;
          case "puzzle":
            await doPuzzle(ev);
            break;
          case "end":
            await showEnding(ev);
            return;
          default:
            break;
        }
      }
    } catch (err) {
      console.error(err);
      addLine({ t: "sys" }).querySelector(".body").textContent = "오류가 났습니다: " + err.message;
    }
  }

  // ---------- 선택 ----------
  function askChoice(ev) {
    return new Promise((resolve) => {
      rc($("actions"), ...ev.options.map((o, i) => btn(o.label, () => {
        addLine({ t: "sys" }).querySelector(".body").textContent = "▸ " + o.label;
        rc($("actions"), ); R.choose(i); resolve();
      })));
    });
  }
  // 고해: ① 사람 → ② 그날 밤의 잘못 → ③ 증거(1~2개) → 확인
  function askVote(ev) {
    const cfg = ev.cfg;
    return new Promise((resolve) => {
      let who = null, crime = null, picks = [];
      const back = (f) => btn("← 다시 고르기", f, "seen");
      const stepWho = () => rc($("actions"),
        h("p", { class: "goal" }, ev.prompt || "한 명을 지목하십시오."),
        h("p", { class: "voteStep" }, "① 누구를 지목할까"),
        ...ev.people.map((b) => btn(whoLabel(b, R.s), () => { who = b; stepCrime(); })));
      const stepCrime = () => {
        if (!cfg.crimes) return finish();
        rc($("actions"),
          h("p", { class: "voteStep" }, `② ${PEOPLE[who].name}이(가) 그날 밤 한 일은`),
          ...cfg.crimes.map((c) => btn(c.text, () => { crime = c.id; picks = []; stepEv(); })),
          back(stepWho));
      };
      const stepEv = () => {
        const ids = R.s.order.filter((id) => !CLUES[id].secret && !CLUES[id].trace);
        const crimeText = cfg.crimes.find((c) => c.id === crime).text;
        rc($("actions"),
          h("p", { class: "voteStep" }, `③ 증거를 고르세요 (1~2개)`),
          h("p", { class: "voteSum" }, `${PEOPLE[who].name} · ${crimeText}`),
          h("div", { class: "evList" }, ids.map((id) => btn([h("b", {}, CLUES[id].name)], () => {
            const k = picks.indexOf(id);
            if (k >= 0) picks.splice(k, 1);
            else if (picks.length < 2) picks.push(id);
            else toast("증거는 두 개까지 고를 수 있어요");
            stepEv();
          }, "clueItem" + (picks.includes(id) ? " sel" : "")))),
          btn(picks.length ? `이 증거로 고해한다 (${picks.length}개)` : "증거를 골라 주세요", () => { if (picks.length) finish(); }, "exit"),
          back(stepCrime));
        scrollFeed();
      };
      const finish = () => {
        const crimeText = cfg.crimes ? cfg.crimes.find((c) => c.id === crime).text : "";
        const evText = picks.map((id) => "「" + CLUES[id].name + "」").join(" ");
        confirmBox(`${PEOPLE[who].name}을(를) 지목할까요?`, (crimeText ? crimeText + "\n증거: " + evText + "\n\n" : "") + "고해의 지목은 되돌릴 수 없습니다.", "지목한다", () => {
          addLine({ t: "sys" }).querySelector(".body").textContent = `▸ ${PEOPLE[who].name} · ${crimeText} · ${evText}`;
          rc($("actions"), ); R.pick(who, crime, picks.slice()); resolve();
        });
      };
      stepWho();
    });
  }

  // ---------- 탐색 ----------
  let hubResolve = null;
  function showHub(ev) {
    setMenu(ev);
    $("place").textContent = ev.roomName;
    setScene(ev.roomName, false);
    return new Promise((resolve) => {
      hubResolve = () => { hubResolve = null; setMenu(null); rc($("actions"), ); resolve(); };
      rc($("actions"), 
        h("p", { class: "goal" }, "목표 · " + ev.goal),
        btn(`조사하기 (${ev.spots.filter((s) => !s.seen).length}곳 남음)`, () => openLook(ev)),
        ...ev.exits.map((x) => btn("▸ " + x.label, () => { R.exit(x.id); hubResolve(); }, "exit")));
    });
  }
  function setMenu(ev) {
    const m = (k) => document.querySelector(`#menubar [data-m="${k}"]`);
    m("look").disabled = !ev;
    m("move").disabled = !ev || ev.rooms.length < 2;
  }
  document.querySelectorAll("#menubar button").forEach((b) => b.addEventListener("click", () => {
    const ev = R && R.pending;
    const k = b.dataset.m;
    if (k === "hint") return openHint();
    if (k === "bag") return openBag();
    if (!ev || ev.type !== "hub") return;
    if (k === "look") openLook(ev);
    if (k === "move") openMove(ev);
  }));
  function openLook(ev) {
    openSheet("조사하기 · " + ev.roomName, h("div", { class: "list" },
      ev.spots.length ? ev.spots.map((s) => btn(s.label + (s.seen ? " ✓" : ""), () => { closeSheet(); R.spot(s.id); hubResolve && hubResolve(); }, s.seen ? "seen" : ""))
        : h("p", { class: "sheetP" }, "여기서 더 살펴볼 곳은 없다.")));
  }
  function openMove(ev) {
    openSheet("이동", h("div", { class: "list" }, ev.rooms.map((r) => btn(ROOMS[r] + (r === ev.room ? " (지금 여기)" : ""), () => {
      closeSheet();
      if (r === ev.room) return;
      R.move(r); hubResolve && hubResolve();
    }))));
  }

  // ---------- 가방(단서 노트) ----------
  function badge(on) { document.querySelector('#menubar [data-m="bag"]').classList.toggle("badge", on); }
  function openBag() {
    badge(false);
    if (!R) return;
    let tab = "clue", sel = null;
    const canPresent = R.pending && R.pending.type === "hub";
    const body = h("div", {});
    const draw = () => {
      const ids = R.s.order.filter((id) => (CLUES[id].kind === "item") === (tab === "item"));
      rc(body, 
        h("div", { class: "tabs" }, btn("단서", () => { tab = "clue"; sel = null; draw(); }, tab === "clue" ? "on" : ""), btn("물건", () => { tab = "item"; sel = null; draw(); }, tab === "item" ? "on" : "")),
        h("p", { class: "sheetP" }, canPresent ? "단서를 누르면 자세히 보거나 누구에게 내밀지 고르는 창이 떠요." : "지금은 단서를 내밀 수 없어요. 방을 살펴볼 수 있을 때 다시 열어 보세요."),
        ids.length ? h("div", { class: "list" }, ids.map((id) => {
          const c = CLUES[id];
          const seen = c.inspect && R.s.flags["insp:" + id];
          return h("button", { type: "button", class: "clueItem" + (R.s.clues[id].used ? " used" : "") + (sel === id ? " sel" : ""), onclick: () => {
            sel = id; draw();
            if (canPresent || c.inspect || IMG.item[id]) presentPop(id, canPresent, () => { sel = null; draw(); });
          } }, h("b", {}, c.name), h("p", {}, c.desc), seen ? h("p", { class: "inspected" }, c.inspect.text) : null);
        })) : h("p", { class: "sheetP" }, "아직 아무것도 없다."));
    };
    draw();
    openSheet("가방", body);
  }

  // 단서를 누르면 뜨는 플로팅 창: 누구에게 내밀지 고른다
  function presentPop(id, canPresent, onCancel) {
    const close = () => wrap.remove();
    const c = CLUES[id];
    const insp = h("div", { class: "inspBox" });
    const drawInsp = () => {
      if (!c.inspect) return rc(insp, );
      if (R.s.flags["insp:" + id]) return rc(insp, h("p", { class: "inspected" }, c.inspect.text));
      rc(insp, btn("🔍 " + c.inspect.label, () => {
        const r = R.inspect(id);
        drawInsp();
        if (r && r.got) { FX.tick(); toast(h("span", {}, "단서 ", h("b", {}, r.got.name))); }
      }, "inspBtn"));
    };
    drawInsp();
    const wrap = h("div", { class: "popWrap", onclick: (e) => { if (e.target === wrap) { close(); onCancel(); } } },
      h("div", { class: "popBox", role: "dialog", "aria-modal": "true" },
        IMG.item[id] ? h("img", { class: "popImg", src: IMG.item[id], alt: "", onerror: (x) => x.target.remove() }) : null,
        h("p", { class: "popClue" }, "「" + CLUES[id].name + "」"),
        h("p", { class: "popDesc" }, c.desc),
        insp,
        canPresent ? h("p", { class: "secTitle" }, "누구에게 내밀까?") : null,
        // 나(7번)를 뺀 아홉 명을 3×3으로. 탈락한 사람은 상단 생존자 판처럼 붉게, 누를 수 없게.
        !canPresent ? null : h("div", { class: "people grid3" }, Object.keys(PEOPLE).map(Number).filter((b) => b !== ME).map((b) => {
          const gone = !R.s.alive[b];
          const el = btn([h("span", { class: "num" }, String(b).padStart(2, "0")), PEOPLE[b].name, jobOf(b, R.s) ? h("span", { class: "job" }, jobOf(b, R.s)) : null], () => {
            if (gone) return;
            close(); closeSheet();
            addLine({ t: "sys" }).querySelector(".body").textContent = `▸ ${PEOPLE[b].name}에게 「${CLUES[id].name}」`;
            R.present(id, b); hubResolve && hubResolve();
          }, gone ? "out" : "");
          if (gone) { el.disabled = true; el.title = "탈락"; }
          return el;
        })),
        h("div", { class: "popBtns" }, btn("취소", () => { close(); onCancel(); }))));
    document.body.append(wrap);
  }

  // ---------- 힌트 ----------
  function openHint() {
    if (!R || !R.pending) return toast("지금은 힌트가 없어요");
    const t = R.pending.type;
    if (t === "puzzle") { if (reopenPuzzle) reopenPuzzle(); return; } // 퍼즐 창 안의 힌트 버튼을 쓴다
    if (t !== "hub") return toast("지금은 힌트가 없어요");
    const body = h("div", {});
    const draw = (res) => {
      const cfg = R.pending.cfg;
      const all = res ? res.all : (() => { const hs = typeof cfg.hints === "function" ? cfg.hints(R.s) : cfg.hints; return hs.slice(0, R.s.hints[cfg.id] || 0); })();
      const max = (typeof cfg.hints === "function" ? cfg.hints(R.s) : cfg.hints).length;
      rc(body, 
        h("p", { class: "sheetP" }, "목표 · " + R.pending.goal),
        ...all.map((t2, i) => h("p", { class: "pzHint" }, h("small", {}, ["방향", "단서", "정답"][i] || ""), t2)),
        all.length < max ? h("div", { class: "pzBtns" }, btn(all.length ? "힌트 더 보기" : "힌트 보기", () => draw(R.hint()), "go")) : null);
    };
    draw(null);
    openSheet("힌트", body);
  }

  // ---------- 퍼즐 ----------
  let reopenPuzzle = null;
  function doPuzzle(ev) {
    return new Promise((resolve) => {
      const c = ev.cfg;
      const msg = h("p", { class: "pzMsg" });
      const hintBox = h("div", { class: "pz" });
      const drawHints = () => {
        const n = R.s.hints[c.id] || 0;
        rc(hintBox, ...c.hints.slice(0, n).map((t, i) => h("p", { class: "pzHint" }, h("small", {}, ["방향", "단서", "정답"][i]), t)));
      };
      const area = h("div", { class: "pz" });
      let closed = false;
      const api = {
        msg(t, ok) { msg.textContent = t || ""; msg.classList.toggle("ok", !!ok); },
        clues: () => R.s.order.slice(),
        submit(ans) {
          if (closed) return false;
          const ok = R.solve(ans);
          if (ok === "fail") { closed = true; api.msg(c.wrong || "아니다."); FX.play("shake"); setTimeout(() => { closeSheet(); resolve(); }, 1200); return false; }
          if (!ok) { api.msg(c.wrong || "아니다. 다시 생각해 보자."); FX.play("shake"); return false; }
          closed = true;
          api.msg("풀렸다.", true);
          setTimeout(() => { closeSheet(); resolve(); }, 900);
          return true;
        },
      };
      const foot = h("div", { class: "pzBtns" },
        (c.hints && c.hints.length) ? btn("힌트", () => { const r = R.hint(); if (r) drawHints(); }) : null,
        c.leave ? btn("나중에 하기", () => { closed = true; R.leavePuzzle(); closeSheet(); resolve(); }) : btn("잠깐 닫기", closeSheet));
      PZ_UI[c.type](area, c, api);
      drawHints();
      const content = h("div", { class: "pz" }, h("p", { class: "sheetP" }, c.prompt), area, msg, hintBox, foot);
      const open = () => openSheet(c.title, content, { keep: true });
      reopenPuzzle = open;
      rc($("actions"), btn("▸ " + c.title + " 풀기", open, "exit"));
      open();
    }).then(() => { reopenPuzzle = null; rc($("actions"), ); });
  }

  // ---------- 엔딩 ----------
  async function showEnding(ev) {
    const e = ev.ending || { title: ev.id, desc: "" };
    rc($("actions"), );
    FX.stopDrone();
    await sleep(600);
    const card = $("card");
    card.className = "end" + (ev.id === "retire" || ev.id === "out" ? " bad" : "");
    setScene(null, false);
    card.style.backgroundImage = IMG.end[ev.id] ? `linear-gradient(rgba(0,0,0,.45), rgba(0,0,0,.82)), url("${IMG.end[ev.id]}")` : "";
    const doorLine = (ev.id === "retire" || ev.id === "out") && myDoor ? h("p", { class: "door" }) : null;
    if (doorLine) myDoor.then((n) => { if (n) { doorLine.textContent = `당신은 ${n.toLocaleString()}번째로 문 밖으로 나간 사람입니다.`; doorLine.classList.add("on"); } });
    myDoor = null;
    const chSnap = R && R.s && store.d.chapters[R.s.ch];
    const retry = ev.id === "out" && chSnap && !lab
      ? btn(`${R.s.ch}장 처음부터 다시`, (x) => { x.stopPropagation(); card.classList.add("hidden"); start(JSON.parse(JSON.stringify(chSnap))); }) : null;
    rc(card, h("p", { class: "cn" }, e.hidden ? "HIDDEN ENDING" : "ENDING"), h("p", { class: "ct" }, e.title), h("p", { class: "cd" }, e.desc),
      (R && R.s && typeof STORIES_TOTAL !== "undefined") ? h("p", { class: "cn" }, `숨은 이야기 ${storiesFound(R.s)} / ${STORIES_TOTAL}`) : null,
      doorLine,
      h("div", { class: "btns" }, retry, btn("엔딩 도감", (x) => { x.stopPropagation(); card.classList.add("hidden"); showTitle(); openBook(); }), btn("타이틀로", (x) => { x.stopPropagation(); card.classList.add("hidden"); showTitle(); })));
    card.onclick = null;
    card.classList.remove("hidden");
  }
  function showCard(content) {
    return new Promise((resolve) => {
      const card = $("card");
      card.className = "";
      card.style.backgroundImage = "";
      rc(card, content);
      card.classList.remove("hidden");
      setTimeout(() => { card.onclick = () => { card.onclick = null; card.classList.add("hidden"); resolve(); }; }, 500);
    });
  }

  // ---------- 엔딩 도감·장 고르기 ----------
  function openBook() {
    const chs = Object.keys(store.d.chapters).map(Number).filter((n) => CHAPTERS[n]).sort((a, b) => a - b);
    openSheet("엔딩 도감", h("div", {},
      h("div", { class: "book" }, Object.values(ENDINGS).map((e) => {
        const seen = store.d.endings[e.id];
        return h("div", { class: "e" + (seen ? "" : " locked") }, seen && IMG.end[e.id] ? h("img", { class: "eImg", src: IMG.end[e.id], alt: "", loading: "lazy", onerror: (x) => x.target.remove() }) : null, h("b", {}, seen ? e.title : (e.hidden ? "숨은 엔딩 · ???" : "???")), seen ? h("p", {}, e.desc) : null);
      })),
      h("p", { class: "secTitle" }, "장 골라 다시 하기"),
      chs.length ? h("div", { class: "chapters" }, chs.map((n) => btn(`${n}장`, () => {
        const go = () => { closeSheet(); start(JSON.parse(JSON.stringify(store.d.chapters[n]))); };
        if (store.d.save) confirmBox(`${n}장부터 다시 할까요?`, "지금 이어하던 기록은 이 장의 시작으로 바뀝니다.", "다시 하기", go); else go();
      }))) : h("p", { class: "sheetP" }, "아직 저장된 장이 없어요."),
      h("p", { class: "secTitle" }, "개발용"),
      h("div", { class: "list" }, btn("퍼즐 시험장 열기", () => { closeSheet(); start(null, "LAB"); }))));
  }

  // ---------- 설정 ----------
  $("btnSettings").onclick = () => {
    const body = h("div", {});
    const draw = () => rc(body, 
      h("p", { class: "secTitle" }, "효과음"),
      h("div", { class: "tabs" }, btn("켜기", () => { setSound(true); draw(); }, store.d.opts.sound ? "on" : ""), btn("끄기", () => { setSound(false); draw(); }, store.d.opts.sound ? "" : "on")),
      h("p", { class: "secTitle" }, "글자 속도"),
      h("div", { class: "tabs" }, [["느리게", 40], ["보통", 22], ["빠르게", 8], ["즉시", 0]].map(([l, v]) => btn(l, () => { store.d.opts.speed = v; store.write(); draw(); }, store.d.opts.speed === v ? "on" : ""))),
      h("p", { class: "secTitle" }, "진행"),
      h("div", { class: "list" }, btn("타이틀로 (장 시작에서 자동 저장됨)", () => { closeSheet(); showTitle(); })));
    draw();
    openSheet("설정", body);
  };
  function setSound(v) {
    store.d.opts.sound = v; store.write();
    FX.enabled = v;
    if (v && R && !$("game").classList.contains("hidden")) FX.startDrone();
  }

  // ---------- 리타이어 ----------
  $("btnRetire").onclick = () => {
    if (!R || R.ended) return;
    confirmBox("리타이어할까요?", "리타이어한 사람은 방을 나갑니다. 문 밖에 무엇이 있는지는 아무도 모릅니다.", "리타이어한다", () => {
      closeSheet();
      if (typing) typing.finish();
      tapResolve = null; hubResolve = null; reopenPuzzle = null; $("tapHint").classList.add("hidden");
      rc($("actions"), );
      $("card").classList.add("hidden");
      R.retire();
      run();
    });
  };

  // ---------- 공통 창 ----------
  function openSheet(title, body) {
    $("sheetTitle").textContent = title;
    rc($("sheetBody"), body);
    $("sheetWrap").classList.remove("hidden");
  }
  function closeSheet() { $("sheetWrap").classList.add("hidden"); }
  $("sheetClose").onclick = closeSheet;
  $("sheetWrap").addEventListener("click", (e) => { if (e.target === $("sheetWrap")) closeSheet(); });
  function confirmBox(title, desc, okLabel, onOk) {
    $("confirmTitle").textContent = title;
    $("confirmDesc").textContent = desc;
    $("confirmOk").textContent = okLabel;
    $("confirmWrap").classList.remove("hidden");
    $("confirmOk").onclick = () => { $("confirmWrap").classList.add("hidden"); onOk(); };
    $("confirmCancel").onclick = () => $("confirmWrap").classList.add("hidden");
  }
  function toast(content) {
    const t = h("div", { class: "toast" }, content);
    $("toasts").append(t);
    setTimeout(() => t.remove(), 2900);
  }

  // ---------- 시작 ----------
  // 더블클릭·연타로 글자가 선택되지 않게 (입력칸은 제외)
  const inField = (t) => t && t.closest && t.closest("input, textarea, [contenteditable]");
  document.addEventListener("selectstart", (e) => { if (!inField(e.target)) e.preventDefault(); });
  document.addEventListener("mousedown", (e) => { if (e.detail > 1 && !inField(e.target)) e.preventDefault(); });
  showTitle();
  if (/[?&]lab\b/.test(location.search)) start(null, "LAB");
})();
