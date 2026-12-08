(() => {
  "use strict";

  // 标记 JS 可用（吸底按钮等渐进增强依赖 .js）
  const root = document.documentElement;
  root.classList.add("js");
  root.classList.remove("no-js");

  const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const hasIO = "IntersectionObserver" in window;

  // ---- 滚动进度 + 顶栏 is-scrolled（rAF 节流） ----
  const progress = document.querySelector(".scroll-progress");
  const topbar = document.querySelector(".topbar");

  if (progress || topbar) {
    let ticking = false;

    const update = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? window.scrollY / max : 0;
      if (progress) {
        progress.style.transform = `scaleX(${Math.min(1, Math.max(0, ratio))})`;
      }
      if (topbar) {
        topbar.classList.toggle("is-scrolled", window.scrollY > 8);
      }
      ticking = false;
    };

    const schedule = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    };

    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    update();
  }

  // ---- 滚动渐显 ----
  const revealTargets = Array.from(document.querySelectorAll("[data-reveal]"));
  const showAll = () => revealTargets.forEach((el) => el.classList.add("in"));

  if (revealTargets.length) {
    if (!reduceQuery.matches && hasIO) {
      revealTargets.forEach((el) => {
        const group = el.closest("[data-reveal-group]");
        if (group) {
          const siblings = Array.from(group.querySelectorAll("[data-reveal]"));
          el.style.setProperty("--i", String(Math.min(5, siblings.indexOf(el))));
        }
        el.classList.add("reveal");
      });

      const revealObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            entry.target.classList.add("in");
            revealObserver.unobserve(entry.target);
          }
        },
        { rootMargin: "0px 0px -10% 0px", threshold: 0.05 }
      );

      revealTargets.forEach((el) => revealObserver.observe(el));

      const onMotionChange = (event) => {
        if (!event.matches) return;
        showAll();
        revealObserver.disconnect();
        reduceQuery.removeEventListener("change", onMotionChange);
      };
      if (typeof reduceQuery.addEventListener === "function") {
        reduceQuery.addEventListener("change", onMotionChange);
      } else if (typeof reduceQuery.addListener === "function") {
        reduceQuery.addListener(onMotionChange);
      }
    } else {
      // 减少动态效果 或 不支持 IO：直接终态
      showAll();
    }
  }

  // ---- scroll-spy ----
  const navLinks = Array.from(document.querySelectorAll('.main-nav a[href^="#"]'));
  const sections = Array.from(document.querySelectorAll("main section[id]"));

  if (navLinks.length && sections.length && hasIO) {
    const setCurrent = (id) => {
      navLinks.forEach((link) => {
        if (id && link.getAttribute("href") === `#${id}`) {
          link.setAttribute("aria-current", "true");
        } else {
          link.removeAttribute("aria-current");
        }
      });
    };

    const spyObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          // hero 等没有对应链接的区块 → 全清
          setCurrent(entry.target.id);
        }
      },
      { rootMargin: "-45% 0px -50% 0px" }
    );

    sections.forEach((section) => spyObserver.observe(section));
  }

  // ---- 过程记录胶片条：上一张 / 下一张 + 计数 ----
  const strip = document.querySelector(".process-strip");
  const prevBtn = document.querySelector("[data-strip-prev]");
  const nextBtn = document.querySelector("[data-strip-next]");
  const countEl = document.querySelector(".process-count");

  if (strip && prevBtn && nextBtn) {
    const cards = Array.from(strip.querySelectorAll(".figure-card"));
    const total = String(cards.length).padStart(2, "0");
    const gap = 16;
    let stripTicking = false;

    const step = () => {
      const first = cards[0];
      return first ? first.getBoundingClientRect().width + gap : 360;
    };

    const sync = () => {
      stripTicking = false;
      const max = strip.scrollWidth - strip.clientWidth;
      prevBtn.disabled = strip.scrollLeft <= 4;
      nextBtn.disabled = strip.scrollLeft >= max - 4;
      if (countEl && cards.length) {
        const index = Math.min(
          cards.length,
          Math.max(1, Math.round(strip.scrollLeft / step()) + 1)
        );
        countEl.textContent = `${String(index).padStart(2, "0")} / ${total}`;
      }
    };

    const scheduleSync = () => {
      if (stripTicking) return;
      stripTicking = true;
      window.requestAnimationFrame(sync);
    };

    const go = (direction) => {
      strip.scrollBy({ left: direction * step(), behavior: reduceQuery.matches ? "auto" : "smooth" });
    };

    prevBtn.addEventListener("click", () => go(-1));
    nextBtn.addEventListener("click", () => go(1));

    // 聚焦后 ←/→ 一次滚一卡，Home/End 到首尾；其它键不拦截
    strip.addEventListener("keydown", (event) => {
      const behavior = reduceQuery.matches ? "auto" : "smooth";
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        go(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        go(1);
      } else if (event.key === "Home") {
        event.preventDefault();
        strip.scrollTo({ left: 0, behavior });
      } else if (event.key === "End") {
        event.preventDefault();
        strip.scrollTo({ left: strip.scrollWidth, behavior });
      }
    });
    strip.addEventListener("scroll", scheduleSync, { passive: true });
    window.addEventListener("resize", scheduleSync, { passive: true });
    sync();
  }

  // ---- 项目图片轻微景深：仅精细指针设备启用 ----
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const depthTargets = Array.from(
    document.querySelectorAll(".showcase-panel, .media-tile")
  );

  if (depthTargets.length && finePointer.matches && !reduceQuery.matches) {
    depthTargets.forEach((target) => {
      let frame = 0;
      let latestEvent = null;

      const resetDepth = () => {
        if (frame) window.cancelAnimationFrame(frame);
        frame = 0;
        target.classList.remove("depth-tilting");
        target.style.setProperty("--depth-rotate-x", "0deg");
        target.style.setProperty("--depth-rotate-y", "0deg");
        target.style.setProperty("--depth-image-x", "0px");
        target.style.setProperty("--depth-image-y", "0px");
      };

      const applyDepth = () => {
        frame = 0;
        if (!latestEvent) return;

        const rect = target.getBoundingClientRect();
        const x = Math.max(
          -1,
          Math.min(1, ((latestEvent.clientX - rect.left) / rect.width - 0.5) * 2)
        );
        const y = Math.max(
          -1,
          Math.min(1, ((latestEvent.clientY - rect.top) / rect.height - 0.5) * 2)
        );

        target.style.setProperty("--depth-rotate-x", `${(-y * 1.5).toFixed(2)}deg`);
        target.style.setProperty("--depth-rotate-y", `${(x * 1.5).toFixed(2)}deg`);
        target.style.setProperty("--depth-image-x", `${(x * 5).toFixed(2)}px`);
        target.style.setProperty("--depth-image-y", `${(y * 4).toFixed(2)}px`);
      };

      const scheduleDepth = (event) => {
        if (event.pointerType && event.pointerType !== "mouse") return;
        latestEvent = event;
        if (!frame) frame = window.requestAnimationFrame(applyDepth);
      };

      target.addEventListener(
        "pointerenter",
        (event) => {
          if (event.pointerType && event.pointerType !== "mouse") return;
          target.classList.add("depth-tilting");
          scheduleDepth(event);
        },
        { passive: true }
      );
      target.addEventListener("pointermove", scheduleDepth, { passive: true });
      target.addEventListener("pointerleave", resetDepth);
      target.addEventListener("pointercancel", resetDepth);
    });
  }

  // ---- 移动吸底邮件按钮：hero CTA 与联系带都不在视口时显示 ----
  const sticky = document.querySelector(".sticky-cta");
  const stickyZones = [
    document.querySelector(".hero-actions"),
    document.querySelector(".hero-visual"),
    document.querySelector(".project-gallery"),
    document.querySelector("#memorial"),
    document.querySelector("#contact")
  ].filter(Boolean);

  if (sticky && stickyZones.length && hasIO) {
    const inView = new Set();
    let stickyTicking = false;

    const apply = () => {
      stickyTicking = false;
      sticky.classList.toggle("is-visible", inView.size === 0);
    };

    const scheduleSticky = () => {
      if (stickyTicking) return;
      stickyTicking = true;
      window.requestAnimationFrame(apply);
    };

    const stickyObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) inView.add(entry.target);
          else inView.delete(entry.target);
        }
        scheduleSticky();
      },
      { threshold: [0.15, 0.2] }
    );

    stickyZones.forEach((el) => stickyObserver.observe(el));
  }
})();
