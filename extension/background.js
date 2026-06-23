import { parseBilibiliUrl, videoIdFromUrl } from "./lib/bilibili.js";

const NATIVE_HOST = "com.bilifocus.helper";
const sessions = new Map();
let nativePort = null;

chrome.runtime.onInstalled.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL("start.html") });
});

chrome.action.onClicked.addListener((tab) => {
  startFromAction(tab).catch(() => {
    chrome.tabs.create({ url: chrome.runtime.getURL("start.html") });
  });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender)
    .then(sendResponse)
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (sessions.has(tabId)) {
    endSession(tabId, "tab_closed");
  }
});

chrome.windows.onBoundsChanged.addListener(async (window) => {
  const session = [...sessions.values()].find((item) => item.windowId === window.id);
  if (!session || session.ending || window.state === "fullscreen") {
    return;
  }

  try {
    await chrome.windows.update(window.id, { state: "fullscreen", focused: true });
  } catch {
    // The window may be closing.
  }
});

async function handleMessage(message, sender) {
  switch (message?.type) {
    case "START_FROM_URL":
      return startFromUrl(message.url, sender.tab);
    case "CONTENT_READY":
      return contentReady(sender.tab);
    case "FOCUS_UI_READY":
      return focusUiReady(sender.tab);
    case "END_FOCUS":
      await endSession(sender.tab?.id, message.reason || "manual");
      return { ok: true };
    case "GET_PARTS":
      return getParts(message.url);
    case "NATIVE_HEARTBEAT":
      sendNative({ type: "heartbeat" });
      return { ok: true, nativeConnected: Boolean(nativePort) };
    default:
      return { ok: false, error: "Unknown action" };
  }
}

async function startFromAction(tab) {
  if (!tab?.id || !tab.url) {
    await chrome.tabs.create({ url: chrome.runtime.getURL("start.html") });
    return;
  }

  try {
    const parsed = parseBilibiliUrl(tab.url);
    if (parsed.kind !== "video") {
      throw new Error("Not a video page");
    }
  } catch {
    await chrome.tabs.create({ url: chrome.runtime.getURL("start.html") });
    return;
  }

  if (sessions.has(tab.id)) {
    await chrome.tabs.sendMessage(tab.id, { type: "ENABLE_FOCUS" }).catch(() => {});
    return;
  }

  const sourceWindow = await chrome.windows.get(tab.windowId);
  sessions.set(tab.id, createSession(tab, sourceWindow));

  try {
    await chrome.tabs.sendMessage(tab.id, { type: "ENABLE_FOCUS" });
  } catch (error) {
    sessions.delete(tab.id);
    throw error;
  }
}

async function startFromUrl(rawUrl, sourceTab) {
  const parsed = parseBilibiliUrl(rawUrl);
  let targetUrl = parsed.url;

  if (parsed.kind === "short") {
    const response = await fetch(parsed.url, { redirect: "follow" });
    if (!response.ok) {
      throw new Error("The short link could not be resolved");
    }
    targetUrl = parseBilibiliUrl(response.url).url;
  }

  const currentWindow = await chrome.windows.getCurrent();
  const sourceWindow = await chrome.windows.get(currentWindow.id);
  const targetTab = sourceTab?.id
    ? sourceTab
    : await chrome.tabs.create({ url: "about:blank", active: true });

  sessions.set(targetTab.id, createSession(targetTab, sourceWindow));

  try {
    await chrome.tabs.update(targetTab.id, { url: targetUrl, active: true });
  } catch (error) {
    sessions.delete(targetTab.id);
    throw error;
  }

  return { ok: true };
}

function createSession(tab, sourceWindow) {
  return {
    tabId: tab.id,
    windowId: tab.windowId,
    originalWindow: {
      state: sourceWindow.state,
      left: sourceWindow.left,
      top: sourceWindow.top,
      width: sourceWindow.width,
      height: sourceWindow.height
    },
    pending: true,
    ending: false
  };
}

async function contentReady(tab) {
  const session = tab?.id ? sessions.get(tab.id) : null;
  if (!session) {
    return { ok: true, focus: false };
  }

  await chrome.tabs.sendMessage(tab.id, { type: "ENABLE_FOCUS" });
  return { ok: true, focus: true };
}

async function focusUiReady(tab) {
  const session = tab?.id ? sessions.get(tab.id) : null;
  if (!session) {
    return { ok: false, error: "The focus session no longer exists" };
  }

  session.pending = false;
  await chrome.windows.update(session.windowId, { state: "fullscreen", focused: true });
  const nativeConnected = connectNative();

  if (nativeConnected) {
    sendNative({
      type: "start_session",
      windowId: session.windowId,
      tabId: session.tabId
    });
  }

  await chrome.tabs.sendMessage(tab.id, {
    type: "SESSION_STATE",
    active: true,
    nativeConnected
  });

  return { ok: true, nativeConnected };
}

async function endSession(tabId, reason) {
  const session = sessions.get(tabId);
  if (!session || session.ending) {
    return;
  }

  session.ending = true;
  sendNative({ type: "end_session", reason });

  try {
    await chrome.tabs.sendMessage(tabId, {
      type: "SESSION_STATE",
      active: false,
      reason
    });
  } catch {
    // The tab may already be gone.
  }

  try {
    const original = session.originalWindow;
    await chrome.windows.update(session.windowId, { state: original.state || "normal" });
    if (original.state === "normal") {
      await chrome.windows.update(session.windowId, {
        left: original.left,
        top: original.top,
        width: original.width,
        height: original.height,
        focused: true
      });
    }
  } catch {
    // The window may already be gone.
  }

  sessions.delete(tabId);
}

async function getParts(rawUrl) {
  const id = videoIdFromUrl(rawUrl);
  if (!id) {
    return { ok: false, parts: [] };
  }

  const query = id.toLowerCase().startsWith("av")
    ? `aid=${encodeURIComponent(id.slice(2))}`
    : `bvid=${encodeURIComponent(id)}`;
  const response = await fetch(`https://api.bilibili.com/x/web-interface/view?${query}`);

  if (!response.ok) {
    throw new Error("Could not load the parts list");
  }

  const payload = await response.json();
  if (payload.code !== 0 || !Array.isArray(payload.data?.pages)) {
    throw new Error(payload.message || "Could not load the parts list");
  }

  return {
    ok: true,
    title: payload.data.title || "",
    parts: payload.data.pages.map((item) => ({
      page: item.page,
      title: item.part || `Part ${item.page}`,
      duration: item.duration || 0
    }))
  };
}

function connectNative() {
  if (nativePort) {
    return true;
  }

  try {
    nativePort = chrome.runtime.connectNative(NATIVE_HOST);
    nativePort.onMessage.addListener((message) => {
      if (message?.type !== "session_state") {
        return;
      }

      for (const session of sessions.values()) {
        chrome.tabs.sendMessage(session.tabId, {
          type: "NATIVE_STATE",
          ...message
        }).catch(() => {});
      }
    });
    nativePort.onDisconnect.addListener(() => {
      nativePort = null;
      for (const session of sessions.values()) {
        chrome.tabs.sendMessage(session.tabId, {
          type: "NATIVE_STATE",
          active: true,
          nativeConnected: false,
          status: "helper_disconnected"
        }).catch(() => {});
      }
    });
    return true;
  } catch {
    nativePort = null;
    return false;
  }
}

function sendNative(message) {
  try {
    nativePort?.postMessage(message);
  } catch {
    nativePort = null;
  }
}
