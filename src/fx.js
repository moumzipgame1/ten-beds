// 연출: 화면 효과 + 분위기용 효과음 (Web Audio로 직접 만든 소리. 파일 없음, 퍼즐에는 쓰지 않음)
"use strict";

const FX = (() => {
  let ctx = null, master = null, drone = null;
  let enabled = true;

  function audio() {
    if (!enabled) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  function noiseBuffer(sec) {
    const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  // 낮게 깔리는 웅웅거림 (형광등 + 환기구)
  function startDrone() {
    const a = audio();
    if (!a || drone) return;
    const g = a.createGain(); g.gain.value = 0; g.connect(master);
    const o1 = a.createOscillator(); o1.type = "sawtooth"; o1.frequency.value = 55;
    const o2 = a.createOscillator(); o2.type = "sine"; o2.frequency.value = 110.6;
    const lp = a.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 180;
    const lfo = a.createOscillator(); lfo.frequency.value = 0.07;
    const lg = a.createGain(); lg.gain.value = 60; lfo.connect(lg); lg.connect(lp.frequency);
    const n = a.createBufferSource(); n.buffer = noiseBuffer(2); n.loop = true;
    const nf = a.createBiquadFilter(); nf.type = "bandpass"; nf.frequency.value = 900; nf.Q.value = 0.6;
    const ng = a.createGain(); ng.gain.value = 0.04;
    o1.connect(lp); o2.connect(lp); lp.connect(g); n.connect(nf); nf.connect(ng); ng.connect(g);
    [o1, o2, lfo, n].forEach((x) => x.start());
    g.gain.linearRampToValueAtTime(0.09, a.currentTime + 4);
    drone = { g, nodes: [o1, o2, lfo, n] };
  }
  function stopDrone() {
    if (!drone || !ctx) return;
    const d = drone; drone = null;
    d.g.gain.linearRampToValueAtTime(0, ctx.currentTime + 1);
    setTimeout(() => d.nodes.forEach((x) => { try { x.stop(); } catch (e) { /* 이미 멈춤 */ } }), 1200);
  }
  // 방송 직전 지직거림
  function staticBurst(len) {
    const a = audio(); if (!a) return;
    const s = a.createBufferSource(); s.buffer = noiseBuffer(len || 0.5);
    const f = a.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 1400;
    const g = a.createGain(); g.gain.value = 0.0001;
    const t = a.currentTime;
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.03);
    g.gain.setValueAtTime(0.02, t + 0.12); g.gain.setValueAtTime(0.14, t + 0.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (len || 0.5));
    s.connect(f); f.connect(g); g.connect(master); s.start();
  }
  // 탈락: 낮은 쿵 + 짧은 전자음
  function thud() {
    const a = audio(); if (!a) return;
    const t = a.currentTime;
    const o = a.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(32, t + 0.8);
    const g = a.createGain(); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 1.3);
    const b = a.createOscillator(); b.type = "square"; b.frequency.value = 880;
    const bg = a.createGain(); bg.gain.setValueAtTime(0.0001, t + 0.9);
    bg.gain.exponentialRampToValueAtTime(0.05, t + 0.92); bg.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    b.connect(bg); bg.connect(master); b.start(t + 0.9); b.stop(t + 1.6);
  }
  // 단서를 얻었을 때 아주 작은 딸깍
  function tick() {
    const a = audio(); if (!a) return;
    const t = a.currentTime;
    const o = a.createOscillator(); o.type = "triangle"; o.frequency.value = 1320;
    const g = a.createGain(); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.15);
  }

  function bodyPulse(cls, ms) {
    document.body.classList.remove(cls);
    void document.body.offsetWidth;
    document.body.classList.add(cls);
    setTimeout(() => document.body.classList.remove(cls), ms);
  }
  function flash() {
    const el = document.getElementById("flash");
    el.classList.remove("go"); void el.offsetWidth; el.classList.add("go");
    thud();
    if (navigator.vibrate) try { navigator.vibrate([60, 80, 160]); } catch (e) { /* 무시 */ }
  }

  return {
    set enabled(v) { enabled = !!v; if (!enabled) stopDrone(); },
    get enabled() { return enabled; },
    startDrone, stopDrone, staticBurst, thud, tick,
    play(name) {
      switch (name) {
        case "flash": flash(); break;
        case "shake": bodyPulse("shake", 520); break;
        case "static": bodyPulse("static", 900); staticBurst(0.6); break;
        case "dark": bodyPulse("dark", 2700); break;
        default: break;
      }
    },
  };
})();
