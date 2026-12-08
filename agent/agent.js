// Aurius agenti: kompyuterda ilovalarni ochadi, diagnostika qiladi va (ADB orqali) USB/Wi-Fi ulangan
// Android telefonni boshqaradi. Faqat lokal ishlaydi (node server.js), Vercel'da ishlamaydi.
//
// Xavfsizlik:
//  - har bir so'rov maxfiy AGENT_TOKEN bilan tasdiqlanadi (timing-safe solishtirish);
//  - brauzer manbasi (Origin) ruxsat etilgan ro'yxatda bo'lishi kerak;
//  - hech qachon shell orqali ixtiyoriy buyruq bajarilmaydi: faqat execFile + qat'iy tekshirilgan argumentlar.

const os = require("os");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFile, spawn } = require("child_process");

const PLATFORM = process.platform; // win32 | darwin | linux

/* ---------------------------- Token ---------------------------- */
function loadToken(dir) {
  if (process.env.AGENT_TOKEN) return process.env.AGENT_TOKEN;
  const f = path.join(dir, ".agent-token");
  try {
    const t = fs.readFileSync(f, "utf8").trim();
    if (t.length >= 16) return t;
  } catch (_) {}
  const t = crypto.randomBytes(12).toString("hex");
  try { fs.writeFileSync(f, t + "\n", { mode: 0o600 }); } catch (_) {}
  return t;
}

function safeEqual(a, b) {
  const A = Buffer.from(String(a || ""));
  const B = Buffer.from(String(b || ""));
  if (A.length !== B.length) return false;
  return crypto.timingSafeEqual(A, B);
}

/* ---------------------------- Yordamchilar ---------------------------- */
function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: opts.timeout || 8000, windowsHide: true, maxBuffer: opts.maxBuffer || 4 * 1024 * 1024, encoding: opts.encoding || "utf8" },
      (err, stdout, stderr) => resolve({ ok: !err, out: stdout, err: (stderr || (err && err.message) || "").toString().trim() }));
  });
}

function detach(cmd, args) {
  return new Promise((resolve) => {
    try {
      const p = spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: true });
      p.on("error", (e) => resolve({ ok: false, err: e.message }));
      p.unref();
      setTimeout(() => resolve({ ok: true }), 250);
    } catch (e) { resolve({ ok: false, err: e.message }); }
  });
}

const fmtBytes = (n) => {
  if (!isFinite(n)) return "?";
  const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return n.toFixed(n >= 100 || i === 0 ? 0 : 1) + " " + u[i];
};
const fmtUptime = (s) => {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return (d ? d + " kun " : "") + h + " soat " + m + " daq";
};

/* ---------------------------- Kompyuter: ilova ochish ---------------------------- */
// ism -> { win, mac, linux } ; "proto:" bilan boshlansa protokol sifatida ochiladi
const DESKTOP_APPS = {
  word: { win: "winword", mac: "Microsoft Word" },
  excel: { win: "excel", mac: "Microsoft Excel" },
  powerpoint: { win: "powerpnt", mac: "Microsoft PowerPoint" },
  outlook: { win: "outlook", mac: "Microsoft Outlook" },
  chrome: { win: "chrome", mac: "Google Chrome", linux: "google-chrome" },
  edge: { win: "msedge", mac: "Microsoft Edge", linux: "microsoft-edge" },
  firefox: { win: "firefox", mac: "Firefox", linux: "firefox" },
  telegram: { win: "tg:", mac: "Telegram", linux: "telegram-desktop" },
  whatsapp: { win: "whatsapp:", mac: "WhatsApp", linux: "whatsapp-desktop" },
  spotify: { win: "spotify:", mac: "Spotify", linux: "spotify" },
  discord: { win: "discord:", mac: "Discord", linux: "discord" },
  zoom: { win: "zoommtg:", mac: "zoom.us", linux: "zoom" },
  vscode: { win: "code", mac: "Visual Studio Code", linux: "code" },
  "visual studio code": { win: "code", mac: "Visual Studio Code", linux: "code" },
  "visual studio": { win: "devenv", mac: "Visual Studio Code", linux: "code" },
  kalkulyator: { win: "calc", mac: "Calculator", linux: "gnome-calculator" },
  calculator: { win: "calc", mac: "Calculator", linux: "gnome-calculator" },
  bloknot: { win: "notepad", mac: "TextEdit", linux: "gedit" },
  notepad: { win: "notepad", mac: "TextEdit", linux: "gedit" },
  paint: { win: "mspaint", mac: "Preview", linux: "gimp" },
  explorer: { win: "explorer", mac: "Finder", linux: "nautilus" },
  papka: { win: "explorer", mac: "Finder", linux: "nautilus" },
  fayllar: { win: "explorer", mac: "Finder", linux: "nautilus" },
  sozlamalar: { win: "ms-settings:", mac: "System Settings", linux: "gnome-control-center" },
  settings: { win: "ms-settings:", mac: "System Settings", linux: "gnome-control-center" },
  "vazifalar dispetcheri": { win: "taskmgr", mac: "Activity Monitor", linux: "gnome-system-monitor" },
  taskmgr: { win: "taskmgr", mac: "Activity Monitor", linux: "gnome-system-monitor" },
  terminal: { win: "wt", mac: "Terminal", linux: "gnome-terminal" },
  kamera: { win: "microsoft.windows.camera:", mac: "Photo Booth", linux: "cheese" },
  kalendar: { win: "outlookcal:", mac: "Calendar", linux: "gnome-calendar" },
  musiqa: { win: "mswindowsmusic:", mac: "Music", linux: "rhythmbox" },
  steam: { win: "steam:", mac: "Steam", linux: "steam" },
  obs: { win: "obs64", mac: "OBS", linux: "obs" },
  vlc: { win: "vlc", mac: "VLC", linux: "vlc" },
};

const NAME_RE = /^[\p{L}\d][\p{L}\d .\-_+]{0,59}$/u;

async function openDesktopApp(rawName) {
  const name = String(rawName || "").trim().toLowerCase();
  if (!NAME_RE.test(name)) return { ok: false, msg: "Ilova nomi noto'g'ri (faqat harf, raqam, bo'sh joy, . - _ +)." };
  const entry = DESKTOP_APPS[name];
  const plat = PLATFORM === "win32" ? "win" : PLATFORM === "darwin" ? "mac" : "linux";
  const target = entry ? (entry[plat] || entry.linux || name) : name;

  if (PLATFORM === "win32") {
    // PowerShell Start-Process: App Paths (winword, excel...) va protokollar (tg:) bilan ishlaydi.
    // target: yoki ishonchli jadvaldan, yoki NAME_RE bilan tekshirilgan (tirnoq/&/| yo'q).
    const r = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `Start-Process -FilePath '${target}'`], { timeout: 12000 });
    return r.ok ? { ok: true, msg: `${rawName} kompyuterda ochildi` }
      : { ok: false, msg: `"${rawName}" topilmadi yoki ochilmadi. ${r.err}`.trim() };
  }
  if (PLATFORM === "darwin") {
    const r = await run("open", ["-a", target], { timeout: 10000 });
    return r.ok ? { ok: true, msg: `${rawName} kompyuterda ochildi` } : { ok: false, msg: `"${rawName}" topilmadi. ${r.err}` };
  }
  // linux
  const g = await run("gtk-launch", [target + ".desktop"], { timeout: 6000 });
  if (g.ok) return { ok: true, msg: `${rawName} kompyuterda ochildi` };
  const w = await run("which", [target]);
  if (w.ok) {
    const d = await detach(target, []);
    return d.ok ? { ok: true, msg: `${rawName} kompyuterda ochildi` } : { ok: false, msg: d.err };
  }
  return { ok: false, msg: `"${rawName}" topilmadi.` };
}

async function openDesktopUrl(url) {
  let u;
  try { u = new URL(url); } catch (_) { return { ok: false, msg: "Manzil noto'g'ri." }; }
  if (!/^https?:$/.test(u.protocol)) return { ok: false, msg: "Faqat http/https manzillar." };
  const href = u.href;
  if (PLATFORM === "win32") {
    // explorer.exe URLni shell'siz ochadi
    const d = await detach("explorer.exe", [href]);
    return d.ok ? { ok: true, msg: "Brauzerda ochildi" } : { ok: false, msg: d.err };
  }
  const d = await detach(PLATFORM === "darwin" ? "open" : "xdg-open", [href]);
  return d.ok ? { ok: true, msg: "Brauzerda ochildi" } : { ok: false, msg: d.err };
}

/* ---------------------------- Kompyuter: diagnostika ---------------------------- */
async function cpuUsage() {
  const snap = () => os.cpus().reduce((a, c) => {
    const t = c.times; a.idle += t.idle; a.total += t.user + t.nice + t.sys + t.idle + t.irq; return a;
  }, { idle: 0, total: 0 });
  const a = snap();
  await new Promise((r) => setTimeout(r, 400));
  const b = snap();
  const total = b.total - a.total;
  return total > 0 ? Math.round((1 - (b.idle - a.idle) / total) * 100) : 0;
}

async function battery() {
  try {
    if (PLATFORM === "win32") {
      const r = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
        "Get-CimInstance Win32_Battery | Select-Object EstimatedChargeRemaining,BatteryStatus | ConvertTo-Json -Compress"], { timeout: 7000 });
      if (!r.ok || !r.out.trim()) return null;
      const j = JSON.parse(r.out.trim());
      const o = Array.isArray(j) ? j[0] : j;
      return { percent: o.EstimatedChargeRemaining, charging: [2, 6, 7, 8, 9].includes(o.BatteryStatus) };
    }
    if (PLATFORM === "darwin") {
      const r = await run("pmset", ["-g", "batt"]);
      const m = r.out.match(/(\d+)%;\s*([\w ]+);/);
      return m ? { percent: +m[1], charging: !/discharging/.test(m[2]) } : null;
    }
    const dir = "/sys/class/power_supply";
    const bat = fs.readdirSync(dir).find((d) => d.startsWith("BAT"));
    if (!bat) return null;
    const percent = +fs.readFileSync(path.join(dir, bat, "capacity"), "utf8");
    const st = fs.readFileSync(path.join(dir, bat, "status"), "utf8").trim();
    return { percent, charging: st !== "Discharging" };
  } catch (_) { return null; }
}

async function disk() {
  try {
    const root = PLATFORM === "win32" ? (process.env.SystemDrive || "C:") + "\\" : "/";
    const s = await fs.promises.statfs(root);
    const total = s.blocks * s.bsize, free = s.bavail * s.bsize;
    return { total, free };
  } catch (_) { return null; }
}

async function netCheck() {
  const t0 = Date.now();
  try {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), 4000);
    const r = await fetch("https://www.google.com/generate_204", { signal: ctl.signal });
    clearTimeout(to);
    return { ok: r.status === 204 || r.ok, ms: Date.now() - t0 };
  } catch (_) { return { ok: false, ms: null }; }
}

async function laptopDiagnostics() {
  const [cpu, bat, dsk, net] = await Promise.all([cpuUsage(), battery(), disk(), netCheck()]);
  const total = os.totalmem(), free = os.freemem();
  const cpus = os.cpus();
  const memPct = Math.round(((total - free) / total) * 100);
  const warns = [];
  if (cpu > 90) warns.push("CPU juda band (" + cpu + "%)");
  if (memPct > 90) warns.push("Xotira (RAM) deyarli to'lgan (" + memPct + "%)");
  if (dsk && dsk.free / dsk.total < 0.1) warns.push("Diskda joy kam (" + fmtBytes(dsk.free) + " bo'sh)");
  if (bat && !bat.charging && bat.percent <= 20) warns.push("Batareya kam (" + bat.percent + "%) - zaryadga ulang");
  if (!net.ok) warns.push("Internet yo'q yoki sekin");
  return {
    kind: "laptop",
    platform: `${os.type()} ${os.release()} (${os.arch()})`,
    hostname: os.hostname(),
    cpu: { model: (cpus[0] && cpus[0].model.trim()) || "?", cores: cpus.length, usage: cpu },
    ram: { total: fmtBytes(total), used: fmtBytes(total - free), percent: memPct },
    disk: dsk ? { total: fmtBytes(dsk.total), free: fmtBytes(dsk.free), percent: Math.round((1 - dsk.free / dsk.total) * 100) } : null,
    battery: bat,
    uptime: fmtUptime(os.uptime()),
    network: net,
    node: process.version,
    warnings: warns,
  };
}

/* ---------------------------- Android (ADB) ---------------------------- */
const ADB = process.env.ADB_PATH || "adb";

async function adbDevices() {
  const r = await run(ADB, ["devices", "-l"], { timeout: 6000 });
  if (!r.ok && /ENOENT|not found|not recognized/i.test(r.err)) return { installed: false, devices: [] };
  const devices = r.out.split(/\r?\n/).slice(1).map((l) => l.trim()).filter(Boolean).map((l) => {
    const [serial, state, ...rest] = l.split(/\s+/);
    const model = (rest.find((x) => x.startsWith("model:")) || "").replace("model:", "");
    return { serial, state, model };
  }).filter((d) => d.serial && d.state);
  return { installed: true, devices };
}

async function pickDevice(serial) {
  const info = await adbDevices();
  if (!info.installed) return { err: "ADB o'rnatilmagan. Android platform-tools o'rnating (README'ga qarang)." };
  const ready = info.devices.filter((d) => d.state === "device");
  if (!ready.length) {
    const unauth = info.devices.find((d) => d.state === "unauthorized");
    if (unauth) return { err: "Telefon ruxsat kutmoqda: ekranda 'USB debugging'ga ruxsat berish oynasini tasdiqlang." };
    return { err: "Telefon topilmadi. USB bilan ulang va 'USB debugging'ni yoqing." };
  }
  if (serial) {
    const d = ready.find((x) => x.serial === serial);
    return d ? { serial: d.serial } : { err: "Bunday qurilma ulanmagan." };
  }
  return { serial: ready[0].serial, count: ready.length };
}

const adb = (serial, args, opts) => run(ADB, ["-s", serial, ...args], opts);
const sh = (serial, args, opts) => adb(serial, ["shell", ...args], opts);

const PHONE_APPS = {
  telegram: "org.telegram.messenger", whatsapp: "com.whatsapp", youtube: "com.google.android.youtube",
  chrome: "com.android.chrome", instagram: "com.instagram.android", gmail: "com.google.android.gm",
  maps: "com.google.android.apps.maps", xarita: "com.google.android.apps.maps", facebook: "com.facebook.katana",
  tiktok: "com.zhiliaoapp.musically", spotify: "com.spotify.music", drive: "com.google.android.apps.docs",
  playstore: "com.android.vending", "play market": "com.android.vending", "play store": "com.android.vending",
  messenger: "com.facebook.orca", snapchat: "com.snapchat.android", twitter: "com.twitter.android", x: "com.twitter.android",
  zoom: "us.zoom.videomeetings", discord: "com.discord", viber: "com.viber.voip", click: "air.com.ssdsoftwaresolutions.clickuz",
  payme: "uz.dida.payme", yandex: "ru.yandex.searchapp", taksi: "ru.yandex.taxi", gemini: "com.google.android.apps.bard",
};
const PHONE_INTENTS = {
  kamera: ["android.media.action.STILL_IMAGE_CAMERA"], camera: ["android.media.action.STILL_IMAGE_CAMERA"],
  sozlamalar: ["android.settings.SETTINGS"], settings: ["android.settings.SETTINGS"],
  telefon: ["android.intent.action.DIAL"], "qo'ng'iroq": ["android.intent.action.DIAL"],
  wifi: ["android.settings.WIFI_SETTINGS"], bluetooth: ["android.settings.BLUETOOTH_SETTINGS"],
  galereya: ["android.intent.action.VIEW", "-t", "image/*"], gallery: ["android.intent.action.VIEW", "-t", "image/*"],
  soat: ["android.intent.action.SHOW_ALARMS"], budilnik: ["android.intent.action.SHOW_ALARMS"],
};
const PKG_RE = /^[a-z][a-z0-9_]*(\.[A-Za-z0-9_]+)+$/;
const KEYS = { home: 3, orqaga: 4, back: 4, power: 26, quvvat: 26, "ovoz+": 24, "ovoz-": 25, mute: 164, wake: 224, recent: 187, menu: 82,
  play: 85, next: 87, prev: 88, enter: 66, delete: 67 };

async function phoneOpen(serial, rawName) {
  const name = String(rawName || "").trim().toLowerCase();
  if (PHONE_INTENTS[name]) {
    const a = PHONE_INTENTS[name];
    const args = ["am", "start", "-a", a[0], ...a.slice(1)];
    const r = await sh(serial, args);
    return r.ok ? { ok: true, msg: `${rawName} telefonda ochildi` } : { ok: false, msg: r.err };
  }
  const pkg = PHONE_APPS[name] || (PKG_RE.test(name) ? name : null);
  if (!pkg) return { ok: false, msg: `"${rawName}" telefonda tanilmadi. Paket nomini yozing (masalan com.whatsapp) yoki ma'lum ilovalardan birini ayting: ${Object.keys(PHONE_APPS).slice(0, 12).join(", ")}...` };
  const r = await sh(serial, ["monkey", "-p", pkg, "-c", "android.intent.category.LAUNCHER", "1"]);
  if (r.ok && !/No activities found|monkey aborted/i.test(r.out + r.err)) return { ok: true, msg: `${rawName} telefonda ochildi` };
  return { ok: false, msg: `"${rawName}" telefonda o'rnatilmagan yoki ochilmadi.` };
}

async function phoneCleanup(serial) {
  const memOf = async () => {
    const r = await sh(serial, ["cat", "/proc/meminfo"]);
    const g = (re, s) => { const m = s.match(re); return m ? m[1] : null; };
    return { avail: +g(/MemAvailable:\s+(\d+)/, r.out) * 1024, total: +g(/MemTotal:\s+(\d+)/, r.out) * 1024 };
  };
  const before = await memOf();
  const steps = [];
  // 1) fon jarayonlarini yopish (bu o'rnatsiz, ROOT talab qilmaydi)
  const kill = await sh(serial, ["am", "kill-all"], { timeout: 10000 });
  steps.push({ step: "Fon ilovalar yopildi", ok: kill.ok, note: kill.ok ? null : kill.err });
  // 2) keshlarni bo'shatish (barcha keshlarni olib tashlaydi)
  const trim = await sh(serial, ["pm", "trim-caches", "999999999999"], { timeout: 20000 });
  steps.push({ step: "Keshlar tozalandi", ok: trim.ok, note: trim.ok ? null : trim.err });
  // 3) bo'sh RAMni kompaktlash
  const compact = await sh(serial, ["settings", "put", "global", "ram_expand_size_list", "0"], { timeout: 5000 });
  void compact;
  const after = await memOf();
  const freed = Math.max(0, after.avail - before.avail);
  const cacheTrimmed = /Success/i.test(trim.out + "") || trim.ok;
  return {
    kind: "phone-cleanup",
    ramBefore: before.total ? { free: fmtBytes(before.avail), percent: Math.round(((before.total - before.avail) / before.total) * 100) } : null,
    ramAfter: after.total ? { free: fmtBytes(after.avail), percent: Math.round(((after.total - after.avail) / after.total) * 100) } : null,
    freedRam: before.total ? fmtBytes(freed) : null,
    cacheTrimmed,
    steps,
  };
}

async function phoneInstallApp(serial, rawName) {
  const name = String(rawName || "").trim().toLowerCase();
  if (!name) return { ok: false, msg: "O'rnatish uchun ilova nomini yozing (masalan 'telefona telegram o'rnat')." };
  const pkg = PHONE_APPS[name] || (PKG_RE.test(name) ? name : null);
  if (!pkg) return { ok: false, msg: `"${rawName}" telefonda tanilmadi. Ma'lum ilova nomini yozing (${Object.keys(PHONE_APPS).slice(0, 12).join(", ")}...) yoki Play Market paket nomini (masalan com.whatsapp).` };
  // Play Market sahifasini ochamiz - "O'rnatish" tugmasini o'z bosasiz
  const r = await sh(serial, ["am", "start", "-a", "android.intent.action.VIEW", "-d", "market://details?id=" + pkg]);
  if (r.ok) return { ok: true, msg: `Play Market'da "${rawName}" sahifasi ochildi - "O'rnatish" tugmasini bosasiz.` };
  const w = await sh(serial, ["am", "start", "-a", "android.intent.action.VIEW", "-d", "https://play.google.com/store/apps/details?id=" + pkg]);
  return w.ok ? { ok: true, msg: `Play Market'da "${rawName}" sahifasi ochildi - "O'rnatish" tugmasini bosasiz.` } : { ok: false, msg: w.err };
}

async function phoneDiagnostics(serial) {
  const [bat, model, android, mem, df, wifi] = await Promise.all([
    sh(serial, ["dumpsys", "battery"]),
    sh(serial, ["getprop", "ro.product.model"]),
    sh(serial, ["getprop", "ro.build.version.release"]),
    sh(serial, ["cat", "/proc/meminfo"]),
    sh(serial, ["df", "/data"]),
    sh(serial, ["dumpsys", "wifi"], { timeout: 10000 }),
  ]);
  const g = (re, s) => { const m = s.match(re); return m ? m[1] : null; };
  const level = +g(/level:\s*(\d+)/, bat.out);
  const status = +g(/status:\s*(\d+)/, bat.out); // 2=charging 5=full
  const temp = +g(/temperature:\s*(\d+)/, bat.out) / 10;
  const memTotal = +g(/MemTotal:\s+(\d+)/, mem.out) * 1024;
  const memAvail = +g(/MemAvailable:\s+(\d+)/, mem.out) * 1024;
  let dsk = null;
  const line = df.out.trim().split(/\r?\n/)[1];
  if (line) {
    const p = line.trim().split(/\s+/);
    if (p.length >= 4) dsk = { total: fmtBytes(+p[1] * 1024), free: fmtBytes(+p[3] * 1024), percent: Math.round((+p[2] / +p[1]) * 100) };
  }
  const warns = [];
  if (level && level <= 20 && status !== 2) warns.push(`Batareya kam (${level}%)`);
  if (temp >= 42) warns.push(`Telefon qizib ketgan (${temp.toFixed(1)}°C)`);
  if (memTotal && memAvail / memTotal < 0.1) warns.push("Xotira (RAM) kam qolgan");
  if (dsk && dsk.percent > 92) warns.push(`Xotirada joy kam (${dsk.free} bo'sh)`);
  return {
    kind: "phone",
    model: model.out.trim() || "?",
    android: android.out.trim() || "?",
    battery: isFinite(level) ? { percent: level, charging: status === 2 || status === 5, temp: isFinite(temp) ? temp : null } : null,
    ram: memTotal ? { total: fmtBytes(memTotal), used: fmtBytes(memTotal - memAvail), percent: Math.round(((memTotal - memAvail) / memTotal) * 100) } : null,
    disk: dsk,
    wifiOn: /Wi-?Fi is enabled/i.test(wifi.out) ? true : /Wi-?Fi is disabled/i.test(wifi.out) ? false : null,
    warnings: warns,
  };
}

async function phoneAction(a) {
  const dev = await pickDevice(a.serial);
  if (dev.err) return { ok: false, msg: dev.err };
  const s = dev.serial;
  const num = (v, lo, hi) => { const n = Math.round(Number(v)); return isFinite(n) && n >= lo && n <= hi ? n : null; };

  switch (a.action) {
    case "diagnostics": return { ok: true, data: await phoneDiagnostics(s) };
    case "cleanup": return { ok: true, data: await phoneCleanup(s) };
    case "install": return phoneInstallApp(s, a.name);
    case "open": return phoneOpen(s, a.name);
    case "url": {
      let u; try { u = new URL(a.url); } catch (_) { return { ok: false, msg: "Manzil noto'g'ri." }; }
      if (!/^https?:$/.test(u.protocol)) return { ok: false, msg: "Faqat http/https." };
      // qurilma shell'i orqali o'tadi: bitta tirnoq ichiga olamiz, ichida ' bo'lmasin
      const safe = "'" + u.href.replace(/'/g, "%27") + "'";
      const r = await sh(s, ["am", "start", "-a", "android.intent.action.VIEW", "-d", safe]);
      return r.ok ? { ok: true, msg: "Telefonda ochildi" } : { ok: false, msg: r.err };
    }
    case "key": {
      const code = KEYS[String(a.key || "").toLowerCase()];
      if (!code) return { ok: false, msg: "Noma'lum tugma. Mavjud: " + Object.keys(KEYS).join(", ") };
      const r = await sh(s, ["input", "keyevent", String(code)]);
      return r.ok ? { ok: true, msg: `Tugma bosildi: ${a.key}` } : { ok: false, msg: r.err };
    }
    case "tap": {
      const x = num(a.x, 0, 10000), y = num(a.y, 0, 10000);
      if (x === null || y === null) return { ok: false, msg: "Koordinatalar noto'g'ri." };
      const r = await sh(s, ["input", "tap", String(x), String(y)]);
      return r.ok ? { ok: true, msg: `Bosildi (${x}, ${y})` } : { ok: false, msg: r.err };
    }
    case "swipe": {
      const dirs = { yuqori: [540, 1500, 540, 500], pastga: [540, 500, 540, 1500], chap: [900, 1000, 200, 1000], "o'ng": [200, 1000, 900, 1000] };
      const d = dirs[String(a.dir || "").toLowerCase()];
      if (!d) return { ok: false, msg: "Yo'nalish: yuqori, pastga, chap, o'ng." };
      const r = await sh(s, ["input", "swipe", ...d.map(String), "300"]);
      return r.ok ? { ok: true, msg: "Surildi" } : { ok: false, msg: r.err };
    }
    case "text": {
      const t = String(a.text || "").slice(0, 200);
      if (!/^[A-Za-z\d .,@:/_+\-]+$/.test(t)) {
        return { ok: false, msg: "ADB faqat lotin harflari, raqam va oddiy belgilarni yoza oladi." };
      }
      const r = await sh(s, ["input", "text", t.replace(/ /g, "%s")]);
      return r.ok ? { ok: true, msg: "Matn yozildi" } : { ok: false, msg: r.err };
    }
    case "screenshot": {
      const r = await run(ADB, ["-s", s, "exec-out", "screencap", "-p"], { timeout: 15000, encoding: "buffer", maxBuffer: 20 * 1024 * 1024 });
      if (!r.ok || !r.out || !r.out.length) return { ok: false, msg: "Skrinshot olinmadi. " + r.err };
      return { ok: true, msg: "Skrinshot tayyor", image: "data:image/png;base64," + Buffer.from(r.out).toString("base64") };
    }
    case "wifi": {
      const on = a.on === true || a.on === "on";
      const r = await sh(s, ["svc", "wifi", on ? "enable" : "disable"]);
      return r.ok ? { ok: true, msg: `Wi-Fi ${on ? "yoqildi" : "o'chirildi"}` } : { ok: false, msg: r.err };
    }
    case "bluetooth": {
      const on = a.on === true || a.on === "on";
      const r = await sh(s, ["svc", "bluetooth", on ? "enable" : "disable"]);
      return r.ok ? { ok: true, msg: `Bluetooth ${on ? "yoqildi" : "o'chirildi"}` } : { ok: false, msg: r.err };
    }
    case "brightness": {
      const p = num(a.percent, 1, 100);
      if (p === null) return { ok: false, msg: "Yorqinlik 1-100 oralig'ida bo'lsin." };
      await sh(s, ["settings", "put", "system", "screen_brightness_mode", "0"]);
      const r = await sh(s, ["settings", "put", "system", "screen_brightness", String(Math.round((p / 100) * 255))]);
      return r.ok ? { ok: true, msg: `Yorqinlik ${p}%` } : { ok: false, msg: r.err };
    }
    case "volume": {
      const code = a.dir === "up" ? 24 : a.dir === "down" ? 25 : 164;
      const times = a.dir === "mute" ? 1 : (num(a.times, 1, 15) || 3);
      for (let i = 0; i < times; i++) await sh(s, ["input", "keyevent", String(code)]);
      return { ok: true, msg: a.dir === "mute" ? "Ovoz o'chirildi/yoqildi" : `Ovoz ${a.dir === "up" ? "ko'tarildi" : "pasaytirildi"}` };
    }
    case "wake": {
      await sh(s, ["input", "keyevent", "224"]);
      return { ok: true, msg: "Ekran yoqildi (qulf ochilmaydi)" };
    }
    case "lock": {
      await sh(s, ["input", "keyevent", "223"]);
      return { ok: true, msg: "Ekran o'chirildi" };
    }
    case "dial": {
      const n = String(a.number || "").replace(/[\s\-()]/g, "");
      if (!/^\+?\d{3,15}$/.test(n)) return { ok: false, msg: "Telefon raqami noto'g'ri." };
      const r = await sh(s, ["am", "start", "-a", "android.intent.action.DIAL", "-d", "tel:" + n]);
      return r.ok ? { ok: true, msg: `${n} raqami terildi (qo'ng'iroq tugmasini o'zingiz bosasiz)` } : { ok: false, msg: r.err };
    }
    default: return { ok: false, msg: "Noma'lum telefon amali." };
  }
}

/* ---------------------------- HTTP qatlam ---------------------------- */
function createAgent({ dir, port }) {
  const token = loadToken(dir);
  const extraOrigins = (process.env.AGENT_ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);

  function originAllowed(req) {
    const origin = req.headers.origin;
    if (!origin) return true; // same-origin GET yoki curl; token baribir shart
    try {
      const o = new URL(origin);
      const host = (req.headers.host || "").toLowerCase();
      if (o.host.toLowerCase() === host) return true; // o'sha server (localhost yoki LAN IP)
    } catch (_) { return false; }
    return extraOrigins.includes(origin);
  }

  function cors(req, res) {
    const origin = req.headers.origin;
    if (origin && originAllowed(req)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Headers", "content-type, x-agent-token");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Private-Network", "true");
    }
  }

  const send = (req, res, code, obj) => {
    cors(req, res);
    res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(obj));
  };

  async function readBody(req) {
    let size = 0; const chunks = [];
    for await (const c of req) { size += c.length; if (size > 64 * 1024) throw new Error("Juda katta"); chunks.push(c); }
    try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch (_) { return {}; }
  }

  async function handle(req, res, pathname) {
    if (req.method === "OPTIONS") {
      if (!originAllowed(req)) { res.writeHead(403); return res.end(); }
      cors(req, res); res.writeHead(204); return res.end();
    }
    if (!originAllowed(req)) return send(req, res, 403, { ok: false, msg: "Bu manbaga ruxsat yo'q (AGENT_ALLOWED_ORIGINS)." });

    const supplied = req.headers["x-agent-token"];

    if (pathname === "/agent/ping") {
      // token'siz faqat "agent mavjud" ma'lumoti; tafsilot faqat token bilan
      const authed = safeEqual(supplied, token);
      const base = { ok: true, agent: true, authed };
      if (!authed) return send(req, res, 200, base);
      const a = await adbDevices();
      return send(req, res, 200, { ...base, os: PLATFORM, hostname: os.hostname(), adb: a });
    }

    if (!safeEqual(supplied, token)) return send(req, res, 401, { ok: false, msg: "Agent kaliti (token) noto'g'ri yoki kiritilmagan." });
    if (pathname !== "/agent/run" || req.method !== "POST") return send(req, res, 404, { ok: false, msg: "Topilmadi" });

    let body;
    try { body = await readBody(req); } catch (e) { return send(req, res, 413, { ok: false, msg: e.message }); }
    const target = body.target === "phone" ? "phone" : "laptop";
    const action = String(body.action || "");

    try {
      if (target === "laptop") {
        if (action === "diagnostics") return send(req, res, 200, { ok: true, data: await laptopDiagnostics() });
        if (action === "open") return send(req, res, 200, await openDesktopApp(body.name));
        if (action === "url") return send(req, res, 200, await openDesktopUrl(body.url));
        return send(req, res, 400, { ok: false, msg: "Kompyuter uchun noma'lum amal." });
      }
      const out = await phoneAction({ ...body, action });
      return send(req, res, 200, out);
    } catch (e) {
      return send(req, res, 500, { ok: false, msg: "Agent xatosi: " + e.message });
    }
  }

  return { handle, token, port };
}

module.exports = { createAgent };
