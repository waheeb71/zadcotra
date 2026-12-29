"use strict";

import crypto from "node:crypto";
import { Buffer } from "node:buffer";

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

const PAGE_FIELDS = {
  about: [
    "intro", "visionTitle", "visionText", "missionTitle", "missionText",
    "storyTitle", "story1", "story2", "signatureTitle", "signatureText",
    "whyTitle", "why1Title", "why1Text", "why2Title", "why2Text",
    "why3Title", "why3Text", "why4Title", "why4Text", "why5Title", "why5Text",
  ],
  contact: [
    "intro", "hungerStationText", "faqTitle", "faq1Q", "faq1A",
    "faq2Q", "faq2Free", "faq2Fee", "faqMin", "faq3Q", "faq3A",
  ],
};
const PAGE_LANGS = ["ar", "en", "bn", "ur", "hi"];
const DISPLAY_STYLES = ["inherit", "grid", "right-to-left", "left-to-right", "coverflow"];
const ITEM_TR_KEYS = ["bn", "ur", "hi", "descEn", "descBn", "descUr", "descHi"];
const CAT_TR_KEYS = ["bn", "ur", "hi"];
const CHUNK_SIZE = 512 * 1024;
const MAX_BODY_BYTES = 24 * 1024 * 1024;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

class HttpError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function bad(message) {
  return new HttpError(message, 400);
}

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

function normalizeSettings(raw) {
  const s = { ...DEFAULT_SETTINGS, ...(raw && typeof raw === "object" ? raw : {}) };
  if (!["default", "motion"].includes(s.menuTemplate)) s.menuTemplate = DEFAULT_SETTINGS.menuTemplate;
  if (!["right", "left", "alternate"].includes(s.menuMotionDirection)) {
    s.menuMotionDirection = DEFAULT_SETTINGS.menuMotionDirection;
  }
  if (!["current", "deep", "olive"].includes(s.productBg)) s.productBg = DEFAULT_SETTINGS.productBg;
  return s;
}

// ------------------------------------------------------------------ validation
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
    menuTemplate: ["default", "motion"].includes(s.menuTemplate)
      ? s.menuTemplate
      : (() => { throw bad("قالب عرض الأصناف غير صالح."); })(),
    menuMotionDirection: ["right", "left", "alternate"].includes(s.menuMotionDirection)
      ? s.menuMotionDirection
      : (() => { throw bad("اتجاه حركة الأصناف غير صالح."); })(),
    heroTitle: str(s.heroTitle ?? "", 120, "عنوان الهيرو"),
    heroSubtitle: str(s.heroSubtitle ?? "", 240, "نص الهيرو"),
    productBg: ["current", "deep", "olive"].includes(s.productBg)
      ? s.productBg
      : (() => { throw bad("لون خلفية المنتجات غير صالح."); })(),
  };
}

// ---------------------------------------------------------------------- crypto
async function hashPassword(password) {
  const saltBytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(saltBytes);
  const saltHex = Buffer.from(saltBytes).toString("hex");
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await globalThis.crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: saltBytes, iterations: 100000, hash: "SHA-256" },
    key,
    256,
  );
  return `pbkdf2$100000$${saltHex}$${Buffer.from(bits).toString("hex")}`;
}

async function verifyPassword(password, stored) {
  if (!stored || typeof password !== "string") return false;
  const parts = String(stored).split("$");
  if (parts[0] === "scrypt" && parts.length === 3) {
    const [, salt, expected] = parts;
    if (!salt || !expected) return false;
    const actual = await new Promise((resolve, reject) => {
      crypto.scrypt(password, salt, 64, (err, buf) => (err ? reject(err) : resolve(buf)));
    });
    const expectedBuf = Buffer.from(expected, "hex");
    return actual.length === expectedBuf.length && crypto.timingSafeEqual(actual, expectedBuf);
  }
  if (parts[0] === "pbkdf2" && parts.length === 4) {
    const iterations = Number(parts[1]);
    const saltHex = parts[2];
    const expectedHex = parts[3];
    if (!Number.isInteger(iterations) || iterations < 1000 || !saltHex || !expectedHex) return false;
    const saltBytes = Buffer.from(saltHex, "hex");
    const key = await globalThis.crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(password),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const bits = await globalThis.crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: saltBytes, iterations, hash: "SHA-256" },
      key,
      256,
    );
    const actualBuf = Buffer.from(bits);
    const expectedBuf = Buffer.from(expectedHex, "hex");
    return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
  }
  return false;
}

function makeToken(admin, sessionSecret) {
  const payload = Buffer.from(
    JSON.stringify({ sub: admin.id, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 }),
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", sessionSecret)
    .update(`${payload}.${admin.password_hash}`)
    .digest("base64url");
  return `${payload}.${sig}`;
}

async function getSessionSecret(db) {
  const row = await db.prepare("SELECT value FROM kv_state WHERE key = 'session_secret'").first();
  if (row && row.value) return row.value;
  const generated = crypto.randomBytes(32).toString("hex");
  await db
    .prepare("INSERT OR REPLACE INTO kv_state (key, value) VALUES ('session_secret', ?)")
    .bind(generated)
    .run();
  return generated;
}

async function requireAdmin(db, token, opts = {}) {
  const fail = () => {
    throw new HttpError("جلسة لوحة التحكم غير صالحة، سجل الدخول من جديد.", 401);
  };
  if (!token || typeof token !== "string") fail();
  const [payload, sig] = token.split(".");
  if (!payload || !sig) fail();
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    fail();
  }
  if (!parsed || !(parsed.exp > Date.now()) || !Number.isInteger(parsed.sub)) fail();
  const admin = await db.prepare("SELECT * FROM admins WHERE id = ?").bind(parsed.sub).first();
  if (!admin) fail();
  const sessionSecret = await getSessionSecret(db);
  const expected = crypto
    .createHmac("sha256", sessionSecret)
    .update(`${payload}.${admin.password_hash}`)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) fail();
  if (admin.must_change_password === 1 && !opts.allowMustChange) {
    throw new HttpError("غيّر كلمة المرور المؤقتة أولًا من الإعدادات، ثم تابع عملك في اللوحة.", 403);
  }
  return admin;
}

// ---------------------------------------------------------------------- mappers
function safeJsonParse(raw, fallback) {
  try {
    return typeof raw === "string" ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

const categoryOut = (c) => ({
  id: c.id,
  nameAr: c.name_ar,
  nameEn: c.name_en || "",
  sortOrder: c.sort_order || 0,
  imageAsset: c.image_asset ?? null,
  imageUrl: c.image_url ?? null,
  translations: safeJsonParse(c.translations, {}),
  displayStyle: DISPLAY_STYLES.includes(c.display_style) ? c.display_style : "inherit",
});

const itemOut = (i) => ({
  id: i.id,
  categoryId: i.category_id,
  nameAr: i.name_ar,
  nameEn: i.name_en || "",
  description: i.description || "",
  price: Number(i.price || 0),
  imageAsset: i.image_asset ?? null,
  imageUrl: i.image_url ?? null,
  visible: i.visible !== 0,
  sortOrder: i.sort_order || 0,
  featured: i.featured || 0,
  keywords: i.keywords || "",
  translations: safeJsonParse(i.translations, {}),
});

const adminOut = (a) => ({
  id: a.id,
  username: a.username,
  displayName: a.display_name || "",
  mustChangePassword: a.must_change_password === 1,
  createdAt: a.created_at,
});

const orderOut = (o) => ({
  id: o.id,
  customerName: o.customer_name,
  orderType: o.order_type,
  address: o.address,
  notes: o.notes,
  lines: safeJsonParse(o.lines, []),
  subtotal: Number(o.subtotal || 0),
  deliveryFee: Number(o.delivery_fee || 0),
  total: Number(o.total || 0),
  createdAt: o.created_at,
});

async function getKvMap(db) {
  const { results } = await db
    .prepare("SELECT key, value FROM kv_state WHERE key IN ('settings', 'pages', 'hero')")
    .all();
  const map = Object.fromEntries((results || []).map((r) => [r.key, r.value]));
  return {
    settings: normalizeSettings(safeJsonParse(map.settings, null)),
    pages: mergePages(safeJsonParse(map.pages, null)),
    hero: normalizeHero(safeJsonParse(map.hero, null)),
  };
}

function popularItems(visibleItems, recentOrders) {
  const qtyByItem = new Map();
  for (const order of recentOrders) {
    for (const line of safeJsonParse(order.lines, [])) {
      qtyByItem.set(line.itemId, (qtyByItem.get(line.itemId) || 0) + (line.qty || 0));
    }
  }
  const visibleIds = new Set(visibleItems.map((i) => i.id));
  const fromOrders = [...qtyByItem.entries()]
    .filter(([id]) => visibleIds.has(id))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([id]) => id);
  if (recentOrders.length >= 5 && fromOrders.length >= 4) {
    return { source: "orders", itemIds: fromOrders };
  }
  return {
    source: "featured",
    itemIds: visibleItems
      .filter((i) => i.featured > 0)
      .sort((a, b) => a.featured - b.featured)
      .slice(0, 8)
      .map((i) => i.id),
  };
}

// ----------------------------------------------------------------- D1 uploads
async function saveMediaBlob(env, name, mimeType, bytes) {
  if (env.UPLOADS) {
    await env.UPLOADS.put(name, bytes, { httpMetadata: { contentType: mimeType } });
    return `/uploads/${name}`;
  }
  const now = new Date().toISOString();
  const statements = [
    env.DB.prepare("INSERT OR REPLACE INTO media_files (name, mime_type, size, created_at) VALUES (?, ?, ?, ?)")
      .bind(name, mimeType, bytes.length, now),
    env.DB.prepare("DELETE FROM media_chunks WHERE name = ?").bind(name),
  ];
  for (let offset = 0, idx = 0; offset < bytes.length; offset += CHUNK_SIZE, idx++) {
    const slice = bytes.subarray(offset, Math.min(offset + CHUNK_SIZE, bytes.length));
    statements.push(
      env.DB.prepare("INSERT INTO media_chunks (name, chunk_index, data) VALUES (?, ?, ?)")
        .bind(name, idx, slice),
    );
  }
  await env.DB.batch(statements);
  return `/uploads/${name}`;
}

async function saveUploadedImage(env, image, prefix) {
  if (!image || typeof image !== "object") return null;
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[image.mimeType];
  if (!ext) throw bad("الصورة يجب أن تكون JPG أو PNG أو WebP.");
  if (typeof image.dataBase64 !== "string" || !image.dataBase64) throw bad("بيانات الصورة غير صالحة.");
  const bytes = Buffer.from(image.dataBase64, "base64");
  if (bytes.length === 0 || bytes.length > 10 * 1024 * 1024) throw bad("حجم الصورة غير صالح (الحد 10MB).");
  const name = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
  return saveMediaBlob(env, name, image.mimeType, bytes);
}

async function saveUploadedHero(env, file) {
  const types = {
    "image/jpeg": ["image", "jpg"],
    "image/png": ["image", "png"],
    "image/webp": ["image", "webp"],
    "video/mp4": ["video", "mp4"],
    "video/webm": ["video", "webm"],
  };
  const found = file && typeof file === "object" ? types[file.mimeType] : null;
  if (!found) throw bad("الملف يجب أن يكون صورة JPG أو PNG أو WebP، أو فيديو MP4 أو WebM.");
  if (typeof file.dataBase64 !== "string" || !file.dataBase64) throw bad("اختر ملف صورة أو فيديو أولًا.");
  if (file.dataBase64.length > 20_000_000) {
    throw bad("الملف كبير جدًا (الحد 15 ميغابايت). جرّب ملفًا أصغر أو رابطًا مباشرًا.");
  }
  const bytes = Buffer.from(file.dataBase64, "base64");
  if (bytes.length === 0 || bytes.length > 15 * 1024 * 1024) {
    throw bad("الملف كبير جدًا (الحد 15 ميغابايت). جرّب ملفًا أصغر أو رابطًا مباشرًا.");
  }
  const name = `hero-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${found[1]}`;
  const url = await saveMediaBlob(env, name, file.mimeType, bytes);
  return { kind: found[0], url, source: "upload" };
}

// --------------------------------------------------------------------- actions
const actions = {
  async getSite(args, env) {
    const db = env.DB;
    const [kv, catsRes, itemsRes, ordersRes] = await Promise.all([
      getKvMap(db),
      db.prepare("SELECT * FROM categories ORDER BY sort_order ASC, id ASC").all(),
      db.prepare("SELECT * FROM items WHERE visible = 1 ORDER BY sort_order ASC, id ASC").all(),
      db.prepare("SELECT lines FROM orders").all(),
    ]);
    const categories = (catsRes.results || []).map(categoryOut);
    const items = (itemsRes.results || []).map(itemOut);
    return {
      settings: kv.settings,
      pages: kv.pages,
      hero: kv.hero,
      categories,
      items,
      popular: popularItems(items, ordersRes.results || []),
    };
  },

  async seedMenu() {
    // Database is seeded via d1/seed.sql at deployment time.
    return { ok: true };
  },

  async submitOrder(args, env, ip) {
    const db = env.DB;
    const nowMs = Date.now();
    const hourAgo = nowMs - 60 * 60 * 1000;
    await db.prepare("DELETE FROM order_rate_limits WHERE attempted_at <= ?").bind(hourAgo).run();
    const countRow = await db
      .prepare("SELECT COUNT(*) AS cnt FROM order_rate_limits WHERE ip = ? AND attempted_at > ?")
      .bind(ip, hourAgo)
      .first();
    if (Number(countRow?.cnt || 0) >= 60) {
      throw new HttpError("طلبات كثيرة من هذا الجهاز. انتظر قليلًا ثم حاول مرة أخرى.", 429);
    }

    const customerName = str(args.customerName ?? "", 80, "اسم العميل");
    if (!["pickup", "delivery"].includes(args.orderType)) throw bad("نوع الطلب غير صالح.");
    const address = str(args.address ?? "", 600, "العنوان");
    const notes = str(args.notes ?? "", 500, "الملاحظات");
    if (!Array.isArray(args.lines) || args.lines.length < 1 || args.lines.length > 100) {
      throw bad("سلة الطلب فارغة أو غير صالحة.");
    }

    const [{ results: itemRows }, kv] = await Promise.all([
      db.prepare("SELECT id, name_ar, price FROM items").all(),
      getKvMap(db),
    ]);
    const byId = new Map((itemRows || []).map((i) => [i.id, i]));
    const lines = args.lines.map((l) => {
      const id = int(l.itemId, 1, 1e9, "الصنف");
      const row = byId.get(id);
      return {
        itemId: id,
        nameAr: row ? row.name_ar : str(l.nameAr ?? "", 120, "اسم الصنف"),
        price: row ? Number(row.price) : num(l.price, 0, 100000, "السعر"),
        qty: int(l.qty, 1, 99, "الكمية"),
      };
    });
    const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
    const deliveryFee = args.orderType === "delivery" ? Number(kv.settings.deliveryFee || 0) : 0;
    const total = subtotal + deliveryFee;
    const createdAt = new Date().toISOString();

    const insertRes = await db
      .prepare(
        "INSERT INTO orders (customer_name, order_type, address, notes, lines, subtotal, delivery_fee, total, created_at) " +
          "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(customerName, args.orderType, address, notes, JSON.stringify(lines), subtotal, deliveryFee, total, createdAt)
      .run();

    await db
      .prepare("INSERT INTO order_rate_limits (ip, attempted_at) VALUES (?, ?)")
      .bind(ip, nowMs)
      .run();

    return { orderId: insertRes.meta?.last_row_id ?? 0, subtotal, deliveryFee, total };
  },

  async adminLogin(args, env) {
    const db = env.DB;
    const username = typeof args.username === "string" ? args.username.trim().slice(0, 64) : "";
    const password = typeof args.password === "string" ? args.password.slice(0, 100) : "";
    const fail = {
      ok: false, token: "", owner: false, mustChangePassword: false,
      locked: false, username: "", displayName: "",
    };
    if (!username || !password) return fail;
    const usernameLower = username.toLowerCase();
    const cutoff = Date.now() - 15 * 60 * 1000;

    await db.prepare("DELETE FROM login_attempts WHERE attempted_at <= ?").bind(cutoff).run();
    const cntRow = await db
      .prepare("SELECT COUNT(*) AS cnt FROM login_attempts WHERE username_lower = ? AND attempted_at > ?")
      .bind(usernameLower, cutoff)
      .first();
    if (Number(cntRow?.cnt || 0) >= 10) return { ...fail, locked: true };

    const admin = await db
      .prepare("SELECT * FROM admins WHERE username_lower = ?")
      .bind(usernameLower)
      .first();
    if (!admin || !(await verifyPassword(password, admin.password_hash))) {
      await db
        .prepare("INSERT INTO login_attempts (username_lower, attempted_at) VALUES (?, ?)")
        .bind(usernameLower, Date.now())
        .run();
      return fail;
    }

    await db.prepare("DELETE FROM login_attempts WHERE username_lower = ?").bind(usernameLower).run();
    const sessionSecret = await getSessionSecret(db);
    return {
      ok: true,
      token: makeToken(admin, sessionSecret),
      owner: false,
      mustChangePassword: admin.must_change_password === 1,
      locked: false,
      username: admin.username,
      displayName: admin.display_name || "",
    };
  },

  async adminData(args, env) {
    const db = env.DB;
    const me = await requireAdmin(db, args.token, { allowMustChange: true });
    const mustChange = me.must_change_password === 1;

    const [kv, adminsRes, catsRes, itemsRes, ordersRes] = await Promise.all([
      getKvMap(db),
      mustChange
        ? Promise.resolve({ results: [me] })
        : db.prepare("SELECT * FROM admins ORDER BY id ASC").all(),
      db.prepare("SELECT * FROM categories ORDER BY sort_order ASC, id ASC").all(),
      db.prepare("SELECT * FROM items ORDER BY sort_order ASC, id ASC").all(),
      mustChange
        ? Promise.resolve({ results: [] })
        : db.prepare("SELECT * FROM orders ORDER BY id DESC LIMIT 200").all(),
    ]);

    return {
      admins: (adminsRes.results || []).map(adminOut),
      currentAdmin: adminOut(me),
      settings: mustChange ? { ...kv.settings, seoKeywords: "" } : kv.settings,
      pages: kv.pages,
      hero: kv.hero,
      categories: (catsRes.results || []).map(categoryOut),
      items: (itemsRes.results || []).map(itemOut),
      orders: (ordersRes.results || []).map(orderOut),
    };
  },

  async adminSaveSettings(args, env) {
    const db = env.DB;
    await requireAdmin(db, args.token);
    const cleaned = sanitizeSettings(args.settings);
    await db
      .prepare("INSERT OR REPLACE INTO kv_state (key, value) VALUES ('settings', ?)")
      .bind(JSON.stringify(cleaned))
      .run();
    return { ok: true };
  },

  async adminSavePages(args, env) {
    const db = env.DB;
    await requireAdmin(db, args.token);
    if (!args.pages || typeof args.pages !== "object") throw bad("محتوى الصفحات غير صالح.");
    const cleaned = mergePages(args.pages);
    await db
      .prepare("INSERT OR REPLACE INTO kv_state (key, value) VALUES ('pages', ?)")
      .bind(JSON.stringify(cleaned))
      .run();
    return { ok: true };
  },

  async adminSaveHero(args, env) {
    const db = env.DB;
    await requireAdmin(db, args.token);
    let hero = null;
    if (args.mode === "upload") {
      if (!args.file) throw bad("اختر ملف صورة أو فيديو أولًا.");
      hero = await saveUploadedHero(env, args.file);
    } else if (args.mode === "url") {
      const url = typeof args.url === "string" ? args.url.trim() : "";
      if (url.length > 1000 || !/^https:\/\/[^\s]+$/i.test(url)) {
        throw bad("أدخل رابطًا مباشرًا يبدأ بـ https:// لملف الصورة أو الفيديو.");
      }
      hero = { kind: args.urlKind === "video" ? "video" : "image", url, source: "url" };
    } else if (args.mode !== "clear") {
      throw bad("وضع وسائط الهيرو غير صالح.");
    }
    await db
      .prepare("INSERT OR REPLACE INTO kv_state (key, value) VALUES ('hero', ?)")
      .bind(JSON.stringify(hero))
      .run();
    return { ok: true, hero };
  },

  async adminChangePassword(args, env) {
    const db = env.DB;
    const me = await requireAdmin(db, args.token, { allowMustChange: true });
    const current = typeof args.current === "string" ? args.current.slice(0, 100) : "";
    const next = typeof args.next === "string" ? args.next : "";
    if (next.length < 6 || next.length > 100) throw bad("كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.");
    if (!(await verifyPassword(current, me.password_hash))) {
      throw bad("كلمة المرور الحالية غير صحيحة.");
    }
    if (me.must_change_password === 1 && next === current) {
      throw bad("اختر كلمة مرور جديدة مختلفة عن المؤقتة.");
    }
    const newHash = await hashPassword(next);
    const updatedAt = new Date().toISOString();
    await db
      .prepare("UPDATE admins SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?")
      .bind(newHash, updatedAt, me.id)
      .run();
    const sessionSecret = await getSessionSecret(db);
    return { ok: true, token: makeToken({ id: me.id, password_hash: newHash }, sessionSecret) };
  },

  async adminSaveAdmin(args, env) {
    const db = env.DB;
    const me = await requireAdmin(db, args.token);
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
    const usernameLower = username.toLowerCase();
    const clash = await db
      .prepare("SELECT id FROM admins WHERE username_lower = ? AND id != ?")
      .bind(usernameLower, id ?? -1)
      .first();
    if (clash) throw bad("اسم المستخدم مستخدم لمدير آخر. اختر اسمًا مختلفًا.");

    const now = new Date().toISOString();
    if (id) {
      const target = await db.prepare("SELECT * FROM admins WHERE id = ?").bind(id).first();
      if (!target) throw bad("هذا المدير غير موجود، حدّث الصفحة وحاول مرة أخرى.");
      const isSelf = me.id === target.id;
      let newHash = target.password_hash;
      let mustChange = target.must_change_password;
      if (password) {
        newHash = await hashPassword(password);
        mustChange = isSelf ? 0 : 1;
      }
      await db
        .prepare(
          "UPDATE admins SET username = ?, username_lower = ?, display_name = ?, password_hash = ?, must_change_password = ?, updated_at = ? WHERE id = ?",
        )
        .bind(username, usernameLower, displayName, newHash, mustChange, now, target.id)
        .run();
      const sessionSecret = isSelf && password ? await getSessionSecret(db) : "";
      return {
        ok: true,
        id: target.id,
        token: isSelf && password ? makeToken({ id: target.id, password_hash: newHash }, sessionSecret) : "",
      };
    }

    if (!password) throw bad("عيّن كلمة مرور للمدير الجديد (6 أحرف على الأقل).");
    const newHash = await hashPassword(password);
    const res = await db
      .prepare(
        "INSERT INTO admins (username, username_lower, display_name, password_hash, must_change_password, created_at, updated_at) " +
          "VALUES (?, ?, ?, ?, 1, ?, ?)",
      )
      .bind(username, usernameLower, displayName, newHash, now, now)
      .run();
    return { ok: true, id: res.meta?.last_row_id ?? 0, token: "" };
  },

  async adminDeleteAdmin(args, env) {
    const db = env.DB;
    const me = await requireAdmin(db, args.token);
    const id = int(args.id, 1, 1e9, "المدير");
    if (me.id === id) throw bad("لا يمكنك حذف حسابك الحالي وأنت مسجل الدخول به.");
    const cntRow = await db.prepare("SELECT COUNT(*) AS cnt FROM admins").first();
    if (Number(cntRow?.cnt || 0) <= 1) {
      throw bad("لا يمكن حذف آخر مدير. أضف مديرًا آخر أولًا ثم احذف هذا.");
    }
    const exists = await db.prepare("SELECT id FROM admins WHERE id = ?").bind(id).first();
    if (!exists) throw bad("هذا المدير غير موجود، حدّث الصفحة وحاول مرة أخرى.");
    await db.prepare("DELETE FROM admins WHERE id = ?").bind(id).run();
    return { ok: true };
  },

  async adminSaveCategory(args, env) {
    const db = env.DB;
    await requireAdmin(db, args.token);
    if (!DISPLAY_STYLES.includes(args.displayStyle)) throw bad("نوع عرض بطاقات القسم غير صالح.");
    const requestedPosition = int(args.sortOrder ?? 0, 0, 999, "ترتيب القسم");
    const nameAr = reqStr(args.nameAr, 80, "اسم القسم");
    const nameEn = str(args.nameEn ?? "", 80, "اسم القسم بالإنجليزية");
    const tr = JSON.stringify(translations(args.translations, CAT_TR_KEYS));

    let imageAsset = undefined;
    let imageUrl = undefined;
    if (args.clearImage) {
      imageAsset = null;
      imageUrl = null;
    } else if (args.image) {
      imageAsset = null;
      imageUrl = await saveUploadedImage(env, args.image, `category-${args.id ?? "new"}`);
    } else if (args.imageFromItemId) {
      const item = await db
        .prepare("SELECT image_asset, image_url FROM items WHERE id = ?")
        .bind(int(args.imageFromItemId, 1, 1e9, "الصنف"))
        .first();
      if (!item || (!item.image_asset && !item.image_url)) {
        throw bad("هذا الصنف ليس له صورة لإسنادها إلى القسم.");
      }
      imageAsset = item.image_asset ?? null;
      imageUrl = item.image_url ?? null;
    }

    let catId;
    if (args.id) {
      catId = int(args.id, 1, 1e9, "القسم");
      const existing = await db.prepare("SELECT * FROM categories WHERE id = ?").bind(catId).first();
      if (!existing) throw bad("القسم غير موجود.");
      const nextAsset = imageAsset !== undefined ? imageAsset : existing.image_asset;
      const nextUrl = imageUrl !== undefined ? imageUrl : existing.image_url;
      await db
        .prepare(
          "UPDATE categories SET name_ar = ?, name_en = ?, sort_order = ?, display_style = ?, translations = ?, image_asset = ?, image_url = ? WHERE id = ?",
        )
        .bind(nameAr, nameEn, requestedPosition, args.displayStyle, tr, nextAsset, nextUrl, catId)
        .run();
    } else {
      const res = await db
        .prepare(
          "INSERT INTO categories (name_ar, name_en, sort_order, display_style, translations, image_asset, image_url) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(nameAr, nameEn, requestedPosition, args.displayStyle, tr, imageAsset ?? null, imageUrl ?? null)
        .run();
      catId = res.meta?.last_row_id;
    }

    const { results: allCats } = await db
      .prepare("SELECT id, sort_order FROM categories ORDER BY sort_order ASC, id ASC")
      .all();
    const others = (allCats || []).filter((c) => c.id !== catId);
    const position = Math.min(Math.max(requestedPosition, 0), others.length);
    others.splice(position, 0, { id: catId });
    await db.batch(
      others.map((c, idx) => db.prepare("UPDATE categories SET sort_order = ? WHERE id = ?").bind(idx, c.id)),
    );
    return { ok: true, id: catId };
  },

  async adminDeleteCategory(args, env) {
    const db = env.DB;
    await requireAdmin(db, args.token);
    const id = int(args.id, 1, 1e9, "القسم");
    const hasItem = await db.prepare("SELECT id FROM items WHERE category_id = ? LIMIT 1").bind(id).first();
    if (hasItem) throw bad("لا يمكن حذف قسم فيه أصناف. انقل الأصناف أو احذفها أولًا.");
    await db.prepare("DELETE FROM categories WHERE id = ?").bind(id).run();
    return { ok: true };
  },

  async adminSaveItem(args, env) {
    const db = env.DB;
    await requireAdmin(db, args.token);
    const categoryId = int(args.categoryId, 1, 1e9, "القسم");
    const cat = await db.prepare("SELECT id FROM categories WHERE id = ?").bind(categoryId).first();
    if (!cat) throw bad("القسم المختار غير موجود.");

    const nameAr = reqStr(args.nameAr, 120, "اسم الصنف");
    const nameEn = str(args.nameEn ?? "", 120, "اسم الصنف بالإنجليزية");
    const description = str(args.description ?? "", 500, "وصف الصنف");
    const price = num(args.price, 0, 100000, "السعر");
    const visible = args.visible !== false ? 1 : 0;
    const sortOrder = int(args.sortOrder ?? 0, 0, 9999, "ترتيب الصنف");
    const featured = int(args.featured ?? 0, 0, 999, "ترتيب الأكثر طلبًا");
    const keywords = str(args.keywords ?? "", 300, "الكلمات المفتاحية");
    const tr = JSON.stringify(translations(args.translations, ITEM_TR_KEYS));
    const uploadedUrl = args.image ? await saveUploadedImage(env, args.image, `item-${args.id ?? "new"}`) : null;

    if (args.id) {
      const id = int(args.id, 1, 1e9, "الصنف");
      const existing = await db.prepare("SELECT * FROM items WHERE id = ?").bind(id).first();
      if (!existing) throw bad("الصنف غير موجود.");
      const nextAsset = uploadedUrl ? null : existing.image_asset;
      const nextUrl = uploadedUrl ? uploadedUrl : existing.image_url;
      await db
        .prepare(
          "UPDATE items SET category_id = ?, name_ar = ?, name_en = ?, description = ?, price = ?, visible = ?, sort_order = ?, featured = ?, keywords = ?, translations = ?, image_asset = ?, image_url = ? WHERE id = ?",
        )
        .bind(categoryId, nameAr, nameEn, description, price, visible, sortOrder, featured, keywords, tr, nextAsset, nextUrl, id)
        .run();
      return { ok: true, id };
    }

    const res = await db
      .prepare(
        "INSERT INTO items (category_id, name_ar, name_en, description, price, visible, sort_order, featured, keywords, translations, image_asset, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)",
      )
      .bind(categoryId, nameAr, nameEn, description, price, visible, sortOrder, featured, keywords, tr, uploadedUrl)
      .run();
    return { ok: true, id: res.meta?.last_row_id };
  },

  async adminDeleteItem(args, env) {
    const db = env.DB;
    await requireAdmin(db, args.token);
    const id = int(args.id, 1, 1e9, "الصنف");
    await db.prepare("DELETE FROM items WHERE id = ?").bind(id).run();
    return { ok: true };
  },

  async adminDeleteOrder(args, env) {
    const db = env.DB;
    await requireAdmin(db, args.token);
    const id = int(args.id, 1, 1e9, "الطلب");
    await db.prepare("DELETE FROM orders WHERE id = ?").bind(id).run();
    return { ok: true };
  },
};

// ------------------------------------------------------------------------ HTTP
function applySecurityHeaders(headers) {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Frame-Options", "SAMEORIGIN");
  headers.set("Permissions-Policy", "geolocation=(self)");
  headers.set(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; " +
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
      "font-src 'self' https://fonts.gstatic.com data:; " +
      "img-src 'self' data: blob: https:; media-src 'self' blob: https:; connect-src 'self'; " +
      "object-src 'none'; base-uri 'self'; frame-ancestors 'self'",
  );
  return headers;
}

function jsonResponse(status, body) {
  const headers = applySecurityHeaders(new Headers());
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(body), { status, headers });
}

function withSecurityHeaders(res, cacheControl) {
  const headers = applySecurityHeaders(new Headers(res.headers));
  if (cacheControl) headers.set("Cache-Control", cacheControl);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

async function readJsonBody(request) {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) {
    throw new HttpError("حجم الطلب أكبر من الحد المسموح.", 413);
  }
  const buf = await request.arrayBuffer();
  if (buf.byteLength > MAX_BODY_BYTES) {
    throw new HttpError("حجم الطلب أكبر من الحد المسموح.", 413);
  }
  try {
    return JSON.parse(new TextDecoder().decode(buf));
  } catch {
    throw new HttpError("طلب غير صالح.", 400);
  }
}

async function serveIndex(request, env, url) {
  const assetRes = await env.ASSETS.fetch(new Request(new URL("/index.html", url.origin), { method: "GET" }));
  if (!assetRes.ok) {
    return jsonResponse(500, { error: "ملف الواجهة غير موجود." });
  }
  const html = (await assetRes.text()).replaceAll("__SITE_ORIGIN__", url.origin);
  const headers = applySecurityHeaders(new Headers());
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-cache");
  return new Response(request.method === "HEAD" ? null : html, { status: 200, headers });
}

async function serveUpload(request, env, pathname) {
  const name = pathname.slice("/uploads/".length);
  if (!name || name.includes("/") || name.includes("\\") || name.includes("..")) {
    return jsonResponse(404, { error: "الملف غير موجود." });
  }
  const dot = name.lastIndexOf(".");
  const ext = dot >= 0 ? name.slice(dot).toLowerCase() : "";
  if (![".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp4", ".webm"].includes(ext)) {
    return jsonResponse(404, { error: "الملف غير موجود." });
  }

  if (env.UPLOADS) {
    const obj = await env.UPLOADS.get(name);
    if (obj) {
      const headers = applySecurityHeaders(new Headers());
      headers.set("Content-Type", obj.httpMetadata?.contentType || MIME[ext] || "application/octet-stream");
      headers.set("Cache-Control", "public, max-age=31536000, immutable");
      headers.set("ETag", obj.httpEtag);
      return new Response(request.method === "HEAD" ? null : obj.body, { status: 200, headers });
    }
  }

  const meta = await env.DB.prepare("SELECT mime_type, size FROM media_files WHERE name = ?").bind(name).first();
  if (meta) {
    const total = Number(meta.size);
    const headers = applySecurityHeaders(new Headers());
    headers.set("Content-Type", meta.mime_type || MIME[ext] || "application/octet-stream");
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
    headers.set("Accept-Ranges", "bytes");

    const rangeHeader = request.headers.get("range") || "";
    const rangeMatch = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
    let start = 0;
    let end = total - 1;
    let status = 200;

    if (rangeMatch && (rangeMatch[1] || rangeMatch[2])) {
      start = rangeMatch[1] ? Number(rangeMatch[1]) : Math.max(0, total - Number(rangeMatch[2]));
      end = rangeMatch[1] && rangeMatch[2] ? Math.min(Number(rangeMatch[2]), total - 1) : total - 1;
      if (start > end || start >= total) {
        headers.set("Content-Range", `bytes */${total}`);
        return new Response(null, { status: 416, headers });
      }
      status = 206;
      headers.set("Content-Range", `bytes ${start}-${end}/${total}`);
    }

    const length = end - start + 1;
    headers.set("Content-Length", String(length));
    if (request.method === "HEAD") {
      return new Response(null, { status, headers });
    }

    const firstChunk = Math.floor(start / CHUNK_SIZE);
    const lastChunk = Math.floor(end / CHUNK_SIZE);
    const { results: chunkRows } = await env.DB
      .prepare("SELECT chunk_index, data FROM media_chunks WHERE name = ? AND chunk_index >= ? AND chunk_index <= ? ORDER BY chunk_index ASC")
      .bind(name, firstChunk, lastChunk)
      .all();

    const out = new Uint8Array(length);
    let writeOffset = 0;
    for (const row of chunkRows || []) {
      const chunkBytes = new Uint8Array(row.data);
      const chunkStartByte = row.chunk_index * CHUNK_SIZE;
      const sliceFrom = Math.max(0, start - chunkStartByte);
      const sliceTo = Math.min(chunkBytes.length, end - chunkStartByte + 1);
      const part = chunkBytes.subarray(sliceFrom, sliceTo);
      out.set(part, writeOffset);
      writeOffset += part.length;
    }
    return new Response(out, { status, headers });
  }

  // Fallback to bundled static assets (e.g. /uploads/hero-current.mp4)
  const assetRes = await env.ASSETS.fetch(request);
  if (assetRes.status === 404) {
    return jsonResponse(404, { error: "الملف غير موجود." });
  }
  return withSecurityHeaders(assetRes, "public, max-age=31536000, immutable");
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const pathname = decodeURIComponent(url.pathname);

      if (pathname === "/actions" || pathname === "/api/actions") {
        if (request.method !== "POST") {
          return jsonResponse(405, { error: "طريقة الطلب غير مسموحة." });
        }
        let parsed;
        try {
          parsed = await readJsonBody(request);
        } catch (err) {
          return jsonResponse(err.status || 400, { error: err.message || "طلب غير صالح." });
        }
        const action = parsed && parsed.action;
        const args = (parsed && parsed.args) || {};
        if (typeof action !== "string" || !actions[action]) {
          return jsonResponse(404, { error: "الإجراء المطلوب غير موجود." });
        }
        const ip =
          request.headers.get("cf-connecting-ip") ||
          (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
          "unknown";
        try {
          const data = await actions[action](args, env, ip);
          return jsonResponse(200, { data });
        } catch (err) {
          return jsonResponse(err.status || 400, { error: err.message || "حدث خطأ، حاول مرة أخرى." });
        }
      }

      if (request.method !== "GET" && request.method !== "HEAD") {
        return jsonResponse(405, { error: "طريقة الطلب غير مسموحة." });
      }

      if (pathname === "/admin" || pathname === "/admin/") {
        return Response.redirect(`${url.origin}/#admin`, 302);
      }

      if (pathname === "/healthz") {
        const [cats, items] = await Promise.all([
          env.DB.prepare("SELECT COUNT(*) AS cnt FROM categories").first(),
          env.DB.prepare("SELECT COUNT(*) AS cnt FROM items").first(),
        ]);
        return jsonResponse(200, {
          ok: true,
          categories: Number(cats?.cnt || 0),
          items: Number(items?.cnt || 0),
        });
      }

      if (pathname === "/robots.txt") {
        const headers = applySecurityHeaders(new Headers());
        headers.set("Content-Type", "text/plain; charset=utf-8");
        headers.set("Cache-Control", "public, max-age=3600");
        return new Response(`User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: ${url.origin}/sitemap.xml\n`, {
          status: 200,
          headers,
        });
      }

      if (pathname === "/sitemap.xml") {
        const today = new Date().toISOString().slice(0, 10);
        const headers = applySecurityHeaders(new Headers());
        headers.set("Content-Type", "application/xml; charset=utf-8");
        headers.set("Cache-Control", "public, max-age=3600");
        return new Response(
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
            `  <url><loc>${url.origin}/</loc><lastmod>${today}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>\n</urlset>\n`,
          { status: 200, headers },
        );
      }

      if (pathname.startsWith("/uploads/")) {
        return await serveUpload(request, env, pathname);
      }

      if (
        pathname.split("/").some((seg) => seg.startsWith(".") && seg.length > 1) ||
        /^\/(data|source|database|d1|src|scripts)(\/|$)/.test(pathname)
      ) {
        return jsonResponse(404, { error: "الملف غير موجود." });
      }

      if (pathname === "/" || pathname === "/index.html") {
        return await serveIndex(request, env, url);
      }

      const lastSeg = pathname.split("/").pop() || "";
      if (lastSeg.includes(".") || pathname.startsWith("/assets/")) {
        const assetRes = await env.ASSETS.fetch(request);
        if (assetRes.status === 404) {
          return jsonResponse(404, { error: "الملف غير موجود." });
        }
        const cache = pathname.startsWith("/assets/")
          ? "public, max-age=31536000, immutable"
          : "public, max-age=3600";
        return withSecurityHeaders(assetRes, cache);
      }

      // SPA fallback for extensionless routes.
      return await serveIndex(request, env, url);
    } catch (err) {
      console.error("[zad-worker] request error:", err);
      return jsonResponse(500, { error: "حدث خطأ في الخادم، حاول مرة أخرى." });
    }
  },
};
