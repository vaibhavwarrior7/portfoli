(() => {
  /* =========================================================================
   * 1. SCROLL-SYNCED 96-FRAME PORTRAIT CANVAS
   * ========================================================================= */
  const FRAME_COUNT = 80;
  const FRAME_DIR = "frames";
  const FRAME_EXT = "png";
  const CACHE_BUST = "v=2";
  const LERP_FACTOR = 0.10;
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

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    viewWidth = window.innerWidth;
    viewHeight = window.innerHeight;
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

  function preloadFrame(index) {
    const img = new Image();
    img.decoding = "async";
    frames[index] = img;

    const onReady = () => {
      if (loaded[index]) return;
      loaded[index] = true;
      const wanted = progressToIndex(currentProgress);
      if (index === wanted || lastDrawnIndex === -1) {
        lastDrawnIndex = -1;
        renderFrame(wanted);
      }
    };

    img.addEventListener("load", onReady, { once: true });
    img.src = framePath(index);

    if (img.complete && img.naturalWidth > 0) {
      onReady();
    }
  }

  function preloadAll() {
    preloadFrame(0);
    for (let i = 1; i < FRAME_COUNT; i++) {
      preloadFrame(i);
    }
  }

  window.addEventListener("scroll", updateTargetProgress, { passive: true });
  window.addEventListener(
    "resize",
    () => {
      resizeCanvas();
      updateTargetProgress();
    },
    { passive: true }
  );

  resizeCanvas();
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
   * 4. CONTACT: COPY CHIPS, TOPIC PILLS, QUICK MESSAGE FORM & LIVE IST CLOCK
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
  topicPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      topicPills.forEach((p) => p.classList.remove("is-active"));
      pill.classList.add("is-active");
      selectedTopic = pill.getAttribute("data-topic") || "General";
    });
  });

  const contactForm = document.getElementById("contact-form");
  const formStatus = document.getElementById("form-status");
  if (contactForm && formStatus) {
    contactForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!contactForm.checkValidity()) {
        formStatus.style.color = "#FF5166";
        formStatus.textContent = "Please fill in all fields.";
        contactForm.reportValidity();
        return;
      }

      const data = new FormData(contactForm);
      const name = String(data.get("name") || "").trim();
      const email = String(data.get("email") || "").trim();
      const message = String(data.get("message") || "").trim();

      const subject = encodeURIComponent(`[${selectedTopic}] Portfolio Inquiry from ${name}`);
      const body = encodeURIComponent(
        `Hi Vaibhav,\n\n${message}\n\n— ${name}\nReply to: ${email}`
      );
      window.location.href = `mailto:luhaarvaibhav50@gmail.com?subject=${subject}&body=${body}`;

      formStatus.style.color = "#34D399";
      formStatus.textContent = "Opening your mail app…";
      contactForm.reset();
      setTimeout(() => {
        formStatus.textContent = "";
      }, 4000);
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
   * 5. LIQUID GLASS SPECULAR SHEEN (follows cursor gently on glass surfaces)
   * ========================================================================= */
  if (!prefersReducedMotion) {
    document
      .querySelectorAll(".surface-band, .contact-card")
      .forEach((surface) => {
        surface.addEventListener(
          "pointermove",
          (e) => {
            const rect = surface.getBoundingClientRect();
            const x = ((e.clientX - rect.left) / rect.width) * 100;
            const y = ((e.clientY - rect.top) / rect.height) * 100;
            surface.style.setProperty("--mx", `${x.toFixed(1)}%`);
            surface.style.setProperty("--my", `${y.toFixed(1)}%`);
          },
          { passive: true }
        );
      });
  }
})();
