(() => {
  "use strict";

  const STORAGE_KEY = "yelupg.translation-lab.v1";
  const BACKUP_KEY = `${STORAGE_KEY}.pre-sync-backup`;
  const CODE_PREFIX = "YL-SYNC-1";
  const SYNC_FORMAT = "yelupg.translation-lab.sync";
  const MAX_CODE_LENGTH = 2_000_000;

  const elements = {
    open: document.querySelector("#openSyncDialog"),
    dialog: document.querySelector("#syncDialog"),
    close: document.querySelector("#closeSyncDialog"),
    generate: document.querySelector("#generateSyncCode"),
    copy: document.querySelector("#copySyncCode"),
    restore: document.querySelector("#restoreSyncCode"),
    confirmPanel: document.querySelector("#syncConfirmPanel"),
    confirmText: document.querySelector("#syncConfirmText"),
    confirmRestore: document.querySelector("#confirmSyncRestore"),
    cancelRestore: document.querySelector("#cancelSyncRestore"),
    output: document.querySelector("#syncCodeOutput"),
    input: document.querySelector("#syncCodeInput"),
    generateStatus: document.querySelector("#syncGenerateStatus"),
    restoreStatus: document.querySelector("#syncRestoreStatus")
  };

  if (!elements.open || !elements.dialog) return;

  let pendingRestore = null;

  function setStatus(element, message, kind = "") {
    element.textContent = message;
    element.classList.toggle("is-error", kind === "error");
    element.classList.toggle("is-success", kind === "success");
  }

  function openDialog() {
    resetRestoreConfirmation();
    setStatus(elements.generateStatus, "");
    setStatus(elements.restoreStatus, "");
    if (typeof elements.dialog.showModal === "function") {
      elements.dialog.showModal();
    } else {
      elements.dialog.setAttribute("open", "");
    }
    window.setTimeout(() => elements.input.focus(), 40);
  }

  function closeDialog() {
    resetRestoreConfirmation();
    if (elements.dialog.open) elements.dialog.close();
    else elements.dialog.removeAttribute("open");
  }

  function resetRestoreConfirmation() {
    pendingRestore = null;
    elements.confirmPanel.hidden = true;
    elements.restore.hidden = false;
    elements.confirmRestore.disabled = false;
  }

  function validateState(candidate) {
    if (!candidate || !Array.isArray(candidate.tasks) || !candidate.tasks.length) {
      throw new Error("同步码中没有有效的练习数据");
    }

    const validTasks = candidate.tasks.filter(
      (task) => task && typeof task.prompt === "string" && task.prompt.trim()
    );
    if (!validTasks.length) {
      throw new Error("同步码中没有可恢复的题目");
    }

    return {
      taskCount: validTasks.length,
      historyCount: Array.isArray(candidate.history) ? candidate.history.length : 0
    };
  }

  function readCurrentState() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) throw new Error("当前设备还没有可备份的练习记录");
    const parsed = JSON.parse(raw);
    validateState(parsed);
    return parsed;
  }

  function bytesToBase64Url(bytes) {
    let binary = "";
    const chunkSize = 0x8000;
    for (let index = 0; index < bytes.length; index += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
    }
    return window
      .btoa(binary)
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/g, "");
  }

  function base64UrlToBytes(value) {
    let base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    base64 += "=".repeat((4 - (base64.length % 4)) % 4);
    const binary = window.atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return bytes;
  }

  function wrapCode(code) {
    return code.replace(/(.{96})/g, "$1\n").trim();
  }

  async function encodeState(currentState) {
    const payload = {
      format: SYNC_FORMAT,
      version: 1,
      exportedAt: new Date().toISOString(),
      state: currentState
    };
    const bytes = new TextEncoder().encode(JSON.stringify(payload));

    if ("CompressionStream" in window) {
      const compressed = await new Response(
        new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"))
      ).arrayBuffer();
      return wrapCode(
        `${CODE_PREFIX}.GZ.${bytesToBase64Url(new Uint8Array(compressed))}`
      );
    }

    return wrapCode(`${CODE_PREFIX}.J.${bytesToBase64Url(bytes)}`);
  }

  async function decodeCode(code) {
    const compact = code.replace(/\s+/g, "");
    if (compact.length > MAX_CODE_LENGTH) {
      throw new Error("同步码过长，请确认内容完整后重试");
    }
    if (!compact.startsWith(`${CODE_PREFIX}.`)) {
      throw new Error("这不是有效的译练室同步码");
    }

    const body = compact.slice(CODE_PREFIX.length + 1);
    const separator = body.indexOf(".");
    if (separator < 1) throw new Error("同步码格式不完整");

    const mode = body.slice(0, separator);
    const encoded = body.slice(separator + 1);
    if (!encoded) throw new Error("同步码内容为空");

    let bytes = base64UrlToBytes(encoded);
    if (mode === "GZ") {
      if (!("DecompressionStream" in window)) {
        throw new Error("当前浏览器不支持压缩同步码，请升级浏览器");
      }
      bytes = new Uint8Array(
        await new Response(
          new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))
        ).arrayBuffer()
      );
    } else if (mode !== "J") {
      throw new Error("当前同步码版本不受支持");
    }

    const payload = JSON.parse(new TextDecoder().decode(bytes));
    if (!payload || payload.format !== SYNC_FORMAT || !payload.state) {
      throw new Error("同步码数据校验失败");
    }
    validateState(payload.state);
    return payload;
  }

  async function generateSyncCode() {
    elements.generate.disabled = true;
    elements.copy.disabled = true;
    setStatus(elements.generateStatus, "正在生成...");
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 320));
      const currentState = readCurrentState();
      const code = await encodeState(currentState);
      elements.output.value = code;
      elements.copy.disabled = false;
      const sizeKb = Math.max(1, Math.round(code.length / 1024));
      setStatus(
        elements.generateStatus,
        `同步码已生成，约 ${sizeKb} KB。请妥善保存。`,
        "success"
      );
    } catch (error) {
      elements.output.value = "";
      setStatus(elements.generateStatus, error.message, "error");
    } finally {
      elements.generate.disabled = false;
    }
  }

  async function copySyncCode() {
    const code = elements.output.value;
    if (!code) return;

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(code);
      } else {
        elements.output.focus();
        elements.output.select();
        if (!document.execCommand("copy")) throw new Error("copy failed");
      }
      setStatus(elements.generateStatus, "已复制到剪贴板", "success");
    } catch {
      elements.output.focus();
      elements.output.select();
      setStatus(elements.generateStatus, "已选中，请手动复制", "error");
    }
  }

  async function restoreSyncCode() {
    const code = elements.input.value.trim();
    if (!code) {
      setStatus(elements.restoreStatus, "请先粘贴同步码", "error");
      elements.input.focus();
      return;
    }

    elements.restore.disabled = true;
    setStatus(elements.restoreStatus, "正在读取...");
    try {
      const payload = await decodeCode(code);
      const summary = validateState(payload.state);
      pendingRestore = payload;
      elements.restore.hidden = true;
      elements.confirmPanel.hidden = false;
      elements.confirmText.textContent =
        `同步码中有 ${summary.taskCount} 句练习和 ${summary.historyCount} 条历史记录。` +
        "继续会覆盖当前设备上的练习数据。";
      setStatus(elements.restoreStatus, "请确认是否覆盖当前设备");
    } catch (error) {
      setStatus(elements.restoreStatus, error.message, "error");
    } finally {
      window.setTimeout(() => {
        elements.restore.disabled = false;
      }, 300);
    }
  }

  function confirmRestore() {
    if (!pendingRestore) return;

    elements.confirmRestore.disabled = true;
    setStatus(elements.restoreStatus, "正在恢复...");
    try {
      const previous = localStorage.getItem(STORAGE_KEY);
      if (previous) localStorage.setItem(BACKUP_KEY, previous);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(pendingRestore.state));
      setStatus(elements.restoreStatus, "恢复成功，正在重新载入...", "success");
      window.setTimeout(() => window.location.reload(), 180);
    } catch (error) {
      elements.confirmRestore.disabled = false;
      setStatus(elements.restoreStatus, error.message, "error");
    }
  }

  function cancelRestore() {
    resetRestoreConfirmation();
    setStatus(elements.restoreStatus, "已取消恢复");
  }

  elements.open.addEventListener("click", openDialog);
  elements.close.addEventListener("click", closeDialog);
  elements.generate.addEventListener("click", generateSyncCode);
  elements.copy.addEventListener("click", copySyncCode);
  elements.restore.addEventListener("click", restoreSyncCode);
  elements.confirmRestore.addEventListener("click", confirmRestore);
  elements.cancelRestore.addEventListener("click", cancelRestore);
  elements.input.addEventListener("input", () => {
    if (pendingRestore) resetRestoreConfirmation();
    setStatus(elements.restoreStatus, "");
  });
  elements.dialog.addEventListener("click", (event) => {
    if (event.target === elements.dialog) closeDialog();
  });
})();
