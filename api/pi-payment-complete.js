export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const apiKey = process.env.PI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      ok: false,
      error: "PI_API_KEY is not configured on server environment"
    });
  }

  const { paymentId, txid } = req.body || {};
  if (!paymentId || typeof paymentId !== "string") {
    return res.status(400).json({ ok: false, error: "Missing valid paymentId" });
  }

  try {
    const piRes = await fetch(
      `https://api.minepi.com/v2/payments/${encodeURIComponent(paymentId)}/complete`,
      {
        method: "POST",
        headers: {
          Authorization: `Key ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ txid: txid || "" })
      }
    );

    const data = await piRes.json().catch(() => ({}));
    if (!piRes.ok) {
      return res.status(piRes.status).json({
        ok: false,
        error: data?.message || data?.error || `Pi complete failed (${piRes.status})`,
        details: data
      });
    }

    return res.status(200).json({ ok: true, payment: data });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err?.message || "Failed to reach Pi Platform API"
    });
  }
}
