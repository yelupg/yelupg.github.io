(() => {
  "use strict";

  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;

  // ---- scroll progress + topbar shadow ----
  const progress = document.querySelector(".scroll-progress");
  const topbar = document.querySelector(".topbar");
  let ticking = false;

  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(() => {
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
    });
  };

  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // ---- reveal on scroll ----
  if (reduceMotion || !("IntersectionObserver" in window)) return;

  const targets = document.querySelectorAll(".section-body, .contact-inner");
  if (!targets.length) return;

  targets.forEach((el) => el.classList.add("reveal"));

  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          io.unobserve(entry.target);
        }
      }
    },
    { rootMargin: "0px 0px -12% 0px", threshold: 0.08 }
  );

  targets.forEach((el) => io.observe(el));
})();
