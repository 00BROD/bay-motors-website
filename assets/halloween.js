/* Halloween special: live days-left pill, and the homepage promo strip that
   points at /halloween/. The page is static, so the deadline is computed in the
   visitor's browser. The fallback text in the markup ("Ends October 31") stands
   if this never runs. Deadline is end of day Oct 31, 2026 Pacific. After that the
   pill says the offer has ended and the promo strip hides itself, so neither can
   outlive the swap and promise something the shop no longer honors. */
(function () {
  var end = new Date("2026-11-01T07:00:00Z"); /* 00:00 Nov 1 PDT */
  var ms = end - new Date();
  var days = Math.ceil(ms / 86400000);
  var over = ms <= 0;
  var pills = document.querySelectorAll("[data-days-left]");
  Array.prototype.forEach.call(pills, function (el) {
    if (over) { el.textContent = "This offer has ended"; el.classList.add("is-over"); return; }
    if (days <= 1) { el.textContent = "Last day. Ends tonight"; return; }
    el.textContent = days + " days left";
  });
  var promo = document.querySelector("[data-halloween-promo]");
  if (promo && over) promo.hidden = true;
})();
