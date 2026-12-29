/* Halloween page only: aurora light curtains, three tiers (wide dim veils, ribbons,
   hot filaments), clustered on one glow pool per section so each band reads as a
   single light source. Red is the brand; pumpkin orange is the seasonal accent and
   leaves with the page on Nov 1. The hero gets veils and ribbons only, parked behind
   the phone card, so the headline never sits on a bright line. The cream proof band
   stays clean. Replaces the thin site.js beams on this page. transform and opacity
   only, paused offscreen, nothing at all under prefers-reduced-motion. */
(function () {
  "use strict";
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var small = window.matchMedia && window.matchMedia("(max-width: 760px)").matches;
  function rnd(a, b) { return a + Math.random() * (b - a); }

  var T = {
    veil:     { n: small ? 2 : 3, w: [90, 170], h: [70, 90], dur: [26, 38], peak: [0.22, 0.34], sway: [10, 22] },
    ribbon:   { n: small ? 3 : 6, w: [8, 20],   h: [55, 75], dur: [16, 26], peak: [0.65, 0.92], sway: [6, 14] },
    filament: { n: small ? 2 : 4, w: [1, 2],    h: [45, 62], dur: [12, 20], peak: [0.70, 1.00], sway: [3, 8] }
  };

  /* The old site.js layers would stack under ours; take them out. */
  function stripOld(sec) {
    Array.prototype.forEach.call(sec.querySelectorAll(":scope > .ambient-beams, :scope > .ambient-glow"), function (n) { n.remove(); });
  }

  function build(sec, o) {
    stripOld(sec);
    sec.classList.add("hal-has-aurora");
    var gx = o.gx;
    var glow = document.createElement("div");
    glow.className = "hal-glow" + (o.onRed ? " on-red" : "");
    glow.setAttribute("aria-hidden", "true");
    glow.style.setProperty("--gx", gx + "%");
    glow.style.setProperty("--gdur", rnd(14, 19).toFixed(1) + "s");
    var wrap = document.createElement("div");
    wrap.className = "hal-beams";
    wrap.setAttribute("aria-hidden", "true");
    o.tiers.forEach(function (name) {
      var t = T[name];
      for (var i = 0; i < t.n; i++) {
        var b = document.createElement("i"), s = document.createElement("span");
        var kind = o.onRed ? "on-red" : (Math.random() < o.pumpkin ? "pk" : "rd");
        b.className = name + " " + kind;
        var left = Math.random() < 0.65 ? gx + rnd(-15, 15) : rnd(2, 98);
        var dur = rnd(t.dur[0], t.dur[1]);
        b.style.left = left.toFixed(1) + "%";
        b.style.width = Math.round(rnd(t.w[0], t.w[1])) + "px";
        b.style.height = Math.round(rnd(t.h[0], t.h[1])) + "%";
        b.style.setProperty("--dur", dur.toFixed(1) + "s");
        b.style.setProperty("--delay", (-Math.random() * dur).toFixed(1) + "s");
        b.style.setProperty("--peak", (rnd(t.peak[0], t.peak[1]) * o.gain).toFixed(2));
        b.style.setProperty("--sw", rnd(t.sway[0], t.sway[1]).toFixed(0) + "px");
        b.style.setProperty("--sway-dur", rnd(5, 9).toFixed(1) + "s");
        b.style.setProperty("--sway-delay", (-Math.random() * 9).toFixed(1) + "s");
        b.appendChild(s);
        wrap.appendChild(b);
      }
    });
    sec.insertBefore(wrap, sec.firstChild);
    sec.insertBefore(glow, sec.firstChild);
  }

  var done = [];
  var hero = document.querySelector("main > .hal-hero");
  if (hero) { build(hero, { gx: small ? 60 : 76, tiers: ["veil", "ribbon"], pumpkin: 0.45, gain: 0.95 }); done.push(hero); }

  var bands = document.querySelectorAll("main > section:not(.hero):not(.ed-light)");
  Array.prototype.forEach.call(bands, function (sec, idx) {
    var onRed = sec.classList.contains("call-first");
    build(sec, {
      gx: idx % 2 ? 74 : 26,
      tiers: ["veil", "ribbon", "filament"],
      pumpkin: 0.35,
      gain: onRed ? 0.9 : 1,
      onRed: onRed
    });
    done.push(sec);
  });

  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { en.target.classList.toggle("hal-paused", !en.isIntersecting); });
    }, { rootMargin: "80px" });
    done.forEach(function (sec) { io.observe(sec); });
  }
})();
