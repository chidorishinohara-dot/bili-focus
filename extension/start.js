import { parseBilibiliUrl } from "./lib/bilibili.js";

const form = document.querySelector("#focus-form");
const input = document.querySelector("#video-url");
const error = document.querySelector("#error");
const submitButton = form.querySelector("button");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  error.textContent = "";

  try {
    const parsed = parseBilibiliUrl(input.value);
    submitButton.disabled = true;
    submitButton.textContent = "Opening…";

    const response = await chrome.runtime.sendMessage({
      type: "START_FROM_URL",
      url: parsed.url
    });

    if (!response?.ok) {
      throw new Error(response?.error || "Could not open this video");
    }
  } catch (exception) {
    error.textContent = exception.message;
    submitButton.disabled = false;
    submitButton.textContent = "Start focus";
  }
});
