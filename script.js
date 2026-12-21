(() => {
  const prefersReducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  const siteHeader = document.getElementById("site-header");
  const progressFill = document.getElementById("scroll-progress-fill");
  const scrollIndicator = document.getElementById("scroll-indicator");

  /* =========================================================================
   * 1. MOBILE NAVIGATION DRAWER (All pages)
   * ========================================================================= */
  const menuBtn = document.getElementById("mobile-menu-btn");
  const mobileDrawer = document.getElementById("mobile-nav-drawer");
  if (menuBtn && mobileDrawer) {
    menuBtn.addEventListener("click", () => {
      const isOpen = !mobileDrawer.hasAttribute("hidden");
      if (isOpen) {
        mobileDrawer.setAttribute("hidden", "");
        menuBtn.setAttribute("aria-expanded", "false");
      } else {
        mobileDrawer.removeAttribute("hidden");
        menuBtn.setAttribute("aria-expanded", "true");
      }
    });

    mobileDrawer.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        mobileDrawer.setAttribute("hidden", "");
        menuBtn.setAttribute("aria-expanded", "false");
      });
    });
  }

  /* =========================================================================
   * 2. SCROLL-SYNCED 80-FRAME PORTRAIT CANVAS (Home page only)
   * Sub-pages skip this completely for instant zero-lag loads.
   * ========================================================================= */
  const canvas = document.getElementById("frame-canvas");

  if (canvas) {
    const FRAME_COUNT = 80;
    const FRAME_DIR = "frames";
    const FRAME_EXT = "webp";
    const CACHE_BUST = "v=3";

    const isMobileDevice =
      window.innerWidth <= 768 ||
      window.matchMedia("(hover: none) and (pointer: coarse)").matches;
    const FRAME_STRIDE = 1;
    const LERP_FACTOR = isMobileDevice ? 0.20 : 0.12;
    const STOP_EPSILON = 0.0005;

    const ctx = canvas.getContext("2d", { alpha: false });
    const rootStyle = document.documentElement.style;
    const frames = new Array(FRAME_COUNT);
    const loaded = new Array(FRAME_COUNT).fill(false);

    let targetProgress = 0;
    let currentProgress = 0;
    let lastDrawnIndex = -1;
    let rafId = null;
    let viewWidth = 0;
    let viewHeight = 0;

    function framePath(index) {
      const num = String(index + 1).padStart(6, "0");
      return `${FRAME_DIR}/frame_${num}.${FRAME_EXT}?${CACHE_BUST}`;
    }

    function resizeCanvas(force = false) {
      const newWidth = window.innerWidth;
      const newHeight = window.innerHeight;
      if (
        !force &&
        isMobileDevice &&
        newWidth === viewWidth &&
        Math.abs(newHeight - viewHeight) < 160
      ) {
        return;
      }

      // Allow up to 3x DPR on mobile so 1080p/AMOLED phones render native sharp pixels
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      viewWidth = newWidth;
      viewHeight = newHeight;
      canvas.width = Math.round(viewWidth * dpr);
      canvas.height = Math.round(viewHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      lastDrawnIndex = -1;
      renderFrame(progressToIndex(currentProgress));
    }

    function progressToIndex(progress) {
      const clamped = Math.max(0, Math.min(1, progress));
      return Math.round(clamped * (FRAME_COUNT - 1));
    }

    function findNearestLoaded(index) {
      if (loaded[index]) return index;
      for (let offset = 1; offset < FRAME_COUNT; offset++) {
        const lower = index - offset;
        const upper = index + offset;
        if (lower >= 0 && loaded[lower]) return lower;
        if (upper < FRAME_COUNT && loaded[upper]) return upper;
      }
      return -1;
    }

    function renderFrame(requestedIndex) {
      const drawIndex = findNearestLoaded(requestedIndex);
      if (drawIndex === -1 || drawIndex === lastDrawnIndex) return;

      const img = frames[drawIndex];
      if (!img || !img.naturalWidth) return;

      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, viewWidth, viewHeight);

      const imgRatio = img.naturalWidth / img.naturalHeight;
      const viewRatio = viewWidth / viewHeight;

      let drawWidth;
      let drawHeight;
      let offsetY;

      if (viewRatio >= 1.05) {
        if (viewRatio > imgRatio) {
          drawWidth = viewWidth;
          drawHeight = drawWidth / imgRatio;
        } else {
          drawHeight = viewHeight;
          drawWidth = drawHeight * imgRatio;
        }
        offsetY = (viewHeight - drawHeight) * 0.38;
      } else {
        drawWidth = viewWidth * 1.18;
        drawHeight = drawWidth / imgRatio;
        offsetY = Math.max(44, viewHeight * 0.08);
      }

      const offsetX = (viewWidth - drawWidth) / 2;
      ctx.drawImage(img, offsetX, offsetY, drawWidth, drawHeight);
      lastDrawnIndex = drawIndex;
    }

    function computeCanvasOpacity(progress) {
      const fadeStart = 0.50;
      const fadeEnd = 0.96;
      if (progress <= fadeStart) return 1;
      if (progress >= fadeEnd) return 0;
      const t = (progress - fadeStart) / (fadeEnd - fadeStart);
      return 1 - t * t * (3 - 2 * t);
    }

    function computeScrimOpacity(progress) {
      if (progress <= 0.14) return 0;
      if (progress >= 0.45) return 0.45;
      return ((progress - 0.14) / 0.31) * 0.45;
    }

    function updateSyncedUI(progress) {
      const clamped = Math.max(0, Math.min(1, progress));
      if (progressFill) {
        progressFill.style.transform = `scaleX(${clamped})`;
      }
      canvas.style.opacity = computeCanvasOpacity(clamped).toFixed(3);
      rootStyle.setProperty(
        "--scrim-opacity",
        computeScrimOpacity(clamped).toFixed(3)
      );
      if (siteHeader) {
        siteHeader.classList.toggle("is-scrolled", window.scrollY > 36);
      }
      if (scrollIndicator) {
        scrollIndicator.classList.toggle("is-hidden", window.scrollY > 60);
      }
    }

    function updateTargetProgress() {
      const scrollTop =
        window.pageYOffset ||
        document.documentElement.scrollTop ||
        document.body.scrollTop ||
        0;
      const maxScroll = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight
      );
      targetProgress = Math.max(0, Math.min(1, scrollTop / maxScroll));
      startLoop();
    }

    function tick() {
      const diff = targetProgress - currentProgress;
      if (prefersReducedMotion || Math.abs(diff) < STOP_EPSILON) {
        currentProgress = targetProgress;
        renderFrame(progressToIndex(currentProgress));
        updateSyncedUI(currentProgress);
        rafId = null;
        return;
      }
      currentProgress += diff * LERP_FACTOR;
      renderFrame(progressToIndex(currentProgress));
      updateSyncedUI(currentProgress);
      rafId = window.requestAnimationFrame(tick);
    }

    function startLoop() {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    }

    function preloadFrame(index, onDone) {
      if (frames[index]) {
        if (onDone) onDone();
        return;
      }
      const img = new Image();
      img.decoding = "async";
      frames[index] = img;

      let finished = false;
      const complete = () => {
        if (finished) return;
        finished = true;
        if (onDone) onDone();
      };

      const onReady = () => {
        if (!loaded[index]) {
          loaded[index] = true;
          const wanted = progressToIndex(currentProgress);
          if (index === wanted || lastDrawnIndex === -1) {
            lastDrawnIndex = -1;
            renderFrame(wanted);
          }
        }
        complete();
      };

      img.addEventListener("load", onReady, { once: true });
      img.addEventListener("error", complete, { once: true });
      img.src = framePath(index);

      if (img.complete && img.naturalWidth > 0) {
        onReady();
      }
    }

    function preloadAll() {
      preloadFrame(0);
      const queue = [];
      for (let i = FRAME_STRIDE; i < FRAME_COUNT; i += FRAME_STRIDE) {
        queue.push(i);
      }
      if (queue[queue.length - 1] !== FRAME_COUNT - 1) {
        queue.push(FRAME_COUNT - 1);
      }

      if (!isMobileDevice) {
        queue.forEach((idx) => preloadFrame(idx));
        return;
      }

      let cursor = 0;
      function pump() {
        if (cursor >= queue.length) return;
        preloadFrame(queue[cursor++], pump);
      }
      for (let w = 0; w < 4; w++) {
        pump();
      }
    }

    window.addEventListener("scroll", updateTargetProgress, { passive: true });
    window.addEventListener(
      "resize",
      () => {
        resizeCanvas(false);
        updateTargetProgress();
      },
      { passive: true }
    );

    resizeCanvas(true);
    updateTargetProgress();
    preloadAll();
  } else if (siteHeader) {
    // Sub-pages: keep header clean & solid on scroll
    siteHeader.classList.add("is-solid");
  }

  /* =========================================================================
   * 3. SCROLL REVEAL (IntersectionObserver)
   * ========================================================================= */
  const revealItems = document.querySelectorAll(".reveal");
  if (!prefersReducedMotion && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -24px 0px" }
    );
    revealItems.forEach((el) => observer.observe(el));
  } else {
    revealItems.forEach((el) => el.classList.add("is-visible"));
  }

  /* =========================================================================
   * 4. COPY CHIPS (Contact page)
   * ========================================================================= */
  document.querySelectorAll(".copy-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const value = chip.getAttribute("data-copy");
      if (!value) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(value).catch(() => {});
      }
      const prev = chip.textContent;
      chip.textContent = "Copied!";
      setTimeout(() => {
        chip.textContent = prev;
      }, 1800);
    });
  });

  /* =========================================================================
   * 5. WEB3FORMS CONTACT FORM + ?topic= URL AUTO-PREFILL (Contact page)
   * ========================================================================= */
  let selectedTopic = "Internship";
  const topicPills = document.querySelectorAll(".topic-pill");
  const topicInput = document.getElementById("form-topic");
  const subjectInput = document.getElementById("form-subject");
  const messageInput = document.getElementById("contact-message");

  function selectTopic(topicName) {
    selectedTopic = topicName;
    topicPills.forEach((p) => {
      const isMatch = p.getAttribute("data-topic") === topicName;
      p.classList.toggle("is-active", isMatch);
      p.setAttribute("aria-checked", isMatch ? "true" : "false");
    });
    if (topicInput) topicInput.value = topicName;
    if (subjectInput) subjectInput.value = `[${topicName}] Portfolio Message`;
  }

  topicPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      selectTopic(pill.getAttribute("data-topic") || "Say Hi");
    });
  });

  // Pre-fill topic if redirected from recollect.html (contact.html?topic=Recollect)
  if (topicPills.length > 0) {
    const params = new URLSearchParams(window.location.search);
    const urlTopic = params.get("topic");
    if (urlTopic) {
      selectTopic(urlTopic);
      if (urlTopic === "Recollect" && messageInput && !messageInput.value.trim()) {
        messageInput.value =
          "Hi Vaibhav, I'd love to learn more about Recollect — ";
      }
      const formEl = document.getElementById("contact-form");
      if (formEl) {
        setTimeout(() => {
          formEl.scrollIntoView({ behavior: "smooth", block: "center" });
          if (messageInput) messageInput.focus({ preventScroll: true });
        }, 120);
      }
    }
  }

  const contactForm = document.getElementById("contact-form");
  const formStatus = document.getElementById("form-status");
  const formSubmitBtn = document.getElementById("form-submit-btn");
  const formSubmitLabel = document.getElementById("form-submit-label");
  const web3KeyInput = document.getElementById("web3forms-key");

  if (contactForm && formStatus) {
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    contactForm.addEventListener("submit", async (e) => {
      e.preventDefault();

      const botField = contactForm.querySelector('input[name="botcheck"]');
      if (botField && botField.checked) return;

      const data = new FormData(contactForm);
      const name = String(data.get("name") || "").trim();
      const email = String(data.get("email") || "").trim();
      const message = String(data.get("message") || "").trim();

      if (name.length < 2) {
        formStatus.style.color = "#FF5C72";
        formStatus.textContent = "Please enter your name (at least 2 characters).";
        document.getElementById("contact-name")?.focus();
        return;
      }
      if (!emailPattern.test(email)) {
        formStatus.style.color = "#FF5C72";
        formStatus.textContent = "Please enter a valid email address.";
        document.getElementById("contact-email")?.focus();
        return;
      }
      if (message.length < 10) {
        formStatus.style.color = "#FF5C72";
        formStatus.textContent = "Please write a short message (at least 10 characters).";
        messageInput?.focus();
        return;
      }

      const accessKey = web3KeyInput ? web3KeyInput.value.trim() : "";
      if (!accessKey || accessKey === "YOUR_WEB3FORMS_ACCESS_KEY") {
        formStatus.style.color = "#FF9868";
        formStatus.textContent =
          "Form key not configured yet. You can email luhaarvaibhav50@gmail.com directly.";
        return;
      }

      data.set("subject", `[${selectedTopic}] Message from ${name}`);

      if (formSubmitBtn) formSubmitBtn.disabled = true;
      if (formSubmitLabel) formSubmitLabel.textContent = "Sending…";
      formStatus.style.color = "#D4D2E4";
      formStatus.textContent = "Sending your message…";

      try {
        const res = await fetch("https://api.web3forms.com/submit", {
          method: "POST",
          headers: { Accept: "application/json" },
          body: data,
        });
        const result = await res.json();

        if (res.ok && result.success) {
          formStatus.style.color = "#4ADE80";
          formStatus.textContent =
            "Message sent! Thanks for reaching out — I'll get back to you soon.";
          contactForm.reset();
          selectTopic("Internship");
        } else {
          throw new Error(result.message || "Submission failed");
        }
      } catch {
        formStatus.style.color = "#FF5C72";
        formStatus.textContent =
          "Could not send right now. Please try again or email luhaarvaibhav50@gmail.com directly.";
      } finally {
        if (formSubmitBtn) formSubmitBtn.disabled = false;
        if (formSubmitLabel) formSubmitLabel.textContent = "Send Message";
      }
    });
  }

  /* =========================================================================
   * 6. LIVE IST CLOCK (Contact page)
   * ========================================================================= */
  const localTimeEl = document.getElementById("local-time");
  function updateLocalTime() {
    if (!localTimeEl) return;
    try {
      const formatted = new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      }).format(new Date());
      localTimeEl.textContent = `${formatted} • IST`;
    } catch {
      localTimeEl.textContent = "IST • GMT+5:30";
    }
  }
  updateLocalTime();
  if (localTimeEl) setInterval(updateLocalTime, 30000);
})();
