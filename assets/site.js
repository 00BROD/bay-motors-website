/* Bay Motors — site.js
   1) Captures the traffic source (utm_source or referrer) so form leads carry attribution.
   2) Progressive form handling: POST /api/request-call; on failure fall back to tel/sms. */

(function () {
  "use strict";

  var PHONE_DISPLAY = "(510) 565-0947"; // LOCKED constant

  // Map a referrer hostname to a clean channel name. Handles the redirect
  // hostnames the platforms use (l.instagram.com, lm.facebook.com, m.youtube.com,
  // t.co, etc.). Note: social apps often send NO referrer, so UTM tags on the
  // links you post are the reliable signal; this is the best-effort fallback.
  function mapReferrer(host) {
    host = host.toLowerCase();
    var known = [
      ["instagram", "instagram"], ["facebook", "facebook"], ["fb.com", "facebook"],
      ["fb.watch", "facebook"], ["google", "google"], ["youtube", "youtube"],
      ["youtu.be", "youtube"], ["yelp", "yelp"], ["tiktok", "tiktok"],
      ["bing", "bing"], ["duckduckgo", "duckduckgo"], ["yahoo", "yahoo"],
      ["linkedin", "linkedin"], ["nextdoor", "nextdoor"], ["reddit", "reddit"],
      ["t.co", "x"], ["twitter", "x"]
    ];
    for (var i = 0; i < known.length; i++) {
      if (host.indexOf(known[i][0]) !== -1) return known[i][1];
    }
    if (host === "x.com" || host === "www.x.com") return "x";
    return host.replace(/^www\./, "").split(".")[0].slice(0, 40);
  }

  // Keep website events and manual booking logs in the same vocabulary. GBP's
  // appointment link uses utm_source=gbp; its Posts add utm_medium=post. Without
  // this normalization, the same Maps booking gets split across gbp, google, and
  // google_profile in weekly reporting.
  function canonicalSource(raw, medium) {
    raw = (raw || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
    medium = (medium || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
    if (["gbp", "google_profile", "google_maps", "maps"].indexOf(raw) !== -1) {
      return medium === "post" ? "google_post" : "google_profile";
    }
    if (["google", "google_search"].indexOf(raw) !== -1) return "google_search";
    return raw || "website";
  }

  // Detect the source of THIS page load (utm > source landing page > referrer).
  function trafficSource() {
    try {
      var params = new URLSearchParams(window.location.search);
      var utm = params.get("utm_source");
      if (utm) return canonicalSource(utm, params.get("utm_medium"));
      var path = window.location.pathname.split("/")[1];
      // Source landing pages must also stay inside the shared booking vocabulary.
      // /book/ is the dedicated Google Business Profile appointment destination.
      // Explicit UTM tags still win, allowing Google Posts to remain separate.
      var landing = { yelp: "yelp", book: "google_profile", friends: "referral", tiktok: "tiktok" };
      if (landing[path]) return landing[path];
      if (document.referrer) {
        var host = new URL(document.referrer).hostname;
        var here = window.location.hostname.replace(/^www\./, "");
        if (host && host.replace(/^www\./, "") !== here) return canonicalSource(mapReferrer(host), "");
      }
    } catch (e) { /* attribution is best-effort */ }
    return "website";
  }

  function consent() { try { return localStorage.getItem("bm_consent"); } catch (e) { return null; } }

  // First-touch source, persisted first-party so a lead that lands on /yelp and
  // later calls from the homepage still counts as Yelp. Persistence is skipped
  // when the visitor declined; then attribution is best-effort for that load only.
  function firstTouchSource() {
    var current = trafficSource();
    try {
      if (consent() === "declined") { localStorage.removeItem("bm_src"); return current; }
      var saved = localStorage.getItem("bm_src");
      if (saved) return saved;
      localStorage.setItem("bm_src", current);
      return current;
    } catch (e) { return current; }
  }

  var loadedAt = Date.now();

  // ---- First-party event beacon: which channel actually books calls. ----
  // Fires to /api/event/ (no cookies, no PII) with the same first-touch source
  // the lead form carries. Also mirrors into Vercel Analytics custom events
  // when the plan supports them (harmless no-op otherwise).
  var lastTap = { key: "", at: 0 };

  function track(event, cta) {
    var state = null;
    try { state = hoursState(); } catch (e) { /* optional context */ }
    var now = Date.now();
    var key = event + ":" + (cta || "") + ":" + window.location.pathname;
    // Mobile browsers can fire duplicate click/touch paths on impatient double taps.
    // Count intent once per tap target window so one human doesn't look like spam.
    if (lastTap.key === key && now - lastTap.at < 1500) return;
    lastTap = { key: key, at: now };
    var record = {
      event: event,
      source: firstTouchSource(),
      cta: cta || "",
      page: window.location.pathname,
      open: state ? state.open : null
    };
    try {
      var data = JSON.stringify(record);
      if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/event/", new Blob([data], { type: "application/json" }));
      } else {
        fetch("/api/event/", { method: "POST", headers: { "content-type": "application/json" }, body: data, keepalive: true });
      }
    } catch (e) { /* analytics must never break the tap */ }
    try { if (window.va) window.va("event", { name: event, data: { source: record.source, cta: record.cta } }); } catch (e) { /* optional */ }
  }

  // Which part of the page the tap came from, derived from ancestors so the
  // HTML needs no data attributes.
  function ctaZone(el) {
    if (!el.closest) return "page";
    var zones = [
      ["[data-campaign]", "campaign"], [".callbar", "callbar"], [".chat-panel", "chat"], [".site-header", "header"],
      [".hero", "hero"], [".ed-route", "route"], [".call-first", "band"], [".contact-grid", "contact"],
      [".guide-resource-cta", "guide_resource"],
      [".guide-symptom-cta", "guide_symptom"], [".guide-offer", "guide_quote"],
      [".site-footer", "footer"], [".content", "content"]
    ];
    for (var i = 0; i < zones.length; i++) {
      if (el.closest(zones[i][0])) return zones[i][1];
    }
    return "page";
  }

  function bindTapTracking() {
    // Capture phase so the beacon fires even if another handler stops the event.
    document.addEventListener("click", function (ev) {
      var a = ev.target && ev.target.closest ? ev.target.closest("a[href^='tel:'], a[href^='sms:'], a[href='/brake-guide/']") : null;
      if (!a) return;
      var href = a.getAttribute("href");
      var event = href === "/brake-guide/" ? "guide_open" : (href.indexOf("tel:") === 0 ? "call_tap" : "sms_tap");
      track(event, ctaZone(a));
    }, true);
  }

  // ---- Did anyone actually watch it? ----
  // A clip on a page is reach. A play is evidence. Fires once per video per page view,
  // carrying the file stem as the cta so the weekly report can say which clip was watched
  // rather than only that one existed. Only user-started video counts: an autoplaying
  // background loop would report a play for every visitor and make the number worthless.
  window.bmTrack = track; /* the watch rail builds its <video> on tap, after bindVideoTracking ran */

  function bindVideoTracking() {
    var vids = document.querySelectorAll("video");
    for (var i = 0; i < vids.length; i++) {
      (function (v) {
        if (v.autoplay || v.hasAttribute("data-no-track")) return;
        var fired = false;
        v.addEventListener("play", function () {
          if (fired) return;
          fired = true;
          var src = v.currentSrc || "";
          var stem = src.split("/").pop().replace(/\.[a-z0-9]+$/i, "");
          track("video_play", stem);
        });
      })(vids[i]);
    }
  }

  // ---- After-hours CTA. Hours are LOCKED constants, computed in shop time
  // (America/Los_Angeles) so a visitor in any timezone sees the truth. When
  // the shop is closed, texting becomes the primary action; call links stay
  // (voicemail still works), they just stop pretending someone will answer. ----
  // Weekday windows as minutes since midnight PT. Must mirror the LOCKED hours
  // in README.md; if Ed's hours ever change, update BOTH (no build step exists
  // to single-source them).
  var HOURS = { 0: null, 1: [540, 1020], 2: [540, 1020], 3: [540, 1020], 4: [540, 1020], 5: [540, 1020], 6: [540, 1020] };

  // Whole-day closures (YYYY-MM-DD in shop time). Maintained by hand, roughly
  // yearly. Started with the four near-universal US closures; CONFIRM the real
  // list with Ed and prune/extend. An unlisted holiday just means the site
  // claims open (status quo before this feature), so err on the short side.
  var CLOSED_DATES = [
    "2026-11-26", // Thanksgiving
    "2026-12-25", // Christmas
    "2027-01-01", // New Year's Day
    "2027-07-05"  // July 4th observed (the 4th is a Sunday in 2027)
  ];

  var shopClosedOpens = null; // set by afterHoursCta(), read by chatWidget()

  // Can this device actually send an SMS? Coarse pointer covers phones and
  // tablets; Apple platforms have the Messages app even with a mouse. Everything
  // else (mostly Windows desktops) treats sms: links as dead ends.
  var canText = (function () {
    try {
      if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) return true;
      if (new URLSearchParams(window.location.search).get("bm_notext") === "1") return false; // QA
      return /Mac|iPhone|iPad|iPod/.test(navigator.platform || "");
    } catch (e) { return true; }
  })();

  // The shop clock, expressed in shop time regardless of the visitor's timezone.
  function ptParts(date) {
    var parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      weekday: "short", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "numeric", minute: "numeric", hourCycle: "h23"
    }).formatToParts(date);
    var m = {};
    for (var i = 0; i < parts.length; i++) m[parts[i].type] = parts[i].value;
    var day = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[m.weekday];
    var mins = (parseInt(m.hour, 10) % 24) * 60 + parseInt(m.minute, 10);
    if (day === undefined || isNaN(mins)) return null;
    return { day: day, date: m.year + "-" + m.month + "-" + m.day, mins: mins };
  }

  function openOn(t) {
    return !!HOURS[t.day] && CLOSED_DATES.indexOf(t.date) === -1;
  }

  function fmtMins(mins) {
    var h12 = Math.floor(mins / 60), m = mins % 60;
    var ap = h12 >= 12 ? "PM" : "AM";
    h12 = h12 % 12 || 12;
    return h12 + (m ? ":" + (m < 10 ? "0" : "") + m : "") + " " + ap;
  }

  function hoursState() {
    // QA override: ?bm_hours=closed / ?bm_hours=open forces a state.
    try {
      var force = new URLSearchParams(window.location.search).get("bm_hours");
      if (force === "closed") return { open: false, opens: "tomorrow at 9 AM" };
      if (force === "open") return { open: true };
    } catch (e) { /* fall through to the real clock */ }
    var now = new Date(), t;
    try { t = ptParts(now); } catch (e) { return null; } // old browser: leave the page as designed
    if (!t) return null;
    var win = HOURS[t.day];
    if (openOn(t) && t.mins >= win[0] && t.mins < win[1]) return { open: true, closes: fmtMins(win[1]) };
    if (openOn(t) && t.mins < win[0]) return { open: false, opens: "today at 9 AM" };
    var names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    for (var n = 1; n <= 14; n++) {
      var f = ptParts(new Date(now.getTime() + n * 86400000));
      if (f && openOn(f)) {
        return { open: false, opens: (n === 1 ? "tomorrow" : names[f.day]) + " at 9 AM" };
      }
    }
    return null;
  }

  // Swap visual primacy inside one call/text button pair: text goes red,
  // call goes ghost. Works for the hero (btn-ghost) and content pages
  // (btn-ghost-dark) without touching copy.
  function swapPrimary(row) {
    var call = row.querySelector("a[href^='tel:']");
    var text = row.querySelector("a[href^='sms:']");
    if (!call || !text || !call.classList.contains("btn-call")) return;
    var ghost = text.classList.contains("btn-ghost-dark") ? "btn-ghost-dark" : "btn-ghost";
    text.classList.remove(ghost);
    text.classList.add("btn-call");
    call.classList.remove("btn-call");
    call.classList.add(ghost);
  }

  // On devices that can't send SMS (mostly Windows desktops), the promoted
  // after-hours action becomes the Request a Call form instead of a dead
  // sms: link. "Request a Call" is the locked call-first phrase.
  function toFormLink(a) {
    a.setAttribute("href", "/#contact");
    a.textContent = "Request a Call";
  }

  function afterHoursCta() {
    var state = hoursState();
    var slot = document.querySelector("[data-hours-slot]");
    if (!state) return;
    if (state.open) {
      if (slot) slot.textContent = "Open now" +
        (state.closes ? " until " + state.closes + " today" : "") + ". Call and we pick up.";
      return;
    }
    shopClosedOpens = state.opens;

    var rows = document.querySelectorAll(".cta-row");
    for (var i = 0; i < rows.length; i++) {
      swapPrimary(rows[i]);
      if (!canText) {
        var sms = rows[i].querySelector("a[href^='sms:']");
        if (sms) toFormLink(sms);
      }
    }

    var callbar = document.querySelector(".callbar");
    if (callbar) {
      callbar.classList.add("after-hours");
      var cbText = callbar.querySelector(".cb-text");
      if (cbText) {
        if (canText) cbText.textContent = "Text Us Now";
        else toFormLink(cbText);
      }
    }

    var closedMsg = "The shop is closed right now and opens " + state.opens + ". " +
      (canText ? "Text us and we reply first thing." : "Leave your details and we call you back first thing.");
    if (slot) {
      slot.textContent = closedMsg;
    } else {
      var firstRow = document.querySelector(".hero .cta-row") || document.querySelector(".content .cta-row");
      if (firstRow && firstRow.parentNode) {
        var note = document.createElement("p");
        note.className = "hours-note";
        note.textContent = closedMsg;
        firstRow.parentNode.insertBefore(note, firstRow);
      }
    }
  }

  function bindForm(form) {
    var status = form.querySelector(".form-status");
    var sourceField = form.querySelector('input[name="source"]');
    if (sourceField) sourceField.value = firstTouchSource();
    // The /book date picker cannot open on a past day. Set from the browser clock, so a
    // customer filling the form late at night still sees today, not a stale server day.
    var minDate = form.querySelector('input[name="requested_date"]');
    if (minDate) {
      var t = new Date();
      minDate.min = t.getFullYear() + "-" + ("0" + (t.getMonth() + 1)).slice(-2) + "-" + ("0" + t.getDate()).slice(-2);
    }

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (form.querySelector('input[name="company"]').value) return; // honeypot
      var name = form.querySelector('input[name="customer_name"]').value.trim();
      var phone = form.querySelector('input[name="phone"]').value.trim();
      var consent = form.querySelector('input[name="consent"]').checked;
      if (!name || phone.replace(/\D/g, "").length < 10 || !consent) {
        status.textContent = "Please add your name, a 10-digit phone number, and check the consent box.";
        status.className = "form-status err";
        return;
      }
      // Email is optional, but a typed address that cannot be one is a typo worth catching here
      // rather than storing. The server validates it again; this only saves the customer a
      // round trip. An empty box is a valid answer and means no email consent, never a guess.
      var emailField = form.querySelector('input[name="email"]');
      var email = emailField ? emailField.value.trim() : "";
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        status.textContent = "That email address does not look right. Fix it or leave it blank.";
        status.className = "form-status err";
        return;
      }
      var emailConsentField = form.querySelector('input[name="email_consent"]');
      var emailConsent = !!(email && emailConsentField && emailConsentField.checked);
      // The /book form asks for a day. A Sunday or a past day is refused here with a plain
      // sentence so the customer fixes it in place; the server refuses the same ones again.
      var dateField = form.querySelector('input[name="requested_date"]');
      if (dateField && dateField.value) {
        var parts = dateField.value.split("-");
        var picked = new Date(Date.UTC(+parts[0], +parts[1] - 1, +parts[2]));
        var today = new Date(); today = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
        if (isNaN(picked.getTime()) || picked < today) {
          status.textContent = "Pick today or a later day.";
          status.className = "form-status err";
          return;
        }
        if (picked.getUTCDay() === 0) {
          status.textContent = "The shop is closed Sundays. Pick another day.";
          status.className = "form-status err";
          return;
        }
      }
      status.textContent = "Sending…";
      status.className = "form-status";
      var submit = form.querySelector('button[type="submit"], input[type="submit"]');
      if (submit) submit.disabled = true;

      var payload = {
        customer_name: name,
        phone: phone,
        email: email,
        email_consent: emailConsent,
        vehicle: (form.querySelector('input[name="vehicle"]') || {}).value || "",
        feedback: (form.querySelector('textarea[name="feedback"]') || {}).value || "",
        referred_by: ((form.querySelector('input[name="referred_by"]') || {}).value || "").trim(),
        // "Request a time" (the /book form). Absent on the other forms, and the server treats
        // absent as a plain callback. Nothing is booked by this; the counter confirms.
        requested_date: (form.querySelector('input[name="requested_date"]') || {}).value || "",
        requested_window: (form.querySelector('select[name="requested_window"]') || {}).value || "",
        consent: true,
        source: sourceField ? sourceField.value : "website",
        page_url: window.location.href,
        elapsed_ms: Date.now() - loadedAt
      };

      fetch("/api/request-call/", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      })
        .then(function (res) { return res.json().then(function (j) { return { ok: res.ok, body: j }; }); })
        .then(function (r) {
          if (r.ok) {
            form.reset();
            if (sourceField) sourceField.value = payload.source;
            status.textContent = form.getAttribute("data-success") ||
              ("Got it. Bay Motors will call you back. Need help now? Call " + PHONE_DISPLAY + ".");
            status.className = "form-status ok";
          } else {
            throw new Error((r.body && r.body.error) || "send_failed");
          }
        })
        .catch(function () {
          status.textContent = "Could not send right now. Please call or text " + PHONE_DISPLAY + " and the shop will take care of you.";
          status.className = "form-status err";
        })
        .then(function () {
          if (submit) submit.disabled = false;
        });
    });
  }

  // Cookie / privacy notice. The site uses only privacy-friendly, cookieless
  // analytics today, so this is a transparency notice plus a stored consent flag
  // that any future cookie-based tool (e.g. PostHog) can check before loading.
  function cookieNotice() {
    var KEY = "bm_consent";
    try { if (localStorage.getItem(KEY)) return; } catch (e) { return; }

    var el = document.createElement("div");
    el.className = "cookie-note";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "Privacy notice");
    el.innerHTML =
      '<p>Bay Motors stores which channel sent you (first-party only) so we can ' +
      'see what actually books calls, and uses privacy-friendly analytics. ' +
      'No ad tracking, no profiles, and we never sell your data. ' +
      '<a href="/privacy/">Privacy policy</a></p>' +
      '<div class="cookie-actions">' +
      '<button class="btn-cookie-accept" type="button">Got it</button>' +
      '<button class="btn-cookie-decline" type="button">Decline</button>' +
      '</div>';

    function close(choice) {
      try {
        localStorage.setItem(KEY, choice);
        if (choice === "declined") localStorage.removeItem("bm_src");
      } catch (e) { /* ignore */ }
      window.bmConsent = choice;
      el.className = "cookie-note cookie-hide";
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 320);
    }
    el.querySelector(".btn-cookie-accept").addEventListener("click", function () { close("accepted"); });
    el.querySelector(".btn-cookie-decline").addEventListener("click", function () { close("declined"); });

    document.body.appendChild(el);
    requestAnimationFrame(function () { el.classList.add("cookie-show"); });
  }

  // Click-to-load map: keyless Google embed centered on the verified coordinates
  // (Places API, place_id ChIJNWoIkt2Vj4ARNJjK0w0VWvk). Loads only when asked, so
  // the page makes no third-party request until the visitor opts in.
  function mapLoader() {
    var btn = document.querySelector(".map-load");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var f = document.createElement("iframe");
      f.src = "https://maps.google.com/maps?q=37.6217577,-122.0578114&z=15&output=embed";
      f.loading = "lazy";
      f.title = "Map to Bay Motors Auto Repair, 877 Industrial Pkwy W, Hayward";
      f.setAttribute("referrerpolicy", "no-referrer-when-downgrade");
      btn.parentNode.replaceChild(f, btn);
    });
  }

  // Call-first chat launcher. Every path drives a call, text, or a straight answer.
  // No third-party chat, nothing to monitor, no message left unanswered.
  function chatWidget() {
    var PHONE = "+15105650947", DISP = "(510) 565-0947";
    var fab = document.createElement("button");
    fab.className = "chat-fab";
    fab.type = "button";
    fab.setAttribute("aria-label", "Chat with Bay Motors");
    fab.setAttribute("aria-expanded", "false");
    fab.innerHTML = "💬";

    var panel = document.createElement("div");
    panel.className = shopClosedOpens ? "chat-panel after-hours" : "chat-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Chat with Bay Motors");
    var headLine = shopClosedOpens
      ? (canText
          ? "Closed right now. Text us and we reply when we open " + shopClosedOpens + "."
          : "Closed right now. Leave your details and we call you back when we open " + shopClosedOpens + ".")
      : "Fastest answer is a call. Ask us, or tap below.";
    var callAct = '<a class="chat-act call" href="tel:' + PHONE + '">Call Bay Motors</a>';
    var textAct = (shopClosedOpens && !canText)
      ? '<a class="chat-act text" href="/#contact">Request a Call</a>'
      : '<a class="chat-act text" href="sms:' + PHONE + '?&body=Hi%20Bay%20Motors%2C%20I%20need%20help%20with%20my%20car.">Text us</a>';
    panel.innerHTML =
      '<button class="chat-close" type="button" aria-label="Close">×</button>' +
      '<div class="chat-head"><strong>Bay Motors</strong>' +
      '<span>' + headLine + '</span></div>' +
      '<div class="chat-body">' +
      (shopClosedOpens ? textAct + callAct : callAct + textAct) +
      '<button class="chat-q" type="button" data-a="hours">What are your hours?</button>' +
      '<button class="chat-q" type="button" data-a="where">Where are you located?</button>' +
      '<button class="chat-q" type="button" data-a="services">What do you work on?</button>' +
      '<button class="chat-q" type="button" data-a="process">How does the repair process work?</button>' +
      '</div>';

    var answers = {
      hours: "Monday to Friday 9:00 AM to 5:00 PM, and Saturday 9:00 AM to 5:00 PM. Closed Sunday. Call " + DISP + ".",
      where: "877 Industrial Pkwy W, Hayward, CA 94544. Use the Directions buttons on the page, or call " + DISP + ".",
      services: "Diagnostics, brakes, oil and maintenance, engine, transmission, cooling and electrical, suspension and steering, hybrid and EV, and pre-purchase inspections.",
      process: "Tell us what the car is doing. We inspect it, explain what we find, and the shop confirms estimates, warranty terms, and repair authorization directly. Call " + DISP + " to start."
    };

    var body = panel.querySelector(".chat-body");
    panel.addEventListener("click", function (ev) {
      var q = ev.target.closest ? ev.target.closest(".chat-q") : null;
      if (!q) return;
      var a = answers[q.getAttribute("data-a")];
      if (!a) return;
      var m = document.createElement("div");
      m.className = "chat-msg";
      m.textContent = a;
      body.appendChild(m);
      m.scrollIntoView({ block: "nearest" });
    });

    function toggle(open) {
      panel.classList.toggle("chat-open", open);
      fab.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) {
        track("chat_open", "chat");
        var c = panel.querySelector(".chat-close");
        if (c) c.focus();
      }
    }
    fab.addEventListener("click", function () { toggle(!panel.classList.contains("chat-open")); });
    panel.querySelector(".chat-close").addEventListener("click", function () { toggle(false); fab.focus(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && panel.classList.contains("chat-open")) { toggle(false); fab.focus(); }
    });

    document.body.appendChild(fab);
    document.body.appendChild(panel);
  }

  document.addEventListener("DOMContentLoaded", function () {
    firstTouchSource(); // capture first-touch on the landing page itself
    afterHoursCta();    // must run before chatWidget (sets shopClosedOpens)
    bindTapTracking();
    bindVideoTracking();
    var forms = document.querySelectorAll("form.lead-form");
    for (var i = 0; i < forms.length; i++) bindForm(forms[i]);
    cookieNotice();
    mapLoader();
    chatWidget();
  });
})();

/* Ambient aurora — beam logic from the aurora-section-hero component, spread
   lightly across the dark sections (never .hero). Slow cycles, gentle glow. */
(function () {
  "use strict";
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    /* .no-aurora opts a section out. Used where drifting light would sit behind
     safety critical reading, e.g. the brake guide symptom table. */
  var sections = document.querySelectorAll("main > section:not(.hero):not(.no-aurora)");
  if (!sections.length) return;
  var small = window.matchMedia && window.matchMedia("(max-width: 760px)").matches;
  var perSection = small ? 4 : 10;
  Array.prototype.forEach.call(sections, function (sec, idx) {
    sec.classList.add("has-aurora");
    var glow = document.createElement("div");
    glow.className = "ambient-glow";
    glow.setAttribute("aria-hidden", "true");
    glow.style.setProperty("--gx", (idx % 2 ? 72 : 28) + "%");
    glow.style.setProperty("--gdur", (14 + (idx % 3) * 3) + "s");
    sec.insertBefore(glow, sec.firstChild);
    var beams = document.createElement("div");
    beams.className = "ambient-beams";
    beams.setAttribute("aria-hidden", "true");
    for (var i = 0; i < perSection; i++) {
      var s = document.createElement("span");
      var dur = Math.random() * 10 + 14; /* 14-24s: slow rise */
      s.style.left = (Math.random() * 100) + "%";
      s.style.width = (Math.floor(Math.random() * 3) + 1) + "px";
      s.style.animationDuration = dur + "s";
      s.style.animationDelay = (-Math.random() * dur) + "s";
      beams.appendChild(s);
    }
    sec.insertBefore(beams, sec.firstChild);
  });
  /* Pause aurora animations while their section is offscreen. */
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        en.target.classList.toggle("aurora-paused", !en.isIntersecting);
      });
    }, { rootMargin: "80px" });
    Array.prototype.forEach.call(sections, function (sec) { io.observe(sec); });
  }
})();

/* Spotlight cards — one pointer, every card tracks it; cards within reach
   fade their glow in, everything else stays dark. Desktop pointers only. */
(function () {
  "use strict";
  if (!window.matchMedia || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  var SEL = ".card, .step, .review-card, .gallery-card, .contact-card, .faq details";
  var cards = document.querySelectorAll(SEL);
  if (!cards.length) return;
  Array.prototype.forEach.call(cards, function (c) {
    c.classList.add("spot");
    var ring = document.createElement("span");
    ring.className = "spot-ring";
    ring.setAttribute("aria-hidden", "true");
    var sheen = document.createElement("span");
    sheen.className = "spot-sheen";
    sheen.setAttribute("aria-hidden", "true");
    c.appendChild(sheen);
    c.appendChild(ring);
  });
  var REACH = 320, pending = null;
  /* Rect cache refreshed at ~4Hz: measuring every card on every mousemove
     forces layout reads and was the main runtime cost of this effect. */
  var rects = [], lastMeasure = 0;
  function measure() {
    rects = [];
    for (var i = 0; i < cards.length; i++) rects.push(cards[i].getBoundingClientRect());
  }
  document.addEventListener("mousemove", function (e) {
    if (pending) return;
    pending = window.requestAnimationFrame(function (now) {
      pending = null;
      if (now - lastMeasure > 250) { measure(); lastMeasure = now; }
      for (var i = 0; i < cards.length; i++) {
        var c = cards[i], r = rects[i];
        if (!r || !r.width || r.bottom < -REACH || r.top > window.innerHeight + REACH) {
          if (c.style.getPropertyValue("--spot-o") !== "0") c.style.setProperty("--spot-o", "0");
          continue;
        }
        var x = e.clientX - r.left, y = e.clientY - r.top;
        var dx = Math.max(-x, 0, x - r.width), dy = Math.max(-y, 0, y - r.height);
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < REACH) {
          c.style.setProperty("--sx", x + "px");
          c.style.setProperty("--sy", y + "px");
          c.style.setProperty("--spot-o", String(1 - dist / REACH));
        } else if (c.style.getPropertyValue("--spot-o") !== "0") {
          c.style.setProperty("--spot-o", "0");
        }
      }
    });
  }, { passive: true });
})();

/* Watch rail: upgrade each card from a link out to an inline player. The <video>
   is only created on tap, so no clip costs a byte until someone asks for it. */
(function () {
  var rail = document.querySelector(".watch-rail");
  if (!rail) return;
  var cards = rail.querySelectorAll(".watch-card[data-video]");
  var canPlay = !!document.createElement("video").canPlayType;
  var current = null;

  function stop(card) {
    var v = card.querySelector("video");
    if (v) { v.pause(); v.removeAttribute("src"); v.load(); v.remove(); }
    card.classList.remove("is-playing");
    if (current === card) current = null;
  }

  function play(card) {
    if (current && current !== card) stop(current);
    var link = card.querySelector(".watch-link");
    var img = card.querySelector("img");
    var v = document.createElement("video");
    v.controls = true;
    v.playsInline = true;
    v.setAttribute("playsinline", "");
    v.preload = "auto";
    if (img) v.poster = img.currentSrc || img.src;
    v.setAttribute("aria-label", (card.querySelector(".watch-title") || {}).textContent || "Bay Motors video");
    v.src = card.getAttribute("data-video");
    v.addEventListener("ended", function () { stop(card); });
    v.addEventListener("error", function () {
      /* File would not load: fall back to the social post rather than a dead card. */
      stop(card);
      if (link) window.open(link.href, "_blank", "noopener");
    });
    card.appendChild(v);
    card.classList.add("is-playing");
    current = card;
    var p = v.play();
    if (p && p.catch) p.catch(function () { /* autoplay refused: native controls are showing */ });
    v.focus({ preventScroll: true });
    var stem = card.getAttribute("data-video").split("/").pop().replace(/\.[a-z0-9]+$/i, "").replace(/^watch-/, "");
    if (window.bmTrack) window.bmTrack("video_play", stem);
  }

  if (canPlay) {
    Array.prototype.forEach.call(cards, function (card) {
      var link = card.querySelector(".watch-link");
      if (!link) return;
      link.setAttribute("role", "button");
      link.addEventListener("click", function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
        e.preventDefault();
        play(card);
      });
      link.addEventListener("keydown", function (e) {
        if (e.key === " ") { e.preventDefault(); play(card); }
      });
    });
    /* A clip scrolled out of sight stops, so sound never plays from nowhere. */
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (!en.isIntersecting && en.target === current) stop(en.target); });
      }, { threshold: 0.15 });
      Array.prototype.forEach.call(cards, function (c) { io.observe(c); });
    }
  }

  var nav = document.querySelector(".watch-nav");
  if (!nav) return;
  var btns = nav.querySelectorAll(".watch-btn");
  function sync() {
    var max = rail.scrollWidth - rail.clientWidth;
    nav.hidden = max < 8;
    btns[0].disabled = rail.scrollLeft < 8;
    btns[1].disabled = rail.scrollLeft > max - 8;
  }
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  Array.prototype.forEach.call(btns, function (b) {
    b.addEventListener("click", function () {
      var step = (cards[0] ? cards[0].offsetWidth + 16 : 240) * 2;
      rail.scrollBy({ left: step * Number(b.getAttribute("data-dir")), behavior: reduce ? "auto" : "smooth" });
    });
  });
  rail.addEventListener("scroll", sync, { passive: true });
  window.addEventListener("resize", sync);
  sync();
})();
