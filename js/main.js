/* =========================================================
   main.js
   - Registration form: lead save + Razorpay Checkout
   - Testimonial fade carousel
   ========================================================= */

(function () {
  "use strict";

  /* ---- Webinar slots + countdown (3 Saturdays; earliest is default) ---- */
  // Each slot is a separate Zoom session; all at 6:00 PM IST. Countdown
  // ticks to whichever slot is currently selected on the page (slot pills
  // in the hero drive this).
  const SLOTS = [
    { label: "Sat, 19 Dec", iso: "2026-12-19T18:00:00+05:30" },
    { label: "Sat, 26 Dec", iso: "2026-12-26T18:00:00+05:30" },
    { label: "Sat, 2 Jan",  iso: "2027-01-02T18:00:00+05:30" }
  ];
  let WEBINAR_TS = new Date(SLOTS[0].iso).getTime();
  const WEBINAR_LEN_MS = 90 * 60 * 1000; // 90 min live window

  const countdownEls  = document.querySelectorAll(".countdown");
  const slotPills     = document.querySelectorAll(".slot-pill");
  const slotInput     = document.getElementById("slotInput");
  const selectedSlot  = document.getElementById("selectedSlotLabel");

  const pad = (n) => String(n).padStart(2, "0");
  function renderMsg(el, cls, text) {
    el.innerHTML = '<div class="countdown__msg ' + cls + '">' + text + "</div>";
  }

  let countdownTimer;
  function tick() {
    if (!countdownEls.length) return;
    const diff = WEBINAR_TS - Date.now();

    if (diff <= 0) {
      countdownEls.forEach(function (el) {
        if (diff > -WEBINAR_LEN_MS) {
          renderMsg(el, "", "Session is live now &mdash; join on Zoom");
        } else {
          renderMsg(el, "countdown__msg--ended", "Session ended.");
        }
      });
      window.clearInterval(countdownTimer);
      return;
    }

    const d = pad(Math.floor(diff / 86400000));
    const h = pad(Math.floor((diff % 86400000) / 3600000));
    const m = pad(Math.floor((diff % 3600000) / 60000));
    const s = pad(Math.floor((diff % 60000) / 1000));

    countdownEls.forEach(function (el) {
      const dEl = el.querySelector("[data-d]");
      const hEl = el.querySelector("[data-h]");
      const mEl = el.querySelector("[data-m]");
      const sEl = el.querySelector("[data-s]");
      if (dEl) dEl.textContent = d;
      if (hEl) hEl.textContent = h;
      if (mEl) mEl.textContent = m;
      if (sEl) sEl.textContent = s;
    });
  }

  function startCountdown() {
    if (countdownTimer) window.clearInterval(countdownTimer);
    // Clear any "ended" message so a re-selected future slot can re-render
    countdownEls.forEach(function (el) {
      const msg = el.querySelector(".countdown__msg");
      if (msg) msg.remove();
    });
    tick();
    countdownTimer = window.setInterval(tick, 1000);
  }

  if (countdownEls.length) startCountdown();

  // Slot picker: click a pill to switch the countdown + the hidden
  // form field (`slot`) + the "Your Slot" readout in the info card.
  if (slotPills.length) {
    slotPills.forEach(function (pill) {
      pill.addEventListener("click", function () {
        slotPills.forEach(function (p) {
          p.classList.remove("is-selected");
          p.setAttribute("aria-checked", "false");
        });
        pill.classList.add("is-selected");
        pill.setAttribute("aria-checked", "true");

        const iso   = pill.getAttribute("data-slot");
        const label = pill.getAttribute("data-label") || "";
        if (iso) WEBINAR_TS = new Date(iso).getTime();
        if (slotInput)    slotInput.value       = label;
        if (selectedSlot) selectedSlot.textContent = label;

        startCountdown();
      });
    });
  }

  /* ---- Mobile menu toggle ---- */
  const menuToggle = document.getElementById("menuToggle");
  const mobileMenu = document.getElementById("mobileMenu");
  const mobileMenuClose = document.getElementById("mobileMenuClose");

  if (menuToggle && mobileMenu) {
    function setMenu(open) {
      menuToggle.setAttribute("aria-expanded", open ? "true" : "false");
      menuToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
      mobileMenu.hidden = !open;
      document.body.classList.toggle("menu-open", open);
    }

    menuToggle.addEventListener("click", function () {
      const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
      setMenu(!isOpen);
    });

    if (mobileMenuClose) {
      mobileMenuClose.addEventListener("click", function () { setMenu(false); });
    }

    // Close when any link inside the menu is tapped (so scroll-to-anchor works)
    mobileMenu.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", function () { setMenu(false); });
    });

    // Close on Escape
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !mobileMenu.hidden) setMenu(false);
    });

    // Close if viewport widens back to desktop (avoids stuck-open menu on rotate/resize)
    const mq = window.matchMedia("(min-width: 961px)");
    mq.addEventListener("change", function (e) {
      if (e.matches && !mobileMenu.hidden) setMenu(false);
    });
  }

  /* ---- Registration form: save lead to Google Sheet, then redirect to TagMango ---- */

  // Google Apps Script Web App endpoint — appends each submission as a row in
  // the "Webinar Leads" sheet. We save the lead BEFORE handing off to TagMango
  // so we still have their contact details even if they abandon the payment.
  const SHEET_URL = "https://script.google.com/macros/s/AKfycbzwwKYerLN7EWD2OTsG2gNYs2omKzwDKjmWd-sXQlq1K7iuBkClgQTWB_lWhS8gaVyxfg/exec";

  // TagMango short link — checkout happens on TagMango's own page.
  const PAYMENT_URL = "https://webinar.jairajjagadeesh.com/l/ac18efdc8b";

  const form = document.getElementById("regForm");
  const success = document.getElementById("regSuccess");
  const formError = document.getElementById("regError");

  function showFormError(msg) {
    if (!formError) { window.alert(msg); return; }
    formError.textContent = msg;
    formError.hidden = !msg;
  }

  if (form && success) {
    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      showFormError("");

      if (!form.checkValidity()) {
        form.reportValidity();
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      const originalHTML = submitBtn.innerHTML;
      submitBtn.disabled = true;
      submitBtn.textContent = "Reserving…";

      // Detect source from the current hostname so the SAME main.js can be
      // deployed to both landing pages without any per-file editing.
      // (connect.jairajjagadeesh.com → "connect", anything else → "webinar")
      const host = (window.location.hostname || "").toLowerCase();
      const source = host.indexOf("connect.") === 0 || host.indexOf("connect-") === 0
        ? "connect"
        : "webinar";

      // Build the lead payload from the form.
      const formData = new FormData(form);
      const data = {
        name:    formData.get("name")    || "",
        country: formData.get("country") || "",
        phone:   (formData.get("country") || "") + " " + (formData.get("phone") || ""),
        email:   formData.get("email")   || "",
        slot:    formData.get("slot")    || "",  // picked webinar date
        source:  source  // A/B test tag: auto-detected from hostname
      };

      // Fire-and-forget the lead save. keepalive:true lets the request finish
      // even after we navigate away, so we don't have to await it and hold up
      // the redirect (Apps Script can take 1-2s to respond on cold start).
      // Uses no-cors because Apps Script doesn't set CORS headers by default —
      // the response is opaque, but the row still gets written server-side.
      try {
        fetch(SHEET_URL, {
          method: "POST",
          mode: "no-cors",
          body: JSON.stringify(data),
          keepalive: true
        }).catch(function (err) {
          // eslint-disable-next-line no-console
          console.warn("[reg] sheet-save error:", err);
        });
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn("[reg] sheet-save error:", err);
      }

      // Fire GTM event before we hand the visitor off to TagMango.
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event: "webinar_lead", source: source, slot: data.slot });

      // Flash the "redirecting" state briefly so the user sees confirmation,
      // then send them to TagMango. 250ms is enough for the swap to render
      // without feeling laggy; the preconnect in <head> keeps the actual
      // navigation snappy because the TLS handshake is already warm.
      form.hidden = true;
      success.hidden = false;

      submitBtn.disabled = false;
      submitBtn.innerHTML = originalHTML;

      window.setTimeout(function () {
        window.location.href = PAYMENT_URL;
      }, 250);
    });
  }

  /* ---- Testimonial fade carousel ---- */
  const quotesWrap = document.getElementById("quotes");
  const dotsWrap = document.getElementById("quotesDots");
  const prevBtn = document.getElementById("quotesPrev");
  const nextBtn = document.getElementById("quotesNext");

  if (quotesWrap && dotsWrap) {
    const quotes = Array.from(quotesWrap.querySelectorAll(".quote"));
    let idx = quotes.findIndex((q) => q.classList.contains("is-active"));
    if (idx < 0) idx = 0;

    // Build dots
    quotes.forEach((_, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-label", `Show testimonial ${i + 1}`);
      b.setAttribute("aria-selected", i === idx ? "true" : "false");
      b.addEventListener("click", () => go(i, true));
      dotsWrap.appendChild(b);
    });

    const dots = Array.from(dotsWrap.querySelectorAll("button"));

    function go(next, fromClick) {
      const target = ((next % quotes.length) + quotes.length) % quotes.length;
      if (target === idx) return;
      quotes[idx].classList.remove("is-active");
      dots[idx].setAttribute("aria-selected", "false");
      idx = target;
      quotes[idx].classList.add("is-active");
      dots[idx].setAttribute("aria-selected", "true");
      if (fromClick) restart();
    }

    let timer = window.setInterval(() => go(idx + 1), 6000);

    function restart() {
      window.clearInterval(timer);
      timer = window.setInterval(() => go(idx + 1), 6000);
    }

    // Prev / Next arrow buttons
    if (prevBtn) prevBtn.addEventListener("click", () => go(idx - 1, true));
    if (nextBtn) nextBtn.addEventListener("click", () => go(idx + 1, true));

    // Keyboard: arrow keys navigate when carousel is focused
    quotesWrap.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft") { go(idx - 1, true); e.preventDefault(); }
      if (e.key === "ArrowRight") { go(idx + 1, true); e.preventDefault(); }
    });

    // Pause on hover for readability
    const pauseWrap = document.querySelector(".quotes-wrap") || quotesWrap;
    pauseWrap.addEventListener("mouseenter", () => window.clearInterval(timer));
    pauseWrap.addEventListener("mouseleave", restart);
  }
})();
