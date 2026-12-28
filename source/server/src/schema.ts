import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const categories = sqliteTable("categories", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nameAr: text("name_ar").notNull(),
  nameEn: text("name_en").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
  // Category photo chosen in the panel: a bundled menu asset filename or
  // an uploaded blob. Both null = fall back to the first item's photo.
  imageAsset: text("image_asset"),
  imageBlobKey: text("image_blob_key"),
  // Optional JSON name translations: { bn, ur, hi }.
  translations: text("translations").notNull().default("{}"),
  // How this category's product cards are displayed on the items page,
  // chosen per category in the panel: "inherit" follows the global
  // menu template in settings (the default), "grid" is the static
  // grid, "right-to-left" / "left-to-right" are the moving strips in
  // that direction, and "coverflow" is the circular 3D switcher.
  displayStyle: text("display_style", {
    enum: ["inherit", "grid", "right-to-left", "left-to-right", "coverflow"],
  })
    .notNull()
    .default("inherit"),
});

export const items = sqliteTable("items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  categoryId: integer("category_id").notNull(),
  nameAr: text("name_ar").notNull(),
  nameEn: text("name_en").notNull().default(""),
  description: text("description").notNull().default(""),
  price: real("price").notNull().default(0),
  imageAsset: text("image_asset"),
  imageBlobKey: text("image_blob_key"),
  visible: integer("visible").notNull().default(1),
  sortOrder: integer("sort_order").notNull().default(0),
  // 0 = not in «الأكثر طلبًا» fallback; >0 = position in that section.
  featured: integer("featured").notNull().default(0),
  // Hidden SEO keywords for this item; never rendered in the visitor UI.
  keywords: text("keywords").notNull().default(""),
  // Optional JSON translations: { bn, ur, hi, descEn, descBn, descUr, descHi }.
  translations: text("translations").notNull().default("{}"),
});

// Control-panel manager accounts. Each manager signs in with their own
// username and password; only a salted hash is stored, never the
// password itself. mustChangePassword flags accounts still on a
// temporary/initial password so the panel can warn until it is changed.
export const admins = sqliteTable("admins", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  username: text("username").notNull(),
  usernameLower: text("username_lower").notNull().unique(),
  displayName: text("display_name").notNull().default(""),
  passwordHash: text("password_hash").notNull(),
  mustChangePassword: integer("must_change_password").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Failed manager sign-in attempts, for rate limiting: too many recent
// failures for a username temporarily blocks further attempts.
export const adminLoginAttempts = sqliteTable("admin_login_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  usernameLower: text("username_lower").notNull(),
  attemptedAt: integer("attempted_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  data: text("data").notNull(),
});

export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  customerName: text("customer_name").notNull().default(""),
  orderType: text("order_type").notNull().default("pickup"),
  address: text("address").notNull().default(""),
  notes: text("notes").notNull().default(""),
  lines: text("lines").notNull().default("[]"),
  subtotal: real("subtotal").notNull().default(0),
  deliveryFee: real("delivery_fee").notNull().default(0),
  total: real("total").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
