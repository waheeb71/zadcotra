"use strict";

/**
 * فوال زاد سقطرى — standalone server (Node.js 18+, no npm dependencies).
 *
 * Serves the built frontend from ./public, stores the menu/settings/orders
 * in ./data/database.json, and uploaded panel images in ./uploads.
 * The frontend talks to POST /actions with { action, args } and receives
 * { data } on success or { error } on failure — the same contract the
 * original build used, so the shipped bundle runs unchanged.
 *
 * Managers sign in at /#admin (or /admin) with a username and password.
 * The shipped database carries the two initial manager accounts the
 * owner specified, with salted hashes only (never plaintext) and a
 * forced password change at first sign-in. No ADMIN_PASSWORD or other
 * environment secret is needed; managers are added, edited, and
 * deleted from the panel settings.
 */

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const zlib = require("node:zlib");

const ROOT = __dirname;

// Minimal .env loader (platform environment variables always win).
try {
  for (const line of fs.readFileSync(path.join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch { /* no .env file: fine */ }

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const PUBLIC_DIR = path.resolve(ROOT, process.env.PUBLIC_DIR || "public");
const DATA_FILE = path.resolve(ROOT, process.env.DATA_FILE || "data/database.json");
const SEED_FILE = path.resolve(ROOT, "data/seed.json");
const UPLOAD_DIR = path.resolve(ROOT, process.env.UPLOAD_DIR || "uploads");
const TRUST_PROXY = process.env.TRUST_PROXY === "1";

const DEFAULT_SETTINGS = {
  restaurantName: "فوال زاد سقطرى",
  tagline: "مطعم يمني في الخبر — فول وكبدة ومعصوب ومطبق",
  welcome: "أهلًا بك في فوال زاد سقطرى. تصفح المنيو، أضف أطباقك إلى السلة، وأرسل طلبك عبر واتساب.",
  phone: "0506283440",
  whatsapp: "0506283440",
  address: "الراكة، شارع خالد بن الوليد، مجمع الدانوب، الخبر",
  hours: "يوميًا من 5:00 صباحًا إلى 12:00 منتصف الليل",
  googleUrl: "https://share.google/YtLqXFh83RVcK31Jm",
  hungerStationUrl:
    "https://hungerstation.com/sa-ar/restaurants/regions/%D8%A7%D9%84%D8%AE%D8%A8%D8%B1/%D9%82%D8%B1%D8%B7%D8%A8%D8%A9/%d9%81%d9%88%d8%a7%d9%84-%d8%b2%d8%a7%d8%af-%d8%b3%d9%82%d8%b7%d8%b1%d9%89-201922",
  isOpen: true,
  deliveryFee: 0,
  minOrder: 0,
  rating: "4.4 من 417 مراجعة على Google",
  seoTitle: "فوال زاد سقطرى الخبر | مطعم يمني — المنيو والطلب عبر واتساب",
  seoDescription:
    "فوال زاد سقطرى في الراكة بالخبر: مطعم يمني للفطور والعشاء — فول قلابة وخويشة وكبدة ومعصوب وعريكة ومطبق وفحسة صنعاني. تصفح المنيو بالأسعار بالريال واطلب عبر واتساب.",
  seoKeywords:
    "فوال زاد سقطرى, مطعم يمني الخبر, فطور يمني الخبر, فول قلابة, خويشة, معصوب, عريكة, مطبق, كبدة, فحسة صنعاني, الراكة, مطعم فوال الخبر, طلب واتساب",
  menuTemplate: "default",
  menuMotionDirection: "right",
  heroTitle: "طعم يمني أصيل",
  heroSubtitle: "أطباق شعبية طازجة تُحضّر كل يوم في الراكة بالخبر",
  productBg: "current",
};

// «من نحن» / «اتصل بنا» page content, editable per language from the panel.
// Empty language = the client's built-in translation. Mirrors pagesSchema
// in source/server/src/actions.ts.
const PAGE_FIELDS = {
  about: ["intro", "visionTitle", "visionText", "missionTitle", "missionText",
    "storyTitle", "story1", "story2", "signatureTitle", "signatureText",
    "whyTitle", "why1Title", "why1Text", "why2Title", "why2Text",
    "why3Title", "why3Text", "why4Title", "why4Text", "why5Title", "why5Text"],
  contact: ["intro", "hungerStationText", "faqTitle", "faq1Q", "faq1A",
    "faq2Q", "faq2Free", "faq2Fee", "faqMin", "faq3Q", "faq3A"],
};
const PAGE_LANGS = ["ar", "en", "bn", "ur", "hi"];
function emptyPages() {
  const section = (fields) => Object.fromEntries(fields.map((f) => [f, {}]));
  return { about: section(PAGE_FIELDS.about), contact: section(PAGE_FIELDS.contact), signatureItemIds: [] };
}
function mergePages(raw) {
  const out = emptyPages();
  if (!raw || typeof raw !== "object") return out;
  for (const key of ["about", "contact"]) {
    const stored = raw[key] && typeof raw[key] === "object" ? raw[key] : {};
    for (const field of PAGE_FIELDS[key]) {
      const texts = stored[field] && typeof stored[field] === "object" ? stored[field] : {};
      for (const lang of PAGE_LANGS) {
        if (typeof texts[lang] === "string" && texts[lang].length <= 2000) out[key][field][lang] = texts[lang];
      }
    }
  }
  if (Array.isArray(raw.signatureItemIds)) {
    out.signatureItemIds = raw.signatureItemIds.filter((n) => Number.isInteger(n)).slice(0, 24);
  }
  return out;
}
function normalizeHero(raw) {
  if (raw && (raw.kind === "image" || raw.kind === "video") && typeof raw.url === "string" && raw.url) {
    return { kind: raw.kind, url: raw.url, source: raw.source === "upload" ? "upload" : "url" };
  }
  return null;
}

// ---------------------------------------------------------------- database
const DISPLAY_STYLES = ["inherit", "grid", "right-to-left", "left-to-right", "coverflow"];
const ABOUT_CONTENT_VERSION = 2;

function emptyDb() {
  return {
    version: 1,
    aboutVersion: ABOUT_CONTENT_VERSION,
    settings: { ...DEFAULT_SETTINGS },
    pages: emptyPages(),
    hero: null,
    categories: [],
    items: [],
    orders: [],
    admins: [],
    loginAttempts: [],
    auth: { sessionSecret: "" },
    nextIds: { category: 1, item: 1, order: 1, admin: 1 },
  };
}

function normalizeDb(raw) {
  const rawAboutVersion = raw && typeof raw === "object" ? raw.aboutVersion : undefined;
  const db = { ...emptyDb(), ...(raw && typeof raw === "object" ? raw : {}) };
  db.settings = { ...DEFAULT_SETTINGS, ...(db.settings || {}) };
  if (!["default", "motion"].includes(db.settings.menuTemplate)) db.settings.menuTemplate = DEFAULT_SETTINGS.menuTemplate;
  if (!["right", "left", "alternate"].includes(db.settings.menuMotionDirection)) {
    db.settings.menuMotionDirection = DEFAULT_SETTINGS.menuMotionDirection;
  }
  if (!["current", "deep", "olive"].includes(db.settings.productBg)) db.settings.productBg = DEFAULT_SETTINGS.productBg;
  db.pages = mergePages(db.pages);
  // One-time upgrade matching the current site: version 2 is the approved
  // «من نحن» structure (تعريف، رؤيتنا، رسالتنا، قيمنا، قصتنا). Clear only
  // the old About texts so the built-in approved wording renders; contact
  // content and signature-dish picks are preserved and remain editable.
  if (rawAboutVersion !== ABOUT_CONTENT_VERSION) {
    db.pages.about = emptyPages().about;
    db.aboutVersion = ABOUT_CONTENT_VERSION;
  }
  db.hero = normalizeHero(db.hero);
  db.categories = (Array.isArray(db.categories) ? db.categories : []).map((cat) => ({
    ...cat,
    displayStyle: DISPLAY_STYLES.includes(cat?.displayStyle) ? cat.displayStyle : "inherit",
  }));
  db.items = Array.isArray(db.items) ? db.items : [];
  db.orders = Array.isArray(db.orders) ? db.orders : [];
  // Manager accounts. A pre-multi-manager database carried a single
  // auth.passwordHash; keep it aside for the one-time migration in
  // initAuth below instead of dropping it here.
  const legacyPasswordHash =
    db.auth && typeof db.auth.passwordHash === "string" && db.auth.passwordHash
      ? db.auth.passwordHash
      : null;
  db.auth = { sessionSecret: "", ...(db.auth || {}) };
  delete db.auth.passwordHash;
  if (legacyPasswordHash) db.legacyPasswordHash = legacyPasswordHash;
  db.admins = (Array.isArray(db.admins) ? db.admins : [])
    .filter((a) => a && Number.isInteger(a.id) && typeof a.username === "string" && typeof a.passwordHash === "string")
    .map((a) => ({
      id: a.id,
      username: a.username,
      displayName: typeof a.displayName === "string" ? a.displayName : "",
      passwordHash: a.passwordHash,
      mustChangePassword: a.mustChangePassword === true,
      createdAt: typeof a.createdAt === "string" ? a.createdAt : new Date(0).toISOString(),
      updatedAt: typeof a.updatedAt === "string" ? a.updatedAt : new Date(0).toISOString(),
    }));
  const attemptCutoff = Date.now() - 15 * 60 * 1000;
  db.loginAttempts = (Array.isArray(db.loginAttempts) ? db.loginAttempts : []).filter(
    (t) => t && typeof t.usernameLower === "string" && Number(t.attemptedAt) > attemptCutoff,
  );
  const maxId = (rows) => rows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0);
  db.nextIds = {
    category: Math.max(Number(db.nextIds?.category) || 0, maxId(db.categories) + 1),
    item: Math.max(Number(db.nextIds?.item) || 0, maxId(db.items) + 1),
    order: Math.max(Number(db.nextIds?.order) || 0, maxId(db.orders) + 1),
    admin: Math.max(Number(db.nextIds?.admin) || 0, maxId(db.admins) + 1),
  };
  return db;
}

function loadDb() {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE) && fs.existsSync(SEED_FILE)) {
    fs.copyFileSync(SEED_FILE, DATA_FILE);
  }
  if (fs.existsSync(DATA_FILE)) {
    return normalizeDb(JSON.parse(fs.readFileSync(DATA_FILE, "utf8")));
  }
  return normalizeDb(null);
}

let db = loadDb();

// If UPLOAD_DIR points at a fresh persistent disk, seed it with the
// bundled current hero video referenced by the initial database.
try {
  const bundledHero = path.join(ROOT, "uploads", "hero-current.mp4");
  const servedHero = path.join(UPLOAD_DIR, "hero-current.mp4");
  if (bundledHero !== servedHero && fs.existsSync(bundledHero) && !fs.existsSync(servedHero)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    fs.copyFileSync(bundledHero, servedHero);
  }
} catch (err) {
  console.error("[zad] Could not seed hero-current.mp4 into UPLOAD_DIR:", err.message);
}

function saveDb() {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = `${DATA_FILE}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, DATA_FILE);
}

// ------------------------------------------------------------------- auth
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || typeof password !== "string") return false;
  const [kind, salt, expected] = String(stored).split("$");
  if (kind !== "scrypt" || !salt || !expected) return false;
  const actual = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expected, "hex");
  return actual.length === expectedBuf.length && crypto.timingSafeEqual(actual, expectedBuf);
}

// Session tokens are bound to the manager account and its current
// password hash, so changing a manager's password (or deleting the
// account) immediately ends that manager's existing sessions.
function makeToken(admin) {
  const payload = Buffer.from(
    JSON.stringify({ sub: admin.id, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 }),
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", db.auth.sessionSecret)
    .update(`${payload}.${admin.passwordHash}`)
    .digest("base64url");
  return `${payload}.${sig}`;
}

// Returns the signed-in manager. A manager still on a temporary
// password is refused every panel action except the ones that let
// them change it (adminData / adminChangePassword pass
// allowMustChange), mirroring the Muse version.
function requireAdmin(token, opts = {}) {
  const fail = () => {
    const err = new Error("جلسة لوحة التحكم غير صالحة، سجل الدخول من جديد.");
    err.status = 401;
    throw err;
  };
  if (!token || typeof token !== "string") fail();
  const [payload, sig] = token.split(".");
  if (!payload || !sig) fail();
  let parsed;
  try { parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch { fail(); }
  if (!parsed || !(parsed.exp > Date.now()) || !Number.isInteger(parsed.sub)) fail();
  const admin = db.admins.find((a) => a.id === parsed.sub);
  if (!admin) fail();
  const expected = crypto
    .createHmac("sha256", db.auth.sessionSecret)
    .update(`${payload}.${admin.passwordHash}`)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) fail();
  if (admin.mustChangePassword && !opts.allowMustChange) {
    const err = new Error("غيّر كلمة المرور المؤقتة أولًا من الإعدادات، ثم تابع عملك في اللوحة.");
    err.status = 403;
    throw err;
  }
  return admin;
}

const adminOut = (a) => ({
  id: a.id,
  username: a.username,
  displayName: a.displayName,
  mustChangePassword: a.mustChangePassword === true,
  createdAt: a.createdAt,
});

// First initialization: the shipped seed/database already carry the
// two initial manager accounts (salted hashes only, forced change at
// first sign-in). If a database somehow has no managers at all —
// e.g. DATA_FILE pointed at an existing empty file — restore those
// initial accounts from data/seed.json. A pre-multi-manager database
// instead migrates its single panel password to a manager account
// named "admin" so the owner keeps signing in with the same password
// and can add the other managers from the settings.
(function initAuth() {
  let changed = false;
  if (!db.auth.sessionSecret) {
    db.auth.sessionSecret = crypto.randomBytes(32).toString("hex");
    changed = true;
  }
  if (db.admins.length === 0 && db.legacyPasswordHash) {
    const now = new Date().toISOString();
    db.admins = [{
      id: db.nextIds.admin++,
      username: "admin",
      displayName: "المدير",
      passwordHash: db.legacyPasswordHash,
      mustChangePassword: false,
      createdAt: now,
      updatedAt: now,
    }];
    changed = true;
    console.log("[zad] Migrated the previous single panel password to manager account \"admin\".");
  }
  delete db.legacyPasswordHash;
  if (db.admins.length === 0 && fs.existsSync(SEED_FILE)) {
    try {
      const seed = normalizeDb(JSON.parse(fs.readFileSync(SEED_FILE, "utf8")));
      if (seed.admins.length > 0) {
        db.admins = seed.admins;
        db.nextIds.admin = Math.max(db.nextIds.admin, seed.nextIds.admin);
        changed = true;
        console.log("[zad] Initial manager accounts restored from data/seed.json.");
      }
    } catch (err) {
      console.error("[zad] Could not read initial managers from seed:", err.message);
    }
  }
  if (db.admins.length === 0) {
    console.log("[zad] WARNING: no manager accounts exist and none could be seeded; the panel cannot be opened. Restore data/seed.json from the package.");
  }
  if (changed) saveDb();
})();

// ------------------------------------------------------------- validation
function bad(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}
function str(value, max, label) {
  if (typeof value !== "string") throw bad(`${label} غير صالح.`);
  const v = value.trim();
  if (v.length > max) throw bad(`${label} أطول من الحد المسموح.`);
  return v;
}
function reqStr(value, max, label) {
  const v = str(value, max, label);
  if (!v) throw bad(`${label} مطلوب.`);
  return v;
}
function num(value, min, max, label) {
  const v = Number(value);
  if (!Number.isFinite(v) || v < min || v > max) throw bad(`${label} غير صالح.`);
  return v;
}
function int(value, min, max, label) {
  const v = num(value, min, max, label);
  if (!Number.isInteger(v)) throw bad(`${label} غير صالح.`);
  return v;
}
function translations(value, keys) {
  const out = {};
  if (value && typeof value === "object") {
    for (const key of keys) {
      if (typeof value[key] === "string" && value[key].trim()) {
        out[key] = str(value[key], key.startsWith("desc") ? 500 : 160, "الترجمة");
      }
    }
  }
  return out;
}
const ITEM_TR_KEYS = ["bn", "ur", "hi", "descEn", "descBn", "descUr", "descHi"];
const CAT_TR_KEYS = ["bn", "ur", "hi"];

function sanitizeSettings(s) {
  if (!s || typeof s !== "object") throw bad("الإعدادات غير صالحة.");
  return {
    restaurantName: str(s.restaurantName, 80, "اسم المطعم"),
    tagline: str(s.tagline, 160, "الشعار النصي"),
    welcome: str(s.welcome, 400, "نص الترحيب"),
    phone: str(s.phone, 30, "رقم الاتصال"),
    whatsapp: str(s.whatsapp, 30, "رقم واتساب"),
    address: str(s.address, 200, "العنوان"),
    hours: str(s.hours, 120, "ساعات العمل"),
    googleUrl: str(s.googleUrl, 500, "رابط Google"),
    hungerStationUrl: str(s.hungerStationUrl ?? "", 500, "رابط هنقرستيشن"),
    isOpen: s.isOpen === true,
    deliveryFee: num(s.deliveryFee, 0, 1000, "رسوم التوصيل"),
    minOrder: num(s.minOrder, 0, 10000, "الحد الأدنى للطلب"),
    rating: str(s.rating, 40, "التقييم"),
    seoTitle: str(s.seoTitle, 120, "عنوان SEO"),
    seoDescription: str(s.seoDescription, 300, "وصف SEO"),
    seoKeywords: str(s.seoKeywords, 600, "كلمات SEO"),
    menuTemplate: ["default", "motion"].includes(s.menuTemplate) ? s.menuTemplate : (() => { throw bad("قالب عرض الأصناف غير صالح."); })(),
    menuMotionDirection: ["right", "left", "alternate"].includes(s.menuMotionDirection) ? s.menuMotionDirection : (() => { throw bad("اتجاه حركة الأصناف غير صالح."); })(),
    heroTitle: str(s.heroTitle ?? "", 120, "عنوان الهيرو"),
    heroSubtitle: str(s.heroSubtitle ?? "", 240, "نص الهيرو"),
    productBg: ["current", "deep", "olive"].includes(s.productBg) ? s.productBg : (() => { throw bad("لون خلفية المنتجات غير صالح."); })(),
  };
}

function saveUploadedImage(image, prefix) {
  if (!image || typeof image !== "object") return null;
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[image.mimeType];
  if (!ext) throw bad("الصورة يجب أن تكون JPG أو PNG أو WebP.");
  if (typeof image.dataBase64 !== "string" || !image.dataBase64) throw bad("بيانات الصورة غير صالحة.");
  const bytes = Buffer.from(image.dataBase64, "base64");
  if (bytes.length === 0 || bytes.length > 10 * 1024 * 1024) throw bad("حجم الصورة غير صالح (الحد 10MB).");
  const name = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  fs.writeFileSync(path.join(UPLOAD_DIR, name), bytes);
  return `/uploads/${name}`;
}

function saveUploadedHero(file) {
  const types = {
    "image/jpeg": ["image", "jpg"], "image/png": ["image", "png"], "image/webp": ["image", "webp"],
    "video/mp4": ["video", "mp4"], "video/webm": ["video", "webm"],
  };
  const found = file && typeof file === "object" ? types[file.mimeType] : null;
  if (!found) throw bad("الملف يجب أن يكون صورة JPG أو PNG أو WebP، أو فيديو MP4 أو WebM.");
  if (typeof file.dataBase64 !== "string" || !file.dataBase64) throw bad("اختر ملف صورة أو فيديو أولًا.");
  if (file.dataBase64.length > 20_000_000) throw bad("الملف كبير جدًا (الحد 15 ميغابايت). جرّب ملفًا أصغر أو رابطًا مباشرًا.");
  const bytes = Buffer.from(file.dataBase64, "base64");
  if (bytes.length === 0 || bytes.length > 15 * 1024 * 1024) throw bad("الملف كبير جدًا (الحد 15 ميغابايت). جرّب ملفًا أصغر أو رابطًا مباشرًا.");
  const name = `hero-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${found[1]}`;
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  fs.writeFileSync(path.join(UPLOAD_DIR, name), bytes);
  return { kind: found[0], url: `/uploads/${name}`, source: "upload" };
}

// ------------------------------------------------------------------ views
const bySort = (a, b) => (a.sortOrder - b.sortOrder) || (a.id - b.id);
const categoryOut = (c) => ({
  id: c.id, nameAr: c.nameAr, nameEn: c.nameEn || "", sortOrder: c.sortOrder || 0,
  imageAsset: c.imageAsset ?? null, imageUrl: c.imageUrl ?? null,
  translations: c.translations || {},
  displayStyle: DISPLAY_STYLES.includes(c.displayStyle) ? c.displayStyle : "inherit",
});
const itemOut = (i) => ({
  id: i.id, categoryId: i.categoryId, nameAr: i.nameAr, nameEn: i.nameEn || "",
  description: i.description || "", price: i.price,
  imageAsset: i.imageAsset ?? null, imageUrl: i.imageUrl ?? null,
  visible: i.visible !== false, sortOrder: i.sortOrder || 0,
  featured: i.featured || 0, keywords: i.keywords || "",
  translations: i.translations || {},
});

function popularItems(visibleItems) {
  const qtyByItem = new Map();
  for (const order of db.orders) {
    for (const line of order.lines || []) {
      qtyByItem.set(line.itemId, (qtyByItem.get(line.itemId) || 0) + (line.qty || 0));
    }
  }
  const visibleIds = new Set(visibleItems.map((i) => i.id));
  const fromOrders = [...qtyByItem.entries()]
    .filter(([id]) => visibleIds.has(id))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([id]) => id);
  if (db.orders.length >= 5 && fromOrders.length >= 4) {
    return { source: "orders", itemIds: fromOrders };
  }
  return {
    source: "featured",
    itemIds: visibleItems.filter((i) => i.featured > 0).sort((a, b) => a.featured - b.featured).slice(0, 8).map((i) => i.id),
  };
}

// ---------------------------------------------------------------- actions
const actions = {
  getSite() {
    const categories = [...db.categories].sort(bySort).map(categoryOut);
    const items = [...db.items].sort(bySort).filter((i) => i.visible !== false).map(itemOut);
    return { settings: db.settings, pages: db.pages, hero: db.hero, categories, items, popular: popularItems(items) };
  },

  seedMenu() {
    if (db.categories.length === 0 && fs.existsSync(SEED_FILE)) {
      const seed = normalizeDb(JSON.parse(fs.readFileSync(SEED_FILE, "utf8")));
      db.categories = seed.categories;
      db.items = seed.items;
      db.nextIds.category = seed.nextIds.category;
      db.nextIds.item = seed.nextIds.item;
      saveDb();
    }
    return { ok: true };
  },

  submitOrder(args) {
    const customerName = str(args.customerName ?? "", 80, "اسم العميل");
    if (!["pickup", "delivery"].includes(args.orderType)) throw bad("نوع الطلب غير صالح.");
    // Optional for delivery: written address, the customer's «موقعي»
    // maps link, both joined together, or neither.
    const address = str(args.address ?? "", 600, "العنوان");
    const notes = str(args.notes ?? "", 500, "الملاحظات");
    if (!Array.isArray(args.lines) || args.lines.length < 1 || args.lines.length > 100) {
      throw bad("سلة الطلب فارغة أو غير صالحة.");
    }
    const byId = new Map(db.items.map((i) => [i.id, i]));
    const lines = args.lines.map((l) => {
      const row = byId.get(int(l.itemId, 1, 1e9, "الصنف"));
      return {
        itemId: l.itemId,
        nameAr: row ? row.nameAr : str(l.nameAr ?? "", 120, "اسم الصنف"),
        price: row ? row.price : num(l.price, 0, 100000, "السعر"),
        qty: int(l.qty, 1, 99, "الكمية"),
      };
    });
    const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
    const deliveryFee = args.orderType === "delivery" ? db.settings.deliveryFee : 0;
    const order = {
      id: db.nextIds.order++,
      customerName, orderType: args.orderType, address, notes, lines,
      subtotal, deliveryFee, total: subtotal + deliveryFee,
      createdAt: new Date().toISOString(),
    };
    db.orders.push(order);
    saveDb();
    return { orderId: order.id, subtotal, deliveryFee, total: order.total };
  },

  adminLogin(args) {
    const username = typeof args.username === "string" ? args.username.trim().slice(0, 64) : "";
    const password = typeof args.password === "string" ? args.password.slice(0, 100) : "";
    const fail = { ok: false, token: "", owner: false, mustChangePassword: false, locked: false, username: "", displayName: "" };
    if (!username || !password) return fail;
    const usernameLower = username.toLowerCase();
    // Rate limit, as in the Muse version: 10 failed attempts for a
    // username within 15 minutes locks further attempts until the
    // window passes. Attempts persist in the database, so restarting
    // the server does not reset the lock.
    const cutoff = Date.now() - 15 * 60 * 1000;
    db.loginAttempts = db.loginAttempts.filter((t) => t.attemptedAt > cutoff);
    const recentFailures = db.loginAttempts.filter((t) => t.usernameLower === usernameLower).length;
    if (recentFailures >= 10) return { ...fail, locked: true };
    const admin = db.admins.find((a) => a.username.toLowerCase() === usernameLower);
    if (!admin || !verifyPassword(password, admin.passwordHash)) {
      db.loginAttempts.push({ usernameLower, attemptedAt: Date.now() });
      saveDb();
      return fail;
    }
    db.loginAttempts = db.loginAttempts.filter((t) => t.usernameLower !== usernameLower);
    saveDb();
    return {
      ok: true,
      token: makeToken(admin),
      owner: false,
      mustChangePassword: admin.mustChangePassword === true,
      locked: false,
      username: admin.username,
      displayName: admin.displayName,
    };
  },

  adminData(args) {
    const me = requireAdmin(args.token, { allowMustChange: true });
    // A session still on a temporary password only gets what it needs
    // to change that password: customer orders, the other manager
    // accounts, and the hidden SEO keywords are withheld until the
    // change is done (the menu and site settings are already public).
    const mustChange = me.mustChangePassword === true;
    return {
      admins: (mustChange ? [me] : [...db.admins].sort((a, b) => a.id - b.id)).map(adminOut),
      currentAdmin: adminOut(me),
      settings: mustChange ? { ...db.settings, seoKeywords: "" } : db.settings,
      pages: db.pages,
      hero: db.hero,
      categories: [...db.categories].sort(bySort).map(categoryOut),
      items: [...db.items].sort(bySort).map(itemOut),
      orders: mustChange ? [] : [...db.orders].sort((a, b) => b.id - a.id).slice(0, 200),
    };
  },

  adminSaveSettings(args) {
    requireAdmin(args.token);
    db.settings = sanitizeSettings(args.settings);
    saveDb();
    return { ok: true };
  },

  adminSavePages(args) {
    requireAdmin(args.token);
    if (!args.pages || typeof args.pages !== "object") throw bad("محتوى الصفحات غير صالح.");
    db.pages = mergePages(args.pages);
    saveDb();
    return { ok: true };
  },

  adminSaveHero(args) {
    requireAdmin(args.token);
    let hero = null;
    if (args.mode === "upload") {
      if (!args.file) throw bad("اختر ملف صورة أو فيديو أولًا.");
      hero = saveUploadedHero(args.file);
    } else if (args.mode === "url") {
      const url = typeof args.url === "string" ? args.url.trim() : "";
      if (url.length > 1000 || !/^https:\/\/[^\s]+$/i.test(url)) {
        throw bad("أدخل رابطًا مباشرًا يبدأ بـ https:// لملف الصورة أو الفيديو.");
      }
      hero = { kind: args.urlKind === "video" ? "video" : "image", url, source: "url" };
    } else if (args.mode !== "clear") {
      throw bad("وضع وسائط الهيرو غير صالح.");
    }
    db.hero = hero;
    saveDb();
    return { ok: true, hero };
  },

  adminChangePassword(args) {
    const me = requireAdmin(args.token, { allowMustChange: true });
    const current = typeof args.current === "string" ? args.current.slice(0, 100) : "";
    const next = typeof args.next === "string" ? args.next : "";
    if (next.length < 6 || next.length > 100) throw bad("كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.");
    if (!verifyPassword(current, me.passwordHash)) {
      throw bad("كلمة المرور الحالية غير صحيحة.");
    }
    if (me.mustChangePassword && next === current) {
      throw bad("اختر كلمة مرور جديدة مختلفة عن المؤقتة.");
    }
    me.passwordHash = hashPassword(next);
    me.mustChangePassword = false;
    me.updatedAt = new Date().toISOString();
    saveDb();
    return { ok: true, token: makeToken(me) };
  },

  adminSaveAdmin(args) {
    const me = requireAdmin(args.token);
    const username = str(args.username ?? "", 32, "اسم المستخدم");
    if (!/^[A-Za-z0-9._-]{3,32}$/.test(username)) {
      throw bad("اسم المستخدم 3 أحرف على الأقل، بحروف إنجليزية وأرقام و . _ - فقط.");
    }
    const displayName = reqStr(args.displayName ?? "", 80, "اسم المدير");
    const password = typeof args.password === "string" ? args.password : "";
    if (password && (password.length < 6 || password.length > 100)) {
      throw bad("كلمة المرور 6 أحرف على الأقل.");
    }
    const id = args.id == null ? null : int(args.id, 1, 1e9, "المدير");
    const clash = db.admins.find(
      (a) => a.username.toLowerCase() === username.toLowerCase() && a.id !== id,
    );
    if (clash) throw bad("اسم المستخدم مستخدم لمدير آخر. اختر اسمًا مختلفًا.");

    if (id) {
      const target = db.admins.find((a) => a.id === id);
      if (!target) throw bad("هذا المدير غير موجود، حدّث الصفحة وحاول مرة أخرى.");
      const isSelf = me.id === target.id;
      target.username = username;
      target.displayName = displayName;
      if (password) {
        target.passwordHash = hashPassword(password);
        // A password set for someone else is temporary for them;
        // changing your own here clears the forced-change flag.
        target.mustChangePassword = !isSelf;
      }
      target.updatedAt = new Date().toISOString();
      saveDb();
      return { ok: true, id: target.id, token: isSelf && password ? makeToken(target) : "" };
    }

    if (!password) throw bad("عيّن كلمة مرور للمدير الجديد (6 أحرف على الأقل).");
    const now = new Date().toISOString();
    const admin = {
      id: db.nextIds.admin++,
      username,
      displayName,
      passwordHash: hashPassword(password),
      // The creator knows this password, so the new manager must
      // change it at first sign-in.
      mustChangePassword: true,
      createdAt: now,
      updatedAt: now,
    };
    db.admins.push(admin);
    saveDb();
    return { ok: true, id: admin.id, token: "" };
  },

  adminDeleteAdmin(args) {
    const me = requireAdmin(args.token);
    const id = int(args.id, 1, 1e9, "المدير");
    if (me.id === id) throw bad("لا يمكنك حذف حسابك الحالي وأنت مسجل الدخول به.");
    if (db.admins.length <= 1) throw bad("لا يمكن حذف آخر مدير. أضف مديرًا آخر أولًا ثم احذف هذا.");
    if (!db.admins.some((a) => a.id === id)) throw bad("هذا المدير غير موجود، حدّث الصفحة وحاول مرة أخرى.");
    db.admins = db.admins.filter((a) => a.id !== id);
    saveDb();
    return { ok: true };
  },

  adminSaveCategory(args) {
    requireAdmin(args.token);
    if (!DISPLAY_STYLES.includes(args.displayStyle)) throw bad("نوع عرض بطاقات القسم غير صالح.");
    const requestedPosition = int(args.sortOrder ?? 0, 0, 999, "ترتيب القسم");
    const values = {
      nameAr: reqStr(args.nameAr, 80, "اسم القسم"),
      nameEn: str(args.nameEn ?? "", 80, "اسم القسم بالإنجليزية"),
      sortOrder: requestedPosition,
      displayStyle: args.displayStyle,
      translations: translations(args.translations, CAT_TR_KEYS),
    };
    let imagePatch = null;
    if (args.clearImage) {
      imagePatch = { imageAsset: null, imageUrl: null };
    } else if (args.image) {
      imagePatch = { imageAsset: null, imageUrl: saveUploadedImage(args.image, `category-${args.id ?? "new"}`) };
    } else if (args.imageFromItemId) {
      const item = db.items.find((i) => i.id === args.imageFromItemId);
      if (!item || (!item.imageAsset && !item.imageUrl)) throw bad("هذا الصنف ليس له صورة لإسنادها إلى القسم.");
      imagePatch = { imageAsset: item.imageAsset ?? null, imageUrl: item.imageUrl ?? null };
    }
    let cat;
    if (args.id) {
      cat = db.categories.find((c) => c.id === args.id);
      if (!cat) throw bad("القسم غير موجود.");
      Object.assign(cat, values, imagePatch || {});
    } else {
      cat = { id: db.nextIds.category++, ...values, ...(imagePatch || { imageAsset: null, imageUrl: null }) };
      db.categories.push(cat);
    }
    // sortOrder is the exact display position chosen with the panel's
    // up/down arrows. Move this category there among the rest (kept in
    // their current order) and renumber everyone 0..n-1.
    const others = [...db.categories].sort(bySort).filter((c) => c.id !== cat.id);
    const position = Math.min(Math.max(requestedPosition, 0), others.length);
    others.splice(position, 0, cat);
    others.forEach((c, i) => { c.sortOrder = i; });
    saveDb();
    return { ok: true, id: cat.id };
  },

  adminDeleteCategory(args) {
    requireAdmin(args.token);
    if (db.items.some((i) => i.categoryId === args.id)) {
      throw bad("لا يمكن حذف قسم فيه أصناف. انقل الأصناف أو احذفها أولًا.");
    }
    db.categories = db.categories.filter((c) => c.id !== args.id);
    saveDb();
    return { ok: true };
  },

  adminSaveItem(args) {
    requireAdmin(args.token);
    const categoryId = int(args.categoryId, 1, 1e9, "القسم");
    if (!db.categories.some((c) => c.id === categoryId)) throw bad("القسم المختار غير موجود.");
    const values = {
      categoryId,
      nameAr: reqStr(args.nameAr, 120, "اسم الصنف"),
      nameEn: str(args.nameEn ?? "", 120, "اسم الصنف بالإنجليزية"),
      description: str(args.description ?? "", 500, "وصف الصنف"),
      price: num(args.price, 0, 100000, "السعر"),
      visible: args.visible !== false,
      sortOrder: int(args.sortOrder ?? 0, 0, 9999, "ترتيب الصنف"),
      featured: int(args.featured ?? 0, 0, 999, "ترتيب الأكثر طلبًا"),
      keywords: str(args.keywords ?? "", 300, "الكلمات المفتاحية"),
      translations: translations(args.translations, ITEM_TR_KEYS),
    };
    const imageUrl = args.image ? saveUploadedImage(args.image, `item-${args.id ?? "new"}`) : null;
    if (args.id) {
      const item = db.items.find((i) => i.id === args.id);
      if (!item) throw bad("الصنف غير موجود.");
      Object.assign(item, values);
      if (imageUrl) { item.imageAsset = null; item.imageUrl = imageUrl; }
      saveDb();
      return { ok: true, id: item.id };
    }
    const item = { id: db.nextIds.item++, ...values, imageAsset: null, imageUrl };
    db.items.push(item);
    saveDb();
    return { ok: true, id: item.id };
  },

  adminDeleteItem(args) {
    requireAdmin(args.token);
    db.items = db.items.filter((i) => i.id !== args.id);
    saveDb();
    return { ok: true };
  },

  adminDeleteOrder(args) {
    requireAdmin(args.token);
    db.orders = db.orders.filter((o) => o.id !== args.id);
    saveDb();
    return { ok: true };
  },
};

// ------------------------------------------------------------------- http
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
  ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml",
  ".mp4": "video/mp4", ".webm": "video/webm",
  ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8", ".webmanifest": "application/manifest+json",
};

function securityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  // «موقعي» in the delivery cart uses the customer's device location.
  res.setHeader("Permissions-Policy", "geolocation=(self)");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; " +
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
      "font-src 'self' https://fonts.gstatic.com data:; " +
      "img-src 'self' data: blob: https:; media-src 'self' blob: https:; connect-src 'self'; " +
      "object-src 'none'; base-uri 'self'; frame-ancestors 'self'",
  );
}

function sendJson(res, status, body) {
  const payload = Buffer.from(JSON.stringify(body), "utf8");
  securityHeaders(res);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": payload.length, "Cache-Control": "no-store" });
  res.end(payload);
}

const gzipCache = new Map();
function sendFile(req, res, filePath, cacheControl) {
  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const etag = `"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
  securityHeaders(res);
  res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
  res.setHeader("Cache-Control", cacheControl);
  res.setHeader("ETag", etag);
  if (req.headers["if-none-match"] === etag) { res.writeHead(304); res.end(); return; }
  const compressible = [".html", ".js", ".css", ".json", ".svg", ".txt", ".xml", ".webmanifest"].includes(ext);
  if (compressible && stat.size > 1024 && /\bgzip\b/.test(req.headers["accept-encoding"] || "")) {
    let cached = gzipCache.get(filePath);
    if (!cached || cached.etag !== etag) {
      cached = { etag, body: zlib.gzipSync(fs.readFileSync(filePath)) };
      gzipCache.set(filePath, cached);
    }
    res.setHeader("Content-Encoding", "gzip");
    res.setHeader("Vary", "Accept-Encoding");
    res.writeHead(200, { "Content-Length": cached.body.length });
    res.end(req.method === "HEAD" ? undefined : cached.body);
    return;
  }
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
    let end = range[1] && range[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
    if (start > end || start >= stat.size) {
      res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
      res.end();
      return;
    }
    res.setHeader("Accept-Ranges", "bytes");
    res.writeHead(206, { "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Content-Length": end - start + 1 });
    if (req.method === "HEAD") { res.end(); return; }
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }
  res.setHeader("Accept-Ranges", "bytes");
  res.writeHead(200, { "Content-Length": stat.size });
  if (req.method === "HEAD") { res.end(); return; }
  fs.createReadStream(filePath).pipe(res);
}

function clientIp(req) {
  if (TRUST_PROXY && req.headers["x-forwarded-for"]) {
    return String(req.headers["x-forwarded-for"]).split(",")[0].trim();
  }
  return req.socket.remoteAddress || "unknown";
}

const rateBuckets = new Map();
function rateLimited(key, limit, windowMs) {
  const now = Date.now();
  const hits = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  rateBuckets.set(key, hits);
  return hits.length >= limit;
}
function recordHit(key) {
  const hits = rateBuckets.get(key) || [];
  hits.push(Date.now());
  rateBuckets.set(key, hits);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 24 * 1024 * 1024) {
        const err = new Error("حجم الطلب أكبر من الحد المسموح.");
        err.status = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function handleAction(req, res) {
  let parsed;
  try {
    parsed = JSON.parse(await readBody(req));
  } catch (err) {
    sendJson(res, err.status || 400, { error: err.status ? err.message : "طلب غير صالح." });
    return;
  }
  const action = parsed && parsed.action;
  const args = (parsed && parsed.args) || {};
  if (typeof action !== "string" || !actions[action]) {
    sendJson(res, 404, { error: "الإجراء المطلوب غير موجود." });
    return;
  }
  const ip = clientIp(req);
  // Failed manager sign-ins are rate-limited per username inside
  // adminLogin (persisted), matching the Muse version.
  if (action === "submitOrder" && rateLimited(`order:${ip}`, 60, 60 * 60 * 1000)) {
    sendJson(res, 429, { error: "طلبات كثيرة من هذا الجهاز. انتظر قليلًا ثم حاول مرة أخرى." });
    return;
  }
  try {
    const data = actions[action](args);
    if (action === "submitOrder") recordHit(`order:${ip}`);
    sendJson(res, 200, { data });
  } catch (err) {
    sendJson(res, err.status || 400, { error: err.message || "حدث خطأ، حاول مرة أخرى." });
  }
}

function originOf(req) {
  const proto = TRUST_PROXY && req.headers["x-forwarded-proto"]
    ? String(req.headers["x-forwarded-proto"]).split(",")[0].trim()
    : "http";
  return `${proto}://${req.headers.host || `localhost:${PORT}`}`;
}

function serveIndex(req, res) {
  const html = fs.readFileSync(path.join(PUBLIC_DIR, "index.html"), "utf8")
    .replaceAll("__SITE_ORIGIN__", originOf(req));
  const body = Buffer.from(html, "utf8");
  securityHeaders(res);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  if (body.length > 1024 && /\bgzip\b/.test(req.headers["accept-encoding"] || "")) {
    const gz = zlib.gzipSync(body);
    res.writeHead(200, { "Content-Encoding": "gzip", Vary: "Accept-Encoding", "Content-Length": gz.length });
    res.end(req.method === "HEAD" ? undefined : gz);
    return;
  }
  res.writeHead(200, { "Content-Length": body.length });
  res.end(req.method === "HEAD" ? undefined : body);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === "/actions" || pathname === "/api/actions") {
      if (req.method !== "POST") { sendJson(res, 405, { error: "طريقة الطلب غير مسموحة." }); return; }
      await handleAction(req, res);
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      sendJson(res, 405, { error: "طريقة الطلب غير مسموحة." });
      return;
    }
    if (pathname === "/admin" || pathname === "/admin/") {
      res.writeHead(302, { Location: "/#admin" });
      res.end();
      return;
    }
    if (pathname === "/healthz") {
      sendJson(res, 200, { ok: true, categories: db.categories.length, items: db.items.length });
      return;
    }
    if (pathname === "/robots.txt") {
      securityHeaders(res);
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" });
      res.end(`User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: ${originOf(req)}/sitemap.xml\n`);
      return;
    }
    if (pathname === "/sitemap.xml") {
      const origin = originOf(req);
      const today = new Date().toISOString().slice(0, 10);
      securityHeaders(res);
      res.writeHead(200, { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" });
      res.end(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
          `  <url><loc>${origin}/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>\n</urlset>\n`,
      );
      return;
    }
    if (pathname.startsWith("/uploads/")) {
      const name = path.basename(pathname);
      const filePath = path.join(UPLOAD_DIR, name);
      if (![".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp4", ".webm"].includes(path.extname(name).toLowerCase()) || !fs.existsSync(filePath)) {
        sendJson(res, 404, { error: "الملف غير موجود." });
        return;
      }
      sendFile(req, res, filePath, "public, max-age=31536000, immutable");
      return;
    }

    // Never serve dotfiles or the package's internal directories,
    // not even as the SPA fallback.
    if (
      pathname.split("/").some((seg) => seg.startsWith(".") && seg.length > 1) ||
      /^\/(data|source|database)(\/|$)/.test(pathname)
    ) {
      sendJson(res, 404, { error: "الملف غير موجود." });
      return;
    }
    const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const filePath = path.resolve(PUBLIC_DIR, relative);
    if (relative === "index.html") { serveIndex(req, res); return; }
    if (filePath.startsWith(PUBLIC_DIR + path.sep) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const cache = relative.startsWith("assets/")
        ? "public, max-age=31536000, immutable"
        : "public, max-age=3600";
      sendFile(req, res, filePath, cache);
      return;
    }
    if (path.extname(pathname)) {
      sendJson(res, 404, { error: "الملف غير موجود." });
      return;
    }
    // SPA fallback for extensionless routes.
    serveIndex(req, res);
  } catch (err) {
    console.error("[zad] request error:", err);
    if (!res.headersSent) sendJson(res, 500, { error: "حدث خطأ في الخادم، حاول مرة أخرى." });
    else res.end();
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[zad] فوال زاد سقطرى يعمل على http://${HOST}:${PORT}`);
  console.log(`[zad] لوحة التحكم: /#admin — قاعدة البيانات: ${DATA_FILE}`);
});
