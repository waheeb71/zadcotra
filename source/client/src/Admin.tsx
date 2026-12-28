import { useEffect, useState, type ChangeEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown, ArrowLeft, ArrowLeftRight, ArrowRight, ArrowUp, Check, ChefHat, Eye, EyeOff, Flame, Globe, ImagePlus, Info, KeyRound,
  LayoutGrid, Link2, Loader2, LogOut, Palette, Pencil, Phone, Plus, ReceiptText, RotateCcw, Search, Settings as SettingsIcon, ShieldAlert, UserPlus, Users, Video,
  Sparkles, Store, Trash2, UtensilsCrossed, X,
} from "lucide-react";
import { api, type ApiResponse } from "./api";
import logoUrl from "./assets/logo.png";
import heroUrl from "./assets/hero.jpg";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();
import { PRODUCT_BG, Price, categoryImage, inputCls, itemImage, labelCls, type Category, type MenuItem, type ProductBg, type Settings } from "./ui";
import { LANGS, STRINGS, type Lang, type Strings } from "./i18n";

type AdminData = ApiResponse<typeof api, "adminData">;
type AdminAccount = AdminData["admins"][number];
type Tab = "items" | "categories" | "orders" | "about" | "contact" | "settings";

/* Admin surfaces share the storefront's design language: ambient washes,
   frosted glass, big radii, deep-green/gold pill actions with a soft glow and the pattern band. Functionality is unchanged. */

function Notice({ children, tone = "ok" }: { children: ReactNode; tone?: "ok" | "error" }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className="fade-in mb-3 flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-sm font-semibold"
      style={
        tone === "error"
          ? { background: "var(--error-bg)", color: "var(--error-text)" }
          : { background: "var(--ok-bg)", color: "var(--ok-text)" }
      }
    >
      {tone === "ok" && <Check size={16} className="flex-none" />}
      {children}
    </p>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-8 w-[52px] flex-none rounded-full transition-colors duration-300 ${checked ? "bg-[var(--accent)] shadow-[0_6px_18px_var(--accent-shadow)]" : "bg-[var(--surface-alt)] ring-1 ring-[var(--glass-border)]"}`}
    >
      <span
        className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all duration-300 ${checked ? "start-[24px]" : "start-1"}`}
      />
    </button>
  );
}

function SectionHead({ icon, title, hint }: { icon: ReactNode; title: string; hint?: string }) {
  return (
    <div className="mb-3 flex items-center gap-3">
      <span className="flex h-10 w-10 flex-none items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">{icon}</span>
      <div className="min-w-0">
        <h2 className="font-bold leading-tight">{title}</h2>
        {hint && <p className="text-xs text-[var(--dim)]">{hint}</p>}
      </div>
    </div>
  );
}

function Loading({ text }: { text: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="ambient-bg" aria-hidden="true" />
      <div className="glass-strong pop-in flex items-center gap-3 rounded-full px-5 py-3 font-semibold text-[var(--dim)]">
        <Loader2 size={19} className="animate-spin text-[var(--accent)]" />
        {text}
      </div>
    </div>
  );
}

export function Admin({ onBack }: { onBack: (page?: "home" | "items" | "about" | "contact") => void }) {
  const [token, setToken] = useState(() => sessionStorage.getItem("zad-admin-token") ?? "");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  const [staleCleared, setStaleCleared] = useState(false);
  // After an explicit logout, don't auto-enter as owner again, so a
  // manager account can be signed in instead (or tested by the owner).
  const [ownerAutoSuppressed, setOwnerAutoSuppressed] = useState(false);
  const [tab, setTab] = useState<Tab>("items");

  const [checkingOwner, setCheckingOwner] = useState(!token);
  useEffect(() => {
    if (token || ownerAutoSuppressed) return;
    let cancelled = false;
    api.adminLogin({ username: "", password: "" }).then((r) => {
      if (cancelled) return;
      if (r.ok) {
        sessionStorage.setItem("zad-admin-token", r.token);
        setToken(r.token);
      }
      setCheckingOwner(false);
    }).catch(() => { if (!cancelled) setCheckingOwner(false); });
    return () => { cancelled = true; };
  }, [token, ownerAutoSuppressed]);

  const login = useMutation({
    mutationFn: () => api.adminLogin({ username: username.trim(), password }),
    onSuccess: (r) => {
      if (r.ok) {
        sessionStorage.setItem("zad-admin-token", r.token);
        setToken(r.token);
        setLoginError("");
        setSessionExpired(false);
        setStaleCleared(false);
        setOwnerAutoSuppressed(false);
        setPassword("");
        // Land on settings so the change-password warning and form are
        // the first thing seen on a temporary password.
        if (r.mustChangePassword) setTab("settings");
      } else setLoginError(r.locked ? "محاولات دخول فاشلة كثيرة لهذا الحساب. انتظر 15 دقيقة ثم حاول مرة أخرى." : "اسم المستخدم أو كلمة المرور غير صحيحة.");
    },
    onError: () => setLoginError("تعذر تسجيل الدخول، حاول مرة أخرى."),
  });

  const data = useQuery({
    queryKey: ["admin", token],
    queryFn: () => api.adminData({ token }),
    enabled: !!token,
    retry: false,
  });

  // A stale session (password changed elsewhere, old token format):
  // clear it once and re-check owner entry before showing the form.
  useEffect(() => {
    if (data.error && token && !staleCleared) {
      setStaleCleared(true);
      setSessionExpired(true);
      sessionStorage.removeItem("zad-admin-token");
      setCheckingOwner(true);
      setToken("");
    }
  }, [data.error, token, staleCleared]);

  if (checkingOwner && !token) return <Loading text="جارٍ التحقق من صلاحية الدخول…" />;

  if (!token || data.error) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4 py-8">
        <div className="ambient-bg" aria-hidden="true" />
        <form
          className="glass-strong pop-in w-full max-w-sm rounded-[2rem] p-6 text-center"
          onSubmit={(e) => {
            e.preventDefault();
            login.mutate();
          }}
        >
          <img src={logoUrl} alt="شعار فوال زاد سقطرى" width={84} height={84} className="mx-auto h-[84px] w-[84px] rounded-full bg-[#fffdf8] object-cover ring-[3px] ring-[var(--accent)]" />
          <h1 className="mt-3 text-xl font-bold">لوحة تحكم الموقع</h1>
          <p className="mt-0.5 text-sm text-[var(--dim)]">فوال زاد سقطرى</p>
          <div className="pattern-band mx-auto mt-4 h-2 max-w-[180px] rounded-full opacity-60" aria-hidden="true" />
          <div className="mt-5 space-y-3 text-start">
            <div>
              <label htmlFor="admin-username" className={labelCls}>اسم المستخدم</label>
              <input
                {...FIELDS.adminLogin.username}
                id="admin-username"
                type="text"
                dir="ltr"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className={`${inputCls} text-left`}
              />
            </div>
            <div>
              <label htmlFor="admin-pass" className={labelCls}>كلمة المرور</label>
              <input
                {...FIELDS.adminLogin.password}
                id="admin-pass"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          {loginError && <p role="alert" className="mt-3 rounded-2xl px-3 py-2 text-start text-sm font-semibold" style={{ background: "var(--error-bg)", color: "var(--error-text)" }}>{loginError}</p>}
          {sessionExpired && !loginError && <p role="alert" className="mt-3 rounded-2xl px-3 py-2 text-start text-sm font-semibold" style={{ background: "var(--error-bg)", color: "var(--error-text)" }}>انتهت الجلسة، سجل الدخول من جديد.</p>}
          <button type="submit" disabled={login.isPending || !username.trim() || !password} className="btn-accent mt-4 w-full rounded-full py-3 font-bold">
            {login.isPending ? "جارٍ الدخول…" : "دخول"}
          </button>
          <button type="button" onClick={() => onBack()} className="mt-2 flex w-full items-center justify-center gap-1 py-2 text-sm font-semibold text-[var(--dim)] transition-colors hover:text-[var(--accent)]">
            <ArrowRight size={16} /> العودة إلى الموقع
          </button>
        </form>
      </div>
    );
  }

  if (data.isPending || !data.data) return <Loading text="جارٍ تحميل لوحة التحكم…" />;

  const d = data.data;
  const tabs: { key: Tab; label: string; icon: typeof LayoutGrid }[] = [
    { key: "items", label: "الأصناف", icon: UtensilsCrossed },
    { key: "categories", label: "الأقسام", icon: LayoutGrid },
    { key: "orders", label: `الطلبات (${d.orders.length})`, icon: ReceiptText },
    { key: "about", label: "من نحن", icon: Info },
    { key: "contact", label: "اتصل بنا", icon: Phone },
    { key: "settings", label: "الإعدادات", icon: SettingsIcon },
  ];
  const stats: { label: string; value: string; icon: typeof LayoutGrid; go: Tab; accent?: boolean }[] = [
    { label: "إجمالي الأصناف", value: String(d.items.length), icon: UtensilsCrossed, go: "items" },
    { label: "ظاهرة في المنيو", value: String(d.items.filter((i) => i.visible).length), icon: Eye, go: "items" },
    { label: "أقسام المنيو", value: String(d.categories.length), icon: LayoutGrid, go: "categories" },
    { label: "الأكثر طلبًا", value: String(d.items.filter((i) => i.featured > 0).length), icon: Flame, go: "items", accent: true },
    { label: "طلبات محفوظة", value: String(d.orders.length), icon: ReceiptText, go: "orders" },
    { label: d.settings.isOpen ? "المطعم مفتوح" : "المطعم مغلق", value: d.settings.isOpen ? "مفتوح" : "مغلق", icon: Store, go: "settings" },
  ];

  return (
    <div className="min-h-screen pb-12">
      <div className="ambient-bg" aria-hidden="true" />
      <header className="sticky top-0 z-30">
        <div className="pt-safe">
          <div className="mx-auto max-w-5xl px-3 pt-3 sm:px-4">
            <div className="glass-strong rounded-[2rem] px-3 py-2.5 sm:px-4">
              <div className="flex items-center gap-2.5">
                <button type="button" aria-label="العودة إلى الموقع" onClick={() => onBack()} className="icon-btn h-10 w-10">
                  <ArrowRight size={19} />
                </button>
                <img src={logoUrl} alt="" width={40} height={40} className="h-10 w-10 flex-none rounded-full bg-[#fffdf8] object-cover ring-2 ring-[var(--gold)]" />
                <div className="min-w-0 flex-1">
                  <h1 className="truncate font-bold leading-tight">لوحة تحكم فوال زاد سقطرى</h1>
                  <p className="flex items-center gap-1.5 text-xs text-[var(--dim)]">
                    <span className={`h-2 w-2 flex-none rounded-full ${d.settings.isOpen ? "bg-[#3fae5a]" : "bg-[#e0654f]"}`} />
                    <span className="truncate">
                      {d.settings.isOpen ? "المطعم مفتوح الآن" : "المطعم مغلق الآن"}
                      {" · "}
                      {d.currentAdmin ? `${d.currentAdmin.displayName} (@${d.currentAdmin.username})` : "صاحب الموقع"}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    sessionStorage.removeItem("zad-admin-token");
                    setOwnerAutoSuppressed(true);
                    setCheckingOwner(false);
                    setSessionExpired(false);
                    setUsername("");
                    setPassword("");
                    setTab("items");
                    setToken("");
                  }}
                  className="icon-btn h-10 gap-1.5 px-3.5 text-sm font-bold"
                >
                  <LogOut size={16} /> خروج
                </button>
              </div>
              <nav className="no-scrollbar mt-2.5 flex gap-1.5 overflow-x-auto" aria-label="أقسام لوحة التحكم">
                {tabs.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    aria-pressed={tab === t.key}
                    onClick={() => setTab(t.key)}
                    className={`flex flex-none items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold transition-all duration-200 ${tab === t.key ? "btn-accent" : "bg-[var(--surface-alt)] text-[var(--dim)] hover:text-[var(--text)]"}`}
                  >
                    <t.icon size={16} />
                    {t.label}
                  </button>
                ))}
              </nav>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-3 pt-4 sm:px-4">
        {(d.currentAdmin?.mustChangePassword || (!d.currentAdmin && d.admins.some((a) => a.mustChangePassword))) && (
          <div
            role="alert"
            className="fade-in mb-4 flex flex-wrap items-center gap-3 rounded-[1.5rem] px-4 py-3.5"
            style={{ background: "var(--error-bg)", color: "var(--error-text)" }}
          >
            <ShieldAlert size={22} className="flex-none" />
            <p className="min-w-0 flex-1 text-sm font-bold leading-relaxed">
              {d.currentAdmin?.mustChangePassword
                ? "أنت مسجل الدخول بكلمة مرور مؤقتة. غيّرها فورًا الآن من الإعدادات؛ لن تعمل بقية إجراءات اللوحة قبل تغييرها."
                : `تنبيه أمني: حساب ${d.admins.filter((a) => a.mustChangePassword).map((a) => `@${a.username}`).join("، ")} ما زال على كلمة مرور مؤقتة. يجب تغييرها فورًا.`}
            </p>
            <button
              type="button"
              onClick={() => setTab("settings")}
              className="flex-none rounded-full bg-[#c23a2e] px-4 py-2 text-sm font-bold text-white shadow-[0_8px_20px_rgba(194,58,46,.4)]"
            >
              تغيير كلمة المرور الآن
            </button>
          </div>
        )}
        <section aria-label="نظرة عامة" className="mb-4 grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-6">
          {stats.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => setTab(s.go)}
              aria-label={`${s.label}: ${s.value}`}
              className="glass-card rounded-[1.5rem] p-3 text-start"
            >
              <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${s.accent ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "bg-[var(--surface-alt)] text-[var(--gold)]"}`}>
                <s.icon size={18} />
              </span>
              <span className="mt-2 block text-xl font-bold leading-none tabular-nums">{s.value}</span>
              <span className="mt-1 block truncate text-[11px] font-semibold text-[var(--dim)]">{s.label}</span>
            </button>
          ))}
        </section>

        <div key={tab} className="fade-in">
          {tab === "items" && <ItemsTab token={token} data={d} />}
          {tab === "categories" && <CategoriesTab token={token} data={d} />}
          {tab === "orders" && <OrdersTab token={token} data={d} />}
          {tab === "about" && <AboutTab token={token} data={d} onPreview={() => onBack("about")} />}
          {tab === "contact" && <ContactTab token={token} data={d} onPreview={() => onBack("contact")} />}
          {tab === "settings" && <SettingsTab token={token} data={d} onPreviewItems={() => onBack("items")} onToken={(t) => { sessionStorage.setItem("zad-admin-token", t); setToken(t); }} />}
        </div>
      </main>
    </div>
  );
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["admin"] });
    qc.invalidateQueries({ queryKey: ["site"] });
  };
}

function ConfirmDelete({ label, confirmLabel, onConfirm, small }: { label: string; confirmLabel: string; onConfirm: () => void; small?: boolean }) {
  const [arming, setArming] = useState(false);
  if (arming)
    return (
      <span className="pop-in flex flex-none items-center gap-1">
        <button type="button" aria-label={confirmLabel} onClick={onConfirm} className="rounded-full bg-[#c23a2e] px-3 py-2 text-xs font-bold text-white shadow-[0_8px_20px_rgba(194,58,46,.4)]">تأكيد الحذف</button>
        <button type="button" aria-label="إلغاء الحذف" onClick={() => setArming(false)} className="rounded-full bg-[var(--surface-alt)] px-3 py-2 text-xs font-bold">إلغاء</button>
      </span>
    );
  return (
    <button type="button" aria-label={label} onClick={() => setArming(true)} style={{ background: "var(--error-bg)" }} className={`icon-btn ${small ? "h-9 w-9" : "h-10 w-10"} text-[var(--clay)]`}>
      <Trash2 size={small ? 16 : 17} />
    </button>
  );
}

// ---------- Items ----------
function ItemsTab({ token, data }: { token: string; data: AdminData }) {
  const invalidate = useInvalidate();
  const [editing, setEditing] = useState<MenuItem | "new" | null>(null);
  const [filterCat, setFilterCat] = useState<number | "all">("all");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");

  const del = useMutation({
    mutationFn: (id: number) => api.adminDeleteItem({ token, id }),
    onSuccess: () => { invalidate(); setNotice("تم حذف الصنف."); },
    onError: () => setNotice("تعذر حذف الصنف."),
  });
  const toggleVisible = useMutation({
    mutationFn: (item: MenuItem) =>
      api.adminSaveItem({
        token, id: item.id, categoryId: item.categoryId, nameAr: item.nameAr, nameEn: item.nameEn,
        description: item.description, price: item.price, visible: !item.visible, sortOrder: item.sortOrder,
        featured: item.featured, keywords: item.keywords, translations: item.translations, image: null,
      }),
    onSuccess: invalidate,
    onError: () => setNotice("تعذر تحديث حالة الصنف."),
  });

  const items = data.items.filter(
    (i) => (filterCat === "all" || i.categoryId === filterCat) && (!search.trim() || i.nameAr.includes(search.trim())),
  );

  return (
    <section aria-label="إدارة الأصناف">
      <div className="glass-strong mb-3 flex flex-wrap items-center gap-2 rounded-[1.75rem] p-2.5">
        <label className="relative min-w-40 flex-1 sm:max-w-64">
          <span className="sr-only">ابحث عن صنف</span>
          <Search size={18} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث عن صنف…"
            className="w-full rounded-full bg-[var(--search-bg)] py-2.5 pe-4 ps-10 text-base text-[var(--search-text)] shadow-inner outline-none transition-shadow placeholder:text-[var(--dim)] focus:ring-4 focus:ring-[var(--accent-soft)]"
          />
        </label>
        <select aria-label="تصفية حسب القسم" value={String(filterCat)} onChange={(e) => setFilterCat(e.target.value === "all" ? "all" : Number(e.target.value))} className={`${inputCls} w-auto flex-1 rounded-full sm:max-w-52 sm:flex-none`}>
          <option value="all">كل الأقسام</option>
          {data.categories.map((c) => <option key={c.id} value={c.id}>{c.nameAr}</option>)}
        </select>
        <button type="button" onClick={() => setEditing("new")} className="btn-accent flex items-center gap-1 rounded-full px-4 py-2.5 font-bold">
          <Plus size={17} /> صنف جديد
        </button>
        <span className="chip text-xs!">{items.length} صنف</span>
      </div>
      {notice && <Notice tone={notice.startsWith("تعذر") ? "error" : "ok"}>{notice}</Notice>}

      {items.length === 0 ? (
        <div className="glass rounded-[2rem] px-4 py-14 text-center">
          <ChefHat size={40} className="mx-auto text-[var(--gold)]" />
          <p className="mt-3 font-bold">لا توجد أصناف مطابقة</p>
          <p className="mt-1 text-sm text-[var(--dim)]">جرّب تغيير البحث أو القسم، أو أضف صنفًا جديدًا.</p>
        </div>
      ) : (
        <ul className="grid gap-2.5 lg:grid-cols-2">
          {items.map((item) => (
            <li key={item.id} className={`glass-card flex items-center gap-3 rounded-[1.5rem] p-2.5 ${item.visible ? "" : "opacity-60"}`}>
              {itemImage(item) ? (
                <img src={itemImage(item) ?? ""} alt={item.nameAr} width={800} height={800} loading="lazy" decoding="async" className="h-16 w-16 flex-none rounded-[1.1rem] bg-[#133b1c] object-contain ring-1 ring-[var(--glass-border)]" />
              ) : (
                <span className="flex h-16 w-16 flex-none items-center justify-center rounded-[1.1rem] bg-[var(--surface-alt)] text-xs text-[var(--dim)]">بلا صورة</span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{item.nameAr}</p>
                <p className="mt-1 flex flex-wrap items-center gap-1">
                  <span className="chip">{data.categories.find((c) => c.id === item.categoryId)?.nameAr ?? ""}</span>
                  <Price value={item.price} className="text-sm text-[var(--accent)]" />
                  {item.featured > 0 && (
                    <span className="chip" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>
                      <Flame size={11} /> الأكثر طلبًا #{item.featured}
                    </span>
                  )}
                  {!item.visible && <span className="chip" style={{ background: "var(--error-bg)", color: "var(--error-text)" }}>مخفي</span>}
                </p>
              </div>
              <button type="button" aria-label={item.visible ? `إخفاء ${item.nameAr}` : `إظهار ${item.nameAr}`} onClick={() => toggleVisible.mutate(item)} className="icon-btn h-10 w-10">
                {item.visible ? <Eye size={18} /> : <EyeOff size={18} />}
              </button>
              <button type="button" aria-label={`تعديل ${item.nameAr}`} onClick={() => setEditing(item)} className="icon-btn h-10 w-10">
                <Pencil size={17} />
              </button>
              <ConfirmDelete label={`حذف ${item.nameAr}`} confirmLabel={`تأكيد حذف ${item.nameAr}`} onConfirm={() => del.mutate(item.id)} />
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <ItemForm
          token={token}
          data={data}
          item={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); invalidate(); setNotice("تم حفظ الصنف، وانعكس التعديل في المنيو."); }}
        />
      )}
    </section>
  );
}

function ItemForm({ token, data, item, onClose, onSaved }: { token: string; data: AdminData; item: MenuItem | null; onClose: () => void; onSaved: () => void }) {
  const [nameAr, setNameAr] = useState(item?.nameAr ?? "");
  const [nameEn, setNameEn] = useState(item?.nameEn ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [price, setPrice] = useState(item ? String(item.price) : "");
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? data.categories[0]?.id ?? 0);
  const [visible, setVisible] = useState(item?.visible ?? true);
  const [featuredOn, setFeaturedOn] = useState((item?.featured ?? 0) > 0);
  const [featuredOrder, setFeaturedOrder] = useState(
    item && item.featured > 0 ? item.featured : Math.max(0, ...data.items.map((i) => i.featured)) + 1,
  );
  const [keywords, setKeywords] = useState(item?.keywords ?? "");
  const [tr, setTr] = useState({
    bn: item?.translations.bn ?? "", ur: item?.translations.ur ?? "", hi: item?.translations.hi ?? "",
    descEn: item?.translations.descEn ?? "", descBn: item?.translations.descBn ?? "",
    descUr: item?.translations.descUr ?? "", descHi: item?.translations.descHi ?? "",
  });
  const [sortOrder, setSortOrder] = useState(item?.sortOrder ?? data.items.length);
  const [image, setImage] = useState<{ dataBase64: string; mimeType: string } | null>(null);
  const [preview, setPreview] = useState<string | null>(item ? itemImage(item) : null);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const save = useMutation({
    mutationFn: () =>
      api.adminSaveItem({
        token, id: item?.id ?? null, categoryId, nameAr: nameAr.trim(), nameEn: nameEn.trim(),
        description: description.trim(), price: Number(price), visible, sortOrder,
        featured: featuredOn ? Math.max(1, featuredOrder) : 0, keywords: keywords.trim(),
        translations: {
          bn: tr.bn.trim() || undefined, ur: tr.ur.trim() || undefined, hi: tr.hi.trim() || undefined,
          descEn: tr.descEn.trim() || undefined, descBn: tr.descBn.trim() || undefined,
          descUr: tr.descUr.trim() || undefined, descHi: tr.descHi.trim() || undefined,
        },
        image,
      }),
    onSuccess: onSaved,
    onError: (e) => setError(e instanceof Error ? e.message : "تعذر حفظ الصنف."),
  });

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      setImage({ dataBase64: result.split(",")[1] ?? "", mimeType: file.type });
      setPreview(result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className="fade-in fixed inset-0 z-40 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-label={item ? "تعديل صنف" : "صنف جديد"}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <form
        className="glass-strong pop-in max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[2rem] p-4 pb-safe sm:rounded-[2rem] sm:p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!nameAr.trim()) return setError("اسم الصنف مطلوب.");
          if (!(Number(price) >= 0) || price === "") return setError("أدخل سعرًا صحيحًا بالريال السعودي.");
          save.mutate();
        }}
      >
        <div className="mb-4 flex items-center gap-3">
          {preview ? (
            <img src={preview} alt="" className="h-12 w-12 flex-none rounded-2xl object-cover ring-2 ring-[var(--accent)]" />
          ) : (
            <span className="flex h-12 w-12 flex-none items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]"><UtensilsCrossed size={20} /></span>
          )}
          <h2 className="min-w-0 flex-1 truncate text-lg font-bold">{item ? `تعديل: ${item.nameAr}` : "صنف جديد"}</h2>
          <button type="button" aria-label="إغلاق" onClick={onClose} className="icon-btn h-9 w-9"><X size={18} /></button>
        </div>
        <div className="space-y-3">
          <div><label htmlFor="it-name" className={labelCls}>اسم الصنف بالعربية</label><input {...FIELDS.adminSaveItem.nameAr} id="it-name" value={nameAr} onChange={(e) => setNameAr(e.target.value)} className={inputCls} /></div>
          <div><label htmlFor="it-name-en" className={labelCls}>الاسم بالإنجليزية (اختياري)</label><input {...FIELDS.adminSaveItem.nameEn} id="it-name-en" value={nameEn} onChange={(e) => setNameEn(e.target.value)} dir="ltr" className={inputCls} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="it-price" className={labelCls}>السعر بالريال السعودي</label>
              <input {...FIELDS.adminSaveItem.price} id="it-price" step="0.5" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label htmlFor="it-cat" className={labelCls}>القسم</label>
              <select id="it-cat" value={categoryId} onChange={(e) => setCategoryId(Number(e.target.value))} className={inputCls}>
                {data.categories.map((c) => <option key={c.id} value={c.id}>{c.nameAr}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="it-desc" className={labelCls}>وصف الصنف (اختياري)</label>
            <textarea {...FIELDS.adminSaveItem.description} id="it-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="مثال: يقدم مع خبز التنور والسمن البلدي" className={inputCls} />
            <p className="mt-1 text-xs text-[var(--dim)]">يظهر في بطاقة الصنف فقط إن كُتب، واتركه فارغًا إن لم ترد وصفًا.</p>
          </div>
          <div>
            <label htmlFor="it-keywords" className={labelCls}>كلمات مفتاحية مخفية للصنف (اختياري)</label>
            <input {...FIELDS.adminSaveItem.keywords} id="it-keywords" value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="مثال: فطور يمني, فول بالسمن, الخبر" className={inputCls} />
            <p className="mt-1 text-xs text-[var(--dim)]">لا تظهر للزائر؛ تُستخدم في بيانات محركات البحث فقط.</p>
          </div>
          <details className="glass rounded-[1.35rem] p-3.5">
            <summary className="cursor-pointer font-bold">ترجمات اختيارية (البنغالية والأردية والهندية)</summary>
            <p className="mt-1 text-xs text-[var(--dim)]">أصناف المنيو المطبوع مترجمة جاهزًا؛ املأ هنا فقط لتجاوز الترجمة أو لصنف جديد.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <div><label htmlFor="it-name-bn" className={labelCls}>الاسم بالبنغالية বাংলা</label><input {...FIELDS.adminSaveItem.translations.bn} id="it-name-bn" value={tr.bn} onChange={(e) => setTr({ ...tr, bn: e.target.value })} className={inputCls} /></div>
              <div><label htmlFor="it-name-ur" className={labelCls}>الاسم بالأردية اردو</label><input {...FIELDS.adminSaveItem.translations.ur} id="it-name-ur" value={tr.ur} onChange={(e) => setTr({ ...tr, ur: e.target.value })} className={inputCls} /></div>
              <div><label htmlFor="it-name-hi" className={labelCls}>الاسم بالهندية हिन्दी</label><input {...FIELDS.adminSaveItem.translations.hi} id="it-name-hi" value={tr.hi} onChange={(e) => setTr({ ...tr, hi: e.target.value })} className={inputCls} /></div>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div><label htmlFor="it-desc-en" className={labelCls}>الوصف بالإنجليزية</label><input {...FIELDS.adminSaveItem.translations.descEn} id="it-desc-en" value={tr.descEn} onChange={(e) => setTr({ ...tr, descEn: e.target.value })} dir="ltr" className={inputCls} /></div>
              <div><label htmlFor="it-desc-bn" className={labelCls}>الوصف بالبنغالية</label><input {...FIELDS.adminSaveItem.translations.descBn} id="it-desc-bn" value={tr.descBn} onChange={(e) => setTr({ ...tr, descBn: e.target.value })} className={inputCls} /></div>
              <div><label htmlFor="it-desc-ur" className={labelCls}>الوصف بالأردية</label><input {...FIELDS.adminSaveItem.translations.descUr} id="it-desc-ur" value={tr.descUr} onChange={(e) => setTr({ ...tr, descUr: e.target.value })} className={inputCls} /></div>
              <div><label htmlFor="it-desc-hi" className={labelCls}>الوصف بالهندية</label><input {...FIELDS.adminSaveItem.translations.descHi} id="it-desc-hi" value={tr.descHi} onChange={(e) => setTr({ ...tr, descHi: e.target.value })} className={inputCls} /></div>
            </div>
          </details>
          <div className="glass rounded-[1.35rem] p-3.5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1.5 font-bold"><Flame size={17} className="text-[var(--accent)]" /> ضمن «الأكثر طلبًا»</span>
              <Switch checked={featuredOn} onChange={setFeaturedOn} label="ضمن الأكثر طلبًا" />
              {featuredOn && (
                <div className="flex items-center gap-2">
                  <label htmlFor="it-featured-order" className="text-sm font-semibold">ترتيبه</label>
                  <input {...FIELDS.adminSaveItem.featured} id="it-featured-order" value={featuredOrder} onChange={(e) => setFeaturedOrder(Number(e.target.value))} className={`${inputCls} max-w-20`} />
                </div>
              )}
            </div>
            <p className="mt-2 text-xs text-[var(--dim)]">يظهر القسم بهذه الأصناف حتى تتوفر طلبات محفوظة كافية، ثم يُرتَّب تلقائيًا من الطلبات الفعلية.</p>
          </div>
          <div className="grid grid-cols-2 items-end gap-3">
            <div>
              <label htmlFor="it-sort" className={labelCls}>ترتيب الظهور</label>
              <input {...FIELDS.adminSaveItem.sortOrder} id="it-sort" value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value))} className={inputCls} />
            </div>
            <div className="glass flex items-center justify-between gap-2 rounded-[1.35rem] px-3.5 py-2.5">
              <span className="font-bold">ظاهر في المنيو</span>
              <Switch checked={visible} onChange={setVisible} label="ظاهر في المنيو" />
            </div>
          </div>
          <div className="glass rounded-[1.35rem] p-3.5">
            <span className={labelCls}>صورة الصنف</span>
            <div className="flex items-center gap-3">
              {preview ? (
                <img src={preview} alt={`معاينة صورة ${nameAr || "الصنف"}`} className="h-[72px] w-[72px] flex-none rounded-2xl bg-[#133b1c] object-contain ring-2 ring-[var(--accent)]" />
              ) : (
                <span className="flex h-[72px] w-[72px] flex-none items-center justify-center rounded-2xl bg-[var(--surface-alt)] text-center text-[11px] text-[var(--dim)]">بلا صورة</span>
              )}
              <label className="icon-btn h-11 cursor-pointer gap-1.5 px-4 text-sm font-bold">
                <ImagePlus size={17} className="text-[var(--accent)]" /> رفع صورة جديدة
                <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="رفع صورة الصنف" onChange={onFile} className="sr-only" />
              </label>
            </div>
          </div>
        </div>
        {error && <p role="alert" className="mt-3 rounded-2xl px-3 py-2 text-sm font-semibold" style={{ background: "var(--error-bg)", color: "var(--error-text)" }}>{error}</p>}
        <button type="submit" disabled={save.isPending} className="btn-accent mt-4 w-full rounded-full py-3 font-bold">
          {save.isPending ? "جارٍ الحفظ…" : "حفظ الصنف"}
        </button>
      </form>
    </div>
  );
}

// ---------- Categories ----------
type DisplayStyle = Category["displayStyle"];

const DISPLAY_STYLE_LABELS: Record<DisplayStyle, string> = {
  inherit: "حسب الإعداد العام",
  grid: "عادي ثابت",
  "right-to-left": "متحرك: من اليمين إلى اليسار",
  "left-to-right": "متحرك: من اليسار إلى اليمين",
  coverflow: "دائري ثلاثي الأبعاد",
};

/** Tiny visual mock of each card-display type for the category form. */
function DisplayStylePreview({ style }: { style: DisplayStyle }) {
  const box = "relative h-16 w-24 flex-none overflow-hidden rounded-xl bg-[var(--surface-alt)] ring-1 ring-[var(--glass-border)]";
  if (style === "coverflow")
    return (
      <span className={box} style={{ perspective: "220px" }} aria-hidden="true">
        <span className="absolute left-1/2 top-1/2 h-11 w-7 rounded-md bg-[var(--dim)] opacity-60" style={{ transform: "translate(-190%, -50%) rotateY(52deg)" }} />
        <span className="absolute left-1/2 top-1/2 h-11 w-7 rounded-md bg-[var(--dim)] opacity-60" style={{ transform: "translate(90%, -50%) rotateY(-52deg)" }} />
        <span className="absolute left-1/2 top-1/2 h-12 w-8 -translate-x-1/2 -translate-y-1/2 rounded-md bg-[var(--accent)] shadow" />
      </span>
    );
  if (style === "right-to-left" || style === "left-to-right")
    return (
      <span className={`${box} flex items-center justify-center gap-1 px-1.5`} aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span key={i} className={`h-10 w-6 flex-none rounded-md ${i === 1 ? "bg-[var(--accent)]" : "bg-[var(--dim)] opacity-55"}`} />
        ))}
        <span className="absolute bottom-1 start-1/2 flex -translate-x-1/2 items-center rounded-full bg-[var(--surface)] px-1.5 py-0.5 text-[var(--accent)] ring-1 ring-[var(--glass-border)]">
          {style === "right-to-left" ? <ArrowLeft size={13} /> : <ArrowRight size={13} />}
        </span>
      </span>
    );
  // grid and inherit: a static grid; inherit is dashed to show it
  // follows the global setting rather than fixing this category.
  return (
    <span className={`${box} grid grid-cols-3 content-center gap-1 p-2 ${style === "inherit" ? "border border-dashed border-[var(--gold)]" : ""}`} aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={`h-5 rounded ${i === 0 ? "bg-[var(--accent)]" : "bg-[var(--dim)] opacity-55"}`} />
      ))}
    </span>
  );
}

function CategoriesTab({ token, data }: { token: string; data: AdminData }) {
  const invalidate = useInvalidate();
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");

  const del = useMutation({
    mutationFn: (id: number) => api.adminDeleteCategory({ token, id }),
    onSuccess: () => { invalidate(); setNotice("تم حذف القسم."); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "تعذر حذف القسم."),
  });

  const categories = data.categories.filter(
    (c) => !search.trim() || c.nameAr.includes(search.trim()),
  );

  return (
    <section aria-label="إدارة الأقسام">
      <div className="glass-strong mb-3 flex flex-wrap items-center gap-2 rounded-[1.75rem] p-2.5">
        <label className="relative min-w-40 flex-1 sm:max-w-64">
          <span className="sr-only">ابحث عن قسم</span>
          <Search size={18} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث عن قسم…"
            className="w-full rounded-full bg-[var(--search-bg)] py-2.5 pe-4 ps-10 text-base text-[var(--search-text)] shadow-inner outline-none transition-shadow placeholder:text-[var(--dim)] focus:ring-4 focus:ring-[var(--accent-soft)]"
          />
        </label>
        <button type="button" onClick={() => setEditing("new")} className="btn-accent flex items-center gap-1 rounded-full px-4 py-2.5 font-bold">
          <Plus size={17} /> قسم جديد
        </button>
        <span className="chip text-xs!">{categories.length} قسم</span>
      </div>
      {notice && <Notice tone={notice.startsWith("تعذر") || notice.startsWith("لا يمكن") ? "error" : "ok"}>{notice}</Notice>}

      {categories.length === 0 ? (
        <div className="glass rounded-[2rem] px-4 py-14 text-center">
          <LayoutGrid size={40} className="mx-auto text-[var(--gold)]" />
          <p className="mt-3 font-bold">لا توجد أقسام مطابقة</p>
          <p className="mt-1 text-sm text-[var(--dim)]">جرّب تغيير البحث، أو أضف قسمًا جديدًا.</p>
        </div>
      ) : (
        <ul className="grid gap-2.5 lg:grid-cols-2">
          {categories.map((cat) => (
            <li key={cat.id} className="glass-card flex items-center gap-3 rounded-[1.5rem] p-2.5">
              {categoryImage(cat, data.items) ? (
                <img src={categoryImage(cat, data.items) ?? ""} alt="" width={800} height={800} loading="lazy" decoding="async" className={`h-14 w-14 flex-none rounded-full object-cover ${(cat.imageAsset || cat.imageUrl) ? "ring-[3px] ring-[var(--accent)]" : "ring-1 ring-[var(--glass-border)]"}`} />
              ) : (
                <span className="flex h-14 w-14 flex-none items-center justify-center rounded-full bg-[var(--surface-alt)] text-[10px] text-[var(--dim)]">بلا صورة</span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{cat.nameAr}</p>
                <p className="mt-1 flex flex-wrap items-center gap-1">
                  <span className="chip">ترتيبه {data.categories.findIndex((c) => c.id === cat.id) + 1}</span>
                  <span className="chip">{data.items.filter((i) => i.categoryId === cat.id).length} صنف</span>
                  {cat.displayStyle !== "inherit" && (
                    <span className="chip" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>
                      عرض البطاقات: {DISPLAY_STYLE_LABELS[cat.displayStyle]}
                    </span>
                  )}
                  {cat.nameEn && <span className="chip" dir="ltr">{cat.nameEn}</span>}
                  {(cat.imageAsset || cat.imageUrl) && <span className="chip" style={{ background: "rgba(251,200,73,0.18)", color: "var(--gold)" }}>صورة مخصصة</span>}
                </p>
              </div>
              <button type="button" aria-label={`تعديل قسم ${cat.nameAr}`} onClick={() => setEditing(cat)} className="icon-btn h-10 w-10"><Pencil size={17} /></button>
              <ConfirmDelete label={`حذف قسم ${cat.nameAr}`} confirmLabel={`تأكيد حذف قسم ${cat.nameAr}`} onConfirm={() => del.mutate(cat.id)} />
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <CategoryForm
          token={token}
          data={data}
          category={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); invalidate(); setNotice("تم حفظ القسم وصورته، وانعكس التعديل في المنيو."); }}
        />
      )}
    </section>
  );
}

function CategoryForm({ token, data, category, onClose, onSaved }: { token: string; data: AdminData; category: Category | null; onClose: () => void; onSaved: () => void }) {
  const [nameAr, setNameAr] = useState(category?.nameAr ?? "");
  const [nameEn, setNameEn] = useState(category?.nameEn ?? "");
  const [tr, setTr] = useState({
    bn: category?.translations.bn ?? "", ur: category?.translations.ur ?? "", hi: category?.translations.hi ?? "",
  });
  // Category photo: an upload, an assigned item photo, or cleared back to
  // the default (first item's photo). Untouched = keep the current one.
  const [upload, setUpload] = useState<{ dataBase64: string; mimeType: string } | null>(null);
  const [uploadPreview, setUploadPreview] = useState<string | null>(null);
  const [fromItemId, setFromItemId] = useState<number | "">("");
  const [clearImage, setClearImage] = useState(false);
  const [error, setError] = useState("");
  // Display position among all categories, moved with the up/down
  // arrows. An existing category starts at its current position; a new
  // one starts at the end and can be arrowed up before saving. The
  // server renumbers every category around the chosen position.
  const otherCategories = data.categories.filter((c) => c.id !== category?.id);
  const totalPositions = otherCategories.length + 1;
  const [position, setPosition] = useState(() =>
    category ? Math.max(0, data.categories.findIndex((c) => c.id === category.id)) : data.categories.length,
  );
  const categoryBefore = position > 0 ? otherCategories[position - 1] : undefined;
  const categoryAfter = otherCategories[position];
  // How this category's product cards are displayed; "inherit" (the
  // default) follows the global menu template in the settings.
  const [displayStyle, setDisplayStyle] = useState<DisplayStyle>(category?.displayStyle ?? "inherit");
  const categoryItemCount = category ? data.items.filter((i) => i.categoryId === category.id).length : 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const fromItem = fromItemId ? data.items.find((i) => i.id === fromItemId) : undefined;
  const preview =
    uploadPreview ??
    (fromItem ? itemImage(fromItem) : null) ??
    (clearImage
      ? (category ? categoryImage({ ...category, imageAsset: null, imageUrl: null }, data.items) : null)
      : category
        ? categoryImage(category, data.items)
        : null);
  const hasOwnImage = !!(category && (category.imageAsset || category.imageUrl));

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      setUpload({ dataBase64: result.split(",")[1] ?? "", mimeType: file.type });
      setUploadPreview(result);
      setFromItemId("");
      setClearImage(false);
    };
    reader.readAsDataURL(file);
  };

  const save = useMutation({
    mutationFn: () =>
      api.adminSaveCategory({
        token, id: category?.id ?? null, nameAr: nameAr.trim(), nameEn: nameEn.trim(),
        sortOrder: position,
        displayStyle,
        translations: { bn: tr.bn.trim() || undefined, ur: tr.ur.trim() || undefined, hi: tr.hi.trim() || undefined },
        image: upload,
        imageFromItemId: fromItemId === "" ? null : fromItemId,
        clearImage,
      }),
    onSuccess: onSaved,
    onError: (e) => setError(e instanceof Error ? e.message : "تعذر حفظ القسم."),
  });

  return (
    <div
      className="fade-in fixed inset-0 z-40 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-label={category ? "تعديل قسم" : "قسم جديد"}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <form
        className="glass-strong pop-in max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[2rem] p-4 pb-safe sm:rounded-[2rem] sm:p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!nameAr.trim()) return setError("اسم القسم مطلوب.");
          save.mutate();
        }}
      >
        <div className="mb-4 flex items-center gap-3">
          {preview ? (
            <img src={preview} alt="" className="h-12 w-12 flex-none rounded-full object-cover ring-2 ring-[var(--accent)]" />
          ) : (
            <span className="flex h-12 w-12 flex-none items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]"><LayoutGrid size={20} /></span>
          )}
          <h2 className="min-w-0 flex-1 truncate text-lg font-bold">{category ? `تعديل: ${category.nameAr}` : "قسم جديد"}</h2>
          <button type="button" aria-label="إغلاق" onClick={onClose} className="icon-btn h-9 w-9"><X size={18} /></button>
        </div>
        <div className="space-y-3">
          <div><label htmlFor="cat-ar" className={labelCls}>اسم القسم بالعربية</label><input {...FIELDS.adminSaveCategory.nameAr} id="cat-ar" value={nameAr} onChange={(e) => setNameAr(e.target.value)} className={inputCls} /></div>
          <div><label htmlFor="cat-en" className={labelCls}>الاسم بالإنجليزية (اختياري)</label><input {...FIELDS.adminSaveCategory.nameEn} id="cat-en" value={nameEn} onChange={(e) => setNameEn(e.target.value)} dir="ltr" className={inputCls} /></div>
          <div className="glass rounded-[1.35rem] p-3.5">
            <span className={labelCls}>ترتيب الظهور في المنيو</span>
            <div className="flex items-center gap-3">
              <div className="flex flex-none flex-col gap-1.5">
                <button
                  type="button"
                  aria-label="نقل القسم للأعلى"
                  disabled={position <= 0}
                  onClick={() => setPosition((p) => Math.max(0, p - 1))}
                  className="icon-btn h-10 w-11 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:translate-y-0"
                >
                  <ArrowUp size={19} />
                </button>
                <button
                  type="button"
                  aria-label="نقل القسم للأسفل"
                  disabled={position >= totalPositions - 1}
                  onClick={() => setPosition((p) => Math.min(totalPositions - 1, p + 1))}
                  className="icon-btn h-10 w-11 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:translate-y-0"
                >
                  <ArrowDown size={19} />
                </button>
              </div>
              <div className="min-w-0 flex-1">
                <p className="mb-1.5 text-sm font-bold" aria-live="polite">
                  الموضع {position + 1} من {totalPositions}
                  {position === 0 ? " — يظهر أولًا" : position === totalPositions - 1 ? " — يظهر أخيرًا" : ""}
                </p>
                <ul className="space-y-1 text-sm" aria-label="معاينة موضع القسم بين الأقسام">
                  <li className="truncate rounded-xl px-2.5 py-1 text-[var(--dim)]">
                    {categoryBefore ? categoryBefore.nameAr : "— بداية المنيو —"}
                  </li>
                  <li className="flex items-center gap-2 truncate rounded-xl bg-[var(--accent-soft)] px-2.5 py-1.5 font-bold text-[var(--accent)] ring-1 ring-[var(--accent)]">
                    <span className="truncate">{nameAr.trim() || "قسم جديد"}</span>
                    <span className="chip flex-none">هذا القسم</span>
                  </li>
                  <li className="truncate rounded-xl px-2.5 py-1 text-[var(--dim)]">
                    {categoryAfter ? categoryAfter.nameAr : "— نهاية المنيو —"}
                  </li>
                </ul>
              </div>
            </div>
            <p className="mt-2 text-xs text-[var(--dim)]">حرّك القسم بالأسهم للأعلى أو للأسفل، وسيُحفظ في هذا الموضع عند الضغط على «حفظ القسم».</p>
          </div>
          <div className="glass rounded-[1.35rem] p-3.5">
            <span className={labelCls}>نوع عرض بطاقات منتجات هذا القسم</span>
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="نوع عرض بطاقات منتجات هذا القسم">
              {(
                [
                  ["inherit", "يتبع قالب عرض الأصناف العام في الإعدادات (الافتراضي الحالي أو الحركة). اتركه هكذا إن لم ترد تخصيص هذا القسم."],
                  ["grid", "بطاقات ثابتة في شبكة، وكل الأصناف ظاهرة بالتمرير للأسفل."],
                  ["right-to-left", "شريط بطاقات يتحرك باستمرار من أقصى اليمين إلى أقصى اليسار، مع سحب بالإصبع أو الفأرة وأسهم وإيقاف."],
                  ["left-to-right", "شريط بطاقات يتحرك باستمرار من أقصى اليسار إلى أقصى اليمين، مع سحب بالإصبع أو الفأرة وأسهم وإيقاف."],
                  ["coverflow", "بطاقة وسطى كبيرة وبطاقات جانبية مائلة بمنظور ثلاثي الأبعاد؛ السحب بالإصبع أو الفأرة يدوّر بين الأصناف دائريًا بلا نهاية، ويتكيّف تلقائيًا مع عدد أصناف القسم."],
                ] as [DisplayStyle, string][]
              ).map(([value, desc]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={displayStyle === value}
                  aria-label={`${DISPLAY_STYLE_LABELS[value]}: ${desc}`}
                  onClick={() => setDisplayStyle(value)}
                  className={`flex items-center gap-3 rounded-[1.15rem] p-2.5 text-start transition-all duration-200 ${value === "inherit" ? "sm:col-span-2" : ""} ${displayStyle === value ? "bg-[var(--surface)] ring-[3px] ring-[var(--accent)]" : "bg-[var(--surface-alt)] ring-1 ring-[var(--glass-border)]"}`}
                >
                  <DisplayStylePreview style={value} />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 font-bold">
                      {DISPLAY_STYLE_LABELS[value]}
                      {displayStyle === value && <Check size={16} className="flex-none text-[var(--accent)]" />}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-[var(--dim)]">{desc}</span>
                  </span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]" aria-live="polite">
              {displayStyle === "coverflow"
                ? category && categoryItemCount < 3
                  ? `أصناف هذا القسم حاليًا ${categoryItemCount}؛ بأقل من 3 أصناف تظهر البطاقات جنبًا إلى جنب دون تدوير، ويبدأ التدوير الدائري تلقائيًا من 3 أصناف.`
                  : category
                    ? `أصناف هذا القسم حاليًا ${categoryItemCount}، وسيتكيّف العرض الدائري معها: بطاقة وسطى وجيران مائلون، والباقي يدور خلفها.`
                    : "سيتكيّف العرض الدائري مع عدد أصناف القسم بعد إضافتها؛ التدوير يبدأ من 3 أصناف."
                : "ينعكس الاختيار على صفحة الأصناف بعد حفظ القسم. البحث والمفضلة يبقيان في الشبكة الثابتة دائمًا لسهولة الوصول إلى الصنف."}
            </p>
          </div>
          <details className="glass rounded-[1.35rem] p-3.5">
            <summary className="cursor-pointer font-bold">ترجمات اختيارية (البنغالية والأردية والهندية)</summary>
            <p className="mt-1 text-xs text-[var(--dim)]">أقسام المنيو المطبوع مترجمة جاهزًا؛ املأ هنا فقط لتجاوز الترجمة أو لقسم جديد.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <div><label htmlFor="cat-bn" className={labelCls}>الاسم بالبنغالية বাংলা</label><input {...FIELDS.adminSaveCategory.translations.bn} id="cat-bn" value={tr.bn} onChange={(e) => setTr({ ...tr, bn: e.target.value })} className={inputCls} /></div>
              <div><label htmlFor="cat-ur" className={labelCls}>الاسم بالأردية اردو</label><input {...FIELDS.adminSaveCategory.translations.ur} id="cat-ur" value={tr.ur} onChange={(e) => setTr({ ...tr, ur: e.target.value })} className={inputCls} /></div>
              <div><label htmlFor="cat-hi" className={labelCls}>الاسم بالهندية हिन्दी</label><input {...FIELDS.adminSaveCategory.translations.hi} id="cat-hi" value={tr.hi} onChange={(e) => setTr({ ...tr, hi: e.target.value })} className={inputCls} /></div>
            </div>
          </details>
          <div className="glass rounded-[1.35rem] p-3.5">
            <span className={labelCls}>صورة القسم (تظهر في الشريط الدائري أعلى المنيو)</span>
            <div className="flex flex-wrap items-center gap-3">
              {preview ? (
                <img src={preview} alt={`معاينة صورة قسم ${nameAr || "القسم"}`} width={800} height={800} className="h-[72px] w-[72px] flex-none rounded-full object-cover ring-[3px] ring-[var(--accent)]" />
              ) : (
                <span className="flex h-[72px] w-[72px] flex-none items-center justify-center rounded-full bg-[var(--surface-alt)] text-center text-[11px] text-[var(--dim)]">بلا صورة بعد</span>
              )}
              <label className="icon-btn h-11 cursor-pointer gap-1.5 px-4 text-sm font-bold">
                <ImagePlus size={17} className="text-[var(--accent)]" /> رفع صورة جديدة
                <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="رفع صورة القسم" onChange={onFile} className="sr-only" />
              </label>
              {(hasOwnImage || upload || fromItemId !== "") && !clearImage && (
                <button
                  type="button"
                  onClick={() => { setClearImage(true); setUpload(null); setUploadPreview(null); setFromItemId(""); }}
                  className="rounded-full px-4 py-2.5 text-sm font-bold text-[var(--clay)] ring-1 ring-[var(--glass-border)] transition-transform hover:-translate-y-0.5"
                  style={{ background: "var(--error-bg)" }}
                >
                  إزالة الصورة المخصصة
                </button>
              )}
            </div>
            <div className="mt-3">
              <label htmlFor="cat-from-item" className={labelCls}>أو إسناد صورة صنف موجود إلى القسم</label>
              <select
                id="cat-from-item"
                value={String(fromItemId)}
                onChange={(e) => {
                  setFromItemId(e.target.value === "" ? "" : Number(e.target.value));
                  if (e.target.value !== "") { setUpload(null); setUploadPreview(null); setClearImage(false); }
                }}
                className={inputCls}
              >
                <option value="">— اختر صنفًا لاستخدام صورته —</option>
                {data.items.filter((i) => itemImage(i)).map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.nameAr} ({data.categories.find((c) => c.id === i.categoryId)?.nameAr ?? ""})
                  </option>
                ))}
              </select>
            </div>
            <p className="mt-2 text-xs text-[var(--dim)]">
              {clearImage
                ? "ستُزال الصورة المخصصة عند الحفظ، وتعود صورة أول صنف في القسم."
                : hasOwnImage && !upload && fromItemId === ""
                  ? "لهذا القسم صورة مخصصة. ارفع صورة جديدة أو أسند صورة صنف لتغييرها."
                  : "إن لم تختر صورة، تظهر صورة أول صنف في القسم تلقائيًا."}
            </p>
          </div>
        </div>
        {error && <p role="alert" className="mt-3 rounded-2xl px-3 py-2 text-sm font-semibold" style={{ background: "var(--error-bg)", color: "var(--error-text)" }}>{error}</p>}
        <button type="submit" disabled={save.isPending} className="btn-accent mt-4 w-full rounded-full py-3 font-bold">
          {save.isPending ? "جارٍ الحفظ…" : "حفظ القسم"}
        </button>
      </form>
    </div>
  );
}

// ---------- Orders ----------
function OrdersTab({ token, data }: { token: string; data: AdminData }) {
  const invalidate = useInvalidate();
  const del = useMutation({
    mutationFn: (id: number) => api.adminDeleteOrder({ token, id }),
    onSuccess: invalidate,
  });
  if (data.orders.length === 0)
    return (
      <div className="glass rounded-[2rem] px-4 py-14 text-center">
        <ReceiptText size={40} className="mx-auto text-[var(--gold)]" />
        <p className="mt-3 font-bold">لا توجد طلبات محفوظة بعد</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--dim)]">ستظهر هنا الطلبات التي يرسلها العملاء من السلة، وتُرتَّب «الأكثر طلبًا» منها تلقائيًا.</p>
      </div>
    );
  return (
    <ul className="grid gap-3 lg:grid-cols-2" aria-label="الطلبات المرسلة">
      {data.orders.map((o) => (
        <li key={o.id} className="glass-card rounded-[1.75rem] p-4">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-1.5">
                <span className="chip text-xs!" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}>طلب #{o.id}</span>
                <span className="chip text-xs!" style={o.orderType === "delivery" ? { background: "rgba(251,200,73,0.18)", color: "var(--gold)" } : { background: "var(--ok-bg)", color: "var(--ok-text)" }}>
                  {o.orderType === "delivery" ? "توصيل" : "استلام"}
                </span>
                <span className="truncate font-bold">{o.customerName || "بدون اسم"}</span>
              </p>
              <p className="mt-1 text-xs text-[var(--dim)]">
                {new Date(o.createdAt).toLocaleString("ar-SA", { timeZone: "Asia/Riyadh", dateStyle: "medium", timeStyle: "short" })}
              </p>
              {o.address && <p className="mt-1 text-sm">العنوان: {o.address}</p>}
            </div>
            <ConfirmDelete small label={`حذف الطلب رقم ${o.id}`} confirmLabel={`تأكيد حذف الطلب رقم ${o.id}`} onConfirm={() => del.mutate(o.id)} />
          </div>
          <ul className="mt-3 space-y-1.5 text-sm">
            {o.lines.map((l, i) => (
              <li key={i} className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="chip flex-none">× {l.qty}</span>
                  <span className="truncate">{l.nameAr}</span>
                </span>
                <Price value={l.price * l.qty} className="flex-none" />
              </li>
            ))}
          </ul>
          {o.notes && <p className="mt-2.5 rounded-2xl bg-[var(--surface-alt)] px-3 py-2 text-sm text-[var(--dim)]">ملاحظات: {o.notes}</p>}
          <p className="mt-3 flex items-center justify-between border-t border-dashed border-[var(--glass-border)] pt-3 font-bold">
            <span>الإجمالي{o.deliveryFee > 0 ? " (شامل التوصيل)" : ""}</span>
            <Price value={o.total} className="text-lg text-[var(--accent)]" />
          </p>
        </li>
      ))}
    </ul>
  );
}

// ---------- «من نحن» / «اتصل بنا» pages ----------
// Both pages are separate views on the site; here each has its own tab.
// Every text is edited per language: the form starts from the saved
// text, or from the built-in translation when nothing was saved yet.
// Clearing a field and saving restores the built-in translation.
type Pages = AdminData["pages"];
type PageSection = "about" | "contact";
type SectionDraft = Record<string, Record<Lang, string>>;

interface PageField {
  key: string;
  label: string;
  /** Built-in translation shown until the owner saves their own text. */
  stringsKey?: keyof Strings;
  rows?: number;
  hint?: string;
}

// Field order follows the page itself: تعريف، رؤيتنا، رسالتنا، قيمنا
// (five values)، قصتنا، then the signature dishes.
const ABOUT_FIELDS: PageField[] = [
  {
    key: "intro", label: "نص التعريف (أعلى الصفحة، ويظهر أيضًا في بطاقة الرئيسية)", stringsKey: "aboutText", rows: 3,
    hint: "اكتب {items} لعدد الأصناف و{categories} لعدد الأقسام، ويُستبدلان تلقائيًا بأعداد المنيو الحالية.",
  },
  { key: "visionTitle", label: "عنوان «رؤيتنا»", stringsKey: "aboutVisionTitle" },
  { key: "visionText", label: "نص «رؤيتنا»", stringsKey: "aboutVisionText", rows: 3 },
  { key: "missionTitle", label: "عنوان «رسالتنا»", stringsKey: "aboutMissionTitle" },
  { key: "missionText", label: "نص «رسالتنا»", stringsKey: "aboutMissionText", rows: 3 },
  { key: "whyTitle", label: "عنوان قسم «قيمنا»", stringsKey: "whyUsTitle" },
  { key: "why1Title", label: "قيمة 1 — العنوان", stringsKey: "why1Title" },
  { key: "why1Text", label: "قيمة 1 — النص", stringsKey: "why1Text", rows: 2 },
  { key: "why2Title", label: "قيمة 2 — العنوان", stringsKey: "why2Title" },
  { key: "why2Text", label: "قيمة 2 — النص", stringsKey: "why2Text", rows: 2 },
  { key: "why3Title", label: "قيمة 3 — العنوان", stringsKey: "why3Title" },
  { key: "why3Text", label: "قيمة 3 — النص", stringsKey: "why3Text", rows: 2 },
  { key: "why4Title", label: "قيمة 4 — العنوان", stringsKey: "why4Title" },
  { key: "why4Text", label: "قيمة 4 — النص", stringsKey: "why4Text", rows: 2 },
  { key: "why5Title", label: "قيمة 5 — العنوان", stringsKey: "why5Title" },
  { key: "why5Text", label: "قيمة 5 — النص", stringsKey: "why5Text", rows: 2 },
  { key: "storyTitle", label: "عنوان «قصتنا»", stringsKey: "aboutStoryTitle" },
  {
    key: "story1", label: "قصتنا — الفقرة الأولى", stringsKey: "aboutStory1", rows: 3,
    hint: "اكتب {items} لعدد الأصناف و{categories} لعدد الأقسام، ويُستبدلان تلقائيًا بأعداد المنيو الحالية.",
  },
  { key: "story2", label: "قصتنا — الفقرة الثانية", stringsKey: "aboutStory2", rows: 2 },
  { key: "signatureTitle", label: "عنوان أطباق التوقيع", stringsKey: "aboutSignatureTitle" },
  { key: "signatureText", label: "نص أطباق التوقيع", stringsKey: "aboutSignatureText", rows: 3 },
];

const CONTACT_FIELDS: PageField[] = [
  { key: "intro", label: "النص التعريفي (أعلى الصفحة، ويظهر أيضًا في بطاقة الرئيسية)", stringsKey: "contactIntro", rows: 2 },
  { key: "hungerStationText", label: "نص هنقرستيشن (تحت زر الطلب)", stringsKey: "hungerStationText", rows: 2 },
  { key: "faqTitle", label: "عنوان الأسئلة الشائعة", stringsKey: "faqTitle" },
  { key: "faq1Q", label: "سؤال 1", stringsKey: "faq1Q" },
  { key: "faq1A", label: "إجابة 1", stringsKey: "faq1A", rows: 2 },
  { key: "faq2Q", label: "سؤال 2", stringsKey: "faq2Q" },
  {
    key: "faq2Free", label: "إجابة 2 — عند عدم وجود رسوم توصيل", stringsKey: "faq2Free", rows: 2,
  },
  {
    key: "faq2Fee", label: "إجابة 2 — عند وجود رسوم توصيل", stringsKey: "faq2Fee", rows: 2,
    hint: "اكتب {amount} مكان مبلغ الرسوم، ويُستبدل تلقائيًا برسوم التوصيل المحفوظة.",
  },
  {
    key: "faqMin", label: "نص الحد الأدنى للطلب (يظهر عند تعيينه)", stringsKey: "faqMin", rows: 2,
    hint: "اكتب {amount} مكان مبلغ الحد الأدنى.",
  },
  { key: "faq3Q", label: "سؤال 3", stringsKey: "faq3Q" },
  {
    key: "faq3A", label: "إجابة 3", rows: 2,
    hint: "اكتب {address} مكان العنوان و{hours} مكان ساعات العمل، ويُستبدلان تلقائيًا بالبيانات المحفوظة أعلاه.",
  },
];

function defaultPageText(field: PageField, lang: Lang): string {
  return field.stringsKey ? STRINGS[lang][field.stringsKey] : "{address} — {hours}";
}

function initialDraft(data: AdminData, section: PageSection, fields: PageField[]): SectionDraft {
  const saved = data.pages[section] as Record<string, Partial<Record<Lang, string>>>;
  const draft: SectionDraft = {};
  for (const field of fields) {
    draft[field.key] = Object.fromEntries(
      LANGS.map(({ code }) => [code, saved[field.key]?.[code]?.trim() ? (saved[field.key]?.[code] as string) : defaultPageText(field, code)]),
    ) as Record<Lang, string>;
  }
  return draft;
}

/** Language switcher + one input per page text, for the chosen language. */
function PageTextsEditor({
  section, fields, draft, onChange,
}: {
  section: PageSection;
  fields: PageField[];
  draft: SectionDraft;
  onChange: (key: string, lang: Lang, value: string) => void;
}) {
  const [lang, setLang] = useState<Lang>("ar");
  const dir = LANGS.find((l) => l.code === lang)?.dir ?? "rtl";
  const fieldAttrs = FIELDS.adminSavePages.pages[section] as unknown as Record<
    string, Record<Lang, Record<string, string | number | boolean>>
  >;
  return (
    <div>
      <div className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto" role="group" aria-label="لغة النصوص">
        {LANGS.map(({ code, label }) => (
          <button
            key={code}
            type="button"
            aria-pressed={lang === code}
            onClick={() => setLang(code)}
            className={`flex-none rounded-full px-4 py-2 text-sm font-bold transition-all duration-200 ${lang === code ? "btn-accent" : "bg-[var(--surface-alt)] text-[var(--dim)] hover:text-[var(--text)]"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="mb-3 text-xs text-[var(--dim)]">
        عدّل نصوص كل لغة على حدة ثم احفظ. إفراغ حقل وحفظه يعيد النص الافتراضي لتلك اللغة.
      </p>
      <div className="space-y-3">
        {fields.map((field) => {
          const id = `page-${section}-${field.key}-${lang}`;
          const value = draft[field.key]?.[lang] ?? "";
          const attrs = fieldAttrs[field.key]?.[lang] ?? {};
          return (
            <div key={field.key}>
              <label htmlFor={id} className={labelCls}>{field.label}</label>
              {field.rows && field.rows > 1 ? (
                <textarea
                  {...attrs}
                  id={id}
                  dir={dir}
                  lang={lang}
                  rows={field.rows}
                  value={value}
                  onChange={(e) => onChange(field.key, lang, e.target.value)}
                  className={inputCls}
                />
              ) : (
                <input
                  {...attrs}
                  id={id}
                  dir={dir}
                  lang={lang}
                  value={value}
                  onChange={(e) => onChange(field.key, lang, e.target.value)}
                  className={inputCls}
                />
              )}
              {field.hint && <p className="mt-1 text-xs text-[var(--dim)]">{field.hint}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function useSectionDraft(data: AdminData, section: PageSection, fields: PageField[]) {
  const [draft, setDraft] = useState<SectionDraft>(() => initialDraft(data, section, fields));
  const onChange = (key: string, lang: Lang, value: string) =>
    setDraft((d) => ({ ...d, [key]: { ...(d[key] as Record<Lang, string>), [lang]: value } }));
  return { draft, onChange };
}

function AboutTab({ token, data, onPreview }: { token: string; data: AdminData; onPreview: () => void }) {
  const invalidate = useInvalidate();
  const { draft, onChange } = useSectionDraft(data, "about", ABOUT_FIELDS);
  const [signatureIds, setSignatureIds] = useState<number[]>(data.pages.signatureItemIds);
  const [itemSearch, setItemSearch] = useState("");
  const [notice, setNotice] = useState("");

  const save = useMutation({
    mutationFn: () =>
      api.adminSavePages({
        token,
        pages: { ...data.pages, about: draft as Pages["about"], signatureItemIds: signatureIds },
      }),
    onSuccess: () => { invalidate(); setNotice("تم حفظ صفحة «من نحن» وانعكست على الموقع فورًا."); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "تعذر حفظ صفحة «من نحن»."),
  });

  const toggleSignature = (id: number) =>
    setSignatureIds((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : ids.length >= 24 ? ids : [...ids, id],
    );
  const q = itemSearch.trim().toLowerCase();
  const pickerItems = data.items.filter(
    (i) => !q || i.nameAr.toLowerCase().includes(q) || i.nameEn.toLowerCase().includes(q),
  );

  return (
    <section aria-label="التحكم في صفحة من نحن" className="space-y-4">
      <form
        className="glass-strong rounded-[2rem] p-4 sm:p-5"
        onSubmit={(e) => { e.preventDefault(); save.mutate(); }}
      >
        <SectionHead icon={<Info size={19} />} title="صفحة «من نحن»" hint="صفحة منفصلة في الموقع — نصوصها وأطباق توقيعها من هنا" />
        <PageTextsEditor section="about" fields={ABOUT_FIELDS} draft={draft} onChange={onChange} />

        <div className="glass mt-5 rounded-[1.35rem] p-3.5">
          <SectionHead
            icon={<Sparkles size={18} />}
            title="أطباق التوقيع"
            hint="الأصناف التي تظهر تحت نص أطباق التوقيع في صفحة «من نحن»"
          />
          <p className="mb-3 text-xs text-[var(--dim)]">
            اختر حتى 24 صنفًا ({signatureIds.length} مختار). دون اختيار أي صنف تظهر أصناف «الأكثر طلبًا» تلقائيًا.
          </p>
          <label className="mb-3 flex items-center gap-2 rounded-full px-4 py-1 ring-1 ring-[var(--glass-border)]" style={{ background: "var(--search-bg)", color: "var(--search-text)" }}>
            <Search size={17} className="flex-none opacity-60" />
            <input
              aria-label="ابحث عن صنف لإضافته إلى أطباق التوقيع"
              value={itemSearch}
              onChange={(e) => setItemSearch(e.target.value)}
              placeholder="ابحث عن صنف…"
              className="w-full bg-transparent py-2 text-base outline-none placeholder:opacity-75"
            />
          </label>
          <div className="max-h-72 space-y-1.5 overflow-y-auto pe-1">
            {pickerItems.map((item) => {
              const selected = signatureIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleSignature(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-2xl px-3 py-2 text-start text-sm font-semibold transition-colors ${selected ? "bg-[var(--accent-soft)] text-[var(--text)]" : "bg-[var(--surface-alt)] text-[var(--dim)] hover:text-[var(--text)]"}`}
                >
                  <span className={`flex h-6 w-6 flex-none items-center justify-center rounded-full ${selected ? "bg-[var(--accent)] text-[var(--on-accent)]" : "ring-1 ring-[var(--glass-border)]"}`}>
                    {selected && <Check size={14} />}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{item.nameAr}</span>
                  {!item.visible && <span className="chip">مخفي</span>}
                  <Price value={item.price} className="flex-none text-[var(--accent)]" />
                </button>
              );
            })}
            {pickerItems.length === 0 && <p className="py-4 text-center text-sm text-[var(--dim)]">لا أصناف مطابقة لبحثك.</p>}
          </div>
        </div>

        {notice && <div className="mt-3"><Notice tone={notice.startsWith("تم") ? "ok" : "error"}>{notice}</Notice></div>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="submit" disabled={save.isPending} className="btn-accent rounded-full px-7 py-3 font-bold">
            {save.isPending ? "جارٍ الحفظ…" : "حفظ صفحة «من نحن»"}
          </button>
          <button type="button" onClick={onPreview} className="glass rounded-full px-6 py-3 font-bold">
            معاينة الصفحة
          </button>
        </div>
      </form>
    </section>
  );
}

function ContactTab({ token, data, onPreview }: { token: string; data: AdminData; onPreview: () => void }) {
  const invalidate = useInvalidate();
  const { draft, onChange } = useSectionDraft(data, "contact", CONTACT_FIELDS);
  const [s, setS] = useState<Settings>(data.settings);
  const [notice, setNotice] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      await api.adminSaveSettings({ token, settings: s });
      await api.adminSavePages({
        token,
        pages: { ...data.pages, contact: draft as Pages["contact"] },
      });
    },
    onSuccess: () => { invalidate(); setNotice("تم حفظ صفحة «اتصل بنا» وانعكست على الموقع فورًا."); },
    onError: (e) => setNotice(e instanceof Error ? e.message : "تعذر حفظ صفحة «اتصل بنا»."),
  });

  const set = (key: keyof Settings, value: string) => setS({ ...s, [key]: value });
  const textField = (
    label: string,
    key: "phone" | "whatsapp" | "address" | "hours" | "googleUrl" | "hungerStationUrl" | "rating",
    opts: { dir?: "ltr"; type?: string; hint?: string } = {},
  ) => (
    <div>
      <label htmlFor={`contact-${key}`} className={labelCls}>{label}</label>
      <input
        {...FIELDS.adminSaveSettings.settings[key]}
        id={`contact-${key}`}
        type={opts.type ?? "text"}
        dir={opts.dir}
        value={s[key]}
        onChange={(e) => set(key, e.target.value)}
        className={inputCls}
      />
      {opts.hint && <p className="mt-1 text-xs text-[var(--dim)]">{opts.hint}</p>}
    </div>
  );

  return (
    <section aria-label="التحكم في صفحة اتصل بنا" className="space-y-4">
      <form
        className="glass-strong rounded-[2rem] p-4 sm:p-5"
        onSubmit={(e) => { e.preventDefault(); save.mutate(); }}
      >
        <SectionHead icon={<Phone size={19} />} title="صفحة «اتصل بنا»" hint="صفحة منفصلة في الموقع — بيانات التواصل والروابط والأسئلة الشائعة من هنا" />
        <div className="glass mb-3 flex items-center justify-between gap-3 rounded-[1.35rem] p-3.5">
          <span className="flex items-center gap-2 font-bold">
            <span className={`h-2.5 w-2.5 flex-none rounded-full ${s.isOpen ? "bg-[#3fae5a]" : "bg-[#e0654f]"}`} />
            المطعم مفتوح الآن
          </span>
          <Switch checked={s.isOpen} onChange={(v) => setS({ ...s, isOpen: v })} label="المطعم مفتوح الآن" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {textField("رقم الاتصال", "phone", { dir: "ltr", type: "tel" })}
          {textField("رقم واتساب (الطلبات والرسائل)", "whatsapp", { dir: "ltr", type: "tel" })}
          {textField("العنوان", "address")}
          {textField("ساعات العمل", "hours")}
          {textField("رابط ملف Google / الاتجاهات", "googleUrl", { dir: "ltr" })}
          {textField("رابط هنقرستيشن", "hungerStationUrl", {
            dir: "ltr",
            hint: "اتركه فارغًا لإخفاء زر هنقرستيشن من الصفحة.",
          })}
          {textField("نص التقييم", "rating")}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="contact-fee" className={labelCls}>رسوم التوصيل (ر.س)</label>
              <input
                {...FIELDS.adminSaveSettings.settings.deliveryFee}
                id="contact-fee"
                step="0.5"
                inputMode="decimal"
                value={s.deliveryFee}
                onChange={(e) => setS({ ...s, deliveryFee: Number(e.target.value) })}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="contact-min" className={labelCls}>الحد الأدنى للطلب (ر.س)</label>
              <input
                {...FIELDS.adminSaveSettings.settings.minOrder}
                id="contact-min"
                step="1"
                inputMode="decimal"
                value={s.minOrder}
                onChange={(e) => setS({ ...s, minOrder: Number(e.target.value) })}
                className={inputCls}
              />
            </div>
          </div>
        </div>

        <div className="glass mt-5 rounded-[1.35rem] p-3.5">
          <SectionHead icon={<Globe size={18} />} title="نصوص الصفحة والأسئلة الشائعة" hint="باللغات الخمس" />
          <PageTextsEditor section="contact" fields={CONTACT_FIELDS} draft={draft} onChange={onChange} />
        </div>

        {notice && <div className="mt-3"><Notice tone={notice.startsWith("تم") ? "ok" : "error"}>{notice}</Notice></div>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="submit" disabled={save.isPending} className="btn-accent rounded-full px-7 py-3 font-bold">
            {save.isPending ? "جارٍ الحفظ…" : "حفظ صفحة «اتصل بنا»"}
          </button>
          <button type="button" onClick={onPreview} className="glass rounded-full px-6 py-3 font-bold">
            معاينة الصفحة
          </button>
        </div>
      </form>
    </section>
  );
}


// ---------- Hero media (image / video) ----------
function HeroMediaManager({ token, hero }: { token: string; hero: AdminData["hero"] }) {
  const invalidate = useInvalidate();
  const [file, setFile] = useState<{ dataBase64: string; mimeType: string; name: string } | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [urlKind, setUrlKind] = useState<"image" | "video">("video");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: (args: { mode: "upload" | "url" | "clear" }) =>
      api.adminSaveHero({
        token,
        mode: args.mode,
        file: args.mode === "upload" && file ? { dataBase64: file.dataBase64, mimeType: file.mimeType } : null,
        url: url.trim(),
        urlKind,
      }),
    onSuccess: (_r, args) => {
      invalidate();
      setError("");
      setFile(null);
      setFilePreview(null);
      if (args.mode === "url") setUrl("");
      setNotice(
        args.mode === "clear"
          ? "أُزيلت وسائط الهيرو وعادت الصورة الافتراضية."
          : "تم حفظ وسائط الهيرو وانعكست على الصفحة الرئيسية.",
      );
    },
    onError: (e) => { setNotice(""); setError(e instanceof Error ? e.message : "تعذر حفظ وسائط الهيرو."); },
  });

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const okTypes = ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm"];
    if (!okTypes.includes(f.type)) { setError("الملف يجب أن يكون صورة JPG أو PNG أو WebP، أو فيديو MP4 أو WebM."); return; }
    if (f.size > 15 * 1024 * 1024) { setError("الملف كبير جدًا (الحد 15 ميغابايت). جرّب ملفًا أصغر أو رابطًا مباشرًا."); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      setFile({ dataBase64: result.split(",")[1] ?? "", mimeType: f.type, name: f.name });
      setFilePreview(result);
      setError("");
    };
    reader.readAsDataURL(f);
  };

  const previewKind = file ? (file.mimeType.startsWith("video/") ? "video" : "image") : hero?.kind ?? "image";
  const previewSrc = filePreview ?? hero?.url ?? heroUrl;

  return (
    <div className="mt-4">
      <span className={labelCls}>صورة أو فيديو الهيرو</span>
      <div className="relative overflow-hidden rounded-[1.35rem] ring-1 ring-[var(--glass-border)]">
        {previewKind === "video" ? (
          <video src={previewSrc} poster={heroUrl} autoPlay muted loop playsInline className="h-44 w-full object-cover sm:h-52" aria-label="معاينة فيديو الهيرو" />
        ) : (
          <img src={previewSrc} alt="معاينة صورة الهيرو" className="h-44 w-full object-cover sm:h-52" />
        )}
        <span className="absolute bottom-2 start-2 flex items-center gap-1.5 rounded-full bg-[#0d2916]/80 px-3 py-1 text-xs font-bold text-[#fffdf8] backdrop-blur">
          {previewKind === "video" ? <Video size={13} /> : <ImagePlus size={13} />}
          {file ? `جديد: ${file.name}` : hero ? (hero.source === "upload" ? "ملف مرفوع من اللوحة" : "رابط خارجي") : "الصورة الافتراضية"}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="glass flex cursor-pointer items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold">
          <ImagePlus size={16} className="text-[var(--accent)]" />
          اختيار صورة أو فيديو
          <input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" aria-label="رفع صورة أو فيديو الهيرو" onChange={onFile} className="sr-only" />
        </label>
        <button
          type="button"
          disabled={!file || save.isPending}
          onClick={() => save.mutate({ mode: "upload" })}
          className="btn-accent rounded-full px-5 py-2.5 text-sm font-bold"
        >
          {save.isPending ? "جارٍ الحفظ…" : "حفظ الملف في الهيرو"}
        </button>
        {hero && (
          <button
            type="button"
            disabled={save.isPending}
            onClick={() => save.mutate({ mode: "clear" })}
            className="glass flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold text-[var(--clay)]"
          >
            <RotateCcw size={15} /> إزالة والعودة للافتراضي
          </button>
        )}
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-[var(--dim)]">
        صورة JPG أو PNG أو WebP، أو فيديو MP4 أو WebM حتى 15 ميغابايت. الفيديو يعمل في الهيرو صامتًا ومتكررًا تلقائيًا.
      </p>

      <div className="mt-4">
        <label htmlFor="hero-url" className={labelCls}>أو رابط مباشر لملف صورة أو فيديو</label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            {...FIELDS.adminSaveHero.url}
            id="hero-url"
            dir="ltr"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com/hero.mp4"
            className={`${inputCls} min-w-0 flex-1 basis-56`}
          />
          <div className="flex gap-1.5" role="group" aria-label="نوع رابط الهيرو">
            {([["image", "صورة"], ["video", "فيديو"]] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={urlKind === value}
                onClick={() => setUrlKind(value)}
                className={`rounded-full px-4 py-2.5 text-sm font-bold transition-all duration-200 ${urlKind === value ? "btn-accent" : "bg-[var(--surface-alt)] text-[var(--dim)] ring-1 ring-[var(--glass-border)]"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={!url.trim() || save.isPending}
            onClick={() => save.mutate({ mode: "url" })}
            className="glass flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold"
          >
            <Link2 size={15} className="text-[var(--accent)]" /> حفظ الرابط
          </button>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--dim)]">
          الرابط يجب أن يشير مباشرة إلى ملف الصورة أو الفيديو نفسه (ينتهي عادة بـ ‎.jpg‎ أو ‎.mp4‎)، لا إلى صفحة ويب.
        </p>
      </div>

      {notice && <div className="mt-3"><Notice>{notice}</Notice></div>}
      {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
    </div>
  );
}

// ---------- Settings ----------
function SettingsTab({ token, data, onPreviewItems, onToken }: { token: string; data: AdminData; onPreviewItems: () => void; onToken: (t: string) => void }) {
  const invalidate = useInvalidate();
  const [s, setS] = useState<Settings>(data.settings);
  const [notice, setNotice] = useState("");

  const save = useMutation({
    mutationFn: () => api.adminSaveSettings({ token, settings: s }),
    onSuccess: () => { invalidate(); setNotice("تم حفظ الإعدادات وانعكست على الموقع."); },
    onError: () => setNotice("تعذر حفظ الإعدادات."),
  });

  const field = (label: string, key: keyof Settings, opts: { dir?: "ltr"; type?: string } = {}) => (
    <div>
      <label htmlFor={`set-${key}`} className={labelCls}>{label}</label>
      <input
        id={`set-${key}`}
        type={opts.type ?? "text"}
        dir={opts.dir}
        value={String(s[key])}
        onChange={(e) => setS({ ...s, [key]: e.target.value })}
        className={inputCls}
      />
    </div>
  );

  return (
    <section aria-label="إعدادات الموقع" className="space-y-4">
      <form
        className="glass-strong rounded-[2rem] p-4 sm:p-5"
        onSubmit={(e) => { e.preventDefault(); save.mutate(); }}
      >
        <SectionHead icon={<Store size={19} />} title="بيانات المطعم" hint="تنعكس فورًا على واجهة العميل بعد الحفظ" />
        <div className="glass mb-3 flex items-center justify-between gap-3 rounded-[1.35rem] p-3.5">
          <span className="flex items-center gap-2 font-bold">
            <span className={`h-2.5 w-2.5 flex-none rounded-full ${s.isOpen ? "bg-[#3fae5a]" : "bg-[#e0654f]"}`} />
            المطعم مفتوح الآن
          </span>
          <Switch checked={s.isOpen} onChange={(v) => setS({ ...s, isOpen: v })} label="المطعم مفتوح الآن" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {field("اسم المطعم", "restaurantName")}
          {field("سطر تعريفي", "tagline")}
        </div>
        <div className="mt-3">
          <label htmlFor="set-welcome" className={labelCls}>رسالة الترحيب</label>
          <textarea id="set-welcome" rows={2} value={s.welcome} onChange={(e) => setS({ ...s, welcome: e.target.value })} className={inputCls} />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {field("رقم الاتصال (يظهر في زر الاتصال)", "phone", { dir: "ltr", type: "tel" })}
          {field("رقم واتساب استقبال الطلبات", "whatsapp", { dir: "ltr", type: "tel" })}
          {field("العنوان", "address")}
          {field("ساعات العمل", "hours")}
          {field("رابط ملف Google / الاتجاهات", "googleUrl", { dir: "ltr" })}
          {field("رابط هنقرستيشن", "hungerStationUrl", { dir: "ltr" })}
          {field("نص التقييم", "rating")}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="set-fee" className={labelCls}>رسوم التوصيل بالريال</label>
            <input id="set-fee" type="number" min="0" step="0.5" inputMode="decimal" value={s.deliveryFee} onChange={(e) => setS({ ...s, deliveryFee: Number(e.target.value) })} className={inputCls} />
          </div>
          <div>
            <label htmlFor="set-min" className={labelCls}>الحد الأدنى للطلب بالريال</label>
            <input id="set-min" type="number" min="0" step="1" inputMode="decimal" value={s.minOrder} onChange={(e) => setS({ ...s, minOrder: Number(e.target.value) })} className={inputCls} />
          </div>
        </div>

        <div className="glass mt-4 rounded-[1.35rem] p-3.5">
          <SectionHead icon={<ArrowLeftRight size={18} />} title="قالب عرض الأصناف (الافتراضي العام)" hint="قالبان: الافتراضي الحالي، أو الحركة مثل «الأكثر طلبًا» — للأقسام التي لم يُخصص لها نوع عرض" />
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="قالب عرض الأصناف">
            <button
              type="button"
              aria-pressed={s.menuTemplate === "default"}
              onClick={() => setS({ ...s, menuTemplate: "default" })}
              className={`rounded-[1.15rem] p-3.5 text-start transition-all duration-200 ${s.menuTemplate === "default" ? "bg-[var(--surface)] ring-[3px] ring-[var(--accent)]" : "bg-[var(--surface-alt)] ring-1 ring-[var(--glass-border)]"}`}
            >
              <LayoutGrid size={20} className="text-[var(--accent)]" />
              <span className="mt-1.5 block font-bold">1 — الافتراضي (الحالي)</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-[var(--dim)]">الأصناف ثابتة في شبكة، كما هي الآن تمامًا.</span>
            </button>
            <button
              type="button"
              aria-pressed={s.menuTemplate === "motion"}
              onClick={() => setS({ ...s, menuTemplate: "motion" })}
              className={`rounded-[1.15rem] p-3.5 text-start transition-all duration-200 ${s.menuTemplate === "motion" ? "bg-[var(--surface)] ring-[3px] ring-[var(--accent)]" : "bg-[var(--surface-alt)] ring-1 ring-[var(--glass-border)]"}`}
            >
              <ArrowLeftRight size={20} className="text-[var(--accent)]" />
              <span className="mt-1.5 block font-bold">2 — الحركة</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-[var(--dim)]">كل قسم يتحرك مثل «الأكثر طلبًا»، مع سحب وأسهم يسار ويمين وإيقاف لكل قسم.</span>
            </button>
          </div>
          <div className="mt-3">
            <span className={labelCls}>اتجاه الحركة</span>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="اتجاه حركة الأصناف">
              {(
                [
                  ["right", "إلى اليمين", ArrowRight],
                  ["left", "إلى اليسار", ArrowLeft],
                  ["alternate", "متناوب", ArrowLeftRight],
                ] as const
              ).map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={s.menuMotionDirection === value}
                  onClick={() => setS({ ...s, menuMotionDirection: value })}
                  className={`flex items-center justify-center gap-1.5 rounded-full py-2.5 text-sm font-bold transition-all duration-200 ${s.menuMotionDirection === value ? "btn-accent" : "bg-[var(--surface-alt)] text-[var(--dim)] ring-1 ring-[var(--glass-border)]"}`}
                >
                  <Icon size={16} /> {label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
              «متناوب» يجعل كل قسم يتحرك عكس القسم الذي قبله. يطبق الاتجاه أيضًا على «الأكثر طلبًا» (في المتناوب تتحرك إلى اليمين).
              هذا هو الافتراضي العام: من تعديل أي قسم تستطيع اختيار نوع عرض خاص به (عادي ثابت، متحرك من اليمين إلى اليسار أو العكس، أو دائري ثلاثي الأبعاد) فيتجاوز هذا الإعداد لذلك القسم وحده.
              البحث والمفضلة يبقيان في الشبكة الثابتة دائمًا لسهولة الوصول إلى الصنف.
              اختر القالب والاتجاه ثم احفظ الإعدادات، وبعدها عاين صفحة الأصناف.
            </p>
            <button type="button" onClick={onPreviewItems} className="glass mt-3 rounded-full px-5 py-2.5 text-sm font-bold">
              معاينة صفحة الأصناف
            </button>
          </div>
        </div>

        <div className="glass mt-4 rounded-[1.35rem] p-3.5">
          <SectionHead icon={<Palette size={18} />} title="لون خلفية صور المنتجات" hint="اختر اللون، عاينه على صورة منتج حقيقية، ثم احفظ الإعدادات" />
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="لون خلفية صور المنتجات">
            {(
              [
                ["current", "الحالي", "السكري الدافئ (الافتراضي الحالي)"],
                ["deep", "أخضر داكن عميق", "مثل خلفية صورة الشعار"],
                ["olive", "زيتوني دافئ", "أفتح ودافئ، مستوحى من صور الطبق والشاي"],
              ] as [ProductBg, string, string][]
            ).map(([value, label, desc]) => {
              const option = PRODUCT_BG[value];
              const previewItem = data.items.find((i) => itemImage(i));
              const previewImg = previewItem ? itemImage(previewItem) : null;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={s.productBg === value}
                  aria-label={`لون خلفية صور المنتجات: ${label}`}
                  onClick={() => setS({ ...s, productBg: value })}
                  className={`rounded-[1.15rem] p-2.5 text-start transition-all duration-200 ${s.productBg === value ? "bg-[var(--surface)] ring-[3px] ring-[var(--accent)]" : "bg-[var(--surface-alt)] ring-1 ring-[var(--glass-border)]"}`}
                >
                  <span className="relative block aspect-square w-full overflow-hidden rounded-[0.9rem]" style={{ background: option.background }}>
                    {previewImg && (
                      <span className={`absolute block overflow-hidden ${option.inset ? "inset-[6%] rounded-[0.7rem]" : "inset-0"}`}>
                        <img src={previewImg} alt="" width={800} height={800} loading="lazy" decoding="async" className="h-full w-full object-contain" />
                        {option.tint && (
                          <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: option.tint, mixBlendMode: "soft-light" }} />
                        )}
                      </span>
                    )}
                  </span>
                  <span className="mt-2 flex items-center gap-1.5 font-bold">
                    {s.productBg === value && <Check size={15} className="flex-none text-[var(--accent)]" />}
                    {label}
                  </span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-[var(--dim)]">{desc}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
            صور الأطباق الحالية خلفيتها الخضراء جزء من الصورة نفسها ولا يمكن فصلها عن الطبق، لذا يظهر اللون المختار
            خلفيةً وإطارًا حول الصورة داخل البطاقة مع تدرّج لوني خفيف فوقها يقرّب خلفيتها من اللون، دون تغيير الطبق نفسه.
            يطبق اللون على كل بطاقات المنتجات في كل أنواع العرض (العادي والمتحرك والدائري و«الأكثر طلبًا») وفي الوضعين
            الفاتح والداكن، بعد الضغط على «حفظ الإعدادات» أسفل الصفحة.
          </p>
        </div>

        <div className="glass mt-4 rounded-[1.35rem] p-3.5">
          <SectionHead icon={<ImagePlus size={18} />} title="هيرو الصفحة الرئيسية" hint="الصورة أو الفيديو يظهر في نافذة الهيرو، وباقي المنطقة إطار حوله" />
          <div className="grid gap-3 sm:grid-cols-2">
            {field("عنوان الهيرو", "heroTitle")}
            <div>
              <label htmlFor="set-heroSubtitle" className={labelCls}>سطر الهيرو التعريفي</label>
              <input {...FIELDS.adminSaveSettings.settings.heroSubtitle} id="set-heroSubtitle" value={s.heroSubtitle} onChange={(e) => setS({ ...s, heroSubtitle: e.target.value })} className={inputCls} />
            </div>
          </div>
          <p className="mt-1.5 text-xs text-[var(--dim)]">نصا الهيرو يُحفظان مع زر «حفظ الإعدادات» أسفل الصفحة.</p>
          <HeroMediaManager token={token} hero={data.hero} />
        </div>

        <div className="glass mt-4 rounded-[1.35rem] p-3.5">
          <SectionHead icon={<Globe size={18} />} title="محركات البحث (SEO)" hint="العنوان والوصف يظهران في نتائج البحث، والكلمات مخفية" />
          <div className="space-y-3">
            <div>
              <label htmlFor="set-seoTitle" className={labelCls}>عنوان الموقع في نتائج البحث</label>
              <input {...FIELDS.adminSaveSettings.settings.seoTitle} id="set-seoTitle" value={s.seoTitle} onChange={(e) => setS({ ...s, seoTitle: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="set-seoDescription" className={labelCls}>وصف الموقع في نتائج البحث</label>
              <textarea {...FIELDS.adminSaveSettings.settings.seoDescription} id="set-seoDescription" rows={3} value={s.seoDescription} onChange={(e) => setS({ ...s, seoDescription: e.target.value })} className={inputCls} />
            </div>
            <div>
              <label htmlFor="set-seoKeywords" className={labelCls}>كلمات مفتاحية مخفية</label>
              <textarea {...FIELDS.adminSaveSettings.settings.seoKeywords} id="set-seoKeywords" rows={3} value={s.seoKeywords} onChange={(e) => setS({ ...s, seoKeywords: e.target.value })} placeholder="افصل بين الكلمات بفاصلة" className={inputCls} />
              <p className="mt-1 text-xs text-[var(--dim)]">لا تظهر في واجهة الزائر إطلاقًا؛ تُحقن في بيانات محركات البحث (Meta) فقط.</p>
            </div>
          </div>
        </div>
        {notice && <div className="mt-3"><Notice tone={notice.startsWith("تعذر") ? "error" : "ok"}>{notice}</Notice></div>}
        <button type="submit" disabled={save.isPending} className="btn-accent mt-4 rounded-full px-7 py-3 font-bold">
          {save.isPending ? "جارٍ الحفظ…" : "حفظ الإعدادات"}
        </button>
      </form>

      <AdminsManager token={token} data={data} onToken={onToken} />
      <OwnPasswordForm token={token} data={data} onToken={onToken} />
    </section>
  );
}

// ---------- Manager accounts ----------
function AdminsManager({ token, data, onToken }: { token: string; data: AdminData; onToken: (t: string) => void }) {
  const invalidate = useInvalidate();
  const [editing, setEditing] = useState<AdminAccount | "new" | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const del = useMutation({
    mutationFn: (id: number) => api.adminDeleteAdmin({ token, id }),
    onSuccess: () => { invalidate(); setError(""); setNotice("تم حذف حساب المدير."); },
    onError: (e) => { setNotice(""); setError(e instanceof Error ? e.message : "تعذر حذف حساب المدير."); },
  });

  const isLast = data.admins.length <= 1;

  return (
    <div className="glass-strong rounded-[2rem] p-4 sm:p-5">
      <SectionHead
        icon={<Users size={19} />}
        title="مديرو لوحة التحكم"
        hint="لكل مدير اسم مستخدم وكلمة مرور خاصة به؛ أضف وعدّل واحذف من هنا"
      />
      <ul className="space-y-2">
        {data.admins.map((a) => {
          const isSelf = data.currentAdmin?.id === a.id;
          return (
            <li key={a.id} className="glass flex flex-wrap items-center gap-2.5 rounded-[1.35rem] p-3.5">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Users size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 font-bold leading-tight">
                  {a.displayName}
                  {isSelf && <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent)]">أنت</span>}
                  {a.mustChangePassword && (
                    <span className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: "var(--error-bg)", color: "var(--error-text)" }}>
                      <ShieldAlert size={12} /> كلمة مرور مؤقتة — يجب تغييرها
                    </span>
                  )}
                </p>
                <p dir="ltr" className="truncate text-start text-xs text-[var(--dim)]">@{a.username}</p>
              </div>
              <button
                type="button"
                aria-label={`تعديل المدير ${a.displayName}`}
                onClick={() => { setEditing(a); setNotice(""); setError(""); }}
                className="icon-btn h-10 w-10"
              >
                <Pencil size={17} />
              </button>
              {isSelf ? (
                <span className="px-1 text-[11px] font-semibold text-[var(--dim)]">لا يمكنك حذف حسابك</span>
              ) : isLast ? (
                <span className="px-1 text-[11px] font-semibold text-[var(--dim)]">آخر مدير — لا يُحذف</span>
              ) : (
                <ConfirmDelete
                  label={`حذف المدير ${a.displayName}`}
                  confirmLabel={`تأكيد حذف المدير ${a.displayName}`}
                  onConfirm={() => del.mutate(a.id)}
                />
              )}
            </li>
          );
        })}
      </ul>

      {editing ? (
        <AdminForm
          key={editing === "new" ? "new" : editing.id}
          token={token}
          admin={editing === "new" ? null : editing}
          isSelf={editing !== "new" && data.currentAdmin?.id === editing.id}
          onToken={onToken}
          onClose={() => setEditing(null)}
          onSaved={(msg) => { setEditing(null); setError(""); setNotice(msg); }}
        />
      ) : (
        <button
          type="button"
          onClick={() => { setEditing("new"); setNotice(""); setError(""); }}
          className="btn-accent mt-3 flex items-center gap-2 rounded-full px-6 py-3 font-bold"
        >
          <UserPlus size={18} /> إضافة مدير جديد
        </button>
      )}

      {notice && <div className="mt-3"><Notice>{notice}</Notice></div>}
      {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
      <p className="mt-3 text-xs leading-relaxed text-[var(--dim)]">
        كلمات المرور لا تُعرض ولا تُحفظ نصيًا. من تعيّن له كلمة مرور جديدة يُنبَّه عند دخوله إلى تغييرها،
        وتغيير كلمة مرور مدير يُنهي جلساته المفتوحة فورًا. لا يمكن حذف حسابك الحالي ولا آخر مدير متبقٍّ.
      </p>
    </div>
  );
}

function AdminForm({
  token, admin, isSelf, onToken, onClose, onSaved,
}: {
  token: string;
  admin: AdminAccount | null;
  isSelf: boolean;
  onToken: (t: string) => void;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const invalidate = useInvalidate();
  const [displayName, setDisplayName] = useState(admin?.displayName ?? "");
  const [username, setUsername] = useState(admin?.username ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: () => api.adminSaveAdmin({ token, id: admin?.id ?? null, username: username.trim(), displayName: displayName.trim(), password }),
    onSuccess: (r) => {
      if (r.token) onToken(r.token);
      invalidate();
      onSaved(admin ? "تم حفظ تعديلات المدير." : "تمت إضافة المدير الجديد. سلّمه اسم المستخدم وكلمة المرور المؤقتة، وسيُنبَّه لتغييرها عند دخوله.");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "تعذر حفظ حساب المدير."),
  });

  const usernameOk = /^[A-Za-z0-9._-]{3,32}$/.test(username.trim());
  const passwordOk = admin ? password.length === 0 || password.length >= 6 : password.length >= 6;
  const canSave = !!displayName.trim() && usernameOk && passwordOk && !save.isPending;

  return (
    <form
      className="glass pop-in mt-3 rounded-[1.35rem] p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!displayName.trim()) { setError("أدخل اسم المدير."); return; }
        if (!usernameOk) { setError("اسم المستخدم 3 أحرف على الأقل، بحروف إنجليزية وأرقام و . _ - فقط."); return; }
        if (!passwordOk) { setError("كلمة المرور 6 أحرف على الأقل."); return; }
        setError("");
        save.mutate();
      }}
    >
      <h3 className="mb-3 font-bold">{admin ? `تعديل المدير ${admin.displayName}${isSelf ? " (حسابك)" : ""}` : "إضافة مدير جديد"}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="admin-form-name" className={labelCls}>اسم المدير</label>
          <input
            {...FIELDS.adminSaveAdmin.displayName}
            id="admin-form-name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="مثال: محمد"
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="admin-form-username" className={labelCls}>اسم المستخدم (للدخول)</label>
          <input
            {...FIELDS.adminSaveAdmin.username}
            id="admin-form-username"
            dir="ltr"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="username"
            className={`${inputCls} text-left`}
          />
          <p className="mt-1 text-xs text-[var(--dim)]">حروف إنجليزية وأرقام و . _ - فقط، ويمكن تغييره لاحقًا من هنا.</p>
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="admin-form-password" className={labelCls}>
            {admin ? "كلمة مرور جديدة (اتركها فارغة للإبقاء على الحالية)" : "كلمة المرور المؤقتة (6 أحرف على الأقل)"}
          </label>
          <input
            {...FIELDS.adminSaveAdmin.password}
            id="admin-form-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputCls}
          />
          {admin && password && !isSelf && (
            <p className="mt-1 text-xs font-semibold" style={{ color: "var(--error-text)" }}>
              ستكون مؤقتة: سيُنبَّه هذا المدير لتغييرها عند دخوله، وتنتهي جلساته الحالية فور الحفظ.
            </p>
          )}
        </div>
      </div>
      {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="submit" disabled={!canSave} className="btn-accent rounded-full px-7 py-3 font-bold">
          {save.isPending ? "جارٍ الحفظ…" : admin ? "حفظ التعديلات" : "إضافة المدير"}
        </button>
        <button type="button" onClick={onClose} className="glass rounded-full px-6 py-3 font-bold">
          إلغاء
        </button>
      </div>
    </form>
  );
}

function OwnPasswordForm({ token, data, onToken }: { token: string; data: AdminData; onToken: (t: string) => void }) {
  const invalidate = useInvalidate();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const changePass = useMutation({
    mutationFn: () => api.adminChangePassword({ token, current, next }),
    onSuccess: (r) => {
      onToken(r.token);
      invalidate();
      setCurrent(""); setNext(""); setConfirm(""); setError("");
      setNotice("تم تغيير كلمة مرورك بنجاح.");
    },
    onError: (e) => { setNotice(""); setError(e instanceof Error ? e.message : "تعذر تغيير كلمة المرور."); },
  });

  if (!data.currentAdmin) {
    return (
      <div className="glass-strong rounded-[2rem] p-4 sm:p-5">
        <SectionHead icon={<KeyRound size={19} />} title="كلمة مروري" hint="أنت داخل الآن بحساب صاحب الموقع" />
        <p className="text-sm leading-relaxed text-[var(--dim)]">
          لتغيير كلمة مرور أي مدير، عدّل حسابه من قائمة «مديرو لوحة التحكم» أعلاه.
          أو سجّل الخروج وادخل باسم مستخدم المدير وكلمة مروره لتغييرها بنفسه من هنا.
        </p>
      </div>
    );
  }

  const mustChange = data.currentAdmin.mustChangePassword;

  return (
    <form
      className="glass-strong rounded-[2rem] p-4 sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (next !== confirm) { setNotice(""); setError("كلمة المرور الجديدة وتأكيدها غير متطابقين."); return; }
        setError("");
        changePass.mutate();
      }}
    >
      <SectionHead
        icon={<KeyRound size={19} />}
        title="تغيير كلمة مروري"
        hint={`حسابك: ${data.currentAdmin.displayName} (@${data.currentAdmin.username})`}
      />
      {mustChange && (
        <p role="alert" className="mb-3 flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-sm font-bold" style={{ background: "var(--error-bg)", color: "var(--error-text)" }}>
          <ShieldAlert size={18} className="flex-none" />
          كلمة مرورك الحالية مؤقتة. غيّرها فورًا الآن لحماية لوحة التحكم.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="pass-current" className={labelCls}>كلمة المرور الحالية</label>
          <input {...FIELDS.adminChangePassword.current} id="pass-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="pass-next" className={labelCls}>كلمة المرور الجديدة (6 أحرف على الأقل)</label>
          <input {...FIELDS.adminChangePassword.next} id="pass-next" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="pass-confirm" className={labelCls}>تأكيد كلمة المرور الجديدة</label>
          <input id="pass-confirm" type="password" autoComplete="new-password" maxLength={100} value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputCls} />
        </div>
      </div>
      {notice && <div className="mt-3"><Notice>{notice}</Notice></div>}
      {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
      <button
        type="submit"
        disabled={changePass.isPending || !current || next.length < 6 || !confirm}
        className="btn-accent mt-4 rounded-full px-7 py-3 font-bold"
      >
        {changePass.isPending ? "جارٍ الحفظ…" : "تغيير كلمة مروري"}
      </button>
    </form>
  );
}
