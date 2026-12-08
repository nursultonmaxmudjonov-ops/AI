# Aurius veb-versiya (Vercel + telefon)

Papka tarkibi:
```
index.html        - sahifa (telefon va kompyuterga moslashgan)
api/chat.js       - server funksiyasi (Gemini kaliti shu yerda yashirin ishlaydi)
vercel.json       - sozlama
manifest.json, icon.svg - telefon ekraniga o'rnatish uchun
```

## Vercel'ga joylash (GitHub orqali)
1. github.com da yangi repository oching (masalan `aurius`).
2. "Add file > Upload files" bilan shu papkadagi hamma fayllarni (api papkasi bilan) yuklang.
   `gemini_key.txt` yoki kalit yozilgan hech qanday faylni YUKLAMANG.
3. vercel.com ga GitHub bilan kiring > **Add New > Project** > repository'ni tanlang > **Import**.
4. Deploy tugmasini bosishdan OLDIN **Environment Variables** bo'limiga qo'shing:
   - `GEMINI_API_KEY` = yangi Gemini kalitingiz (aistudio.google.com/apikey)
   - `ACCESS_CODE` = o'zingiz o'ylab topgan maxfiy kod (tavsiya etiladi, pastga qarang)
5. **Deploy**. Bir daqiqadan keyin sizga `https://...vercel.app` manzil beriladi.

Kalit keyin qo'shilsa yoki o'zgartirilsa: Settings > Environment Variables, keyin Deployments > oxirgisini "Redeploy".

## Nega ACCESS_CODE kerak
Sahifa manzilini bilgan har kim sizning bepul kalitingiz kvotasini ishlatishi mumkin.
`ACCESS_CODE` qo'ysangiz, sahifa ochilgach ⚙ Sozlamalar ga kirib shu kodni bir marta kiritasiz
(telefon va kompyuterda alohida). Kodsiz so'rovlar rad etiladi.

## Telefonda
- Android Chrome: menyu > "Bosh ekranga qo'shish" yoki "Ilovani o'rnatish".
- iPhone Safari: Ulashish > "Bosh ekranga qo'shish".
- Ovoz kiritish Android Chrome'da va kompyuterda Chrome/Edge'da ishlaydi.
  iPhone'da ba'zan ishlamaydi; u holda klaviaturadagi mikrofon tugmasidan foydalaning.

## Cheklovlar (veb-versiyada)
- Kompyuterdagi ilovalarni (Word, Telegram Desktop...) ochib bo'lmaydi - brauzer buni qila olmaydi.
  Shu sababli veb-versiya faqat saytlarni ochadi (Telegram Web, Gmail, YouTube, Maps...).
  Kompyuter ilovalari uchun `aurius.py` ishlatiladi.
- Yozishmalar har bir qurilmaning o'z brauzerida saqlanadi (telefon va kompyuter tarixi alohida).

---
# Qurilmani boshqarish (kompyuter + telefon) va diagnostika

Brauzer ichidagi sahifa o'zi kompyuter ilovalarini ocha olmaydi va telefonni boshqara olmaydi.
Shuning uchun kompyuterda **agent** ishlaydi (`server.js` ichida, qo'shimcha o'rnatish shart emas, faqat Node.js 18+).

## 1. Ishga tushirish (kompyuterda)
```
cd aurius-web
echo GEMINI_API_KEY=sizning_kalitingiz > .env
node server.js
```
Terminalda ikki narsa chiqadi:
- `http://localhost:3000` va `http://192.168.x.x:3000` (telefon uchun manzil)
- **AGENT KALITI** - ⚙ Sozlamalar > Agent kaliti ga kiriting (har bir qurilmada bir marta).
  Kalit `.agent-token` fayliga saqlanadi (yoki `.env` ga `AGENT_TOKEN=...` yozing).

Telefonda: bir xil Wi-Fi'da brauzerda `http://192.168.x.x:3000` ni oching > "Ilovani o'rnatish".
Faqat shu kompyuterning o'zidan foydalanmoqchi bo'lsangiz `HOST=127.0.0.1` qo'ying.

Vercel'dagi sahifadan ham kompyuter agentiga ulanish mumkin: `.env` ga
`AGENT_ALLOWED_ORIGINS=https://sizning-sayt.vercel.app` yozing (kompyuterning brauzerida, `http://localhost:3000` ga ulanadi).

## 2. Buyruqlar (chatga yozing yoki ovozda ayting)
| Buyruq | Nima qiladi |
|---|---|
| `diagnostika` | Brauzer qurilmasi, AI server/Gemini, kompyuter (CPU, RAM, disk, batareya, internet) va ulangan telefon holati; muammolarni ogohlantiradi |
| `telefonni tekshir` / `kompyuterni tekshir` | Faqat o'shani tekshiradi |
| `kompyuterda word och`, `telegram och`, `vscode och`, `kalkulyator och` | Kompyuter ilovasini ochadi (Windows/macOS/Linux) |
| `telefonda whatsapp och` | Telefon ilovasini ochadi |
| `fonarik yoq/o'chir`, `vibratsiya`, `joylashuv`, `qo'ng'iroq qil +998...`, `sms +998... matn` | Telefonning o'zida (Android Chrome) |
| `telefon skrinshot`, `telefon orqaga`, `telefon bosh ekran`, `telefon ovozini ko'tar/pasaytir`, `telefon wifi o'chir`, `telefon bluetooth yoq`, `telefon yorqinlik 50`, `telefon pastga surish`, `telefon yoz: salom`, `telefon bos 500 900` | Kompyuter + ADB orqali telefonni to'liq boshqarish |
| `yordam` | Buyruqlar ro'yxati |

## 3. Telefonni boshqarish (ADB)
Brauzer telefon tizimini boshqara olmaydi - buning uchun Android'ning rasmiy vositasi ADB ishlatiladi:
1. Kompyuterga **Android platform-tools** o'rnating (developer.android.com/tools/releases/platform-tools) va `adb` PATH'da bo'lsin
   (yoki `.env` ga `ADB_PATH=C:\platform-tools\adb.exe`).
2. Telefonda: Sozlamalar > Telefon haqida > "Build number" ga 7 marta bosing > Dasturchi parametrlari > **USB debugging** ni yoqing.
3. USB bilan ulang, telefonda chiqqan ruxsatni tasdiqlang. (Simsiz: Dasturchi parametrlari > Wireless debugging.)
4. ⚙ Sozlamalar > "Ulanishni tekshirish" - "telefon ulangan" deb chiqishi kerak.

Xohlagan ilovani ochish: nomi (`telegram`, `whatsapp`, `youtube`, `chrome`, `instagram`, `gmail`, `maps`, `spotify`, `click`, `payme`...) yoki paket nomi (`com.whatsapp`).

## Xavfsizlik va cheklovlar
- Agent har bir so'rovda maxfiy kalitni tekshiradi; kalitsiz yoki ruxsatsiz saytdan kelgan so'rov rad etiladi.
- Ixtiyoriy shell buyruq bajarilmaydi: faqat tayyor amallar (ilova ochish, tugma, surish, skrinshot va h.k.) va qat'iy tekshirilgan argumentlar.
- Kalitni va `.env` ni hech kimga bermang, GitHub'ga yuklamang (`.gitignore` da turibdi).
- iPhone: brauzer orqali ilovalarni faqat URL sxemalari bilan ochish mumkin; ADB boshqaruvi faqat Android uchun.
- ADB orqali qo'ng'iroq faqat raqamni teradi, qo'ng'iroq tugmasini o'zingiz bosasiz. Qulf ekranni ochish yo'q.
- Telefon va kompyuterni boshqarish uchun kompyuter yoqilgan va `node server.js` ishlab turishi kerak.
