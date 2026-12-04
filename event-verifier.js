(function () {
  "use strict";

  const EVENT_TABLE_NAME = "event_participants_index";
  const CACHE_KEY = "pibox_event_participants_cache_v1";
  const CACHE_TTL_MS = 5 * 60 * 1000; // 5 menit agar ringan & tidak boros query

  function normalizeText(val) {
    return (val || "")
      .toString()
      .toLowerCase()
      .replace(/^@/, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function hammingDistanceHex(hashA, hashB) {
    if (!hashA || !hashB) return 999;
    const a = String(hashA).trim().toLowerCase();
    const b = String(hashB).trim().toLowerCase();
    if (a.length !== b.length || a.length === 0) return 999;

    let dist = 0;
    for (let i = 0; i < a.length; i++) {
      const nA = parseInt(a[i], 16);
      const nB = parseInt(b[i], 16);
      if (isNaN(nA) || isNaN(nB)) return 999;
      let xor = nA ^ nB;
      while (xor > 0) {
        dist += xor & 1;
        xor >>= 1;
      }
    }
    return dist;
  }

  function computeDHashFromImageElement(imgEl) {
    return new Promise((resolve) => {
      try {
        if (!imgEl || !imgEl.width || !imgEl.height) {
          resolve("");
          return;
        }
        const canvas = document.createElement("canvas");
        canvas.width = 9;
        canvas.height = 8;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          resolve("");
          return;
        }

        ctx.drawImage(imgEl, 0, 0, 9, 8);
        const pixels = ctx.getImageData(0, 0, 9, 8).data;

        const gray = new Array(72);
        for (let i = 0; i < 72; i++) {
          const idx = i * 4;
          gray[i] = 0.299 * pixels[idx] + 0.587 * pixels[idx + 1] + 0.114 * pixels[idx + 2];
        }

        let bits = "";
        for (let row = 0; row < 8; row++) {
          const rowOffset = row * 9;
          for (let col = 0; col < 8; col++) {
            bits += gray[rowOffset + col] > gray[rowOffset + col + 1] ? "1" : "0";
          }
        }

        let hexHash = "";
        for (let i = 0; i < 64; i += 4) {
          hexHash += parseInt(bits.slice(i, i + 4), 2).toString(16);
        }
        resolve(hexHash);
      } catch (_) {
        resolve("");
      }
    });
  }

  async function computeImageHashFromSource(source) {
    try {
      if (!source) return "";

      if (typeof HTMLImageElement !== "undefined" && source instanceof HTMLImageElement) {
        return await computeDHashFromImageElement(source);
      }

      if (typeof File !== "undefined" && source instanceof File) {
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(source);
        });
        return await computeImageHashFromSource(dataUrl);
      }

      if (typeof source === "string" && source.trim() !== "") {
        return await new Promise((resolve) => {
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = async () => {
            const h = await computeDHashFromImageElement(img);
            resolve(h);
          };
          img.onerror = () => resolve("");
          img.src = source;
        });
      }

      return "";
    } catch (_) {
      return "";
    }
  }

  function readParticipantsCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.rows)) return null;
      if (Date.now() - (parsed.savedAt || 0) > CACHE_TTL_MS) return null;
      return parsed.rows;
    } catch (_) {
      return null;
    }
  }

  function writeParticipantsCache(rows) {
    try {
      localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({
          rows: Array.isArray(rows) ? rows : [],
          savedAt: Date.now()
        })
      );
    } catch (_) {}
  }

  async function loadEventParticipants(forceRefresh = false) {
    if (!forceRefresh) {
      const cached = readParticipantsCache();
      if (cached) return cached;
    }

    const client =
      window.supabaseClient ||
      (typeof supabaseClient !== "undefined" ? supabaseClient : null);

    if (!client) {
      return readParticipantsCache() || [];
    }

    try {
      const { data, error } = await client
        .from(EVENT_TABLE_NAME)
        .select("id, event_code, event_batch, creator_username, nft_title, image_phash, thumbnail_url")
        .order("id", { ascending: true })
        .limit(2000);

      if (error || !Array.isArray(data)) {
        return readParticipantsCache() || [];
      }
      writeParticipantsCache(data);
      return data;
    } catch (_) {
      return readParticipantsCache() || [];
    }
  }

  async function verifyEventAsset(options = {}) {
    const fallbackResult = {
      matched: false,
      decision: "no_match", // "auto_verified" | "needs_review" | "no_match"
      eventCode: "",
      eventBatch: "",
      imageHash: "",
      distance: 999,
      matchedParticipant: null
    };

    try {
      const { imageSource, sellerUsername = "", title = "", forceRefresh = false } = options;
      const computedHash = await computeImageHashFromSource(imageSource);
      const participants = await loadEventParticipants(forceRefresh);

      if (!Array.isArray(participants) || participants.length === 0) {
        return { ...fallbackResult, imageHash: computedHash };
      }

      const normSeller = normalizeText(sellerUsername);
      const normTitle = normalizeText(title);

      let bestMatch = null;
      let bestDistance = 999;

      for (let i = 0; i < participants.length; i++) {
        const row = participants[i];
        if (!row || !row.image_phash || !computedHash) continue;

        const dist = hammingDistanceHex(computedHash, row.image_phash);
        if (dist < bestDistance) {
          bestDistance = dist;
          bestMatch = row;
        }
      }

      // Ambang batas dHash 64-bit: <= 8 sangat mirip, 9..13 mirip/kompresi/crop
      if (bestMatch && bestDistance <= 13) {
        const rowCreator = normalizeText(bestMatch.creator_username);
        const rowTitle = normalizeText(bestMatch.nft_title);
        const creatorMatches = Boolean(normSeller && rowCreator && normSeller === rowCreator);
        const titleMatches = Boolean(
          normTitle &&
            rowTitle &&
            (normTitle.includes(rowTitle) || rowTitle.includes(normTitle))
        );

        let decision = "needs_review";
        if (bestDistance <= 8 && (creatorMatches || titleMatches)) {
          decision = "auto_verified";
        } else if (bestDistance <= 5 && !normSeller) {
          decision = "auto_verified";
        }

        return {
          matched: true,
          decision,
          eventCode: bestMatch.event_code || "PiDay2026",
          eventBatch: bestMatch.event_batch || "",
          imageHash: computedHash,
          distance: bestDistance,
          matchedParticipant: bestMatch
        };
      }

      return { ...fallbackResult, imageHash: computedHash };
    } catch (_) {
      return fallbackResult;
    }
  }

  window.EventVerifierCore = {
    computeImageHashFromSource,
    loadEventParticipants,
    verifyEventAsset,
    clearCache: function () {
      try {
        localStorage.removeItem(CACHE_KEY);
      } catch (_) {}
    }
  };
})();
