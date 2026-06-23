import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizePage,
  normalizeSpeed,
  parseBilibiliUrl,
  videoIdFromUrl
} from "../extension/lib/bilibili.js";

test("parses a standard BV link and preserves a valid page", () => {
  const result = parseBilibiliUrl("https://www.bilibili.com/video/BV1xx411c7mD?p=3&utm_source=noise");
  assert.equal(result.kind, "video");
  assert.equal(result.id, "BV1xx411c7mD");
  assert.equal(result.page, 3);
  assert.equal(result.url, "https://www.bilibili.com/video/BV1xx411c7mD?p=3");
});

test("accepts links without a scheme", () => {
  const result = parseBilibiliUrl("bilibili.com/video/BV1xx411c7mD");
  assert.equal(result.url, "https://www.bilibili.com/video/BV1xx411c7mD");
});

test("accepts b23 short links for later resolution", () => {
  const result = parseBilibiliUrl("https://b23.tv/example");
  assert.equal(result.kind, "short");
});

test("rejects non-video and foreign links", () => {
  assert.throws(() => parseBilibiliUrl("https://www.bilibili.com/"), /standard Bilibili video link/);
  assert.throws(() => parseBilibiliUrl("https://example.com/video/BV1xx411c7mD"), /Only bilibili.com/);
});

test("normalizes invalid pages to page one", () => {
  assert.equal(normalizePage("-2"), 1);
  assert.equal(normalizePage("abc"), 1);
  assert.equal(normalizePage("5"), 5);
});

test("normalizes valid speeds and rejects unsafe values", () => {
  assert.equal(normalizeSpeed("2.345"), 2.35);
  assert.equal(normalizeSpeed("0.1"), 0.1);
  assert.equal(normalizeSpeed("16"), 16);
  assert.throws(() => normalizeSpeed("0.09"), /0.1x/);
  assert.throws(() => normalizeSpeed("16.1"), /16x/);
});

test("extracts AV and BV identifiers", () => {
  assert.equal(videoIdFromUrl("https://www.bilibili.com/video/av170001"), "av170001");
  assert.equal(videoIdFromUrl("https://www.bilibili.com/video/BV1xx411c7mD"), "BV1xx411c7mD");
  assert.equal(videoIdFromUrl("https://b23.tv/example"), null);
});
