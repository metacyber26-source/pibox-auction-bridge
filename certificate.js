/**
 * certificate.js - Real-Time Certificate Data Binding & Chrome PDF Share Link Controller
 */

window.currentAuctionData = null;
window.currentEventCertificateData = null;

const CERTIFICATE_BASE_URL = "https://pibox-auction-bridge.vercel.app/certificate.html";
const DEFAULT_CERT_PRIMARY_SS = "277171.jpg";
const DEFAULT_CERT_EXTRA_SS = "277188.jpg";
let isSharingCertificateLink = false;

function normalizeCertUsername(rawUser) {
  return String(rawUser || "").replace(/^@+/, "").trim();
}

function extractAuctionRecordFromPayload(rawInput) {
  if (!rawInput) return null;
  if (Array.isArray(rawInput)) {
    return rawInput.find((row) => row && typeof row === "object" && !Array.isArray(row)) || null;
  }
  if (typeof rawInput === "object") {
    if (rawInput.auction && typeof rawInput.auction === "object") {
      return rawInput.auction;
    }
    if (rawInput.data && typeof rawInput.data === "object" && !Array.isArray(rawInput.data)) {
      return rawInput.data;
    }
    if (Array.isArray(rawInput.auctions)) {
      return rawInput.auctions.find((row) => row && typeof row === "object") || null;
    }
    return rawInput;
  }
  return null;
}

function normalizeCreatorHandle(rawHandle, fallbackUsername) {
  const candidate = String(rawHandle || "").trim();
  if (candidate) {
    const clean = candidate.replace(/^@+/, "").trim();
    if (clean) return `@${clean}`;
  }
  const fallbackClean = normalizeCertUsername(fallbackUsername);
  return fallbackClean ? `@${fallbackClean}` : "";
}

function readReleaseAssetCreatorCache(assetId) {
  try {
    const pendingRaw = localStorage.getItem("pibox_pending_gallery_release_v1");
    if (pendingRaw) {
      const parsedPending = JSON.parse(pendingRaw);
      const draft = parsedPending?.draftPayload || parsedPending;
      if (draft && (!assetId || !draft.id || String(draft.id) === String(assetId))) {
        return {
          creator_handle: draft.creator_handle || draft.creator_account || "",
          creator_account: draft.creator_account || draft.creator_handle || "",
          seller: draft.seller || "",
          onchain_time: draft.onchain_time || "",
          extra_image_url: draft.extra_image_url || ""
        };
      }
    }
  } catch (_) {}
  return null;
}

function readCachedAuctionRecord(assetId) {
  try {
    const releaseCreator = readReleaseAssetCreatorCache(assetId) || {};

    if (assetId) {
      const byIdRaw = localStorage.getItem(`pibox_cert_asset_${assetId}`);
      const byId = extractAuctionRecordFromPayload(byIdRaw ? JSON.parse(byIdRaw) : null);
      if (byId && (!byId.id || String(byId.id) === String(assetId))) {
        return { ...releaseCreator, ...byId };
      }
    }

    const activeRaw = localStorage.getItem("pibox_active_certificate_data");
    const active = extractAuctionRecordFromPayload(activeRaw ? JSON.parse(activeRaw) : null);
    if (active && (!assetId || !active.id || String(active.id) === String(assetId))) {
      return { ...releaseCreator, ...active };
    }

    const cacheRaw = localStorage.getItem("nusantara_cached_auctions");
    if (cacheRaw) {
      const parsedCache = JSON.parse(cacheRaw);
      const list = Array.isArray(parsedCache)
        ? parsedCache
        : Array.isArray(parsedCache?.auctions)
          ? parsedCache.auctions
          : [];
      if (assetId) {
        const hit = list.find((item) => item && String(item.id) === String(assetId));
        if (hit) return { ...releaseCreator, ...hit };
      } else if (list.length > 0) {
        return { ...releaseCreator, ...list[0] };
      }
    }
  } catch (_) {}
  return null;
}

function persistCertificateCache(record) {
  const cleanRecord = extractAuctionRecordFromPayload(record);
  if (!cleanRecord) return;
  try {
    localStorage.setItem("pibox_active_certificate_data", JSON.stringify(cleanRecord));
    if (cleanRecord.id) {
      localStorage.setItem(`pibox_cert_asset_${String(cleanRecord.id)}`, JSON.stringify(cleanRecord));
    }
  } catch (_) {}
}

function readModalCertificateFallback() {
  try {
    const modalEl =
      document.getElementById("certificateValidationModal") ||
      document.querySelector("[data-certificate-modal]") ||
      document.body;
    const text = String(modalEl?.innerText || "");
    if (!text) return {};

    const idMatch = text.match(/ID Aset:\s*([^\n]+)/i);
    const sellerMatch = text.match(/Penjual:\s*([^\n]+)/i);
    const winnerMatch = text.match(/Penawar Tertinggi:\s*([^\n]+)/i);
    const hashMatch = text.match(/Hash:\s*([^\n]+)/i);
    const titleEl = modalEl.querySelector(".cert-asset-title, #certModalAssetName, h2, h3");
    const titleText = String(titleEl?.textContent || "").trim();

    return {
      id: idMatch ? idMatch[1].replace(/\s+/g, "").trim() : "",
      title: titleText && !/SERTIFIKAT|NFT Global Market/i.test(titleText) ? titleText : "",
      seller: sellerMatch ? sellerMatch[1].trim() : "",
      highest_bidder: winnerMatch ? winnerMatch[1].trim() : "",
      hash: hashMatch ? hashMatch[1].replace(/\s+/g, "").trim() : ""
    };
  } catch (_) {
    return {};
  }
}

function getActiveCertificatePayload(overrideRecord = null) {
  const urlParams = new URLSearchParams(window.location.search);
  const queryId = String(urlParams.get("id") || "").trim();
  const baseRecord =
    extractAuctionRecordFromPayload(overrideRecord) ||
    window.currentAuctionData ||
    window.currentEventCertificateData ||
    {};
  const targetId = String(baseRecord.id || queryId || "").trim();
  const cachedRecord = readCachedAuctionRecord(targetId) || {};
  const modalFallback = readModalCertificateFallback();

  return {
    ...modalFallback,
    ...cachedRecord,
    ...baseRecord,
    id: String(baseRecord.id || cachedRecord.id || modalFallback.id || queryId || "").trim()
  };
}

function syncShareLinkButtons() {
  const buttons = document.querySelectorAll(
    "#openSaveHtmlBtn, #btnOpenHtml, [data-action='open-save-html'], [data-action='share-certificate-link'], button"
  );

  buttons.forEach((btn) => {
    if (!btn || !(btn instanceof HTMLElement)) return;
    const labelText = String(btn.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
    const isHtmlBtn =
      btn.id === "openSaveHtmlBtn" ||
      btn.id === "btnOpenHtml" ||
      btn.getAttribute("data-action") === "open-save-html" ||
      labelText.includes("buka / simpan html") ||
      labelText.includes("buka/simpan html");

    if (isHtmlBtn) {
      btn.setAttribute("data-action", "share-certificate-link");
      btn.setAttribute("type", "button");
      btn.innerHTML = "<span>🔗</span><span>Berbagi Link</span>";
      btn.onclick = (event) => {
        event.preventDefault();
        shareChromeCertificatePdfLink(btn, window.currentAuctionData || null);
      };
    }
  });
}

function applyCertificatePreviewBackground(imgEl, targetUrl, fallbackUrl) {
  if (!imgEl) return;
  const primaryUrl = String(targetUrl || "").trim() || fallbackUrl;
  const safeFallback = String(fallbackUrl || "").trim();

  imgEl.style.backgroundImage = "none";
  imgEl.style.backgroundColor = "#ffffff";

  imgEl.onerror = () => {
    if (safeFallback && imgEl.getAttribute("src") !== safeFallback) {
      imgEl.src = safeFallback;
    }
  };

  if (imgEl.getAttribute("src") !== primaryUrl) {
    imgEl.src = primaryUrl;
  }
  imgEl.style.display = "block";
}


function updateCertificateUI(data) {
  const record = extractAuctionRecordFromPayload(data);
  if (!record) return;

  const targetId = String(record.id || new URLSearchParams(window.location.search).get("id") || "").trim();
  const cachedFallback = readCachedAuctionRecord(targetId) || {};

  const resolvedPrice =
    record.highest_bid ??
    record.highestBid ??
    record.current_bid ??
    record.currentBid ??
    record.bid_amount ??
    record.bidAmount ??
    record.closing_price ??
    record.closingPrice ??
    record.reserve_price ??
    record.reservePrice ??
    cachedFallback.highest_bid ??
    cachedFallback.reserve_price ??
    "-";

  const resolvedWinner =
    record.highest_bidder ||
    record.highestBidder ||
    record.winner ||
    record.winner_username ||
    record.winnerUsername ||
    record.bidder ||
    record.bidder_username ||
    cachedFallback.highest_bidder ||
    cachedFallback.winner ||
    "-";

  const resolvedSeller =
    record.seller ||
    record.seller_username ||
    record.sellerUsername ||
    record.owner ||
    cachedFallback.seller ||
    "-";

  const resolvedCreator = normalizeCreatorHandle(
    record.creator_handle ||
      record.creatorHandle ||
      record.creator_account ||
      record.creatorAccount ||
      record.creator ||
      cachedFallback.creator_handle ||
      cachedFallback.creator_account ||
      cachedFallback.creator,
    resolvedSeller
  );

  const resolvedTxId =
    record.hash ||
    record.tx_id ||
    record.txId ||
    record.tx_hash ||
    record.txHash ||
    record.transaction_id ||
    record.transactionId ||
    cachedFallback.hash ||
    cachedFallback.tx_id ||
    "-";

  function formatCertificateUtcTimestamp(rawTimestamp) {
  if (rawTimestamp === null || rawTimestamp === undefined) return "";
  const rawStr = String(rawTimestamp).trim();
  if (!rawStr || rawStr === "-") return "";

  if (/^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}/.test(rawStr)) {
    return rawStr.replace("T", " ").replace(/Z$/i, "").substring(0, 19) + " UTC";
  }

  const parsedDate = new Date(rawStr);
  if (!Number.isNaN(parsedDate.getTime())) {
    const isoUtc = parsedDate.toISOString();
    return isoUtc.replace("T", " ").replace(/\.\d{3}Z$/, "") + " UTC";
  }

  return rawStr.endsWith("UTC") ? rawStr : `${rawStr} UTC`;
}

function extractOnchainTimestampFromExtraImage(record, cachedFallback) {
  const extraRef = String(
    record?.extra_image_url ||
      record?.extra_ss_url ||
      cachedFallback?.extra_image_url ||
      cachedFallback?.extra_ss_url ||
      ""
  ).trim();
  if (!extraRef) return "";

  const decodedRef = decodeURIComponent(extraRef);
  const tsMatch = decodedRef.match(/(\d{4}-\d{2}-\d{2})[T_\s](\d{2}:\d{2}:\d{2})/);
  if (tsMatch) {
    return `${tsMatch[1]} ${tsMatch[2]} UTC`;
  }
  return "";
}

function resolveOnchainTimestamp(record, cachedFallback) {
  const explicitCandidates = [
    record?.onchain_time,
    record?.onchainTime,
    record?.on_chain_time,
    record?.onChainTime,
    record?.extra_onchain_time,
    record?.extraOnchainTime,
    record?.minted_at,
    record?.mintedAt,
    record?.tx_time,
    record?.txTime,
    record?.block_time,
    record?.blockTime,
    cachedFallback?.onchain_time,
    cachedFallback?.onchainTime,
    cachedFallback?.on_chain_time,
    cachedFallback?.onChainTime,
    cachedFallback?.extra_onchain_time,
    cachedFallback?.extraOnchainTime,
    cachedFallback?.minted_at,
    cachedFallback?.mintedAt,
    cachedFallback?.tx_time,
    cachedFallback?.txTime,
    cachedFallback?.block_time,
    cachedFallback?.blockTime
  ];

  for (const candidate of explicitCandidates) {
    const formatted = formatCertificateUtcTimestamp(candidate);
    if (formatted) return formatted;
  }

  return extractOnchainTimestampFromExtraImage(record, cachedFallback);
}

  for (const candidate of candidates) {
    const formatted = formatCertificateUtcTimestamp(candidate);
    if (formatted) return formatted;
  }

  return "";
}


  const resolvedTime =
    record.closed_at ||
    record.closedAt ||
    record.closing_time ||
    record.closingTime ||
    record.updated_at ||
    record.updatedAt ||
    record.created_at ||
    record.createdAt ||
    cachedFallback.created_at ||
    "";

  const resolvedPrimaryImageUrl =
    record.primary_image_url ||
    record.image_url ||
    record.imageUrl ||
    cachedFallback.primary_image_url ||
    cachedFallback.image_url ||
    DEFAULT_CERT_PRIMARY_SS;

  const resolvedExtraImageUrl =
    record.extra_image_url ||
    record.extra_ss_url ||
    cachedFallback.extra_image_url ||
    cachedFallback.extra_ss_url ||
    DEFAULT_CERT_EXTRA_SS;

  const resolvedOnchainTime = resolveOnchainTimestamp(record, cachedFallback);

  const mergedData = {
    ...cachedFallback,
    ...record,
    id: targetId,
    title: record.title || record.asset_name || record.assetName || record.name || cachedFallback.title || "-",
    hash: resolvedTxId,
    onchain_time: resolvedOnchainTime,

    seller: resolvedSeller,
    creator_handle: resolvedCreator,
    creator_account: resolvedCreator,
    highest_bidder: resolvedWinner,
    highest_bid: resolvedPrice,
    created_at: resolvedTime,
    image_url: resolvedPrimaryImageUrl,
    primary_image_url: resolvedPrimaryImageUrl,
    extra_image_url: resolvedExtraImageUrl
  };

  window.currentAuctionData = mergedData;
  window.currentEventCertificateData = mergedData;
  persistCertificateCache(mergedData);

  const shortId = mergedData.id
    ? String(mergedData.id).replace(/[^a-zA-Z0-9]/g, "").substring(0, 6).toUpperCase() || "NFT-GM"
    : "NFT-GM";

  const refElem = document.getElementById("ref-number");
  const assetElem = document.getElementById("asset-name");
  const txElem = document.getElementById("tx-id");
  const onchainElem = document.getElementById("onchain-time");
  const priceElem = document.getElementById("closing-price");
  const closingElem = document.getElementById("closing-time");
  const sellerElem = document.getElementById("seller-username");
  const creatorElem = document.getElementById("creator-username");
  const winnerElem = document.getElementById("winner-username");

  if (refElem) refElem.innerText = `NFT-GM/AUC-CERT/2026/12/${shortId}`;
  if (assetElem) assetElem.innerText = mergedData.title || "-";
  if (txElem) txElem.innerText = mergedData.hash || "-";

  const formattedTime = mergedData.created_at
    ? String(mergedData.created_at).replace("T", " ").replace("Z", "").substring(0, 19) + " UTC"
    : "-";

  const normalizedOnchainTime = formatCertificateUtcTimestamp(mergedData.onchain_time);
  const displayOnchainTime =
    normalizedOnchainTime ||
    (formattedTime !== "-" ? formattedTime : formatCertificateUtcTimestamp(new Date().toISOString()));

  mergedData.onchain_time = displayOnchainTime;

  if (onchainElem) onchainElem.innerText = displayOnchainTime;

  if (closingElem) closingElem.innerText = formattedTime;

  if (priceElem) {
    const hasPrice =
      mergedData.highest_bid !== "" &&
      mergedData.highest_bid !== null &&
      mergedData.highest_bid !== undefined &&
      mergedData.highest_bid !== "-";
    priceElem.innerText = hasPrice ? `${mergedData.highest_bid} Pi` : "-";
  }

  const cleanSeller = normalizeCertUsername(mergedData.seller);
  if (sellerElem) sellerElem.innerText = cleanSeller ? `@${cleanSeller}` : "-";

  if (creatorElem) creatorElem.innerText = resolvedCreator || "-";

  const cleanWinner = normalizeCertUsername(mergedData.highest_bidder);
  if (winnerElem) winnerElem.innerText = cleanWinner ? `@${cleanWinner}` : "-";

  const primaryPreviewEls = [
    document.getElementById("ss-utama-img-primary"),
    document.getElementById("ss-utama-img"),
    document.getElementById("ss-utama-img-copy")
  ].filter(Boolean);

  if (resolvedPrimaryImageUrl) {
    primaryPreviewEls.forEach((imgEl) => {
      applyCertificatePreviewBackground(imgEl, resolvedPrimaryImageUrl, DEFAULT_CERT_PRIMARY_SS);
    });
  }

  const extraPreviewEls = [
    document.getElementById("ss-tambahan-img"),
    document.getElementById("ss-utama-img-secondary")
  ].filter(Boolean);

  if (resolvedExtraImageUrl) {
    extraPreviewEls.forEach((imgEl) => {
      applyCertificatePreviewBackground(imgEl, resolvedExtraImageUrl, DEFAULT_CERT_EXTRA_SS);
    });
  }

  document.title = `Certificate of Authenticity - ${mergedData.title || "NFT-GM"}`;
  syncShareLinkButtons();
}

function buildChromePdfCertificateUrl(overrideRecord = null) {
  const data = getActiveCertificatePayload(overrideRecord);
  const resolvedId = String(data.id || "").trim();

  if (resolvedId) {
    return `${CERTIFICATE_BASE_URL}?id=${encodeURIComponent(resolvedId)}&chrome_pdf=1`;
  }

  return `${CERTIFICATE_BASE_URL}?chrome_pdf=1`;
}

function buildFormattedCertificateShareText(overrideRecord = null) {
  const data = getActiveCertificatePayload(overrideRecord);
  const assetName = String(data.title || data.asset_name || data.name || "Aset").trim();
  const cleanSeller = normalizeCertUsername(data.seller || data.seller_username || "Seller") || "Seller";
  const cleanWinner = normalizeCertUsername(data.highest_bidder || data.winner || "Winner") || "Winner";
  const refId = String(
    data.hash ||
      data.ref_id ||
      data.tx_id ||
      data.tx_hash ||
      (data.id ? String(data.id).substring(0, 8).toUpperCase() : "NFT-GM")
  ).trim();
  const certificateLink = buildChromePdfCertificateUrl(data);

  return (
    `Certificate of Authenticity - NFT-GM\n\n` +
    `📜 Sertifikat Resmi NFT-GM\n` +
    `🔹 Aset: ${assetName}\n` +
    `🔹 Penjual: @${cleanSeller}\n` +
    `🔹 Pemenang: @${cleanWinner}\n` +
    `🔹 Ref ID: ${refId}\n\n` +
    `🔗 Link Sertifikat Resmi:\n` +
    `${certificateLink}`
  );
}

async function copyTextToClipboard(text) {
  const payload = String(text || "");
  if (!payload) return false;

  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(payload);
      return true;
    } catch (_) {}
  }

  try {
    const tempInput = document.createElement("textarea");
    tempInput.value = payload;
    tempInput.setAttribute("readonly", "");
    tempInput.style.position = "fixed";
    tempInput.style.left = "-9999px";
    document.body.appendChild(tempInput);
    tempInput.select();
    tempInput.setSelectionRange(0, payload.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(tempInput);
    return Boolean(ok);
  } catch (_) {
    return false;
  }
}

function scheduleChromePdfPrintIfRequested() {
  const params = new URLSearchParams(window.location.search);
  const shouldDownloadInChrome = params.get("chrome_pdf") === "1" || params.get("download") === "pdf";
  if (!shouldDownloadInChrome) return;

  const triggerPrint = () => {
    try {
      window.print();
    } catch (_) {}
  };

  if (document.readyState === "complete") {
    setTimeout(triggerPrint, 600);
  } else {
    window.addEventListener("load", () => setTimeout(triggerPrint, 600), { once: true });
  }
}

async function shareChromeCertificatePdfLink(triggerBtn = null, overrideRecord = null) {
  if (isSharingCertificateLink) return;
  isSharingCertificateLink = true;

  const statusMsg = document.getElementById("statusMessage");
  const shareText = buildFormattedCertificateShareText(overrideRecord);
  const certificateLink = buildChromePdfCertificateUrl(overrideRecord);

  const originalHtml = triggerBtn ? triggerBtn.innerHTML : "";
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.innerHTML = "<span>🔗</span><span>Menyiapkan Link...</span>";
  }

  try {
    const copied = await copyTextToClipboard(shareText);

    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "Certificate of Authenticity - NFT-GM",
          text: shareText
        });
        if (statusMsg) {
          statusMsg.innerText = "Link PDF Chrome siap dibagikan";
          statusMsg.style.color = "#34d399";
        }
        return certificateLink;
      } catch (shareErr) {
        if (shareErr && shareErr.name === "AbortError") {
          if (statusMsg) {
            statusMsg.innerText = copied ? "Link PDF Chrome disalin" : "Berbagi dibatalkan";
            statusMsg.style.color = copied ? "#34d399" : "#fbbf24";
          }
          return certificateLink;
        }
      }
    }

    if (copied) {
      if (statusMsg) {
        statusMsg.innerText = "Link PDF Chrome disalin ke clipboard";
        statusMsg.style.color = "#34d399";
      }
      alert(`${shareText}\n\nBuka link di Chrome untuk mengunduh/menyimpan PDF.`);
    } else {
      prompt("Salin teks dan link sertifikat untuk dibuka di Chrome:", shareText);
    }
    return certificateLink;
  } finally {
    isSharingCertificateLink = false;
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.innerHTML = originalHtml || "<span>🔗</span><span>Berbagi Link</span>";
    }
  }
}

window.shareChromeCertificatePdfLink = shareChromeCertificatePdfLink;
window.shareFormattedCertificateLink = shareChromeCertificatePdfLink;
window.sharePdfDownloadLinkForChrome = shareChromeCertificatePdfLink;
window.openSaveCertificateHtml = shareChromeCertificatePdfLink;
window.shareWhatsApp = shareChromeCertificatePdfLink;
window.handlePrintPDF = shareChromeCertificatePdfLink;
window.buildChromePdfCertificateUrl = buildChromePdfCertificateUrl;
window.buildFormattedCertificateShareText = buildFormattedCertificateShareText;

document.addEventListener("DOMContentLoaded", async () => {
  syncShareLinkButtons();


  const statusMsg = document.getElementById("statusMessage");
  const urlParams = new URLSearchParams(window.location.search);
  const assetId = urlParams.get("id");

  const cachedRecord = readCachedAuctionRecord(assetId);
  if (cachedRecord) {
    updateCertificateUI(cachedRecord);
  }

  const SUPABASE_URL = "https://lgxvdqveblueuadocimv.supabase.co";
  const SUPABASE_ANON_KEY = "sb_publishable_TBKKXJkwiqMmAYJKqAdwgw__nqQA8xJ";
  let supabaseClient = null;
  let activeChannel = null;

  if (window.supabase && typeof window.supabase.createClient === "function") {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  } else if (!cachedRecord) {
    if (statusMsg) {
      statusMsg.innerText = "Data lokal siap • Menunggu koneksi";
      statusMsg.style.color = "#fbbf24";
    }
    scheduleChromePdfPrintIfRequested();
    return;
  }

  async function loadCertificateData() {
    if (!supabaseClient) return;

    try {
      let query = supabaseClient.from("auctions").select("*");

      if (assetId) {
        query = query.eq("id", assetId);
      } else {
        query = query.order("created_at", { ascending: false }).limit(1);
      }

      const { data, error } = await query;
      if (error) throw error;

      const auctionItem = Array.isArray(data) ? data[0] : data;
      if (!auctionItem) {
        if (!window.currentAuctionData) {
          throw new Error("Data lelang tidak ditemukan.");
        }
        return;
      }

      updateCertificateUI(auctionItem);

      if (statusMsg) {
        statusMsg.innerText = "Data tersinkronisasi • Siap dibagikan";
        statusMsg.style.color = "#34d399";
      }

      if (auctionItem.id && !activeChannel) {
        activeChannel = supabaseClient
          .channel("cert-sync-" + auctionItem.id)
          .on(
            "postgres_changes",
            {
              event: "UPDATE",
              schema: "public",
              table: "auctions",
              filter: `id=eq.${auctionItem.id}`
            },
            (payload) => {
              if (payload && payload.new) {
                updateCertificateUI(payload.new);
              }
            }
          )
          .subscribe();
      }
    } catch (err) {
      if (statusMsg && !window.currentAuctionData) {
        statusMsg.innerText = "Kendala sinkronisasi: " + (err?.message || "unknown");
        statusMsg.style.color = "#f87171";
      }
    }
  }

  await loadCertificateData();
  scheduleChromePdfPrintIfRequested();

  const refreshFromStorage = () => {
    const latestCached = readCachedAuctionRecord(assetId);
    if (latestCached) {
      updateCertificateUI(latestCached);
    }
    syncShareLinkButtons();
  };

  window.addEventListener("storage", refreshFromStorage);
  window.addEventListener("focus", refreshFromStorage);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      refreshFromStorage();
      loadCertificateData().catch(() => {});
    }
  });

  window.addEventListener("beforeunload", () => {
    if (activeChannel && supabaseClient && typeof supabaseClient.removeChannel === "function") {
      try {
        supabaseClient.removeChannel(activeChannel);
      } catch (_) {}
    }
  });
});

window.CertificateEngine = {
  setAssetData: function(data) {
    updateCertificateUI(data);
  },
  shareCertificateLink: function(record = null) {
    const btn =
      document.getElementById("shareCertificateLinkBtn") ||
      document.getElementById("openSaveHtmlBtn") ||
      document.querySelector("[data-action='share-certificate-link']");
    return shareChromeCertificatePdfLink(btn, record);
  }
};
