(() => {
  const REQUEST_EVENT = "bili-focus:request-highest-quality";
  const RESULT_EVENT = "bili-focus:highest-quality-result";

  window.addEventListener(REQUEST_EVENT, async () => {
    const player = window.player;
    if (!player) {
      report({ ok: false, retry: true, reason: "player_unavailable" });
      return;
    }

    const qualities = getSupportedQualities(player);
    if (qualities.length === 0) {
      report({ ok: false, retry: true, reason: "quality_list_unavailable" });
      return;
    }

    const highest = Math.max(...qualities);

    try {
      if (typeof player.requestQuality === "function") {
        await player.requestQuality(highest, null);
      } else if (typeof player.setQuality === "function") {
        await player.setQuality(highest);
      } else if (typeof player.setPlaybackQuality === "function") {
        await player.setPlaybackQuality(highest);
      } else {
        report({ ok: false, retry: false, reason: "quality_method_unavailable" });
        return;
      }

      report({ ok: true, quality: highest });
    } catch {
      report({ ok: false, retry: true, reason: "quality_request_failed" });
    }
  });

  function getSupportedQualities(player) {
    const candidates = [];

    if (typeof player.getSupportedQualityList === "function") {
      try {
        candidates.push(...player.getSupportedQualityList());
      } catch {
        // The player may still be initializing.
      }
    }

    const playInfoQualities = window.__playinfo__?.data?.accept_quality;
    if (Array.isArray(playInfoQualities)) {
      candidates.push(...playInfoQualities);
    }

    return [...new Set(candidates.map((candidate) => {
      if (typeof candidate === "object" && candidate !== null) {
        return Number(
          candidate.quality ??
          candidate.qn ??
          candidate.value ??
          candidate.id
        );
      }
      return Number(candidate);
    }))]
      .filter((quality) => Number.isFinite(quality) && quality > 0);
  }

  function report(detail) {
    window.dispatchEvent(new CustomEvent(RESULT_EVENT, { detail }));
  }
})();
