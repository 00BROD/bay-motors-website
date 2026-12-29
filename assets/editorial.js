/* Bay Motors — editorial.js (2026-08-28)
   Small behaviours the editorial skin needs. site.js keeps owning hours,
   attribution, the form, cookie note and chat. This file only does:
   1. hamburger nav under 900px
   2. the service index image swap on the home page */
(function () {
  "use strict";
  function ready(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  }
  // Phones: hold the privacy notice until the visitor scrolls past the hero fold.
  var small = window.matchMedia && window.matchMedia("(max-width: 640px)").matches;
  if (small) {  // no scrollY read here: that forces a layout of the whole page mid-parse
    document.documentElement.classList.add("ed-hold-note");
    var release = function () {
      if (window.scrollY < 120) return;
      document.documentElement.classList.remove("ed-hold-note");
      window.removeEventListener("scroll", release);
    };
    window.addEventListener("scroll", release, { passive: true });
  }
  ready(function () {
    var menu = document.querySelector(".ed-menu");
    var nav = document.querySelector(".site-nav");
    if (menu && nav) {
      function setOpen(open) {
        menu.setAttribute("aria-expanded", String(open));
        nav.classList.toggle("is-open", open);
      }
      menu.addEventListener("click", function () {
        setOpen(menu.getAttribute("aria-expanded") !== "true");
      });
      nav.addEventListener("click", function (e) { if (e.target.closest("a")) setOpen(false); });
      document.addEventListener("keydown", function (e) { if (e.key === "Escape") setOpen(false); });
    }

    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var items = document.querySelectorAll(".ed-service-list li");
    var img = document.querySelector(".ed-service-visual img");
    var cap = document.querySelector(".ed-service-caption p");
    if (!items.length || !img) return;
    var timer = null;
    function activate(li) {
      for (var i = 0; i < items.length; i++) {
        var on = items[i] === li;
        items[i].classList.toggle("is-active", on);
        var ctrl = items[i].querySelector("a, button");
        if (ctrl) {  // aria-selected is not valid on links; aria-current marks the shown one
          if (on) ctrl.setAttribute("aria-current", "true"); else ctrl.removeAttribute("aria-current");
        }
      }
      var src = li.getAttribute("data-image");
      if (!src || img.getAttribute("src") === src) {
        if (cap) cap.textContent = li.getAttribute("data-caption") || cap.textContent;
        return;
      }
      if (timer) clearTimeout(timer);
      img.style.opacity = "0";
      img.style.transform = "scale(1.025)";
      timer = setTimeout(function () {
        img.src = src;
        img.srcset = src.replace("/assets/img/", "/assets/img/m/") + " 900w, " + src + " 1600w";
        img.alt = li.getAttribute("data-alt") || "Real work inside the Bay Motors shop";
        if (cap) cap.textContent = li.getAttribute("data-caption") || "";
        img.style.opacity = "1";
        img.style.transform = "none";
      }, reduce ? 0 : 160);
    }
    for (var j = 0; j < items.length; j++) {
      (function (li) {
        var ctrl = li.querySelector("a, button");
        if (!ctrl) return;
        ctrl.addEventListener("mouseenter", function () { activate(li); });
        ctrl.addEventListener("focus", function () { activate(li); });
        ctrl.addEventListener("click", function (e) {
          if (ctrl.tagName === "BUTTON") { e.preventDefault(); activate(li); }
        });
      })(items[j]);
    }
    activate(items[0]);
  });
})();
