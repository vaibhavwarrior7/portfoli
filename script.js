(() => {
  /* =========================================================================
   * 1. SCROLL-SYNCED 96-FRAME PORTRAIT CANVAS
   * ========================================================================= */
  const FRAME_COUNT = 80;
  const FRAME_DIR = "frames";
  const FRAME_EXT = "webp";
  const CACHE_BUST = "v=3";
  const isMobileDevice =
    window.innerWidth <= 768 ||
    window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  const FRAME_STRIDE = isMobileDevice ? 2 : 1;
  const LERP_FACTOR = isMobileDevice ? 0.18 : 0.10;
  const STOP_EPSILON = 0.0004;

  const canvas = document.getElementById("frame-canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const progressFill = document.getElementById("scroll-progress-fill");
  const siteHeader = document.getElementById("site-header");
  const rootStyle = document.documentElement.style;
  const prefersReducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;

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
    // Ignore tiny vertical resizes from mobile browser address bar show/hide (stops scroll jitter!)
    if (
      !force &&
      isMobileDevice &&
      newWidth === viewWidth &&
      Math.abs(newHeight - viewHeight) < 160
    ) {
      return;
    }

    const dpr = isMobileDevice ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    viewWidth = newWidth;
    viewHeight = newHeight;
    canvas.width = Math.round(viewWidth * dpr);
    canvas.height = Math.round(viewHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
      // Desktop / landscape: seamless edge-to-edge cover keeping face centered
      if (viewRatio > imgRatio) {
        drawWidth = viewWidth;
        drawHeight = drawWidth / imgRatio;
      } else {
        drawHeight = viewHeight;
        drawWidth = drawHeight * imgRatio;
      }
      offsetY = (viewHeight - drawHeight) * 0.38;
    } else {
      // Portrait / mobile: contain width cleanly in upper half so face sits above hero copy
      drawWidth = viewWidth * 1.18;
      drawHeight = drawWidth / imgRatio;
      offsetY = Math.max(36, viewHeight * 0.08);
    }

    const offsetX = (viewWidth - drawWidth) / 2;
    ctx.drawImage(img, offsetX, offsetY, drawWidth, drawHeight);
    lastDrawnIndex = drawIndex;
  }

  function computeCanvasOpacity(progress) {
    // Full opacity through hero & mid-page (0..0.52), then smoothly fades out
    // to 0 by progress 0.96 so the portrait dissolves into pure black at the bottom.
    const fadeStart = 0.52;
    const fadeEnd = 0.96;
    if (progress <= fadeStart) return 1;
    if (progress >= fadeEnd) return 0;
    const t = (progress - fadeStart) / (fadeEnd - fadeStart);
    // Smoothstep curve for an organic cinematic fade
    const eased = t * t * (3 - 2 * t);
    return 1 - eased;
  }

  function computeScrimOpacity(progress) {
    // 0.0 in hero (0..0.12) so face stays vivid; rises gently in middle sections,
    // and fades down cleanly alongside the portrait at the bottom.
    if (progress <= 0.12) return 0;
    if (progress < 0.24) return ((progress - 0.12) / 0.12) * 0.5;
    if (progress > 0.72) return Math.max(0, ((0.96 - progress) / 0.24) * 0.5);
    return 0.5;
  }

  function computeLiquidOpacity(progress) {
    // Keep hero portrait crisp (0.18 outer-edge glow), then ramp smoothly up
    // to 0.72 as the portrait fades out — vibrant liquid color, gently softened.
    if (progress <= 0.10) return 0.18;
    if (progress >= 0.85) return 0.72;
    if (progress < 0.50) return 0.18 + ((progress - 0.10) / 0.40) * 0.28;
    return 0.46 + ((progress - 0.50) / 0.35) * 0.26;
  }

  function updateSyncedUI(progress) {
    const clamped = Math.max(0, Math.min(1, progress));
    if (progressFill) {
      progressFill.style.transform = `scaleX(${clamped})`;
    }
    canvas.style.opacity = computeCanvasOpacity(clamped).toFixed(3);
    rootStyle.setProperty(
      "--liquid-opacity",
      computeLiquidOpacity(clamped).toFixed(3)
    );
    rootStyle.setProperty(
      "--scrim-opacity",
      computeScrimOpacity(clamped).toFixed(3)
    );
    if (siteHeader) {
      siteHeader.classList.toggle("is-scrolled", window.scrollY > 40);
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
    // Load frame 0 immediately for instant first paint
    preloadFrame(0);

    // Build queue: every 2nd frame on mobile (cuts decoded RAM in half), every frame on desktop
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

    // Mobile: limit concurrent fetches/decodes to 4 so scrolling stays smooth from frame 0
    let cursor = 0;
    const CONCURRENCY = 4;
    function pump() {
      if (cursor >= queue.length) return;
      const nextIndex = queue[cursor++];
      preloadFrame(nextIndex, pump);
    }
    for (let w = 0; w < CONCURRENCY; w++) {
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

  /* =========================================================================
   * 2. SCROLL REVEAL (IntersectionObserver)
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
      { threshold: 0.1, rootMargin: "0px 0px -40px 0px" }
    );
    revealItems.forEach((el) => observer.observe(el));
  } else {
    revealItems.forEach((el) => el.classList.add("is-visible"));
  }

  /* =========================================================================
   * 3. PROJECT CATEGORY FILTER
   * ========================================================================= */
  const filterButtons = document.querySelectorAll(".filter-btn");
  const projectCards = document.querySelectorAll(".project-card");

  filterButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const filter = btn.getAttribute("data-filter");
      filterButtons.forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");

      projectCards.forEach((card) => {
        const cat = card.getAttribute("data-category");
        if (filter === "all" || cat === filter) {
          card.removeAttribute("hidden");
        } else {
          card.setAttribute("hidden", "");
        }
      });

      window.requestAnimationFrame(updateTargetProgress);
    });
  });

  /* =========================================================================
   * 4. CONTACT: COPY CHIPS, TOPIC PILLS, RECOLLECT PREFILL, WEB3FORMS & IST CLOCK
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

  // "Ask About Recollect" button pre-fills topic & message, scrolls to form, and focuses textarea
  const askRecollectBtn = document.getElementById("ask-recollect-btn");
  if (askRecollectBtn) {
    askRecollectBtn.addEventListener("click", () => {
      selectTopic("Recollect");
      if (messageInput && !messageInput.value.trim()) {
        messageInput.value =
          "Hi Vaibhav, I'd love to learn more about Recollect — ";
      }
      const connectSection = document.getElementById("connect");
      if (connectSection) {
        connectSection.scrollIntoView({
          behavior: prefersReducedMotion ? "auto" : "smooth",
          block: "start",
        });
      }
      setTimeout(
        () => {
          if (messageInput) {
            messageInput.focus({ preventScroll: true });
            const end = messageInput.value.length;
            messageInput.setSelectionRange(end, end);
          }
        },
        prefersReducedMotion ? 0 : 450
      );
    });
  }

  // Web3Forms static-site submission with validation, honeypot & success/error states
  const contactForm = document.getElementById("contact-form");
  const formStatus = document.getElementById("form-status");
  const formSubmitBtn = document.getElementById("form-submit-btn");
  const formSubmitLabel = document.getElementById("form-submit-label");
  const web3KeyInput = document.getElementById("web3forms-key");

  if (contactForm && formStatus) {
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    contactForm.addEventListener("submit", async (e) => {
      e.preventDefault();

      // Honeypot check (bots fill hidden checkbox)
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
          "Form key not configured yet (TODO: paste Web3Forms access_key in index.html). You can also email luhaarvaibhav50@gmail.com directly.";
        return;
      }

      // Ensure subject includes sender name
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
      } catch (err) {
        formStatus.style.color = "#FF5C72";
        formStatus.textContent =
          "Could not send right now. Please try again or email luhaarvaibhav50@gmail.com directly.";
      } finally {
        if (formSubmitBtn) formSubmitBtn.disabled = false;
        if (formSubmitLabel) formSubmitLabel.textContent = "Send Message";
      }
    });
  }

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
  setInterval(updateLocalTime, 30000);

  /* =========================================================================
   * 5. LIQUID GLASS SWEEPING WAVES, 3D SPRING TILT & CURSOR GLINT
   * ========================================================================= */
  const glassSurfaces = document.querySelectorAll(".surface-band, .contact-card");
  const isFinePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  glassSurfaces.forEach((surface, i) => {
    // Inject sweeping curved glossy light wave layer inside each glass surface
    if (!surface.querySelector(".liquid-wave-layer")) {
      const wave = document.createElement("span");
      wave.className = "liquid-wave-layer";
      wave.setAttribute("aria-hidden", "true");
      wave.style.animationDelay = `${(i * 0.7) % 5.5}s`;
      surface.prepend(wave);
    }

    if (!prefersReducedMotion && isFinePointer) {
      const isContactCard = surface.classList.contains("contact-card");
      const maxTilt = isContactCard ? 7.5 : 1.8;
      const liftY = isContactCard ? -6 : -2;

      surface.addEventListener(
        "pointermove",
        (e) => {
          const rect = surface.getBoundingClientRect();
          const px = (e.clientX - rect.left) / rect.width;
          const py = (e.clientY - rect.top) / rect.height;
          surface.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
          surface.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);

          // Keep form steady while user is actively focused inside an input
          if (
            surface.querySelector("form") &&
            surface.contains(document.activeElement) &&
            document.activeElement.matches("input, textarea")
          ) {
            surface.style.transform = "";
            return;
          }

          const rx = (0.5 - py) * 2 * maxTilt;
          const ry = (px - 0.5) * 2 * maxTilt;
          const scale = isContactCard ? 1.028 : 1.006;
          surface.style.transitionDuration = "0.14s";
          surface.style.transform = `perspective(1100px) translateY(${liftY}px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(${scale})`;
        },
        { passive: true }
      );

      surface.addEventListener("pointerleave", () => {
        // Springy elastic bounce back on release
        surface.style.transitionDuration = "0.62s";
        surface.style.transform = "";
      });
    }
  });

  /* =========================================================================
   * 6. MAGNETIC DEFORMING BUTTONS + CLICK LIQUID RIPPLE
   * ========================================================================= */
  if (!prefersReducedMotion && isFinePointer) {
    const magnetTargets = document.querySelectorAll(
      ".liquid-btn-glass, .liquid-btn-accent, .liquid-btn-cyan, .copy-chip"
    );

    magnetTargets.forEach((btn) => {
      btn.addEventListener(
        "pointermove",
        (e) => {
          const rect = btn.getBoundingClientRect();
          const dx = e.clientX - (rect.left + rect.width / 2);
          const dy = e.clientY - (rect.top + rect.height / 2);
          const mx = dx * 0.24;
          const my = dy * 0.28;
          // Subtle elastic stretch in the pull direction
          const stretchX = 1.04 + Math.min(0.05, Math.abs(dx) / (rect.width * 10));
          const stretchY = 1.02 - Math.min(0.04, Math.abs(dx) / (rect.width * 14));
          btn.style.animation = "none";
          btn.style.transitionDuration = "0.14s";
          btn.style.transform = `translate3d(${mx.toFixed(1)}px, ${my.toFixed(1)}px, 0) scale(${stretchX.toFixed(3)}, ${stretchY.toFixed(3)})`;
        },
        { passive: true }
      );

      btn.addEventListener("pointerleave", () => {
        btn.style.transitionDuration = "0.55s";
        btn.style.transform = "";
        btn.style.animation = "";
      });
    });
  }

  // Click liquid shockwave ripple on interactive surfaces
  if (!prefersReducedMotion) {
    document
      .querySelectorAll(
        ".liquid-btn-glass, .liquid-btn-accent, .liquid-btn-cyan, .contact-card, .topic-pill, .copy-chip"
      )
      .forEach((el) => {
        el.addEventListener("pointerdown", (e) => {
          const rect = el.getBoundingClientRect();
          const ripple = document.createElement("span");
          ripple.className = "liquid-ripple";
          ripple.style.left = `${e.clientX - rect.left}px`;
          ripple.style.top = `${e.clientY - rect.top}px`;
          el.appendChild(ripple);
          ripple.addEventListener("animationend", () => ripple.remove(), {
            once: true,
          });
        });
      });
  }

  /* =========================================================================
   * 7. VELOCITY-DEFORMING LIQUID CURSOR DROPLET (Desktop fine pointer only)
   * ========================================================================= */
  if (!prefersReducedMotion && isFinePointer) {
    const cursor = document.createElement("div");
    cursor.className = "liquid-cursor";
    cursor.setAttribute("aria-hidden", "true");
    document.body.appendChild(cursor);

    let cx = window.innerWidth / 2;
    let cy = window.innerHeight / 2;
    let tx = cx;
    let ty = cy;
    let cursorRaf = null;

    function animateCursor() {
      const dx = tx - cx;
      const dy = ty - cy;
      cx += dx * 0.20;
      cy += dy * 0.20;

      const speed = Math.hypot(dx, dy);
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      const stretch = Math.min(0.42, speed * 0.012);
      const sx = 1 + stretch;
      const sy = 1 - stretch * 0.55;

      cursor.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${angle.toFixed(1)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;

      if (speed > 0.25) {
        cursorRaf = window.requestAnimationFrame(animateCursor);
      } else {
        cursorRaf = null;
      }
    }

    function kickCursor() {
      if (cursorRaf === null) {
        cursorRaf = window.requestAnimationFrame(animateCursor);
      }
    }

    window.addEventListener(
      "pointermove",
      (e) => {
        tx = e.clientX;
        ty = e.clientY;
        cursor.classList.add("is-visible");
        kickCursor();
      },
      { passive: true }
    );

    window.addEventListener("pointerdown", () => cursor.classList.add("is-pressed"));
    window.addEventListener("pointerup", () => cursor.classList.remove("is-pressed"));
    document.addEventListener("pointerleave", () => cursor.classList.remove("is-visible"));

    const hoverSelector =
      "a, button, input, textarea, .contact-card, .skill-pill, .topic-pill";
    document.addEventListener("pointerover", (e) => {
      if (e.target.closest(hoverSelector)) {
        cursor.classList.add("is-hovering");
      }
    });
    document.addEventListener("pointerout", (e) => {
      if (e.target.closest(hoverSelector)) {
        cursor.classList.remove("is-hovering");
      }
    });
  }
})();
