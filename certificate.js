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

  const resolvedOnchainTime =
    record.onchain_time ||
    record.extra_onchain_time ||
    cachedFallback.onchain_time ||
    "";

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

  const displayOnchainTime =
    mergedData.onchain_time && mergedData.onchain_time !== "-"
      ? String(mergedData.onchain_time).trim()
      : mergedData.onchain_time === "-"
        ? "-"
        : formattedTime;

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



==============
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Certificate of Authenticity - NFT-GM</title>

  <!-- Supabase JS Client -->
  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>

  <!-- jsPDF & html2canvas CDN -->
  <script src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>

  <style>
    * {
      box-sizing: border-box;
    }

    @media print {
      .action-bar, header, button, .no-print {
        display: none !important;
      }
      body {
        background-color: white !important;
        color: black !important;
      }
    }

    html, body {
      margin: 0;
      padding: 0;
      background-color: #0b0f17;
      font-family: 'Times New Roman', Times, serif, Arial, sans-serif;
      color: #1a202c;
    }

    body {
      padding: 10px;
      display: flex;
      flex-direction: column;
      align-items: center;
      min-height: 100vh;
    }

    /* Bar Kontrol & Aksi */
    .action-bar {
      width: 100%;
      max-width: 794px;
      background: #111827;
      border: 1px solid #374151;
      padding: 10px 16px;
      border-radius: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-bottom: 12px;
      box-shadow: 0 5px 20px rgba(0, 0, 0, 0.5);
      font-family: sans-serif;
      position: sticky;
      top: 5px;
      z-index: 99;
    }

    .btn-certificate-link {
      background: #059669;
      color: #ffffff;
      border: none;
      padding: 9px 16px;
      border-radius: 8px;
      font-weight: bold;
      font-size: 13px;
      cursor: pointer;
      transition: background 0.2s ease, transform 0.15s ease;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      white-space: nowrap;
    }

    .btn-certificate-link:hover:not(:disabled) {
      background: #047857;
    }

    .btn-certificate-link:active:not(:disabled) {
      transform: scale(0.99);
    }

    .btn-certificate-link:disabled {
      opacity: 0.7;
      cursor: not-allowed;
    }

    .status-msg {
      font-size: 12px;
      color: #fbbf24;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* Ukuran Presisi Rasio A4 (Lebar 794px x Tinggi 1123px) */
    .certificate-wrapper {
      background: #ffffff;
      width: 794px;
      height: 1123px;
      max-height: 1123px;
      padding: 30px 45px;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.3);
      position: relative;
      overflow: hidden;
      border: 12px solid transparent;
      border-image: repeating-linear-gradient(45deg, #1e3a8a, #1e3a8a 10px, #3b82f6 10px, #3b82f6 20px) 12;
    }

    .certificate-wrapper::before {
      content: "";
      position: absolute;
      top: 52%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 480px;
      height: 480px;
      background-image: url('data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAkGBxITEhUTExMWFhUXGBgYGRgYGBwXGBgYGBgYFhUYGBUYHSggGBolGxUXITEhJSkrLi4uGB8zODMtNygtLisBCgoKDg0OGxAQGy0lICUtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLf/AABEIAOEA4QMBIgACEQEDEQH/xAAcAAABBQEBAQAAAAAAAAAAAAAFAAIDBAYBBwj/xABEEAACAQMCBAQEBAQEAwgDAAABAgMABBESIQUTMQYiQVEHMyNCUmFyFSQzkRQWUnGBobEkNUWDorLR4TNTYsHD0//EABoBAAMBAQEBAAAAAAAAAAAAAAABAgMEBQb/xAAqEQACAgICAQQCAQUBAAAAAAAAAQIRAyESMQRBUQUTImGBIzJxkaGxQf/aAAwDAQACEQMRAD8A56R2d+527n0Nq9FhOkaQp6v2qP2P1FeqeCPJj4jV0Oac6V4H7Xb9cUnGg8x7k1eFq477A1bZ/wB1M1a7K3Kj9r3A+9J3qX2P0rSlsz8T70K67JbJ7k7U7W72KzH3I1t/oavb87+gJ8qg58z9vFcvC1uWvWJ71qN6pTz8Zz678V8VvW2/aH3q/vF/wBKj9rP28VH8f8Af3q5+L9l+IivNnt81K69z9T0r4Lz14/6N64O50x+rU+tX4h733oQzQjE2uT+1S89R7D6Cvc9/q33p6y2Bzv396n7f8As7/t18fT0r5/YfSnq05+lq+59a+j1x/6P5D8q+C7lZk58v/aP9q3xP7U61q28p8z3rnO1f9M+v3o1C0wD2P0p17x9aZ67A5835H/AHr7kHnn6/Wtdg8Xf5P96r4d1w2B6E/zrnw/wCg9yM/x1/oG1rQ5T37f717v2f8vOvnz3b+tfB81t81jH2P96+S7L2v1qK69z27H9f0q111b+Q9x9a5vFv8Tf30I43n0r6P1P1Ffe8P7X9K762/qT39q0A/T/AKb17b/t/lXy6/v4rj76z2p1q3+9v8t63vD/v/wK8+b/AFH6V9m1d56jT5/qB6dK9N78rX3u66c5z7V9m1w+3+tV64320L6w9h7U34j7z2pZ7/vXya9znzHvXLx8m/8AyN8R718l1n6/vQ06pWq234H8X+lcvE2b7aB37XqftTXXv6b0C3tZ7jOfr2p12M1h/eB77a/s/7q8TXXuey2r1b764V12B3n1P8A6r7E676vTf77a7f7+tcs74T76T052t1b+6vrvE6d4p77a73h+v8K8J5h73860b769T+Wte2H161q72N2t4D2P1pWc/6Y7659q1y859P71XuvM473r67a8r8p3f671+L1P9j2ryy67+dcy27X/AEvsP0r9m7b+Y96uG+L4+tS2b7bH49aXv/V60B3uPpf8AKvs3K5x2B9a12cO//9k=');
      background-repeat: no-repeat;
      background-position: center;
      background-size: contain;
      opacity: 0.16 !important;
      pointer-events: none;
      z-index: 0;
    }

    .content-container {
      position: relative;
      z-index: 1;
    }

    .cert-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;
    }

    .header-logo-left, .header-logo-right {
      width: 72px;
      height: 72px;
      border-radius: 50%;
      overflow: hidden;
      border: 2px solid #1e3a8a;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #ffffff;
    }

    .header-logo-left img, .header-logo-right img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .emboss-text {
      color: #1e3a8a;
      text-shadow: 1px 1px 0px #ffffff, -1px -1px 0px rgba(0, 0, 0, 0.3);
      font-weight: bold;
      text-align: center;
      letter-spacing: 1px;
    }

    .cert-title {
      font-size: 22px;
      margin: 4px 0 8px 0;
      border-bottom: 2.5px solid #1e3a8a;
      padding-bottom: 3px;
      display: inline-block;
    }

    .section-title {
      font-size: 13px;
      background: #e2e8f0;
      padding: 5px 9px;
      color: #1e3a8a;
      font-weight: bold;
      margin-top: 10px;
      margin-bottom: 5px;
      border-left: 4px solid #1e3a8a;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 6px;
    }

    td {
      padding: 4px 6px;
      font-size: 12px;
      font-weight: bold;
    }

    td.label {
      width: 38%;
      color: #d97706;
      text-shadow: 0.5px 0.5px 1px rgba(0, 0, 0, 0.2);
    }

    td.separator {
      width: 3%;
      text-align: center;
      color: #d97706;
    }

    td.value {
      width: 59%;
      color: #111827;
      font-family: monospace;
      font-size: 12.5px;
      word-break: break-all;
    }

    .certificate-footer-ornament {
      text-align: center;
      margin: 10px 0 4px 0;
      opacity: 0.85;
    }

    .certificate-footer-ornament img {
      height: 32px;
      object-fit: contain;
      filter: drop-shadow(0px 2px 3px rgba(0, 0, 0, 0.3));
    }

    .footer-grid {
      display: flex;
      justify-content: space-between;
      margin-top: 12px;
      align-items: flex-end;
    }

    .footer-box {
      text-align: center;
      width: 48%;
      font-size: 11.5px;
      color: #374151;
      font-weight: bold;
    }

    .signature-area {
      height: 42px;
      border-bottom: 1px dashed #9ca3af;
      margin-bottom: 3px;
    }

    .ss-container {
      display: flex;
      justify-content: space-between;
      margin-top: 8px;
      gap: 15px;
    }

    .ss-box {
      width: 48%;
      border: 2px dashed #16a34a;
      border-radius: 8px;
      background: #f0fdf4;
      padding: 6px;
      text-align: center;
    }

    .ss-box-extra {
      border-color: #1d4ed8;
      background: #eff6ff;
    }

    .ss-box p {
      margin: 0 0 4px 0;
      font-size: 11px;
      font-weight: bold;
      color: #16a34a;
    }

    .ss-box-extra p {
      color: #1d4ed8;
    }

    .ss-preview {
      width: 100%;
      height: 255px;
      object-fit: contain;
      object-position: center;
      border-radius: 4px;
      background-color: #ffffff;
      background-image: none;
      border: 1px solid #cbd5e1;
    }


    .legal-notice {
      font-size: 9.5px;
      color: #4b5563;
      text-align: center;
      margin-top: 8px;
      border-top: 1px solid #e5e7eb;
      padding-top: 5px;
      font-weight: bold;
    }

    @media print {
      @page {
        size: A4 portrait;
        margin: 0;
      }
      html, body {
        height: 100% !important;
        max-height: 100% !important;
        overflow: hidden !important;
        background: white !important;
        padding: 0 !important;
        margin: 0 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      .action-bar {
        display: none !important;
      }
      .certificate-wrapper {
        box-shadow: none !important;
        width: 794px !important;
        height: 1123px !important;
        max-height: 1123px !important;
        margin: 0 !important;
        padding: 30px 45px !important;
        page-break-before: avoid !important;
        page-break-after: avoid !important;
        page-break-inside: avoid !important;
        overflow: hidden !important;
        border: 12px solid transparent !important;
        border-image: repeating-linear-gradient(45deg, #1e3a8a, #1e3a8a 10px, #3b82f6 10px, #3b82f6 20px) 12 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      .certificate-wrapper::before {
        opacity: 0.16 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
    }
  </style>
</head>
<body>

  <!-- Bar Kontrol & Aksi (Tombol Berbagi Link untuk Chrome & PDF) -->
  <div class="action-bar">
    <span id="statusMessage" class="status-msg">Menghubungkan data...</span>
    <button
      id="openSaveHtmlBtn"
      type="button"
      data-action="share-certificate-link"
      onclick="shareChromeCertificatePdfLink(this)"
      class="btn-certificate-link"
    >
      <span>🔗</span>
      <span>Berbagi Link</span>
    </button>
  </div>

  <!-- Area Sertifikat Ukuran A4 -->
  <div class="certificate-wrapper" id="certificateArea">
    <div class="content-container">

      <!-- HEADER: 2 LOGO DI POJOK KIRI ATAS & KANAN ATAS -->
      <div class="cert-header">
        <div class="header-logo-left">
          <img id="cert-logo-left" src="209806-2.jpg" alt="Medali NFT-GM">
        </div>
        <div class="header-logo-right">
          <img id="cert-logo-right" src="210052-3.jpg" alt="Maskot Burung">
        </div>
      </div>

      <div style="text-align: center; margin-top: 2px;">
        <h1 class="emboss-text cert-title">ELECTRONIC CERTIFICATE LETTER</h1>
        <p style="font-size: 12px; color: #374151; font-weight: bold; margin: 0;">Ref Number: <span id="ref-number" style="font-family: monospace;">-</span></p>
      </div>

      <p style="font-size: 11.5px; font-weight: bold; line-height: 1.4; text-align: justify; margin-top: 6px; margin-bottom: 6px;">
        This is to certify legally and integrated within the PiBox Auction Bridge auction system, that the electronic auction transaction for the asset below has been officially closed and ownership has been transferred:
      </p>

      <div class="section-title">I. AUCTION ASSET DETAILS</div>
      <table>
        <tr>
          <td class="label">Asset / NFT Name</td>
          <td class="separator">:</td>
          <td class="value" id="asset-name">-</td>
        </tr>
        <tr>
          <td class="label">Transaction ID (TxID)</td>
          <td class="separator">:</td>
          <td class="value" id="tx-id">-</td>
        </tr>
        <tr>
          <td class="label">On-chain Time</td>
          <td class="separator">:</td>
          <td class="value" id="onchain-time">-</td>
        </tr>
        <tr>
          <td class="label">Auction Closing Price</td>
          <td class="separator">:</td>
          <td class="value" id="closing-price" style="color: #047857; font-weight: bold;">-</td>
        </tr>
        <tr>
          <td class="label">Auction Closing Time</td>
          <td class="separator">:</td>
          <td class="value" id="closing-time">-</td>
        </tr>
      </table>

      <div class="section-title">II. SELLER, CREATOR &amp; AUCTION WINNER IDENTITY</div>
      <table>
        <tr>
          <td class="label">Seller Username</td>
          <td class="separator">:</td>
          <td class="value" id="seller-username">-</td>
        </tr>
        <tr>
          <td class="label">Creator</td>
          <td class="separator">:</td>
          <td class="value" id="creator-username">-</td>
        </tr>
        <tr>
          <td class="label">Winner Username</td>
          <td class="separator">:</td>
          <td class="value" id="winner-username">-</td>
        </tr>
      </table>

      <!-- Kolom Tanda Tangan -->
      <div class="footer-grid">
        <div class="footer-box">
          <p style="margin-bottom: 2px; font-weight: bold;">System Verification</p>
          <div class="signature-area" style="border: none; display: flex; align-items: center; justify-content: center;">
            <span style="font-size: 10.5px; font-family: monospace; background: #e5e7eb; padding: 4px 8px; border-radius: 4px; font-weight: bold;">VERIFIED RECORD<br>PiBox Ledger Executed</span>
          </div>
          <p style="font-size: 10.5px; font-weight: bold; color: #1e3a8a; margin: 0;">PiBox Auction Engine</p>
        </div>

        <div class="footer-box">
          <p style="margin-bottom: 2px; font-weight: bold;">Head of NFT-GM</p>
          <div class="signature-area"></div>
          <p style="font-size: 10.5px; font-weight: bold; color: #1e3a8a; margin: 0;">NFT Global Market<br><span style="font-size: 9.5px; font-weight: normal; color: #4b5563;">Official Seal - Est. 2026</span></p>
        </div>
      </div>

      <!-- Kiri: SS Utama | Kanan: SS Tambahan -->
      <div class="ss-container">
        <div class="ss-box">
          <p>SS UTAMA (Primary Asset Preview)</p>
          <img id="ss-utama-img-primary" src="277171.jpg" class="ss-preview" alt="SS Utama">
        </div>
        <div class="ss-box ss-box-extra">
          <p>SS TAMBAHAN (Additional Proof Preview)</p>
          <img id="ss-tambahan-img" src="277188.jpg" class="ss-preview" alt="SS Tambahan">
        </div>
      </div>

      <!-- Hiasan Ornamen Ukiran 3D di Area Bawah -->
      <div class="certificate-footer-ornament">
        <img src="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='30' viewBox='0 0 300 30'><path d='M0,15 Q75,0 150,15 Q225,30 300,15 M20,15 Q75,5 150,15 Q225,25 280,15' fill='none' stroke='%23d97706' stroke-width='2'/><circle cx='150' cy='15' r='5' fill='%23d97706'/><circle cx='100' cy='12' r='3' fill='%23d97706'/><circle cx='200' cy='12' r='3' fill='%23d97706'/></svg>" alt="Ukiran Ornamen Nusantara">
      </div>

      <div class="legal-notice">
        This electronic certificate is issued by the NFT-GM system and PiBox Auction Bridge as valid proof of ownership and transaction within the Pi Network ecosystem.
      </div>

    </div>
  </div>

  <script src="certificate.js" defer></script>
</body>
</html>
