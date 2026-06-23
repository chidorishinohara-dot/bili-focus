(() => {
  const state = {
    active: false,
    speed: 1.5,
    parts: [],
    currentPage: getCurrentPage(),
    root: null,
    video: null,
    playerCheckTimer: null,
    heartbeatTimer: null,
    escapeTimer: null,
    escapeStartedAt: 0,
    toastTimer: null,
    chromeTimer: null,
    progressTimer: null,
    qualityTimer: null,
    qualityAttempts: 0,
    qualityApplied: false
  };

  document.addEventListener("ended", stopAutoPlay, true);
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    handleMessage(message).then(sendResponse);
    return true;
  });

  chrome.runtime.sendMessage({ type: "CONTENT_READY" }).catch(() => {});

  async function handleMessage(message) {
    switch (message?.type) {
      case "ENABLE_FOCUS":
        await enableFocus();
        return { ok: true };
      case "SESSION_STATE":
        if (!message.active) {
          disableFocus();
        } else {
          updateHelperStatus(message.nativeConnected);
        }
        return { ok: true };
      case "NATIVE_STATE":
        updateNativeState(message);
        return { ok: true };
      default:
        return { ok: false };
    }
  }

  async function enableFocus() {
    if (state.active) {
      return;
    }

    state.active = true;
    document.documentElement.classList.add("bili-focus-active");
    state.speed = await loadSpeed();
    createUi();
    bindKeyboard();
    await loadParts();
    watchPlayer();

    state.heartbeatTimer = window.setInterval(() => {
      chrome.runtime.sendMessage({ type: "NATIVE_HEARTBEAT" }).catch(() => {});
    }, 5000);

    await chrome.runtime.sendMessage({ type: "FOCUS_UI_READY" });
  }

  function disableFocus() {
    if (!state.active) {
      return;
    }

    state.active = false;
    document.documentElement.classList.remove("bili-focus-active", "bili-focus-single");
    state.root?.remove();
    state.root = null;
    clearInterval(state.playerCheckTimer);
    clearInterval(state.heartbeatTimer);
    clearInterval(state.progressTimer);
    clearTimeout(state.chromeTimer);
    clearTimeout(state.qualityTimer);
    window.removeEventListener("bili-focus:highest-quality-result", onQualityResult);
    document.removeEventListener("mousemove", revealChrome);
    cancelEscapeExit();
    unbindKeyboard();
  }

  function createUi() {
    const root = document.createElement("div");
    root.id = "bili-focus-root";
    root.innerHTML = `
      <header class="bf-topbar bf-visible">
        <div class="bf-title">Loading video…</div>
        <label class="bf-speed">
          Speed
          <input type="number" min="0.1" max="16" step="0.1" inputmode="decimal" aria-label="Playback speed">
        </label>
        <button class="bf-exit" type="button">End focus</button>
      </header>
      <aside class="bf-parts" aria-label="Parts list" aria-hidden="true" hidden>
        <div class="bf-parts-header">
          <span>Parts</span>
          <button class="bf-parts-close" type="button" aria-label="Close parts">Close</button>
        </div>
        <div class="bf-parts-list"></div>
      </aside>
      <div class="bf-progress">
        <input type="range" min="0" max="1000" value="0" step="1" aria-label="Video progress">
        <div class="bf-progress-meta" aria-live="off">
          <span class="bf-time-played">0:00 played</span>
          <span class="bf-time-left">0:00 left</span>
          <span class="bf-percent">0%</span>
        </div>
      </div>
      <div class="bf-toast" role="status" aria-live="polite"></div>
      <div class="bf-escape" aria-hidden="true">
        <div class="bf-escape-card">
          <strong>Hold Esc for 0.5 seconds to exit</strong>
          <div class="bf-escape-track"><div class="bf-escape-fill"></div></div>
        </div>
      </div>
    `;
    document.documentElement.appendChild(root);
    state.root = root;

    const speedInput = root.querySelector(".bf-speed input");
    speedInput.value = String(state.speed);
    speedInput.addEventListener("change", () => setSpeed(speedInput.value));
    speedInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        speedInput.blur();
      }
    });

    root.querySelector(".bf-exit").addEventListener("click", () => requestExit("manual"));
    root.querySelector(".bf-parts-close").addEventListener("click", closeParts);
    root.querySelector(".bf-progress input").addEventListener("input", seekFromProgress);
    root.querySelector(".bf-progress input").addEventListener("change", seekFromProgress);
    document.addEventListener("mousemove", revealChrome, { passive: true });
    window.addEventListener("bili-focus:highest-quality-result", onQualityResult);
    revealChrome();
  }

  async function loadParts() {
    try {
      const response = await chrome.runtime.sendMessage({
        type: "GET_PARTS",
        url: location.href
      });
      if (!response?.ok) {
        throw new Error(response?.error || "Could not load the parts list");
      }

      state.parts = response.parts;
      state.root.querySelector(".bf-title").textContent = response.title || document.title;
      renderParts();
    } catch (error) {
      state.root.querySelector(".bf-title").textContent = document.title;
      document.documentElement.classList.add("bili-focus-single");
      showToast(`${error.message}. The player is still available.`);
    }
  }

  function renderParts() {
    const list = state.root.querySelector(".bf-parts-list");
    list.replaceChildren();

    if (state.parts.length <= 1) {
      document.documentElement.classList.add("bili-focus-single");
      state.root.querySelector(".bf-parts").hidden = true;
      return;
    }

    state.root.querySelector(".bf-parts").hidden = false;
    for (const part of state.parts) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "bf-part";
      button.setAttribute("aria-current", String(part.page === state.currentPage));
      button.innerHTML = `
        <span class="bf-part-number">P${part.page}</span>
        <span class="bf-part-title">${escapeHtml(part.title)}</span>
      `;
      button.addEventListener("click", () => switchPart(part.page));
      list.appendChild(button);
    }
  }

  function switchPart(page) {
    if (page === state.currentPage) {
      return;
    }

    const url = new URL(location.href);
    url.searchParams.set("p", String(page));
    location.assign(url.href);
  }

  function watchPlayer() {
    findAndConfigureVideo();
    state.playerCheckTimer = window.setInterval(findAndConfigureVideo, 1000);
  }

  function findAndConfigureVideo() {
    const player = document.querySelector("#bilibili-player, .bpx-player-container");
    const video = player?.querySelector("video") || document.querySelector("video");

    if (!player || !video) {
      showToast("Waiting for the Bilibili player…");
      return;
    }

    if (state.video !== video) {
      state.video = video;
      video.playbackRate = state.speed;
      video.defaultPlaybackRate = state.speed;
      video.addEventListener("loadedmetadata", applySpeed);
      video.addEventListener("loadedmetadata", requestHighestQuality);
      video.addEventListener("loadedmetadata", updateProgress);
      video.addEventListener("durationchange", updateProgress);
      video.addEventListener("timeupdate", updateProgress);
      video.addEventListener("ratechange", keepCustomSpeed);
      clearInterval(state.progressTimer);
      clearTimeout(state.qualityTimer);
      state.qualityAttempts = 0;
      state.qualityApplied = false;
      updateProgress();
      state.progressTimer = window.setInterval(updateProgress, 250);
      requestHighestQuality();
    }
  }

  function updateProgress() {
    if (!state.active || !state.root) {
      return;
    }

    const progress = state.root.querySelector(".bf-progress input");
    if (!progress) {
      return;
    }

    if (state.video && Number.isFinite(state.video.duration) && state.video.duration > 0) {
      const current = Math.max(0, state.video.currentTime);
      const remaining = Math.max(0, state.video.duration - current);
      const percentage = Math.min(100, Math.max(0, (current / state.video.duration) * 100));
      progress.value = String(Math.round(percentage * 10));
      progress.style.background = `linear-gradient(to right, #fff 0%, #fff ${percentage}%, rgba(255, 255, 255, 0.28) ${percentage}%, rgba(255, 255, 255, 0.28) 100%)`;
      state.root.querySelector(".bf-time-played").textContent = `${formatTime(current)} played`;
      state.root.querySelector(".bf-time-left").textContent = `${formatTime(remaining)} left`;
      state.root.querySelector(".bf-percent").textContent = `${Math.round(percentage)}%`;
    }
  }

  function seekFromProgress(event) {
    if (!state.video || !Number.isFinite(state.video.duration)) {
      return;
    }
    state.video.currentTime = (Number(event.target.value) / 1000) * state.video.duration;
  }

  function formatTime(totalSeconds) {
    const seconds = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainder = seconds % 60;

    if (hours > 0) {
      return `${hours}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
    }
    return `${minutes}:${String(remainder).padStart(2, "0")}`;
  }

  function requestHighestQuality() {
    if (!state.active || state.qualityApplied || state.qualityAttempts >= 10) {
      return;
    }

    state.qualityAttempts += 1;
    window.dispatchEvent(new CustomEvent("bili-focus:request-highest-quality"));
    clearTimeout(state.qualityTimer);
    state.qualityTimer = window.setTimeout(requestHighestQuality, 1000);
  }

  function onQualityResult(event) {
    clearTimeout(state.qualityTimer);
    if (event.detail?.ok) {
      state.qualityApplied = true;
      return;
    }

    if (event.detail?.retry !== false && state.qualityAttempts < 10) {
      state.qualityTimer = window.setTimeout(requestHighestQuality, 1000);
    }
  }

  function revealChrome(event) {
    const topbar = state.root?.querySelector(".bf-topbar");
    if (!topbar) {
      return;
    }

    if (event && event.clientY > 110 && !topbar.matches(":hover")) {
      return;
    }

    topbar.classList.add("bf-visible");
    clearTimeout(state.chromeTimer);
    state.chromeTimer = window.setTimeout(() => {
      if (!topbar.matches(":hover") && !state.root.querySelector(".bf-parts").classList.contains("bf-open")) {
        topbar.classList.remove("bf-visible");
      }
    }, 1800);
  }

  function closeParts() {
    const panel = state.root.querySelector(".bf-parts");
    panel.classList.remove("bf-open");
    panel.setAttribute("aria-hidden", "true");
  }

  function applySpeed() {
    if (state.video) {
      state.video.playbackRate = state.speed;
      state.video.defaultPlaybackRate = state.speed;
    }
  }

  function keepCustomSpeed() {
    if (!state.video || Math.abs(state.video.playbackRate - state.speed) < 0.01) {
      return;
    }
    state.video.playbackRate = state.speed;
  }

  async function setSpeed(rawValue) {
    const speed = Number.parseFloat(rawValue);
    const input = state.root.querySelector(".bf-speed input");

    if (!Number.isFinite(speed) || speed < 0.1 || speed > 16) {
      input.value = String(state.speed);
      showToast("Playback speed must be between 0.1x and 16x");
      return;
    }

    state.speed = Math.round(speed * 100) / 100;
    input.value = String(state.speed);
    await chrome.storage.local.set({ playbackSpeed: state.speed });
    applySpeed();
    showToast(`Speed set to ${state.speed}x`);
  }

  async function loadSpeed() {
    const result = await chrome.storage.local.get("playbackSpeed");
    const speed = Number(result.playbackSpeed);
    return Number.isFinite(speed) && speed >= 0.1 && speed <= 16 ? speed : 1.5;
  }

  function stopAutoPlay(event) {
    if (!state.active || !(event.target instanceof HTMLVideoElement)) {
      return;
    }
    event.stopImmediatePropagation();
    event.target.pause();
    showToast("Playback finished. Focus mode stays active until you end it.");
  }

  function bindKeyboard() {
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", cancelEscapeExit);
  }

  function unbindKeyboard() {
    document.removeEventListener("keydown", onKeyDown, true);
    document.removeEventListener("keyup", onKeyUp, true);
    window.removeEventListener("blur", cancelEscapeExit);
  }

  function onKeyDown(event) {
    if (event.key !== "Escape" || event.repeat || isTyping(event.target)) {
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();
    state.escapeStartedAt = performance.now();
    const overlay = state.root.querySelector(".bf-escape");
    const fill = state.root.querySelector(".bf-escape-fill");
    overlay.classList.add("bf-show");

    state.escapeTimer = window.setInterval(() => {
      const progress = Math.min((performance.now() - state.escapeStartedAt) / 500, 1);
      fill.style.width = `${progress * 100}%`;
      if (progress >= 1) {
        cancelEscapeExit();
        requestExit("emergency_escape");
      }
    }, 40);
  }

  function onKeyUp(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelEscapeExit();
    }
  }

  function cancelEscapeExit() {
    clearInterval(state.escapeTimer);
    state.escapeTimer = null;
    if (!state.root) {
      return;
    }
    state.root.querySelector(".bf-escape")?.classList.remove("bf-show");
    const fill = state.root.querySelector(".bf-escape-fill");
    if (fill) {
      fill.style.width = "0";
    }
  }

  function requestExit(reason) {
    chrome.runtime.sendMessage({ type: "END_FOCUS", reason }).catch(() => {
      disableFocus();
    });
  }

  function updateHelperStatus(connected) {
    if (!connected) {
      showToast("Windows helper is offline. Clean view and fullscreen still work.");
    }
  }

  function updateNativeState(message) {
    updateHelperStatus(message.nativeConnected !== false);
    if (message.status === "refocused") {
      showToast("Returned to the focus video");
    }
    if (message.status === "helper_disconnected") {
      showToast("Windows helper disconnected. Automatic refocus is unavailable.");
    }
  }

  function showToast(text) {
    const toast = state.root?.querySelector(".bf-toast");
    if (!toast || toast.textContent === text && toast.classList.contains("bf-show")) {
      return;
    }

    toast.textContent = text;
    toast.classList.add("bf-show");
    clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => toast.classList.remove("bf-show"), 2600);
  }

  function getCurrentPage() {
    const page = Number.parseInt(new URL(location.href).searchParams.get("p") || "1", 10);
    return Number.isInteger(page) && page > 0 ? page : 1;
  }

  function isTyping(target) {
    return target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target?.isContentEditable;
  }

  function escapeHtml(value) {
    const element = document.createElement("span");
    element.textContent = value;
    return element.innerHTML;
  }

  function escapeAttribute(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll('"', "&quot;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  }
})();
