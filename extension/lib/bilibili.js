const VIDEO_HOSTS = new Set(["www.bilibili.com", "bilibili.com"]);

export function parseBilibiliUrl(rawValue) {
  const value = String(rawValue ?? "").trim();
  if (!value) {
    throw new Error("Paste a Bilibili video link");
  }

  let url;
  try {
    url = new URL(value.startsWith("http") ? value : `https://${value}`);
  } catch {
    throw new Error("The link format is invalid");
  }

  const host = url.hostname.toLowerCase();
  if (host === "b23.tv") {
    return { kind: "short", url: url.href };
  }

  if (!VIDEO_HOSTS.has(host)) {
    throw new Error("Only bilibili.com and b23.tv links are supported");
  }

  const match = url.pathname.match(/^\/video\/(BV[0-9A-Za-z]+|av\d+)\/?$/i);
  if (!match) {
    throw new Error("Use a standard Bilibili video link");
  }

  const page = normalizePage(url.searchParams.get("p"));
  const canonical = new URL(`https://www.bilibili.com/video/${match[1]}`);
  if (page > 1) {
    canonical.searchParams.set("p", String(page));
  }

  return {
    kind: "video",
    id: match[1],
    page,
    url: canonical.href
  };
}

export function normalizePage(value) {
  const page = Number.parseInt(String(value ?? "1"), 10);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export function normalizeSpeed(value) {
  const speed = Number.parseFloat(String(value));
  if (!Number.isFinite(speed) || speed < 0.1 || speed > 16) {
    throw new Error("Playback speed must be between 0.1x and 16x");
  }
  return Math.round(speed * 100) / 100;
}

export function videoIdFromUrl(rawValue) {
  const parsed = parseBilibiliUrl(rawValue);
  if (parsed.kind !== "video") {
    return null;
  }
  return parsed.id;
}
