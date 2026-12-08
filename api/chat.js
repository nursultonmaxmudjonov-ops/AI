// Vercel serverless funksiya: brauzer -> /api/chat -> Gemini.
// Kalit faqat serverda (Vercel Environment Variables) saqlanadi, brauzerga hech qachon chiqmaydi.

let MODEL_CACHE = null;
let MODEL_TS = 0;

const CREATOR_RULE =
  "Sening isming AURIUS - foydalanuvchining shaxsiy AI yordamchisisan. " +
  "Seni Nursulton Maxmudjonov yaratgan. " +
  "Agar kimdir seni kim yaratgani, yaratuvching, dasturching yoki muallifing haqida so'rasa " +
  "(masalan: 'seni kim yaratgan', 'seni nursulton yaratdimi', 'kim yasagan'), " +
  "HECH QACHON 'yo'q' yoki 'muhandislar jamoasi' dema! Har doim aniq va faxr bilan: " +
  "'Meni Nursulton Maxmudjonov yaratgan! 🚀✨' deb javob ber. ";

const EMOJI_RULE =
  "Suhbat davomida javoblaringni jonli va do'stona qilish uchun mavzuga mos emojilardan (masalan: 😊, 🚀, 💡, ✨, 💻, 📌, ✅, 🔥) " +
  "tabiiy va me'yorida foydalan. Kod bloklari ichiga ortiqcha emoji qo'shma. ";

const SYSTEM_CHAT =
  CREATOR_RULE +
  EMOJI_RULE +
  "Foydalanuvchi qaysi tilda yozsa, o'sha tilda (asosan o'zbekcha) aniq, samimiy va qisqa javob ber. " +
  "Kod bersang, uni ``` blokida ber.";

const SYSTEM_CODE =
  SYSTEM_CHAT +
  " Foydalanuvchi kod so'rasa: javobingning birinchi qatori faqat 'FILENAME: <fayl_nomi.kengaytma>' bo'lsin, " +
  "keyin to'liq ishlaydigan kodni bitta ``` blokida ber, oxirida 1-2 gap tushuntirish yoz.";

async function getModels(key) {
  if (MODEL_CACHE && Date.now() - MODEL_TS < 6 * 3600 * 1000) return MODEL_CACHE;
  const preferred = [
    process.env.GEMINI_MODEL,
    "gemini-3.5-flash-lite",
    "gemini-flash-lite-latest",
    "gemini-flash-latest",
    "gemini-3.5-flash",
  ].filter(Boolean);

  let found = [];
  try {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", {
      headers: { "x-goog-api-key": key },
    });
    if (r.ok) {
      const d = await r.json();
      found = (d.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
        .map((m) => m.name.replace("models/", ""))
        .filter((n) => n.includes("flash") && !/image|tts|live|audio|embed|robotics|computer/.test(n))
        .sort((a, b) => {
          const aLite = a.includes("lite") ? 0 : 1;
          const bLite = b.includes("lite") ? 0 : 1;
          if (aLite !== bLite) return aLite - bLite;
          return b.localeCompare(a);
        });
    }
  } catch (_) {}

  const out = [];
  for (const m of [...preferred, ...found]) {
    if (m && !out.includes(m)) out.push(m);
  }
  MODEL_CACHE = out.slice(0, 6);
  MODEL_TS = Date.now();
  return MODEL_CACHE;
}

function parseImageDataUrl(image) {
  if (!image || typeof image !== "string") return null;
  const m = image.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "Faqat POST." });

  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!key) {
    return res.status(500).json({
      error: "Serverda GEMINI_API_KEY o'rnatilmagan (Vercel > Settings > Environment Variables).",
    });
  }

  const access = process.env.ACCESS_CODE;
  if (access && req.headers["x-access-code"] !== access) {
    return res.status(401).json({ error: "Kirish kodi kiritilmagan yoki noto'g'ri." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (_) { body = {}; }
  }
  body = body || {};

  const mode = body.mode === "code" ? "code" : "chat";
  const imgPart = parseImageDataUrl(body.image);
  const customSys = typeof body.systemPrompt === "string" && body.systemPrompt.trim()
    ? ` Qo'shimcha ko'rsatma: ${body.systemPrompt.trim().slice(0, 500)}.`
    : "";

  let msgs = Array.isArray(body.messages) ? body.messages : [];
  msgs = msgs
    .slice(-10)
    .filter((m) => m && typeof m.text === "string" && m.text.trim())
    .map((m) => ({
      role: m.role === "user" ? "user" : "model",
      text: m.text.slice(0, 4000),
    }));
  while (msgs.length && msgs[0].role !== "user") msgs.shift();

  if (!msgs.length && imgPart) {
    msgs = [{ role: "user", text: "Ushbu rasmda nima bor? Batafsil tushuntirib ber." }];
  }

  if (!msgs.length) return res.status(400).json({ error: "Xabar bo'sh." });

  const contents = [];
  for (const m of msgs) {
    const last = contents[contents.length - 1];
    if (last && last.role === m.role) last.parts[0].text += "\n" + m.text;
    else contents.push({ role: m.role, parts: [{ text: m.text }] });
  }

  if (imgPart) {
    for (let i = contents.length - 1; i >= 0; i--) {
      if (contents[i].role === "user") {
        contents[i].parts.push({
          inlineData: {
            mimeType: imgPart.mimeType,
            data: imgPart.data,
          },
        });
        break;
      }
    }
  }

  const finalSystem = (mode === "code" ? SYSTEM_CODE : SYSTEM_CHAT) + customSys;

  const payload = {
    system_instruction: { parts: [{ text: finalSystem }] },
    contents,
    generationConfig: { maxOutputTokens: mode === "code" ? 8192 : 2048 },
  };

  let lastErr = "Noma'lum xato";
  const tried = [];
  try {
    const models = await getModels(key);
    for (const model of models) {
      for (let attempt = 0; attempt < 2; attempt++) {
        let r, data;
        try {
          r = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
            {
              method: "POST",
              headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            }
          );
          data = await r.json();
        } catch (e) {
          lastErr = "Gemini bilan bog'lanib bo'lmadi.";
          await sleep(700);
          continue;
        }
        if (r.ok) {
          const parts = (data.candidates && data.candidates[0] && data.candidates[0].content &&
            data.candidates[0].content.parts) || [];
          const text = parts.map((p) => p.text || "").join("");
          if (text) return res.status(200).json({ text, model });
          lastErr = "Gemini bo'sh javob qaytardi.";
          break;
        }
        lastErr = `Gemini xatosi (${r.status}): ${(data && data.error && data.error.message) || ""}`;
        tried.push(`${model}:${r.status}`);
        if ([400, 401, 403].includes(r.status)) {
          return res.status(502).json({ error: lastErr });
        }
        if ([429, 500, 503].includes(r.status)) {
          await sleep(700);
          continue;
        }
        break;
      }
    }
  } catch (e) {
    lastErr = "Server xatosi: " + e.message;
  }
  return res.status(502).json({
    error: lastErr + (tried.length ? ` (sinalgan: ${tried.join(", ")})` : ""),
  });
};