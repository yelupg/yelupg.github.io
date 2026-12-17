(() => {
  "use strict";

  const STORAGE_KEY = "yelupg.translation-lab.theme";
  const themes = {
    white: { label: "默认白", color: "#eef0f2" },
    violet: { label: "蓝莓紫", color: "#ddc6ff" },
    orange: { label: "香槟橙", color: "#f8d6b5" },
    pink: { label: "果冻粉", color: "#ffc2d4" }
  };

  const root = document.documentElement;
  const control = document.querySelector("#themeControl");
  const toggle = document.querySelector("#themeToggle");
  const panel = document.querySelector("#themePanel");
  const options = Array.from(document.querySelectorAll(".theme-option"));
  const themeMeta = document.querySelector('meta[name="theme-color"]');

  if (!control || !toggle || !panel || !options.length) return;

  function normalizeTheme(value) {
    return Object.prototype.hasOwnProperty.call(themes, value) ? value : "white";
  }

  function applyTheme(value, persist = false) {
    const name = normalizeTheme(value);
    const theme = themes[name];
    root.dataset.labTheme = name;
    if (themeMeta) themeMeta.setAttribute("content", theme.color);
    const description = `背景主题：${theme.label}`;
    toggle.setAttribute("aria-label", description);
    toggle.setAttribute("title", description);
    options.forEach((option) => {
      const selected = option.dataset.theme === name;
      option.setAttribute("aria-checked", String(selected));
      option.tabIndex = selected ? 0 : -1;
    });
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, name);
      } catch {}
    }
  }

  function openPanel() {
    panel.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    const selected = options.find(
      (option) => option.getAttribute("aria-checked") === "true"
    );
    window.setTimeout(() => (selected || options[0]).focus(), 0);
  }

  function closePanel(returnFocus = false) {
    panel.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    if (returnFocus) toggle.focus();
  }

  function selectTheme(option, moveFocus = false) {
    if (!option) return;
    applyTheme(option.dataset.theme, true);
    if (moveFocus) option.focus();
  }

  applyTheme(root.dataset.labTheme || "white");

  toggle.addEventListener("click", () => {
    if (panel.hidden) openPanel();
    else closePanel(true);
  });

  options.forEach((option) => {
    option.addEventListener("click", () => {
      selectTheme(option);
      closePanel(true);
    });
  });

  panel.addEventListener("keydown", (event) => {
    const currentIndex = options.indexOf(document.activeElement);
    if (currentIndex < 0) return;

    let nextIndex = currentIndex;
    if (event.key === "ArrowDown") nextIndex = (currentIndex + 1) % options.length;
    else if (event.key === "ArrowUp") {
      nextIndex = (currentIndex - 1 + options.length) % options.length;
    } else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = options.length - 1;
    else return;

    event.preventDefault();
    selectTheme(options[nextIndex], true);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) closePanel(true);
  });

  document.addEventListener("click", (event) => {
    if (!panel.hidden && !control.contains(event.target)) closePanel();
  });
})();
