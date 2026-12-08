// Diagnostika: server, kalit va Gemini'ga ulanishni tekshiradi (kalitning o'zini hech qachon qaytarmaydi).
module.exports = async (req, res) => {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  const access = process.env.ACCESS_CODE;
  if (access && req.headers["x-access-code"] !== access) {
    return res.status(401).json({ ok: false, error: "Kirish kodi kerak." });
  }
  const out = { ok: true, server: true, keySet: !!key, accessCodeSet: !!access, gemini: null, geminiMs: null, time: new Date().toISOString() };
  if (!key) { out.ok = false; out.error = "GEMINI_API_KEY o'rnatilmagan."; return res.status(200).json(out); }
  const t0 = Date.now();
  try {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", { headers: { "x-goog-api-key": key } });
    out.geminiMs = Date.now() - t0;
    out.gemini = r.ok ? "ok" : "xato " + r.status;
    if (!r.ok) out.ok = false;
  } catch (e) { out.gemini = "ulanib bo'lmadi"; out.ok = false; }
  return res.status(200).json(out);
};
