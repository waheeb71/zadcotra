import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, desc, eq, gt, lt } from "drizzle-orm";
import * as schema from "./schema";
import { SEED_CATEGORIES, SEED_ITEMS } from "./seed-data";

// ---------- Settings ----------
const settingsSchema = z.object({
  restaurantName: z.string().max(80),
  tagline: z.string().max(160),
  welcome: z.string().max(400),
  phone: z.string().max(30),
  whatsapp: z.string().max(30),
  address: z.string().max(200),
  hours: z.string().max(120),
  googleUrl: z.string().max(500),
  hungerStationUrl: z.string().max(500),
  isOpen: z.boolean(),
  deliveryFee: z.number().min(0).max(1000),
  minOrder: z.number().min(0).max(10000),
  rating: z.string().max(40),
  seoTitle: z.string().max(120),
  seoDescription: z.string().max(300),
  // Hidden keywords: injected into meta/structured data only, never shown.
  seoKeywords: z.string().max(600),
  // Menu display template, chosen by the owner in the control panel:
  // "default" is the current static grid; "motion" turns every category
  // into a moving strip like «الأكثر طلبًا». Direction: strips move
  // rightward, leftward, or alternate direction per category.
  menuTemplate: z.enum(["default", "motion"]),
  menuMotionDirection: z.enum(["right", "left", "alternate"]),
  // Hero headline texts on the home page, editable in the panel's
  // settings tab. The hero media itself (image/video) is stored
  // separately below so an uploaded file never rides in settings.
  heroTitle: z.string().max(120),
  heroSubtitle: z.string().max(240),
  // Background colour of the product-photo area on every item card,
  // chosen by the owner in the panel: "current" is today's deep-green
  // radial, "deep" a deeper green like the logo photo's ground, and
  // "olive" a lighter warm olive. The dish photos carry their green
  // ground baked in, so the colour shows as the card's photo-area
  // background/frame around the photo (stated in the panel).
  productBg: z.enum(["current", "deep", "olive"]),
});
type Settings = z.infer<typeof settingsSchema>;

// ---------- «من نحن» / «اتصل بنا» page content ----------
// Every text is editable per language from the control panel. An empty
// (or missing) language falls back to the built-in translation shipped
// with the client, so the pages always render complete in all five
// languages. Contact facts (phone, WhatsApp, address, hours, links)
// stay in Settings above; this holds the pages' own wording plus the
// signature dishes shown on «من نحن» (empty = the most-ordered items).
const langText = z.object({
  ar: z.string().max(2000).optional(),
  en: z.string().max(2000).optional(),
  bn: z.string().max(2000).optional(),
  ur: z.string().max(2000).optional(),
  hi: z.string().max(2000).optional(),
});

const pagesSchema = z.object({
  about: z.object({
    intro: langText,
    // «رؤيتنا» / «رسالتنا» cards and the «قصتنا» heading, added with the
    // owner-approved About structure (تعريف، رؤيتنا، رسالتنا، قيمنا،
    // قصتنا) on 2026-12-28. The five values reuse why1–why4 plus why5;
    // whyTitle is the «قيمنا» heading.
    visionTitle: langText,
    visionText: langText,
    missionTitle: langText,
    missionText: langText,
    storyTitle: langText,
    story1: langText,
    story2: langText,
    signatureTitle: langText,
    signatureText: langText,
    whyTitle: langText,
    why1Title: langText,
    why1Text: langText,
    why2Title: langText,
    why2Text: langText,
    why3Title: langText,
    why3Text: langText,
    why4Title: langText,
    why4Text: langText,
    why5Title: langText,
    why5Text: langText,
  }),
  contact: z.object({
    intro: langText,
    hungerStationText: langText,
    faqTitle: langText,
    faq1Q: langText,
    faq1A: langText,
    faq2Q: langText,
    faq2Free: langText,
    faq2Fee: langText,
    faqMin: langText,
    faq3Q: langText,
    faq3A: langText,
  }),
  signatureItemIds: z.array(z.number().int()).max(24),
});
type Pages = z.infer<typeof pagesSchema>;

const EMPTY_PAGES: Pages = {
  about: {
    intro: {}, visionTitle: {}, visionText: {}, missionTitle: {}, missionText: {},
    storyTitle: {}, story1: {}, story2: {}, signatureTitle: {}, signatureText: {},
    whyTitle: {}, why1Title: {}, why1Text: {}, why2Title: {}, why2Text: {},
    why3Title: {}, why3Text: {}, why4Title: {}, why4Text: {},
    why5Title: {}, why5Text: {},
  },
  contact: {
    intro: {}, hungerStationText: {}, faqTitle: {}, faq1Q: {}, faq1A: {},
    faq2Q: {}, faq2Free: {}, faq2Fee: {}, faqMin: {}, faq3Q: {}, faq3A: {},
  },
  signatureItemIds: [],
};

// Deep-merge stored page content over the empty shape so older stored
// settings (saved before these pages were editable) load cleanly and a
// malformed value can never break the public pages.
function mergePages(raw: unknown): Pages {
  const parsed = pagesSchema.partial().safeParse(raw ?? {});
  const src = parsed.success ? parsed.data : {};
  const section = <K extends "about" | "contact">(key: K): Pages[K] => {
    const out = { ...EMPTY_PAGES[key] } as Record<string, Record<string, string | undefined>>;
    const stored = (src[key] ?? {}) as Record<string, Record<string, string | undefined> | undefined>;
    for (const field of Object.keys(out)) out[field] = { ...(stored[field] ?? {}) };
    return out as Pages[K];
  };
  return {
    about: section("about"),
    contact: section("contact"),
    signatureItemIds: Array.isArray(src.signatureItemIds) ? src.signatureItemIds : [],
  };
}

const DEFAULT_SETTINGS: Settings = {
  restaurantName: "فوال زاد سقطرى",
  tagline: "مطعم يمني في الخبر — فول وكبدة ومعصوب ومطبق",
  welcome: "أهلًا بك في فوال زاد سقطرى. تصفح المنيو، أضف أطباقك إلى السلة، وأرسل طلبك عبر واتساب.",
  phone: "0506283440",
  whatsapp: "0506283440",
  address: "الراكة، شارع خالد بن الوليد، مجمع الدانوب، الخبر",
  hours: "يوميًا من 5:00 صباحًا إلى 12:00 منتصف الليل",
  googleUrl: "https://share.google/YtLqXFh83RVcK31Jm",
  // The restaurant's HungerStation page (delivery & pickup), found by web
  // search on 2026-12-28; editable from the control panel's contact tab.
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
  // The current default template stays the default until the owner
  // switches to the motion template from the control panel.
  menuTemplate: "default",
  menuMotionDirection: "right",
  heroTitle: "طعم يمني أصيل",
  heroSubtitle: "أطباق شعبية طازجة تُحضّر كل يوم في الراكة بالخبر",
  productBg: "current",
};

// Manager accounts live in the admins table (username + salted password
// hash per manager; passwords are never stored or returned in plain
// text). The signed-in owner also enters the panel directly with their
// account. The first manager is created on first run only — see
// ensureAdmins below.

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Hero media chosen by the owner: an uploaded image/video (blob), an
// external image/video URL, or null for the bundled default photo.
interface HeroMedia {
  kind: "image" | "video";
  blobKey: string | null;
  url: string | null;
}

interface StoredSettings {
  settings: Settings;
  pages: Pages;
  hero: HeroMedia | null;
  passwordHash: string | null;
  adminSecret: string;
  // Version of the built-in «من نحن» content the stored page texts
  // belong to. Version 2 is the owner-approved structure (تعريف،
  // رؤيتنا، رسالتنا، قيمنا، قصتنا) of 2026-12-28; see loadStored.
  aboutVersion: number;
}

const ABOUT_CONTENT_VERSION = 2;

const heroOut = z.object({
  kind: z.enum(["image", "video"]),
  url: z.string(),
  source: z.enum(["upload", "url"]),
}).nullable();

async function heroToOut(ctx: Ctx, hero: HeroMedia | null) {
  if (!hero) return null;
  if (hero.blobKey) return { kind: hero.kind, url: await ctx.blobs.getUrl(hero.blobKey), source: "upload" as const };
  if (hero.url) return { kind: hero.kind, url: hero.url, source: "url" as const };
  return null;
}

function randomSecret(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function loadStored(ctx: Ctx): Promise<StoredSettings> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
  const row = rows[0];
  if (row) {
    try {
      const parsed = JSON.parse(row.data) as Partial<StoredSettings>;
      // One-time content upgrade: the owner approved a new «من نحن»
      // structure and wording on 2026-12-28, replacing the previous
      // texts (which were saved explicitly in every language, so new
      // built-in defaults alone would never show). Clear the stored
      // About texts once so the approved built-in wording renders;
      // the signature-dish picks and «اتصل بنا» stay untouched, and
      // every text remains editable from the panel afterwards.
      const aboutOutdated = parsed.aboutVersion !== ABOUT_CONTENT_VERSION;
      const pages = mergePages(parsed.pages);
      if (aboutOutdated) pages.about = { ...EMPTY_PAGES.about };
      const merged: StoredSettings = {
        settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
        pages,
        hero:
          parsed.hero && (parsed.hero.kind === "image" || parsed.hero.kind === "video")
            ? { kind: parsed.hero.kind, blobKey: parsed.hero.blobKey ?? null, url: parsed.hero.url ?? null }
            : null,
        passwordHash: parsed.passwordHash ?? null,
        adminSecret: parsed.adminSecret ?? randomSecret(),
        aboutVersion: ABOUT_CONTENT_VERSION,
      };
      if (!parsed.adminSecret || aboutOutdated) await saveStored(ctx, merged);
      return merged;
    } catch {
      /* fall through to defaults */
    }
  }
  const fresh: StoredSettings = {
    settings: DEFAULT_SETTINGS, pages: EMPTY_PAGES, hero: null, passwordHash: null,
    adminSecret: randomSecret(), aboutVersion: ABOUT_CONTENT_VERSION,
  };
  await db.insert(schema.settings).values({ id: 1, data: JSON.stringify(fresh) }).onConflictDoNothing();
  return fresh;
}

async function saveStored(ctx: Ctx, stored: StoredSettings): Promise<void> {
  const db = ctx.db<typeof schema>();
  await db
    .insert(schema.settings)
    .values({ id: 1, data: JSON.stringify(stored) })
    .onConflictDoUpdate({ target: schema.settings.id, set: { data: JSON.stringify(stored) } });
}

// ---------- Manager accounts & sessions ----------
type AdminRow = typeof schema.admins.$inferSelect;

// The owner specified two initial manager accounts for first
// initialization, with temporary passwords he will change himself
// after upload. They are used ONLY to create the accounts on first
// run (when the admins table is empty); both are flagged
// mustChangePassword, and the panel shows a clear warning until each
// password is changed. Usernames, display names, and passwords are
// all editable from the panel afterwards. Only the salted hashes of
// those temporary passwords appear here and in storage; the passwords
// themselves are never stored or shown in the interface. Until a
// temporary password is changed, that account can only view the panel
// and change its password — every other admin action is refused.
const INITIAL_ADMINS = [
  {
    username: "theiab",
    displayName: "ذياب",
    passwordHash: "" /* removed from the standalone package copy: initial hashes live only in data/database.json */,
  },
  {
    username: "admin",
    displayName: "المدير",
    passwordHash: "" /* removed from the standalone package copy: initial hashes live only in data/database.json */,
  },
];

// Salted hash: "s1:<salt>:<sha256(salt:password)>". The legacy single
// panel password was an unsalted sha256; it is carried over as
// "legacy:<hash>" and upgraded to a salted hash on first sign-in.
async function hashPassword(password: string): Promise<string> {
  const salt = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `s1:${salt}:${await sha256(`${salt}:${password}`)}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (storedHash.startsWith("s1:")) {
    const [, salt = "", hash = ""] = storedHash.split(":");
    return (await sha256(`${salt}:${password}`)) === hash;
  }
  const legacy = storedHash.startsWith("legacy:") ? storedHash.slice("legacy:".length) : storedHash;
  return (await sha256(password)) === legacy;
}

async function ensureAdmins(ctx: Ctx, _stored: StoredSettings): Promise<void> {
  const db = ctx.db<typeof schema>();
  const existing = await db.select({ id: schema.admins.id }).from(schema.admins).limit(1);
  if (existing.length > 0) return;
  // First initialization: create the two owner-specified manager
  // accounts exactly once, both flagged so the panel warns until
  // their temporary passwords are changed.
  const values = [];
  for (const initial of INITIAL_ADMINS) {
    values.push({
      username: initial.username,
      usernameLower: initial.username.toLowerCase(),
      displayName: initial.displayName,
      passwordHash: initial.passwordHash,
      mustChangePassword: 1,
    });
  }
  await db.insert(schema.admins).values(values).onConflictDoNothing();
}

// Session tokens are bound to the account and its current password
// hash, so changing a manager's password immediately ends that
// manager's other sessions. The site owner (signed in with their
// account) gets the id-0 token and is not a deletable manager row.
async function tokenForAdmin(stored: StoredSettings, admin: AdminRow): Promise<string> {
  return `v2.${admin.id}.${await sha256(`zad-admin:${stored.adminSecret}:${admin.id}:${admin.passwordHash}`)}`;
}

async function ownerToken(stored: StoredSettings): Promise<string> {
  return `v2.0.${await sha256(`zad-admin:${stored.adminSecret}:owner`)}`;
}

interface AdminSession {
  stored: StoredSettings;
  // The signed-in manager, or null for the site-owner session.
  admin: AdminRow | null;
}

async function requireAdmin(
  ctx: Ctx,
  token: string,
  opts: { allowMustChange?: boolean } = {},
): Promise<AdminSession> {
  const stored = await loadStored(ctx);
  await ensureAdmins(ctx, stored);
  const match = /^v2\.(\d+)\.([0-9a-f]{64})$/.exec(token ?? "");
  if (match) {
    const id = Number(match[1]);
    if (id === 0) {
      if (token === (await ownerToken(stored))) return { stored, admin: null };
    } else {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.admins).where(eq(schema.admins.id, id)).limit(1);
      const admin = rows[0];
      if (admin && token === (await tokenForAdmin(stored, admin))) {
        if (admin.mustChangePassword === 1 && !opts.allowMustChange)
          throw new Error("غيّر كلمة المرور المؤقتة أولًا من الإعدادات، ثم تابع عملك في اللوحة.");
        return { stored, admin };
      }
    }
  }
  throw new Error("جلسة لوحة التحكم غير صالحة، سجل الدخول من جديد.");
}

const adminOut = z.object({
  id: z.number(),
  username: z.string(),
  displayName: z.string(),
  mustChangePassword: z.boolean(),
  createdAt: z.string(),
});

function adminToOut(row: AdminRow) {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    mustChangePassword: row.mustChangePassword === 1,
    createdAt: row.createdAt.toISOString(),
  };
}

const usernameSchema = z
  .string()
  .trim()
  .min(3, "اسم المستخدم 3 أحرف على الأقل.")
  .max(32)
  .regex(/^[A-Za-z0-9._-]+$/, "اسم المستخدم بحروف إنجليزية وأرقام و . _ - فقط.");

async function seedIfEmpty(ctx: Ctx): Promise<void> {
  const db = ctx.db<typeof schema>();
  const existing = await db.select({ id: schema.categories.id }).from(schema.categories).limit(1);
  if (existing.length > 0) return;
  const catIds: number[] = [];
  for (const [i, cat] of SEED_CATEGORIES.entries()) {
    const [row] = await db
      .insert(schema.categories)
      .values({ nameAr: cat.nameAr, nameEn: cat.nameEn, sortOrder: i })
      .returning({ id: schema.categories.id });
    catIds.push(row?.id ?? 0);
  }
  const featuredOrder: Record<string, number> = {
    "معصوب زاد سقطرى": 1, "عريكة زاد سقطرى": 2, "فول قلابة": 3,
    "خويشة": 4, "كبدة": 5, "فحسة لحم صنعاني": 6,
  };
  const boxImages: Record<string, string> = {
    "بوكس الأصدقاء": "item-083.jpg", "بوكس الشباب": "item-084.jpg", "بوكس عائلة سقطرى": "item-085.jpg",
  };
  for (const [i, item] of SEED_ITEMS.entries()) {
    await db.insert(schema.items).values({
      categoryId: catIds[item.category] ?? 0,
      nameAr: item.nameAr,
      nameEn: item.nameEn,
      description: item.desc,
      price: item.price,
      imageAsset: item.image ?? boxImages[item.nameAr] ?? null,
      visible: 1,
      sortOrder: i,
      featured: featuredOrder[item.nameAr] ?? 0,
    });
  }
}

// Optional name/description translations (Bengali, Urdu, Hindi + English
// description), edited in the panel; built-in translations cover the
// printed menu, these override them per item/category.
const itemTranslations = z.object({
  bn: z.string().trim().max(160).optional(),
  ur: z.string().trim().max(160).optional(),
  hi: z.string().trim().max(160).optional(),
  descEn: z.string().trim().max(500).optional(),
  descBn: z.string().trim().max(500).optional(),
  descUr: z.string().trim().max(500).optional(),
  descHi: z.string().trim().max(500).optional(),
});
const categoryTranslations = z.object({
  bn: z.string().trim().max(120).optional(),
  ur: z.string().trim().max(120).optional(),
  hi: z.string().trim().max(120).optional(),
});

function parseTranslations<T>(raw: string, schema: z.ZodType<T>): T {
  try {
    const parsed = schema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch { /* fall through */ }
  return schema.parse({});
}

// Per-category card display, chosen in the category form: "inherit"
// follows the global menu template (default for existing categories),
// "grid" static, "right-to-left"/"left-to-right" moving strips, and
// "coverflow" the circular 3D switcher.
const displayStyle = z.enum(["inherit", "grid", "right-to-left", "left-to-right", "coverflow"]);

const categoryOut = z.object({
  id: z.number(),
  nameAr: z.string(),
  nameEn: z.string(),
  sortOrder: z.number(),
  imageAsset: z.string().nullable(),
  imageUrl: z.string().nullable(),
  translations: categoryTranslations,
  displayStyle,
});

async function categoryToOut(ctx: Ctx, row: typeof schema.categories.$inferSelect) {
  return {
    id: row.id,
    nameAr: row.nameAr,
    nameEn: row.nameEn,
    sortOrder: row.sortOrder,
    imageAsset: row.imageAsset,
    imageUrl: row.imageBlobKey ? await ctx.blobs.getUrl(row.imageBlobKey) : null,
    translations: parseTranslations(row.translations, categoryTranslations),
    displayStyle: displayStyle.catch("inherit").parse(row.displayStyle),
  };
}

async function categoriesToOut(ctx: Ctx, rows: (typeof schema.categories.$inferSelect)[]) {
  const out = [];
  for (const row of rows) out.push(await categoryToOut(ctx, row));
  return out;
}

const itemOut = z.object({
  id: z.number(),
  categoryId: z.number(),
  nameAr: z.string(),
  nameEn: z.string(),
  description: z.string(),
  price: z.number(),
  imageAsset: z.string().nullable(),
  imageUrl: z.string().nullable(),
  visible: z.boolean(),
  sortOrder: z.number(),
  featured: z.number(),
  keywords: z.string(),
  translations: itemTranslations,
});

async function itemToOut(ctx: Ctx, row: typeof schema.items.$inferSelect) {
  return {
    id: row.id,
    categoryId: row.categoryId,
    nameAr: row.nameAr,
    nameEn: row.nameEn,
    description: row.description,
    price: row.price,
    imageAsset: row.imageAsset,
    imageUrl: row.imageBlobKey ? await ctx.blobs.getUrl(row.imageBlobKey) : null,
    visible: row.visible === 1,
    sortOrder: row.sortOrder,
    featured: row.featured,
    keywords: row.keywords,
    translations: parseTranslations(row.translations, itemTranslations),
  };
}

const orderLine = z.object({
  itemId: z.number().int(),
  nameAr: z.string().max(120),
  price: z.number().min(0),
  qty: z.number().int().min(1).max(99),
});

export const Actions = {
  getSite: defineAction({
    description: "Returns the public site data: settings, the «من نحن» and «اتصل بنا» page content, categories, and visible menu items with prices in Saudi Riyal.",
    request: z.object({}),
    response: z.object({
      settings: settingsSchema,
      pages: pagesSchema,
      hero: heroOut,
      categories: z.array(categoryOut),
      items: z.array(itemOut),
      popular: z.object({ source: z.enum(["orders", "featured"]), itemIds: z.array(z.number()) }),
    }),
    async handler(ctx) {
      await seedIfEmpty(ctx);
      const stored = await loadStored(ctx);
      const db = ctx.db<typeof schema>();
      const cats = await db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder), asc(schema.categories.id));
      const rows = await db.select().from(schema.items).orderBy(asc(schema.items.sortOrder), asc(schema.items.id));
      const items = [];
      for (const row of rows) if (row.visible === 1) items.push(await itemToOut(ctx, row));
      // «الأكثر طلبًا»: ranked from actually saved orders once there is
      // enough data (>=5 orders, >=4 distinct items); until then the
      // manager-featured items, in their chosen order. No invented sales.
      const orderRows = await db.select({ lines: schema.orders.lines }).from(schema.orders);
      const qtyByItem = new Map<number, number>();
      for (const o of orderRows) {
        try {
          for (const l of JSON.parse(o.lines) as { itemId: number; qty: number }[])
            qtyByItem.set(l.itemId, (qtyByItem.get(l.itemId) ?? 0) + l.qty);
        } catch { /* skip malformed legacy row */ }
      }
      const visibleIds = new Set(items.map((i) => i.id));
      const fromOrders = [...qtyByItem.entries()]
        .filter(([id]) => visibleIds.has(id))
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([id]) => id);
      const popular =
        orderRows.length >= 5 && fromOrders.length >= 4
          ? { source: "orders" as const, itemIds: fromOrders }
          : {
              source: "featured" as const,
              itemIds: items.filter((i) => i.featured > 0).sort((a, b) => a.featured - b.featured).slice(0, 8).map((i) => i.id),
            };
      return { settings: stored.settings, pages: stored.pages, hero: await heroToOut(ctx, stored.hero), categories: await categoriesToOut(ctx, cats), items, popular };
    },
  }),

  seedMenu: defineAction({
    description: "Seeds the 85-item menu from the owner's printed menu once, only when the menu is empty.",
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx) {
      await seedIfEmpty(ctx);
      await loadStored(ctx);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  submitOrder: defineAction({
    description: "Saves a customer order (cart lines, name, pickup/delivery, optional written address and/or the customer's «موقعي» maps link, notes) before it is sent to WhatsApp.",
    request: z.object({
      customerName: z.string().trim().max(80),
      orderType: z.enum(["pickup", "delivery"]),
      // Optional for delivery; may carry the written address, the
      // customer's maps-location link, or both joined together.
      address: z.string().trim().max(600),
      notes: z.string().trim().max(500),
      lines: z.array(orderLine).min(1).max(100),
    }),
    response: z.object({ orderId: z.number(), subtotal: z.number(), deliveryFee: z.number(), total: z.number() }),
    async handler(ctx, args) {
      const stored = await loadStored(ctx);
      const db = ctx.db<typeof schema>();
      // Re-price from the database so totals always match the live menu.
      const rows = await db.select().from(schema.items);
      const byId = new Map(rows.map((r) => [r.id, r]));
      const lines = args.lines.map((l) => {
        const row = byId.get(l.itemId);
        return { itemId: l.itemId, nameAr: row?.nameAr ?? l.nameAr, price: row?.price ?? l.price, qty: l.qty };
      });
      const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
      const deliveryFee = args.orderType === "delivery" ? stored.settings.deliveryFee : 0;
      const total = subtotal + deliveryFee;
      const [row] = await db
        .insert(schema.orders)
        .values({
          customerName: args.customerName,
          orderType: args.orderType,
          address: args.address,
          notes: args.notes,
          lines: JSON.stringify(lines),
          subtotal,
          deliveryFee,
          total,
        })
        .returning({ id: schema.orders.id });
      ctx.invalidateQueries();
      return { orderId: row?.id ?? 0, subtotal, deliveryFee, total };
    },
  }),

  adminLogin: defineAction({
    description: "Signs a manager in to the control panel with their username and password and returns their session token; the signed-in site owner enters directly with empty credentials. The response flags accounts still on a temporary password that must be changed.",
    request: z.object({ username: z.string().trim().max(64), password: z.string().max(100) }),
    response: z.object({
      ok: z.boolean(),
      token: z.string(),
      owner: z.boolean(),
      mustChangePassword: z.boolean(),
      locked: z.boolean(),
      username: z.string(),
      displayName: z.string(),
    }),
    async handler(ctx, args) {
      const stored = await loadStored(ctx);
      await ensureAdmins(ctx, stored);
      const owner = ctx.viewer?.isOwner === true;
      // The owner enters with their account; empty credentials are the
      // owner's automatic entry, never a manager sign-in.
      if (owner && !args.username && !args.password)
        return { ok: true, token: await ownerToken(stored), owner, mustChangePassword: false, locked: false, username: "", displayName: "" };
      const fail = { ok: false, token: "", owner, mustChangePassword: false, locked: false, username: "", displayName: "" };
      if (!args.username || !args.password) return fail;
      const db = ctx.db<typeof schema>();
      const usernameLower = args.username.toLowerCase();
      // Rate limit: 10 failed attempts for a username within 15
      // minutes locks further attempts until the window passes.
      const windowStart = new Date(Date.now() - 15 * 60_000);
      await db.delete(schema.adminLoginAttempts).where(lt(schema.adminLoginAttempts.attemptedAt, windowStart));
      const recentFailures = await db
        .select({ id: schema.adminLoginAttempts.id })
        .from(schema.adminLoginAttempts)
        .where(
          and(
            eq(schema.adminLoginAttempts.usernameLower, usernameLower),
            gt(schema.adminLoginAttempts.attemptedAt, windowStart),
          ),
        );
      if (recentFailures.length >= 10) return { ...fail, locked: true };
      const rows = await db
        .select()
        .from(schema.admins)
        .where(eq(schema.admins.usernameLower, usernameLower))
        .limit(1);
      const admin = rows[0];
      if (!admin || !(await verifyPassword(args.password, admin.passwordHash))) {
        await db.insert(schema.adminLoginAttempts).values({ usernameLower });
        return fail;
      }
      await db
        .delete(schema.adminLoginAttempts)
        .where(eq(schema.adminLoginAttempts.usernameLower, usernameLower));
      // Upgrade a carried-over legacy hash to a salted one on sign-in.
      let current = admin;
      if (!admin.passwordHash.startsWith("s1:")) {
        const passwordHash = await hashPassword(args.password);
        await db.update(schema.admins).set({ passwordHash, updatedAt: new Date() }).where(eq(schema.admins.id, admin.id));
        current = { ...admin, passwordHash };
      }
      return {
        ok: true,
        token: await tokenForAdmin(stored, current),
        owner,
        mustChangePassword: current.mustChangePassword === 1,
        locked: false,
        username: current.username,
        displayName: current.displayName,
      };
    },
  }),

  adminData: defineAction({
    description: "Returns everything the control panel manages: settings, the «من نحن» and «اتصل بنا» page content, all categories and items (including hidden), recent orders, the manager accounts, and who is signed in.",
    request: z.object({ token: z.string() }),
    response: z.object({
      admins: z.array(adminOut),
      currentAdmin: adminOut.nullable(),
      settings: settingsSchema,
      pages: pagesSchema,
      hero: heroOut,
      categories: z.array(categoryOut),
      items: z.array(itemOut),
      orders: z.array(
        z.object({
          id: z.number(),
          customerName: z.string(),
          orderType: z.string(),
          address: z.string(),
          notes: z.string(),
          lines: z.array(orderLine),
          subtotal: z.number(),
          deliveryFee: z.number(),
          total: z.number(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const { stored, admin } = await requireAdmin(ctx, args.token, { allowMustChange: true });
      const db = ctx.db<typeof schema>();
      const cats = await db.select().from(schema.categories).orderBy(asc(schema.categories.sortOrder), asc(schema.categories.id));
      const rows = await db.select().from(schema.items).orderBy(asc(schema.items.sortOrder), asc(schema.items.id));
      const items = [];
      for (const row of rows) items.push(await itemToOut(ctx, row));
      // A session still on a temporary password only gets what it
      // needs to change that password: customer orders and the other
      // manager accounts are withheld until the change is done. The
      // menu and site settings below are already public on the site.
      const mustChange = admin?.mustChangePassword === 1;
      const orderRows = mustChange
        ? []
        : await db.select().from(schema.orders).orderBy(desc(schema.orders.id)).limit(200);
      const adminRows = mustChange
        ? admin
          ? [admin]
          : []
        : await db.select().from(schema.admins).orderBy(asc(schema.admins.id));
      return {
        admins: adminRows.map(adminToOut),
        currentAdmin: admin ? adminToOut(admin) : null,
        settings: mustChange ? { ...stored.settings, seoKeywords: "" } : stored.settings,
        pages: stored.pages,
        hero: await heroToOut(ctx, stored.hero),
        categories: await categoriesToOut(ctx, cats),
        items,
        orders: orderRows.map((o) => ({
          id: o.id,
          customerName: o.customerName,
          orderType: o.orderType,
          address: o.address,
          notes: o.notes,
          lines: JSON.parse(o.lines) as z.infer<typeof orderLine>[],
          subtotal: o.subtotal,
          deliveryFee: o.deliveryFee,
          total: o.total,
          createdAt: o.createdAt.toISOString(),
        })),
      };
    },
  }),

  adminSaveSettings: defineAction({
    description: "Saves site settings: phones, WhatsApp number, address, hours, Google and HungerStation links, welcome text, open/closed, delivery fee, minimum order, the menu display template (default grid or motion strips) with its direction, and the product-card photo background colour (current, deep green, or warm olive).",
    request: z.object({ token: z.string(), settings: settingsSchema }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const { stored } = await requireAdmin(ctx, args.token);
      await saveStored(ctx, { ...stored, settings: args.settings });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminSavePages: defineAction({
    description: "Saves the «من نحن» and «اتصل بنا» page content: every text in the five languages — intro, vision, mission, the five values, story, and signature dishes on «من نحن» (empty falls back to the built-in translation) — plus the signature dishes shown there.",
    request: z.object({ token: z.string(), pages: pagesSchema }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const { stored } = await requireAdmin(ctx, args.token);
      await saveStored(ctx, { ...stored, pages: mergePages(args.pages) });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminSaveHero: defineAction({
    description: "Sets the home hero media: upload an image or video file, use an external image/video URL, or clear it back to the default hero photo.",
    request: z.object({
      token: z.string(),
      mode: z.enum(["upload", "url", "clear"]),
      file: z.object({ dataBase64: z.string(), mimeType: z.string() }).nullable(),
      url: z.string().trim().max(1000),
      urlKind: z.enum(["image", "video"]),
    }),
    response: z.object({ ok: z.boolean(), hero: heroOut }),
    async handler(ctx, args) {
      const { stored } = await requireAdmin(ctx, args.token);
      let hero: HeroMedia | null = null;
      if (args.mode === "upload") {
        if (!args.file) throw new Error("اختر ملف صورة أو فيديو أولًا.");
        const imageTypes = ["image/jpeg", "image/png", "image/webp"];
        const videoTypes = ["video/mp4", "video/webm"];
        const kind = imageTypes.includes(args.file.mimeType) ? "image" : videoTypes.includes(args.file.mimeType) ? "video" : null;
        if (!kind) throw new Error("الملف يجب أن يكون صورة JPG أو PNG أو WebP، أو فيديو MP4 أو WebM.");
        // ~15 MB decoded cap so the upload stays reliable on phones.
        if (args.file.dataBase64.length > 20_000_000) throw new Error("الملف كبير جدًا (الحد 15 ميغابايت). جرّب ملفًا أصغر أو رابطًا مباشرًا.");
        const bytes = Uint8Array.from(atob(args.file.dataBase64), (c) => c.charCodeAt(0));
        const key = `hero-${Date.now()}`;
        await ctx.blobs.put(key, bytes, { contentType: args.file.mimeType });
        hero = { kind, blobKey: key, url: null };
      } else if (args.mode === "url") {
        if (!/^https:\/\/[^\s]+$/i.test(args.url)) throw new Error("أدخل رابطًا مباشرًا يبدأ بـ https:// لملف الصورة أو الفيديو.");
        hero = { kind: args.urlKind, blobKey: null, url: args.url };
      }
      const updated = { ...stored, hero };
      await saveStored(ctx, updated);
      ctx.invalidateQueries();
      return { ok: true, hero: await heroToOut(ctx, hero) };
    },
  }),

  adminChangePassword: defineAction({
    description: "Changes the signed-in manager's own control-panel password after verifying the current one, clears the temporary-password warning, and returns a fresh session token.",
    request: z.object({ token: z.string(), current: z.string().max(100), next: z.string().min(6, "كلمة المرور الجديدة 6 أحرف على الأقل.").max(100) }),
    response: z.object({ ok: z.boolean(), token: z.string() }),
    async handler(ctx, args) {
      const { stored, admin } = await requireAdmin(ctx, args.token, { allowMustChange: true });
      if (!admin) throw new Error("أنت داخل بحساب صاحب الموقع. لتغيير كلمة مرور مدير، عدّل حسابه من قائمة المديرين.");
      if (!(await verifyPassword(args.current, admin.passwordHash)))
        throw new Error("كلمة المرور الحالية غير صحيحة.");
      const passwordHash = await hashPassword(args.next);
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.admins)
        .set({ passwordHash, mustChangePassword: 0, updatedAt: new Date() })
        .where(eq(schema.admins.id, admin.id));
      ctx.invalidateQueries();
      return { ok: true, token: await tokenForAdmin(stored, { ...admin, passwordHash }) };
    },
  }),

  adminSaveAdmin: defineAction({
    description: "Creates or edits a control-panel manager account: display name, unique username, and password (required for a new manager; leave empty when editing to keep the current one). A password set for another manager is temporary and flagged for change at their next sign-in. Returns a fresh token when the signed-in manager edited their own password.",
    request: z.object({
      token: z.string(),
      id: z.number().int().nullable(),
      username: usernameSchema,
      displayName: z.string().trim().min(1, "أدخل اسم المدير.").max(80),
      password: z.string().max(100),
    }),
    response: z.object({ ok: z.boolean(), id: z.number(), token: z.string() }),
    async handler(ctx, args) {
      const { stored, admin: me } = await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const usernameLower = args.username.toLowerCase();
      const all = await db.select().from(schema.admins);
      const clash = all.find((a) => a.usernameLower === usernameLower && a.id !== args.id);
      if (clash) throw new Error("اسم المستخدم مستخدم لمدير آخر. اختر اسمًا مختلفًا.");
      if (args.password && args.password.length < 6) throw new Error("كلمة المرور 6 أحرف على الأقل.");

      if (args.id) {
        const target = all.find((a) => a.id === args.id);
        if (!target) throw new Error("هذا المدير غير موجود، حدّث الصفحة وحاول مرة أخرى.");
        const isSelf = me?.id === target.id;
        const passwordHash = args.password ? await hashPassword(args.password) : target.passwordHash;
        await db
          .update(schema.admins)
          .set({
            username: args.username,
            usernameLower,
            displayName: args.displayName,
            passwordHash,
            // A password set for someone else is temporary for them;
            // changing your own here clears the warning.
            ...(args.password ? { mustChangePassword: isSelf ? 0 : 1 } : {}),
            updatedAt: new Date(),
          })
          .where(eq(schema.admins.id, target.id));
        ctx.invalidateQueries();
        return {
          ok: true,
          id: target.id,
          token: isSelf && args.password ? await tokenForAdmin(stored, { ...target, passwordHash }) : "",
        };
      }

      if (!args.password) throw new Error("عيّن كلمة مرور للمدير الجديد (6 أحرف على الأقل).");
      const [row] = await db
        .insert(schema.admins)
        .values({
          username: args.username,
          usernameLower,
          displayName: args.displayName,
          passwordHash: await hashPassword(args.password),
          // The creator knows this password, so the new manager is
          // warned to change it at first sign-in.
          mustChangePassword: 1,
        })
        .returning({ id: schema.admins.id });
      ctx.invalidateQueries();
      return { ok: true, id: row?.id ?? 0, token: "" };
    },
  }),

  adminDeleteAdmin: defineAction({
    description: "Deletes a control-panel manager account. The signed-in manager cannot delete their own account, and the last remaining manager cannot be deleted.",
    request: z.object({ token: z.string(), id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const { admin: me } = await requireAdmin(ctx, args.token);
      if (me?.id === args.id) throw new Error("لا يمكنك حذف حسابك الحالي وأنت مسجل الدخول به.");
      const db = ctx.db<typeof schema>();
      const all = await db.select({ id: schema.admins.id }).from(schema.admins);
      if (all.length <= 1) throw new Error("لا يمكن حذف آخر مدير. أضف مديرًا آخر أولًا ثم احذف هذا.");
      await db.delete(schema.admins).where(eq(schema.admins.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminSaveCategory: defineAction({
    description: "Creates or updates a menu category: names, its display position in the menu (sortOrder is the 0-based position chosen with the up/down arrows; all categories are renumbered around it), how its product cards are displayed (inherit the global template, static grid, moving strip right-to-left or left-to-right, or the circular coverflow), optional Bengali/Urdu/Hindi translations, and its photo — upload a new one, assign an existing item's photo, or clear it back to the first item's photo.",
    request: z.object({
      token: z.string(),
      id: z.number().int().nullable(),
      nameAr: z.string().trim().min(1).max(80),
      nameEn: z.string().trim().max(80),
      sortOrder: z.number().int().min(0).max(999),
      displayStyle,
      translations: categoryTranslations,
      // Uploaded category photo (replaces any assigned one).
      image: z.object({ dataBase64: z.string(), mimeType: z.string() }).nullable(),
      // Assign this item's photo as the category photo.
      imageFromItemId: z.number().int().nullable(),
      // Remove the assigned/uploaded photo; the first item's photo shows.
      clearImage: z.boolean(),
    }),
    response: z.object({ ok: z.boolean(), id: z.number() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      // Photo resolution, in priority order: clear > upload > assign from
      // an item > keep whatever the category already has.
      let imagePatch: { imageAsset: string | null; imageBlobKey: string | null } | null = null;
      if (args.clearImage) {
        imagePatch = { imageAsset: null, imageBlobKey: null };
      } else if (args.image) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(args.image.mimeType)) throw new Error("الصورة يجب أن تكون JPG أو PNG أو WebP.");
        const bytes = Uint8Array.from(atob(args.image.dataBase64), (c) => c.charCodeAt(0));
        const key = `category-${args.id ?? "new"}-${Date.now()}`;
        await ctx.blobs.put(key, bytes, { contentType: args.image.mimeType });
        imagePatch = { imageAsset: null, imageBlobKey: key };
      } else if (args.imageFromItemId) {
        const rows = await db.select().from(schema.items).where(eq(schema.items.id, args.imageFromItemId)).limit(1);
        const item = rows[0];
        if (!item || (!item.imageAsset && !item.imageBlobKey)) throw new Error("هذا الصنف ليس له صورة لإسنادها إلى القسم.");
        imagePatch = { imageAsset: item.imageAsset, imageBlobKey: item.imageBlobKey };
      }
      const values = {
        nameAr: args.nameAr,
        nameEn: args.nameEn,
        sortOrder: args.sortOrder,
        displayStyle: args.displayStyle,
        translations: JSON.stringify(args.translations),
        ...(imagePatch ?? {}),
      };
      let id = args.id ?? 0;
      if (args.id) {
        await db.update(schema.categories).set(values).where(eq(schema.categories.id, args.id));
      } else {
        const [row] = await db.insert(schema.categories).values(values).returning({ id: schema.categories.id });
        id = row?.id ?? 0;
      }
      // sortOrder is the display position picked with the up/down arrows
      // in the form. Move this category to that position among the rest
      // (in their current order) and renumber everyone 0..n-1, so the
      // chosen position is exact — no duplicate or gapped sort orders.
      const all = await db
        .select()
        .from(schema.categories)
        .orderBy(asc(schema.categories.sortOrder), asc(schema.categories.id));
      const self = all.find((c) => c.id === id);
      if (self) {
        const others = all.filter((c) => c.id !== id);
        const position = Math.min(Math.max(args.sortOrder, 0), others.length);
        others.splice(position, 0, self);
        for (const [i, cat] of others.entries()) {
          if (cat.sortOrder !== i)
            await db.update(schema.categories).set({ sortOrder: i }).where(eq(schema.categories.id, cat.id));
        }
      }
      ctx.invalidateQueries();
      return { ok: true, id };
    },
  }),

  adminDeleteCategory: defineAction({
    description: "Deletes a category only when it has no items.",
    request: z.object({ token: z.string(), id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      const inCat = await db.select({ id: schema.items.id }).from(schema.items).where(eq(schema.items.categoryId, args.id)).limit(1);
      if (inCat.length > 0) throw new Error("لا يمكن حذف قسم فيه أصناف. انقل الأصناف أو احذفها أولًا.");
      await db.delete(schema.categories).where(eq(schema.categories.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminSaveItem: defineAction({
    description: "Creates or updates a menu item: name, English name, optional description, price in SAR, category, visibility, most-ordered position, hidden SEO keywords, optional Bengali/Urdu/Hindi name and description translations, and optional uploaded photo.",
    request: z.object({
      token: z.string(),
      id: z.number().int().nullable(),
      categoryId: z.number().int(),
      nameAr: z.string().trim().min(1).max(120),
      nameEn: z.string().trim().max(120),
      description: z.string().trim().max(500),
      price: z.number().min(0).max(100000),
      visible: z.boolean(),
      sortOrder: z.number().int().min(0).max(9999),
      featured: z.number().int().min(0).max(999),
      keywords: z.string().trim().max(300),
      translations: itemTranslations,
      image: z.object({ dataBase64: z.string(), mimeType: z.string() }).nullable(),
    }),
    response: z.object({ ok: z.boolean(), id: z.number() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      let imageBlobKey: string | undefined;
      if (args.image) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(args.image.mimeType)) throw new Error("الصورة يجب أن تكون JPG أو PNG أو WebP.");
        const bytes = Uint8Array.from(atob(args.image.dataBase64), (c) => c.charCodeAt(0));
        imageBlobKey = `item-${args.id ?? "new"}-${Date.now()}`;
        await ctx.blobs.put(imageBlobKey, bytes, { contentType: args.image.mimeType });
      }
      const values = {
        categoryId: args.categoryId,
        nameAr: args.nameAr,
        nameEn: args.nameEn,
        description: args.description,
        price: args.price,
        visible: args.visible ? 1 : 0,
        sortOrder: args.sortOrder,
        featured: args.featured,
        keywords: args.keywords,
        translations: JSON.stringify(args.translations),
        ...(imageBlobKey ? { imageBlobKey } : {}),
      };
      if (args.id) {
        await db.update(schema.items).set(values).where(eq(schema.items.id, args.id));
        ctx.invalidateQueries();
        return { ok: true, id: args.id };
      }
      const [row] = await db.insert(schema.items).values(values).returning({ id: schema.items.id });
      ctx.invalidateQueries();
      return { ok: true, id: row?.id ?? 0 };
    },
  }),

  adminDeleteItem: defineAction({
    description: "Deletes a menu item permanently.",
    request: z.object({ token: z.string(), id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.delete(schema.items).where(eq(schema.items.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminDeleteOrder: defineAction({
    description: "Deletes a saved order from the control panel list.",
    request: z.object({ token: z.string(), id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token);
      const db = ctx.db<typeof schema>();
      await db.delete(schema.orders).where(eq(schema.orders.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
