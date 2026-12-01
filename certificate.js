/**
 * certificate.js - Real-time Data Binding & Layout Controller for NFT-GM Certificate
 */

window.currentAuctionData = null;
window.currentEventCertificateData = null;

function normalizeCertUsername(rawUser) {
  return String(rawUser || "").replace(/^@+/, "").trim();
}

function readCachedAuctionRecord(assetId) {
  try {
    if (assetId) {
      const byId = localStorage.getItem(`pibox_cert_asset_${assetId}`);
      if (byId) return JSON.parse(byId);
    }
    const activeRaw = localStorage.getItem("pibox_active_certificate_data");
    if (activeRaw) {
      const parsed = JSON.parse(activeRaw);
      if (!assetId || String(parsed.id) === String(assetId)) {
        return parsed;
      }
    }
    const cacheRaw = localStorage.getItem("nusantara_cached_auctions");
    if (cacheRaw && assetId) {
      const list = JSON.parse(cacheRaw);
      if (Array.isArray(list)) {
        const hit = list.find((item) => item && String(item.id) === String(assetId));
        if (hit) return hit;
      }
    }
  } catch (_) {}
  return null;
}

function updateCertificateUI(data) {
  if (!data || typeof data !== "object") return;

  const cachedFallback = readCachedAuctionRecord(data.id) || {};
  const mergedData = {
    ...cachedFallback,
    ...data,
    title: data.title || cachedFallback.title || "Nusantara NFT Asset",
    hash: data.hash || cachedFallback.hash || "-",
    seller: data.seller || cachedFallback.seller || "seller_official",
    highest_bidder:
      data.highest_bidder ||
      data.winner ||
      data.bidder ||
      cachedFallback.highest_bidder ||
      cachedFallback.winner ||
      "Pioneer",
    image_url: data.image_url || cachedFallback.image_url || "",
    extra_image_url:
      data.extra_image_url ||
      data.extra_ss_url ||
      cachedFallback.extra_image_url ||
      ""
  };

  window.currentAuctionData = mergedData;
  window.currentEventCertificateData = mergedData;

  const shortId = mergedData.id
    ? String(mergedData.id).substring(0, 6).toUpperCase()
    : "NFT-GM";

  const refElem = document.getElementById("ref-number");
  const assetElem = document.getElementById("asset-name");
  const txElem = document.getElementById("tx-id");
  const onchainElem = document.getElementById("onchain-time");
  const priceElem = document.getElementById("closing-price");
  const closingElem = document.getElementById("closing-time");
  const sellerElem = document.getElementById("seller-username");
  const winnerElem = document.getElementById("winner-username");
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

  function readCachedAuctionRecord(assetId) {
    try {
      if (assetId) {
        const byIdRaw = localStorage.getItem(`pibox_cert_asset_${assetId}`);
        const byId = extractAuctionRecordFromPayload(byIdRaw ? JSON.parse(byIdRaw) : null);
        if (byId && (!byId.id || String(byId.id) === String(assetId))) return byId;
      }

      const activeRaw = localStorage.getItem("pibox_active_certificate_data");
      const active = extractAuctionRecordFromPayload(activeRaw ? JSON.parse(activeRaw) : null);
      if (active && (!assetId || !active.id || String(active.id) === String(assetId))) {
        return active;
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
          if (hit) return hit;
        } else if (list.length > 0) {
          return list[0];
        }
      }
    } catch (_) {}
    return null;
  }

  function updateCertificateUI(data) {
    const record = extractAuctionRecordFromPayload(data);
    if (!record) return;

    const targetId = record.id || new URLSearchParams(window.location.search).get("id") || "";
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
      record.creator ||
      cachedFallback.seller ||
      "-";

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

    const mergedData = {
      ...cachedFallback,
      ...record,
      id: targetId,
      title: record.title || record.asset_name || record.assetName || record.name || cachedFallback.title || "-",
      hash: resolvedTxId,
      seller: resolvedSeller,
      highest_bidder: resolvedWinner,
      highest_bid: resolvedPrice,
      created_at: resolvedTime,
      image_url:
        record.image_url ||
        record.imageUrl ||
        record.primary_image_url ||
        record.extra_image_url ||
        record.extra_ss_url ||
        cachedFallback.image_url ||
        ""
    };

    window.currentAuctionData = mergedData;
    window.currentEventCertificateData = mergedData;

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
    const winnerElem = document.getElementById("winner-username");

    if (refElem) refElem.innerText = `NFT-GM/AUC-CERT/2026/10/${shortId}`;
    if (assetElem) assetElem.innerText = mergedData.title || "-";
    if (txElem) txElem.innerText = mergedData.hash || "-";

    const formattedTime = mergedData.created_at
      ? String(mergedData.created_at).replace("T", " ").replace("Z", "").substring(0, 19) + " UTC"
      : "-";
    if (onchainElem) onchainElem.innerText = formattedTime;
    if (closingElem) closingElem.innerText = formattedTime;

    if (priceElem) {
      const hasPrice = mergedData.highest_bid !== "" && mergedData.highest_bid !== null && mergedData.highest_bid !== undefined && mergedData.highest_bid !== "-";
      priceElem.innerText = hasPrice ? `${mergedData.highest_bid} Pi` : "-";
    }

    const cleanSeller = normalizeCertUsername(mergedData.seller);
    if (sellerElem) sellerElem.innerText = cleanSeller ? `@${cleanSeller}` : "-";

    const cleanWinner = normalizeCertUsername(mergedData.highest_bidder);
    if (winnerElem) winnerElem.innerText = cleanWinner ? `@${cleanWinner}` : "-";

    const primaryImageUrl = mergedData.image_url || "";
    const primaryPreviewEls = [
      document.getElementById("ss-utama-img-primary"),
      document.getElementById("ss-utama-img-secondary"),
      document.getElementById("ss-utama-img"),
      document.getElementById("ss-utama-img-copy")
    ].filter(Boolean);

    if (primaryImageUrl) {
      primaryPreviewEls.forEach((imgEl) => {
        if (imgEl.getAttribute("src") !== primaryImageUrl) {
          imgEl.src = primaryImageUrl;
        }
      });
    }

    document.title = `Certificate of Authenticity - ${mergedData.title || "NFT-GM"}`;
  }

  document.addEventListener("DOMContentLoaded", async () => {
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

    if (window.supabase && typeof window.supabase.createClient === "function") {
      supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    } else if (!cachedRecord) {
      if (statusMsg) {
        statusMsg.innerText = "❌ Library Supabase Tidak Terbaca";
        statusMsg.style.color = "#f87171";
      }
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
            throw new Error("Data lelang kosong di database.");
          }
          return;
        }

        updateCertificateUI(auctionItem);

        if (statusMsg) {
          statusMsg.innerText = "✅ Real-Time Terhubung & Siap!";
          statusMsg.style.color = "#34d399";
        }

        if (auctionItem.id) {
          supabaseClient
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
          statusMsg.innerText = "❌ Error: " + err.message;
          statusMsg.style.color = "#f87171";
        }
      }
    }

    await loadCertificateData();
  });

});

window.CertificateEngine = {
  setAssetData: function(data) {
    updateCertificateUI(data);
  },
  downloadPDF: function() {
    if (typeof window.triggerMobilePDFPrint === "function") {
      window.triggerMobilePDFPrint();
    } else {
      window.print();
    }
  }
};

function shareWhatsApp() {
  const data = window.currentAuctionData || {};
  const fileId = data.id ? String(data.id).substring(0, 6).toUpperCase() : "NFT-GM";
  const assetTitle = data.title || "Nusantara NFT";
  const winnerName = normalizeCertUsername(data.highest_bidder || data.winner || "Pioneer");
  const currentUrl = window.location.href;

  const shareText =
    `📜 *Sertifikat Resmi NFT-GM*\n` +
    `🔹 Aset: ${assetTitle}\n` +
    `🔹 Pemenang: @${winnerName}\n` +
    `🔹 Ref ID: ${fileId}\n\n` +
    `🔗 *Link Sertifikat Resmi:* \n${currentUrl}`;

  const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`;
  window.open(waUrl, "_blank", "noopener,noreferrer");
}

function handlePrintPDF() {
  if (typeof window.triggerMobilePDFPrint === "function") {
    window.triggerMobilePDFPrint();
  } else {
    window.print();
  }
}
