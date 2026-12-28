import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  BadgeCheck, Bike, BookOpen, Check, ChefHat, ChevronDown, ChevronLeft, ChevronRight, Clock, Eye, Flame, Globe, Heart, HelpCircle, Home, Info, LayoutGrid, MapPin, MessageCircle, Minus, Moon, Navigation,
  Menu, MoveHorizontal, Pause, Phone, Play, Plus, Scale, Search, Send, ShieldCheck, ShoppingBasket, Sparkles, Star, Store, Sun, Target, Trash2, UtensilsCrossed, X,
} from "lucide-react";
import { api } from "./api";
import logoUrl from "./assets/logo.png";
import heroUrl from "./assets/hero.jpg";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();
import { PRODUCT_BG, Price, categoryImage, formatPrice, inputCls, itemImage, labelCls, waNumber, type MenuItem, type ProductBg, type Settings } from "./ui";
import { Admin } from "./Admin";
import { applySeo } from "./seo";
import {
  LANGS, STRINGS, categoryName, fmt, itemDesc, itemName, itemSearchText, langDir, settingsText,
  type Lang, type Strings,
} from "./i18n";

type Cart = Record<number, number>;
type Theme = "dark" | "light";
type SectionKey = "popular" | "all" | "fav" | number;

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function initialLang(): Lang | null {
  const stored = load<string | null>("zad-lang", null);
  return LANGS.some((l) => l.code === stored) ? (stored as Lang) : null;
}

function initialTheme(): Theme {
  const stored = load<string | null>("zad-theme", null);
  return stored === "dark" || stored === "light" ? stored : "light";
}

type Page = "home" | "items" | "about" | "contact";

// ---------- «من نحن» scroll life ----------
// Reveal-on-scroll, animated counters, and a sticky section bar, so
// moving between the About sections (تعريف، رؤيتنا، رسالتنا، قيمنا،
// قصتنا…) feels alive on the phone. Everything is transform/opacity
// only, reveals once and never hides again (no rebound when
// scrolling back up), and prefers-reduced-motion turns it all off
// (theme.css plus the checks below).
function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Fades/rises its content in the first time it enters the viewport. */
function Reveal({
  children, className = "", delay = 0, from = "up", id,
}: {
  children: ReactNode;
  className?: string;
  /** Stagger delay in ms for cards in a group. */
  delay?: number;
  from?: "up" | "start" | "end";
  id?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || shown) return;
    if (prefersReducedMotion() || typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -6% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shown]);
  return (
    <div
      ref={ref}
      id={id}
      className={`reveal ${from === "start" ? "reveal-start" : from === "end" ? "reveal-end" : ""} ${shown ? "reveal-in" : ""} ${className}`}
      style={{ "--reveal-delay": `${delay}ms` } as CSSProperties}
    >
      {children}
    </div>
  );
}

/** Counts up to its value the first time it scrolls into view. */
function CountUp({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion() || typeof IntersectionObserver === "undefined") {
      setDisplay(value);
      return;
    }
    let raf = 0;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        const duration = 1100;
        // The first frame's own timestamp is the start: never mix
        // clocks (performance.now vs the rAF timestamp can disagree
        // in embedded webviews, which sent the count wildly
        // negative), and clamp progress so the number can only
        // travel from 0 to its value.
        let start: number | null = null;
        const tick = (now: number) => {
          if (start === null) start = now;
          const p = Math.max(0, Math.min(1, (now - start) / duration));
          // Ease-out cubic: fast start, gentle landing on the number.
          setDisplay(value * (1 - Math.pow(1 - p, 3)));
          if (p < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value]);
  return (
    <span ref={ref} className="tabular-nums">
      {display.toFixed(decimals)}
    </span>
  );
}

/**
 * Sticky glass section bar for «من نحن»: chips for each section, the
 * current one highlighted as the visitor scrolls (scrollspy with
 * hysteresis, like the items page, so the highlight moves section by
 * section without bouncing), a gold hairline filling with progress
 * through the sections, and tap-to-jump with smooth scrolling. The
 * bar itself only ever scrolls horizontally to keep the active chip
 * visible — it never scrolls the page.
 */
function AboutNav({ sections, ariaLabel }: { sections: { id: string; label: string }[]; ariaLabel: string }) {
  const [active, setActive] = useState(sections[0]?.id ?? "");
  const barRef = useRef<HTMLElement>(null);
  const progressRef = useRef<HTMLSpanElement>(null);
  const chipRefs = useRef(new Map<string, HTMLButtonElement>());
  // While a tap-jump smooth-scrolls, scrollspy stays out of the way
  // until scrolling settles, so the highlight does not bounce back
  // through the sections in between.
  const jumpRef = useRef<{ id: string; until: number } | null>(null);
  const idsKey = sections.map((s) => s.id).join(",");

  useEffect(() => {
    const ids = idsKey.split(",");
    // Sections carry scroll-mt-24 (96px) under this sticky bar; a
    // section becomes active once its top passes just below it.
    const ACTIVATION = 128;
    const HYSTERESIS = 28;
    let raf = 0;
    let idleTimer = 0;
    const compute = () => {
      raf = 0;
      const els = ids
        .map((id) => document.getElementById(`about-${id}`))
        .filter((el): el is HTMLElement => !!el);
      if (els.length === 0) return;
      const first = els[0];
      const last = els[els.length - 1];
      if (first && last && progressRef.current) {
        const span = last.getBoundingClientRect().top - first.getBoundingClientRect().top;
        const done = ACTIVATION - first.getBoundingClientRect().top;
        const progress = span > 0 ? Math.min(1, Math.max(0, done / span)) : 0;
        progressRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;
      }
      const jump = jumpRef.current;
      if (jump) {
        const target = document.getElementById(`about-${jump.id}`);
        const reached = !!target && Math.abs(target.getBoundingClientRect().top - 96) <= 12;
        if (!reached && Date.now() < jump.until) return;
        jumpRef.current = null;
      }
      let candidate: string | null = null;
      for (const el of els) {
        if (el.getBoundingClientRect().top <= ACTIVATION) candidate = el.id.replace("about-", "");
        else break;
      }
      if (candidate === null) return;
      const next = candidate;
      setActive((prev) => {
        if (prev === next) return prev;
        // Moving back up: hand over only once the current section
        // has clearly left the activation line (no boundary bounce).
        if (ids.indexOf(prev) > ids.indexOf(next)) {
          const prevEl = document.getElementById(`about-${prev}`);
          if (prevEl && prevEl.getBoundingClientRect().top <= ACTIVATION + HYSTERESIS) return prev;
        }
        return next;
      });
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(compute);
    };
    const onScroll = (e: Event) => {
      const target = e.target;
      const isPage =
        target === document ||
        target === window ||
        (target instanceof HTMLElement &&
          target.clientHeight > window.innerHeight * 0.5 &&
          target.scrollHeight > target.clientHeight);
      if (!isPage) return;
      schedule();
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        if (jumpRef.current) {
          jumpRef.current = null;
          schedule();
        }
      }, 220);
    };
    const cancelJump = () => {
      if (jumpRef.current) {
        jumpRef.current = null;
        schedule();
      }
    };
    schedule();
    document.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("wheel", cancelJump, { passive: true });
    window.addEventListener("touchstart", cancelJump, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(idleTimer);
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", schedule);
      window.removeEventListener("wheel", cancelJump);
      window.removeEventListener("touchstart", cancelJump);
    };
  }, [idsKey]);

  // Glide the bar sideways only when the active chip would leave the
  // visible strip; a fully visible chip never moves the bar.
  useEffect(() => {
    const bar = barRef.current;
    const chipEl = chipRefs.current.get(active);
    if (!bar || !chipEl) return;
    const barRect = bar.getBoundingClientRect();
    const chipRect = chipEl.getBoundingClientRect();
    const margin = 16;
    if (chipRect.left >= barRect.left + margin && chipRect.right <= barRect.right - margin) return;
    const delta = chipRect.left + chipRect.width / 2 - (barRect.left + barRect.width / 2);
    bar.scrollBy({ left: delta, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [active]);

  const jumpTo = (id: string) => {
    jumpRef.current = { id, until: Date.now() + 4000 };
    setActive(id);
    document
      .getElementById(`about-${id}`)
      ?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  };

  return (
    <div className="sticky top-safe-offset-3 z-30">
      <nav
        ref={barRef}
        aria-label={ariaLabel}
        className="about-nav no-scrollbar flex gap-1 overflow-x-auto rounded-full p-1.5"
      >
        {sections.map((section) => (
          <button
            key={section.id}
            type="button"
            ref={(el) => {
              if (el) chipRefs.current.set(section.id, el);
            }}
            onClick={() => jumpTo(section.id)}
            aria-pressed={active === section.id}
            aria-label={section.label}
            className={`about-chip flex-none rounded-full px-4 py-2 text-sm font-bold ${
              active === section.id ? "about-chip-active" : "text-[var(--dim)]"
            }`}
          >
            {section.label}
          </button>
        ))}
      </nav>
      <span ref={progressRef} className="about-progress" aria-hidden="true" />
    </div>
  );
}

function viewFromHash(): Page | "admin" {
  if (window.location.hash === "#admin") return "admin";
  if (window.location.hash === "#items" || window.location.hash === "#menu") return "items";
  if (window.location.hash === "#about") return "about";
  if (window.location.hash === "#contact") return "contact";
  return "home";
}

export function App() {
  const site = useQuery({ queryKey: ["site"], queryFn: () => api.getSite({}) });
  // The control panel opens at #admin (no visible button in the
  // customer UI) and stays noindex.
  const [view, setView] = useState<Page | "admin">(viewFromHash);
  const [lang, setLang] = useState<Lang>(() => initialLang() ?? "ar");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  // The drawer is only in the DOM while open (or sliding shut) on
  // phones, and always on wide screens where it is pinned open.
  const [sidebarClosing, setSidebarClosing] = useState(false);
  const [wideScreen, setWideScreen] = useState(
    () => window.matchMedia?.("(min-width: 1024px)").matches ?? false,
  );
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = () => setWideScreen(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const closeSidebar = () => {
    if (!sidebarOpen) return;
    setSidebarOpen(false);
    setSidebarClosing(true);
    window.setTimeout(() => setSidebarClosing(false), 340);
  };
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [cart, setCart] = useState<Cart>(() => load("zad-cart", {}));
  const [favorites, setFavorites] = useState<number[]>(() => load("zad-favorites", []));
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "fav">("all");
  const [activeSection, setActiveSection] = useState<SectionKey>("popular");
  const [cartOpen, setCartOpen] = useState(false);
  const [cartBounce, setCartBounce] = useState(0);
  // «الأكثر طلبًا» marquee: click toggles pause; hover/focus pause and
  // drag-to-scrub live in ItemMarquee.
  const [marqueePaused, setMarqueePaused] = useState(false);
  // The bottom menu button turns frosted-glass once the page is
  // scrolled, so the product sections passing under it stay visible.
  const [scrolled, setScrolled] = useState(false);
  // Mobile bottom tabs react to scrolling: scrolling down compacts
  // the bar (labels fold away, glass turns more translucent) so it
  // covers less of the products; scrolling back up — or returning
  // near the top — expands it again. A gold progress hairline on
  // the bar tracks how far down the page the visitor is; it is
  // updated straight on the DOM node so scrolling never re-renders.
  const [navCompact, setNavCompact] = useState(false);
  const navProgressRef = useRef<HTMLSpanElement>(null);
  // Ripple + icon pop on the tapped bottom tab.
  const [tabTap, setTabTap] = useState<{ page: Page; nonce: number } | null>(null);
  useEffect(() => {
    // The page scrolls inside the shell's root container, not the
    // window, so listen in the capture phase and read whichever
    // full-height scroller actually moved (small inner strips like
    // the category bar are ignored by the height check).
    const readScroll = (target: EventTarget | null): { y: number; max: number } | null => {
      if (target === document || target === window) {
        const el = document.documentElement;
        return { y: window.scrollY || el.scrollTop, max: el.scrollHeight - el.clientHeight };
      }
      if (
        target instanceof HTMLElement &&
        target.clientHeight > window.innerHeight * 0.5 &&
        target.scrollHeight > target.clientHeight
      )
        return { y: target.scrollTop, max: target.scrollHeight - target.clientHeight };
      return null;
    };
    let lastY = 0;
    let compact = false;
    const apply = (y: number, max: number) => {
      setScrolled(y > 24);
      const progress = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
      if (navProgressRef.current)
        navProgressRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;
      const delta = y - lastY;
      // Only react to a deliberate scroll, not jitter: fold away on
      // the way down past the hero, unfold on the way back up.
      if (y < 90) compact = false;
      else if (delta > 6 && y > 160) compact = true;
      else if (delta < -6) compact = false;
      setNavCompact((prev) => (prev === compact ? prev : compact));
      lastY = y;
    };
    const onScroll = (e: Event) => {
      const s = readScroll(e.target);
      if (s) apply(s.y, s.max);
    };
    const root = document.querySelector<HTMLElement>(".hatch-space-root");
    if (root) apply(root.scrollTop, root.scrollHeight - root.clientHeight);
    else apply(window.scrollY, document.documentElement.scrollHeight - document.documentElement.clientHeight);
    document.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, []);
  const sectionRefs = useRef(new Map<string, HTMLElement>());
  // While a click-jump smooth-scrolls, scrollspy must not fight it:
  // the jump stays in charge until its target is reached, scrolling
  // settles, the visitor grabs the page, or a generous deadline
  // passes (a long jump takes longer than any fixed pause, and
  // resuming mid-flight made the highlight — and the category bar —
  // bounce back through the sections in between).
  const jumpRef = useRef<{ key: SectionKey; until: number } | null>(null);
  const chipRefs = useRef(new Map<string, HTMLButtonElement>());
  const categoryBarRef = useRef<HTMLElement>(null);

  const t = STRINGS[lang];

  useEffect(() => {
    // Each page is its own view with its own hash (#about, #contact, …);
    // hashchange covers edited links, popstate covers back/forward.
    const onHashChange = () => setView(viewFromHash());
    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("popstate", onHashChange);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener("popstate", onHashChange);
    };
  }, []);

  // Leaves the panel to the home page, or straight to a page the owner
  // wants to preview from its control-panel tab («من نحن» / «اتصل بنا»).
  const backToSite = (page: Page = "home") => {
    const hash = page === "home" ? "" : `#${page}`;
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${hash}`);
    setView(page);
    window.scrollTo({ top: 0 });
  };

  // Page navigation (الرئيسية / الأصناف / من نحن / اتصل بنا): each page
  // is a separate view with its own shareable hash.
  const goPage = (page: Page, scrollTop = true) => {
    const hash = page === "home" ? "" : `#${page}`;
    if (window.location.hash !== hash)
      window.history.pushState(null, "", `${window.location.pathname}${window.location.search}${hash}`);
    setView(page);
    closeSidebar();
    if (scrollTop) window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // No visible manager button in the customer UI (removed at the
  // owner's request before publishing); the control panel itself
  // still opens through its #admin route with the same sign-in.

  useEffect(() => localStorage.setItem("zad-cart", JSON.stringify(cart)), [cart]);
  useEffect(() => localStorage.setItem("zad-favorites", JSON.stringify(favorites)), [favorites]);
  useEffect(() => {
    if (view === "admin") {
      // The control panel must never be indexed (pre-publish duty).
      document.head
        .querySelector('meta[name="robots"]')
        ?.setAttribute("content", "noindex, nofollow");
    } else if (site.data) {
      applySeo(site.data, heroUrl);
      if (view === "items" || view === "about" || view === "contact") {
        const label =
          view === "items" ? STRINGS[lang].navItems : view === "about" ? STRINGS[lang].navAbout : STRINGS[lang].navContact;
        document.title = `${label} | ${settingsText(site.data.settings.restaurantName, lang)}`;
      }
    }
  }, [site.data, view, lang]);

  // Escape closes the cart, then the side menu drawer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (cartOpen) setCartOpen(false);
      else if (sidebarOpen) closeSidebar();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sidebarOpen, cartOpen]);

  // Language: direction + lang attribute drive layout and typeface.
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = langDir(lang);
  }, [lang]);

  // Theme: data-theme on <html>, remembered for the next visit.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("zad-theme", JSON.stringify(theme));
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0d2916" : "#fdf4e3");
    document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", theme);
  }, [theme]);

  const chooseLang = (code: Lang) => {
    setLang(code);
    localStorage.setItem("zad-lang", JSON.stringify(code));
  };

  const data = site.data;
  const itemsById = useMemo(() => new Map((data?.items ?? []).map((i) => [i.id, i])), [data]);
  const cartLines = useMemo(
    () =>
      Object.entries(cart)
        .map(([id, qty]) => ({ item: itemsById.get(Number(id)), qty }))
        .filter((l): l is { item: MenuItem; qty: number } => !!l.item && l.qty > 0),
    [cart, itemsById],
  );
  const cartCount = cartLines.reduce((s, l) => s + l.qty, 0);
  const subtotal = cartLines.reduce((s, l) => s + l.item.price * l.qty, 0);

  const setQty = (id: number, qty: number) =>
    setCart((c) => {
      const next = { ...c };
      if (qty <= 0) delete next[id];
      else next[id] = Math.min(qty, 99);
      return next;
    });

  const addToCart = (id: number, qty: number) => {
    setQty(id, qty);
    setCartBounce((n) => n + 1);
  };

  const toggleFav = (id: number) =>
    setFavorites((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));

  // Scrollspy: highlight the section currently under the floating
  // bar. This is computed from section positions on scroll (rAF
  // throttled) rather than IntersectionObserver entries: the active
  // section is simply the last one whose top has passed under the
  // bar, so scrolling down moves the highlight monotonically from
  // category to category — no flickering back and forth between
  // sections, and no dead band where the highlight lags behind. A
  // small hysteresis on the way back up keeps momentum/overscroll
  // at a boundary from bouncing the highlight between two sections.
  useEffect(() => {
    if (view !== "items" || !data || filter !== "all" || search.trim()) return;
    // Sections pass under the sticky bar (scroll-mt-36 = 144px);
    // a section becomes active once its top reaches just below it.
    const ACTIVATION = 168;
    const HYSTERESIS = 28;
    const keys: SectionKey[] = ["popular", ...data.categories.map((c) => c.id)];
    const sectionEl = (key: SectionKey) => {
      const el = sectionRefs.current.get(String(key));
      return el?.isConnected ? el : null;
    };
    let raf = 0;
    let idleTimer = 0;
    const compute = () => {
      raf = 0;
      const jump = jumpRef.current;
      if (jump) {
        const target = jump.key === "all" ? null : sectionEl(jump.key);
        const root = document.querySelector<HTMLElement>(".hatch-space-root");
        const pageY = Math.max(window.scrollY, root?.scrollTop ?? 0);
        const reached =
          jump.key === "all"
            ? pageY <= 8
            : !!target && Math.abs(target.getBoundingClientRect().top - 144) <= 10;
        if (!reached && Date.now() < jump.until) return;
        jumpRef.current = null;
      }
      let candidate: SectionKey | null = null;
      for (const key of keys) {
        const el = sectionEl(key);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= ACTIVATION) candidate = key;
        else break;
      }
      // Above the first section (page top) keep the current
      // highlight — e.g. «الكل» after jumping back to the top.
      if (candidate === null) return;
      const next = candidate;
      setActiveSection((prev) => {
        if (prev === next) return prev;
        const prevIndex = keys.indexOf(prev);
        const nextIndex = keys.indexOf(next);
        if (prevIndex > nextIndex) {
          // Moving back up: only hand over once the current section
          // has clearly left the activation line.
          const prevEl = sectionEl(prev);
          if (prevEl && prevEl.getBoundingClientRect().top <= ACTIVATION + HYSTERESIS) return prev;
        }
        return next;
      });
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(compute);
    };
    const onScroll = (e: Event) => {
      // Only the full-height page scroller counts; the category
      // bar's own horizontal scrolling must not retrigger this.
      const target = e.target;
      const isPage =
        target === document ||
        target === window ||
        (target instanceof HTMLElement &&
          target.clientHeight > window.innerHeight * 0.5 &&
          target.scrollHeight > target.clientHeight);
      if (!isPage) return;
      schedule();
      // A click-jump ends once scrolling settles, even when the
      // target section can never reach the top (short last section).
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        if (jumpRef.current) {
          jumpRef.current = null;
          schedule();
        }
      }, 200);
    };
    // Grabbing the page mid-jump hands control back to scrollspy.
    const cancelJump = () => {
      if (jumpRef.current) {
        jumpRef.current = null;
        schedule();
      }
    };
    schedule();
    document.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("wheel", cancelJump, { passive: true });
    window.addEventListener("touchstart", cancelJump, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(idleTimer);
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", schedule);
      window.removeEventListener("wheel", cancelJump);
      window.removeEventListener("touchstart", cancelJump);
    };
  }, [view, data, filter, search]);

  // Keep the active category circle visible inside the floating bar
  // by scrolling the bar itself horizontally — never scrollIntoView
  // on the chip, which also scrolls the page vertically and made
  // the page rebound while scrolling down through the categories.
  // A chip that is already fully visible does not move the bar at
  // all, so the bar only glides when the active category would
  // otherwise leave the visible strip.
  useEffect(() => {
    if (view !== "items") return;
    const bar = categoryBarRef.current;
    const chipEl = chipRefs.current.get(String(activeSection));
    if (!bar || !chipEl) return;
    const barRect = bar.getBoundingClientRect();
    const chipRect = chipEl.getBoundingClientRect();
    const margin = 16;
    if (chipRect.left >= barRect.left + margin && chipRect.right <= barRect.right - margin) return;
    const delta = chipRect.left + chipRect.width / 2 - (barRect.left + barRect.width / 2);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bar.scrollBy({ left: delta, behavior: reduced ? "auto" : "smooth" });
  }, [activeSection, view]);

  if (view === "admin")
    return (
      <div dir="rtl" lang="ar" style={{ fontFamily: '"IBM Plex Sans Arabic", "Segoe UI", Tahoma, system-ui, sans-serif' }}>
        <div className="ambient-bg" aria-hidden="true" />
        <Admin onBack={backToSite} />
      </div>
    );

  if (site.isPending)
    return (
      <div className="flex min-h-screen items-center justify-center text-[var(--dim)]">
        <div className="ambient-bg" aria-hidden="true" />
        {t.loading}
      </div>
    );
  if (site.error || !data)
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="ambient-bg" aria-hidden="true" />
        <p>{t.loadError}</p>
        <button type="button" onClick={() => site.refetch()} className="rounded-full bg-[var(--accent)] px-5 py-2 font-semibold text-[var(--on-accent)]">
          {t.retry}
        </button>
      </div>
    );

  const s = data.settings;
  const restaurantName = settingsText(s.restaurantName, lang);
  const q = search.trim().toLowerCase();
  const visibleItems = data.items.filter((i) => {
    if (filter === "fav" && !favorites.includes(i.id)) return false;
    if (q && !itemSearchText(i).includes(q)) return false;
    return true;
  });
  const grouped = data.categories
    .map((cat) => ({ cat, items: visibleItems.filter((i) => i.categoryId === cat.id) }))
    .filter((g) => g.items.length > 0);
  const popularItems = data.popular.itemIds
    .map((id) => itemsById.get(id))
    .filter((i): i is MenuItem => !!i);
  const showPopular = popularItems.length > 0 && !q && filter === "all";
  // Card display is chosen per category in the panel (static grid, a
  // moving strip right-to-left or left-to-right, or the circular
  // coverflow). A category left on "inherit" follows the global menu
  // template from the settings — the previous behavior: "default" is
  // the static grid, "motion" a moving strip like «الأكثر طلبًا» in
  // the global direction. Search and favorites always use the static
  // grid so results stay put and easy to scan.
  const browsing = !q && filter === "all";
  const stripDirection = (index: number): 1 | -1 =>
    s.menuMotionDirection === "left" ? -1 : s.menuMotionDirection === "alternate" && index % 2 === 1 ? -1 : 1;
  type CategoryDisplay =
    | { kind: "grid" }
    | { kind: "strip"; direction: 1 | -1 }
    | { kind: "coverflow" };
  const categoryDisplay = (cat: (typeof data.categories)[number], index: number): CategoryDisplay => {
    if (!browsing) return { kind: "grid" };
    switch (cat.displayStyle) {
      case "grid":
        return { kind: "grid" };
      // Cards travel from the far right to the far left (direction -1
      // in ItemMarquee terms), or the reverse.
      case "right-to-left":
        return { kind: "strip", direction: -1 };
      case "left-to-right":
        return { kind: "strip", direction: 1 };
      case "coverflow":
        return { kind: "coverflow" };
      default:
        return s.menuTemplate === "motion"
          ? { kind: "strip", direction: stripDirection(index) }
          : { kind: "grid" };
    }
  };

  // «من نحن» / «اتصل بنا» wording comes from the control panel (per
  // language); an empty saved text falls back to the built-in
  // translation, so both pages always render complete.
  const pt = (section: "about" | "contact", key: string, fallback: string): string => {
    const fields = data.pages[section] as Record<string, Partial<Record<Lang, string>>>;
    const saved = fields[key]?.[lang]?.trim();
    return saved || fallback;
  };
  // Signature dishes picked in the panel for «من نحن»; until the owner
  // picks any, the most-ordered items stand in.
  const signatureItems = data.pages.signatureItemIds
    .map((id) => itemsById.get(id))
    .filter((i): i is MenuItem => !!i);
  const aboutSignatureItems = signatureItems.length > 0 ? signatureItems : popularItems;

  const scrollBehavior = (): ScrollBehavior =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

  const scrollToSection = (key: string) => {
    requestAnimationFrame(() =>
      setTimeout(
        () => sectionRefs.current.get(key)?.scrollIntoView({ behavior: scrollBehavior(), block: "start" }),
        30,
      ),
    );
  };

  const jumpTo = (key: SectionKey) => {
    jumpRef.current = { key, until: Date.now() + 4000 };
    setActiveSection(key);
    if (key === "all") {
      setFilter("all");
      setSearch("");
      // The page scrolls inside the shell's root container, so
      // scroll that (and the window, where it is the scroller).
      document
        .querySelector<HTMLElement>(".hatch-space-root")
        ?.scrollTo({ top: 0, behavior: scrollBehavior() });
      window.scrollTo({ top: 0, behavior: scrollBehavior() });
    } else if (key === "fav") {
      setFilter("fav");
      setSearch("");
      scrollToSection("menu-start");
    } else if (key === "popular") {
      setFilter("all");
      setSearch("");
      scrollToSection("popular");
    } else {
      setFilter("all");
      setSearch("");
      scrollToSection(String(key));
    }
  };

  const cardProps = (item: MenuItem) => ({
    item,
    lang,
    t,
    productBg: s.productBg,
    categoryName: (() => {
      const cat = data.categories.find((c) => c.id === item.categoryId);
      return cat ? categoryName(cat, lang) : "";
    })(),
    qty: cart[item.id] ?? 0,
    fav: favorites.includes(item.id),
    onQty: (n: number) => (n > (cart[item.id] ?? 0) ? addToCart(item.id, n) : setQty(item.id, n)),
    onFav: () => toggleFav(item.id),
  });

  const chip = (key: SectionKey, label: string, circle: ReactNode) => (
    <button
      key={String(key)}
      type="button"
      ref={(el) => {
        if (el) chipRefs.current.set(String(key), el);
      }}
      onClick={() => jumpTo(key)}
      aria-pressed={activeSection === key}
      aria-label={label}
      className="flex w-[72px] flex-none flex-col items-center gap-1 py-1"
    >
      <span
        className={`block h-[52px] w-[52px] overflow-hidden rounded-full transition-transform duration-300 ${
          activeSection === key
            ? "scale-110 shadow-[0_8px_20px_var(--accent-shadow)] ring-[3px] ring-[var(--accent)]"
            : "ring-1 ring-[var(--glass-border)]"
        }`}
      >
        {circle}
      </span>
      <span
        className={`category-label h-10 w-full text-center text-[10.5px] leading-[13px] line-clamp-3 ${
          activeSection === key ? "font-extrabold text-[var(--accent)]" : "font-bold text-[var(--text)]"
        }`}
      >
        {label}
      </span>
    </button>
  );


  // From the home/about pages, a category tile opens the items page at
  // that category's section.
  const goCategory = (id: number) => {
    setFilter("all");
    setSearch("");
    jumpRef.current = { key: id, until: Date.now() + 4000 };
    setActiveSection(id);
    if (view !== "items") {
      goPage("items", false);
      setTimeout(() => scrollToSection(String(id)), 200);
    } else scrollToSection(String(id));
  };

  // The side-menu button sits fixed at the bottom-right on phones
  // (owner's request), above the mobile bottom tabs and opposite the
  // cart, so it never meets the sticky meal-category buttons at the
  // top. At the top of the page it is solid; once the visitor
  // scrolls down over the product sections it turns frosted glass —
  // translucent with a backdrop blur — so whatever passes behind it
  // stays visible instead of being hidden under a solid disc. The
  // cart stays fixed at the bottom-left — above the mobile bottom
  // tabs so the two never overlap — and only appears once the
  // visitor has added products. On wide screens the sidebar is
  // pinned open so the menu button is not needed; the cart stays at
  // the bottom-left of the content (theme.css offsets it past the
  // pinned sidebar in LTR, where the sidebar sits on the left).
  const fixedControls = (
    <>
      <button
        type="button"
        aria-label={t.openMenu}
        aria-expanded={sidebarOpen}
        onClick={() => setSidebarOpen(true)}
        className={`menu-fab fixed bottom-safe-offset-24 z-40 flex h-12 w-12 flex-none items-center justify-center rounded-full transition-transform duration-150 hover:-translate-y-0.5 active:scale-95 lg:hidden ${scrolled ? "menu-fab-glass" : ""}`}
      >
        <Menu size={23} />
      </button>
      {cartCount > 0 && !cartOpen && (
        <button
          key={cartBounce}
          type="button"
          aria-label={`${t.viewCart} (${cartCount})`}
          onClick={() => setCartOpen(true)}
          className={`floating-cart fixed bottom-safe-offset-24 z-40 flex h-14 items-center gap-2 rounded-full bg-[var(--gold-bright)] px-5 font-bold text-[var(--on-gold)] shadow-[0_12px_32px_rgba(238,176,46,.5)] ring-1 ring-[rgba(22,63,30,.14)] transition-transform duration-150 hover:-translate-y-0.5 active:scale-95 lg:bottom-safe-offset-4 ${cartBounce > 0 ? "cart-bounce" : "pop-in"}`}
        >
          <ShoppingBasket size={22} className="flex-none" />
          <span>{t.viewCart}</span>
          <span className="flex h-6 min-w-6 flex-none items-center justify-center rounded-full bg-[#163f1e] px-1.5 text-xs font-bold text-[#fffdf8]">
            {cartCount}
          </span>
          <Price value={subtotal} sarLabel={t.sarFull} />
        </button>
      )}
    </>
  );

  // The open/closed badge sits on the left in Arabic (RTL).
  const headerControls = (
    <div className="flex h-11 items-center justify-start gap-2 rtl:justify-end">
      <span
        className="flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold backdrop-blur"
        style={{
          background: s.isOpen ? "var(--ok-bg)" : "var(--closed-bg)",
          color: s.isOpen ? "var(--ok-text)" : "var(--closed-text)",
        }}
      >
        <span className={`h-2 w-2 rounded-full ${s.isOpen ? "bg-[#3fae5a]" : "bg-[#e0654f]"}`} />
        {s.isOpen ? t.openNow : t.closedNow}
      </span>
    </div>
  );

  // Compact deep-green header for the items/about pages (the home page keeps
  // the wide hero photo).
  const compactHeader = (
    <header className="rounded-b-[2rem] bg-gradient-to-b from-[#184820] to-[#0d2916] text-white shadow-lg">
      <div className="pt-safe">
        <div className="mx-auto max-w-5xl px-4 py-3">
          {headerControls}
          <div className="mt-1 flex items-center gap-3 pb-2">
            <img src={logoUrl} alt={fmt(t.logoAlt, { name: restaurantName })} width={52} height={52} className="h-[52px] w-[52px] flex-none rounded-full bg-[#fffdf8] object-cover ring-[3px] ring-[var(--accent)]" />
            <div className="min-w-0">
              <p className="truncate text-lg font-bold leading-tight">{restaurantName}</p>
              <p className="truncate text-[11px] text-[#f5e0b3] sm:text-xs">{settingsText(s.tagline, lang)}</p>
            </div>
          </div>
        </div>
      </div>
    </header>
  );

  // Home page: menu categories as tiles into the items page, plus an
  // about teaser.
  const categoriesSection = (
    <section className="pt-7" aria-label={t.categoriesTitle}>
      <SectionTitle icon={<LayoutGrid size={20} className="text-[var(--accent)]" />} title={t.categoriesTitle} />
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
        {data.categories.map((cat) => {
          const img = categoryImage(cat, data.items);
          const count = data.items.filter((i) => i.categoryId === cat.id).length;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => goCategory(cat.id)}
              aria-label={`${categoryName(cat, lang)} — ${fmt(t.itemsCount, { count })}`}
              className="glass-card rounded-[1.5rem] p-2 text-center"
            >
              {img ? (
                <img src={img} alt="" width={800} height={800} loading="lazy" decoding="async" className="h-20 w-full rounded-[1.1rem] bg-[#133b1c] object-contain sm:h-24" />
              ) : (
                <span className="flex h-20 w-full items-center justify-center rounded-[1.1rem] bg-[var(--surface-alt)] text-[var(--accent)] sm:h-24"><LayoutGrid size={28} /></span>
              )}
              <span className="mt-2 block h-10 text-[13px] font-bold leading-5 line-clamp-2">{categoryName(cat, lang)}</span>
              <span className="block text-[11px] text-[var(--dim)]">{fmt(t.itemsCount, { count })}</span>
            </button>
          );
        })}
      </div>
      <button type="button" onClick={() => goPage("items")} className="btn-accent mt-5 flex w-full items-center justify-center gap-2 rounded-full py-3.5 font-bold">
        <UtensilsCrossed size={18} /> {t.browseItems}
      </button>
      {/* «من نحن» and «اتصل بنا» are separate pages; each gets its own
          entry card here instead of sharing one. */}
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button type="button" onClick={() => goPage("about")} className="glass-card flex items-start gap-4 rounded-[1.75rem] p-5 text-start">
          <img src={logoUrl} alt={fmt(t.logoAlt, { name: restaurantName })} width={56} height={56} loading="lazy" decoding="async" className="h-14 w-14 flex-none rounded-full bg-[#fffdf8] object-cover ring-2 ring-[var(--gold)]" />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 font-bold"><Info size={17} className="text-[var(--accent)]" /> {t.navAbout}</span>
            <span className="mt-1 block text-sm leading-relaxed text-[var(--dim)] line-clamp-3">
              {fmt(pt("about", "intro", t.aboutText), { items: data.items.length, categories: data.categories.length })}
            </span>
          </span>
        </button>
        <button type="button" onClick={() => goPage("contact")} className="glass-card flex items-start gap-4 rounded-[1.75rem] p-5 text-start">
          <span className="flex h-14 w-14 flex-none items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)]"><Phone size={24} /></span>
          <span className="min-w-0">
            <span className="block font-bold">{t.navContact}</span>
            <span className="mt-1 block text-sm leading-relaxed text-[var(--dim)] line-clamp-3">{pt("contact", "intro", t.contactIntro)}</span>
            <span dir="ltr" className="mt-1 block text-sm font-bold text-[var(--accent)]">{s.phone}</span>
          </span>
        </button>
      </div>
    </section>
  );

  // About page («من نحن»): the owner-approved structure — تعريف،
  // رؤيتنا، رسالتنا، قيمنا، قصتنا — then the signature dishes and the
  // menu categories. Every text is editable per language from the
  // panel's «من نحن» tab (pt falls back to the built-in translation);
  // {items}/{categories} in a text render the live menu counts. The
  // page is alive on scroll: a sticky glass section bar tracks the
  // section being read, cards and headings reveal in staggered
  // order, the stats count up, and the logo floats in a pulsing
  // gold ring (Reveal/CountUp/AboutNav above; reduced-motion safe).
  const ratingValue = s.rating.match(/[\d.]+/)?.[0] ?? "—";
  const ratingNumber = Number.parseFloat(ratingValue);
  const aboutCounts = { items: data.items.length, categories: data.categories.length };
  const aboutHeading = (icon: ReactNode, title: string) => (
    <div>
      <h2 className="flex items-center gap-2 text-lg font-bold">
        {icon}
        {title}
      </h2>
      <span className="about-line mt-2" aria-hidden="true" />
    </div>
  );
  const aboutPage = (
    <section className="pt-3" aria-label={t.navAbout}>
      <AboutNav
        ariaLabel={t.aboutSections}
        sections={[
          { id: "intro", label: t.navAbout },
          { id: "vision", label: pt("about", "visionTitle", t.aboutVisionTitle) },
          { id: "mission", label: pt("about", "missionTitle", t.aboutMissionTitle) },
          { id: "values", label: pt("about", "whyTitle", t.whyUsTitle) },
          { id: "story", label: pt("about", "storyTitle", t.aboutStoryTitle) },
          { id: "signature", label: pt("about", "signatureTitle", t.aboutSignatureTitle) },
          { id: "categories", label: t.categoriesTitle },
        ]}
      />

      {/* تعريف */}
      <Reveal id="about-intro" className="scroll-mt-24 pt-4">
        <div className="glass relative overflow-hidden rounded-[2rem] p-6 text-center">
          <div
            className="pointer-events-none absolute -top-16 left-1/2 h-44 w-44 -translate-x-1/2 rounded-full opacity-60 blur-2xl"
            style={{ background: "radial-gradient(circle, rgba(251,200,73,.55), transparent 70%)" }}
            aria-hidden="true"
          />
          <div className="relative mx-auto w-fit">
            <span className="about-logo-ring" aria-hidden="true" />
            <img src={logoUrl} alt={fmt(t.logoAlt, { name: restaurantName })} width={88} height={88} className="about-logo relative h-[88px] w-[88px] rounded-full bg-[#fffdf8] object-cover ring-[3px] ring-[var(--accent)]" />
          </div>
          <h1 className="relative mt-3 text-2xl font-bold">{t.navAbout}</h1>
          <p className="relative mt-1 font-bold text-[var(--accent)]">{restaurantName}</p>
          <p className="relative text-sm text-[var(--dim)]">{settingsText(s.tagline, lang)}</p>
          <p className="relative mx-auto mt-4 max-w-xl text-[15px] leading-relaxed">
            {fmt(pt("about", "intro", t.aboutText), aboutCounts)}
          </p>
          <div className="relative mt-6 grid grid-cols-3 gap-3">
            {(
              [
                { value: data.categories.length, decimals: 0, label: t.statCategories, star: false },
                { value: data.items.length, decimals: 0, label: t.statItems, star: false },
                { value: ratingNumber, decimals: ratingValue.includes(".") ? 1 : 0, label: t.statRating, star: true },
              ] as const
            ).map((stat, i) => (
              <Reveal key={stat.label} delay={150 + i * 130}>
                <div className="rounded-2xl bg-[var(--surface-alt)] p-3">
                  <p className="flex items-center justify-center gap-1 text-xl font-bold text-[var(--accent)]">
                    {stat.star && <Star size={17} className="text-[var(--gold)]" fill="currentColor" />}
                    {Number.isNaN(stat.value) ? ratingValue : <CountUp value={stat.value} decimals={stat.decimals} />}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--dim)]">{stat.label}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </Reveal>

      {/* رؤيتنا / رسالتنا — slide in from opposite sides */}
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Reveal id="about-vision" from="start" className="scroll-mt-24">
          <div
            className="glass-card h-full rounded-[2rem] p-5 text-[#fffdf8]"
            style={{ background: "linear-gradient(150deg, #184820 0%, #0d2916 100%)" }}
          >
            <p className="flex items-center gap-2.5 font-bold">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-[var(--gold-bright)] text-[var(--on-gold)]">
                <Eye size={19} />
              </span>
              {pt("about", "visionTitle", t.aboutVisionTitle)}
            </p>
            <p className="mt-3 text-[15px] leading-relaxed text-[#f5e0b3]">
              {pt("about", "visionText", t.aboutVisionText)}
            </p>
          </div>
        </Reveal>
        <Reveal id="about-mission" from="end" delay={120} className="scroll-mt-24">
          <div className="glass-card h-full rounded-[2rem] p-5">
            <p className="flex items-center gap-2.5 font-bold">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)]">
                <Target size={19} />
              </span>
              {pt("about", "missionTitle", t.aboutMissionTitle)}
            </p>
            <p className="mt-3 text-[15px] leading-relaxed text-[var(--dim)]">
              {pt("about", "missionText", t.aboutMissionText)}
            </p>
          </div>
        </Reveal>
      </div>

      {/* قيمنا */}
      <div id="about-values" className="scroll-mt-24 pt-7">
        <Reveal>
          {aboutHeading(
            <BadgeCheck size={19} className="text-[var(--accent)]" />,
            pt("about", "whyTitle", t.whyUsTitle),
          )}
        </Reveal>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(
            [
              [ChefHat, pt("about", "why1Title", t.why1Title), pt("about", "why1Text", t.why1Text)],
              [BadgeCheck, pt("about", "why2Title", t.why2Title), pt("about", "why2Text", t.why2Text)],
              [ShieldCheck, pt("about", "why3Title", t.why3Title), pt("about", "why3Text", t.why3Text)],
              [Scale, pt("about", "why4Title", t.why4Title), pt("about", "why4Text", t.why4Text)],
              [Heart, pt("about", "why5Title", t.why5Title), pt("about", "why5Text", t.why5Text)],
            ] as const
          ).map(([Icon, title, text], i) => (
            <Reveal
              key={title}
              from={i % 2 === 0 ? "start" : "end"}
              delay={(i % 3) * 110}
              className={i === 4 ? "sm:col-span-2 lg:col-span-1" : ""}
            >
              <div className="glass-card h-full rounded-[1.75rem] p-4">
                <p className="flex items-center gap-2 font-bold">
                  <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[var(--surface-alt)] text-[var(--accent)]"><Icon size={18} /></span>
                  {title}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">{text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>

      {/* قصتنا */}
      <Reveal id="about-story" className="scroll-mt-24 pt-7">
        <div className="glass relative overflow-hidden rounded-[2rem] p-5">
          <img
            src={logoUrl}
            alt=""
            width={160}
            height={160}
            loading="lazy"
            decoding="async"
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-8 -end-8 h-40 w-40 rotate-12 rounded-full object-cover opacity-[0.08]"
          />
          <div className="relative">
            {aboutHeading(
              <BookOpen size={19} className="text-[var(--accent)]" />,
              pt("about", "storyTitle", t.aboutStoryTitle),
            )}
            <p className="mt-3 text-[15px] leading-relaxed">
              {fmt(pt("about", "story1", t.aboutStory1), aboutCounts)}
            </p>
            <p className="mt-3 text-[15px] leading-relaxed text-[var(--dim)]">
              {fmt(pt("about", "story2", t.aboutStory2), aboutCounts)}
            </p>
          </div>
        </div>
      </Reveal>

      {/* أطباق التوقيع */}
      <Reveal id="about-signature" className="scroll-mt-24 pt-7">
        <div className="glass rounded-[2rem] p-5">
          {aboutHeading(
            <Sparkles size={19} className="text-[var(--accent)]" />,
            pt("about", "signatureTitle", t.aboutSignatureTitle),
          )}
          <p className="mt-3 text-[15px] leading-relaxed">{pt("about", "signatureText", t.aboutSignatureText)}</p>
          {aboutSignatureItems.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {aboutSignatureItems.map((item, i) => (
                <Reveal key={item.id} delay={i * 70}>
                  <button
                    type="button"
                    onClick={() => goPage("items")}
                    className="glass rounded-full px-4 py-2 text-sm font-bold transition-transform duration-200 hover:-translate-y-0.5 active:scale-95"
                  >
                    {itemName(item, lang)}
                  </button>
                </Reveal>
              ))}
            </div>
          )}
        </div>
      </Reveal>

      {/* أقسام المنيو */}
      <div id="about-categories" className="scroll-mt-24 pt-7">
        <Reveal>
          {aboutHeading(<LayoutGrid size={19} className="text-[var(--accent)]" />, t.categoriesTitle)}
        </Reveal>
        <div className="mt-4 flex flex-wrap gap-2">
          {data.categories.map((cat, i) => (
            <Reveal key={cat.id} delay={i * 60}>
              <button
                type="button"
                onClick={() => goCategory(cat.id)}
                className="glass rounded-full px-4 py-2 text-sm font-bold transition-transform duration-200 hover:-translate-y-0.5 active:scale-95"
              >
                {categoryName(cat, lang)}
              </button>
            </Reveal>
          ))}
        </div>
        <Reveal delay={120}>
          <button type="button" onClick={() => goPage("items")} className="btn-accent mt-6 flex w-full items-center justify-center gap-2 rounded-full py-3.5 font-bold">
            <UtensilsCrossed size={18} /> {t.browseItems}
          </button>
        </Reveal>
      </div>
    </section>
  );

  // Contact page: call / WhatsApp / directions from the live settings,
  // HungerStation + Google links, a WhatsApp message form, and FAQs.
  const contactPage = (
    <section className="pt-6" aria-label={t.navContact}>
      <div className="glass rounded-[2rem] p-6 text-center">
        <img src={logoUrl} alt={fmt(t.logoAlt, { name: restaurantName })} width={88} height={88} className="mx-auto h-[88px] w-[88px] rounded-full bg-[#fffdf8] object-cover ring-[3px] ring-[var(--accent)]" />
        <h1 className="mt-3 text-2xl font-bold">{t.navContact}</h1>
        <p className="mt-1 font-bold text-[var(--accent)]">{restaurantName}</p>
        <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-[var(--dim)]">{pt("contact", "intro", t.contactIntro)}</p>
        <span
          className="mt-4 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold"
          style={{
            background: s.isOpen ? "var(--ok-bg)" : "var(--closed-bg)",
            color: s.isOpen ? "var(--ok-text)" : "var(--closed-text)",
          }}
        >
          <span className={`h-2 w-2 rounded-full ${s.isOpen ? "bg-[#3fae5a]" : "bg-[#e0654f]"}`} />
          {s.isOpen ? t.openNow : t.closedNow}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <a href={`tel:${s.phone}`} className="glass-card flex items-center gap-3 rounded-[1.75rem] p-4">
          <span className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)]"><Phone size={20} /></span>
          <span className="min-w-0">
            <span className="block text-xs font-bold text-[var(--dim)]">{t.phoneLabel}</span>
            <span dir="ltr" className="block truncate font-bold">{s.phone}</span>
          </span>
        </a>
        <a href={`https://wa.me/${waNumber(s.whatsapp)}`} target="_blank" rel="noreferrer" className="glass-card flex items-center gap-3 rounded-[1.75rem] p-4">
          <span className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-[#0f7a3d] text-white"><MessageCircle size={20} /></span>
          <span className="min-w-0">
            <span className="block text-xs font-bold text-[var(--dim)]">{t.whatsapp}</span>
            <span dir="ltr" className="block truncate font-bold">{s.whatsapp}</span>
          </span>
        </a>
        <a href={s.googleUrl} target="_blank" rel="noreferrer" className="glass-card flex items-center gap-3 rounded-[1.75rem] p-4">
          <span className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-[var(--surface-alt)] text-[var(--accent)]"><Navigation size={20} /></span>
          <span className="min-w-0">
            <span className="block text-xs font-bold text-[var(--dim)]">{t.addressLabel}</span>
            <span className="block font-bold leading-snug">{settingsText(s.address, lang)}</span>
          </span>
        </a>
      </div>

      <ContactForm settings={s} t={t} />

      <div className="glass mt-4 rounded-[2rem] p-5">
        <h2 className="flex items-center gap-2 font-bold"><HelpCircle size={18} className="text-[var(--accent)]" /> {pt("contact", "faqTitle", t.faqTitle)}</h2>
        <div className="mt-3 space-y-4">
          <div>
            <h3 className="font-bold">{pt("contact", "faq1Q", t.faq1Q)}</h3>
            <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">{pt("contact", "faq1A", t.faq1A)}</p>
          </div>
          <div>
            <h3 className="font-bold">{pt("contact", "faq2Q", t.faq2Q)}</h3>
            <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
              {s.deliveryFee > 0 ? fmt(pt("contact", "faq2Fee", t.faq2Fee), { amount: formatPrice(s.deliveryFee) }) : pt("contact", "faq2Free", t.faq2Free)}
              {s.minOrder > 0 && <> {fmt(pt("contact", "faqMin", t.faqMin), { amount: formatPrice(s.minOrder) })}</>}
            </p>
          </div>
          <div>
            <h3 className="font-bold">{pt("contact", "faq3Q", t.faq3Q)}</h3>
            <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
              {fmt(pt("contact", "faq3A", "{address} — {hours}"), {
                address: settingsText(s.address, lang),
                hours: settingsText(s.hours, lang),
              })}
            </p>
          </div>
        </div>
      </div>

      <button type="button" onClick={() => goPage("items")} className="btn-accent mt-6 flex w-full items-center justify-center gap-2 rounded-full py-3.5 font-bold">
        <UtensilsCrossed size={18} /> {t.browseItems}
      </button>
    </section>
  );

  // Side menu: a sliding drawer with a hamburger button on phones
  // (alongside the bottom tabs); pinned open on wide screens. It carries
  // every page plus the cart, language and appearance controls, and
  // follows the language direction (start side = right in RTL).
  const sidebar = (
    <>
      {sidebarOpen && (
        <button
          type="button"
          aria-label={t.closeMenu}
          onClick={closeSidebar}
          className="fade-in fixed inset-0 z-40 bg-[#0d2916]/55 backdrop-blur-[2px] lg:hidden"
        />
      )}
      {(sidebarOpen || sidebarClosing || wideScreen) && (
      <aside
        aria-label={t.mainMenu}
        className={`sidebar ${sidebarOpen || wideScreen ? "" : "sidebar-closed"} flex flex-col border-e border-[var(--border)] bg-[var(--surface)] shadow-[0_0_44px_rgba(19,59,28,.28)]`}
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-safe pt-safe">
          <div className="flex items-start gap-3 py-4">
            <img src={logoUrl} alt={fmt(t.logoAlt, { name: restaurantName })} width={54} height={54} className="h-[54px] w-[54px] flex-none rounded-full bg-[#fffdf8] object-cover ring-[3px] ring-[var(--gold-bright)]" />
            <div className="min-w-0 flex-1 pt-0.5">
              <p className="truncate text-lg font-bold leading-tight text-[var(--accent)]">{restaurantName}</p>
              <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[var(--dim)]">{settingsText(s.tagline, lang)}</p>
            </div>
            {!wideScreen && (
              <button
                type="button"
                aria-label={t.closeMenu}
                onClick={closeSidebar}
                className="icon-btn h-10 w-10"
              >
                <X size={19} />
              </button>
            )}
          </div>

          <span
            className="mb-4 flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold"
            style={{
              background: s.isOpen ? "var(--ok-bg)" : "var(--closed-bg)",
              color: s.isOpen ? "var(--ok-text)" : "var(--closed-text)",
            }}
          >
            <span className={`h-2 w-2 rounded-full ${s.isOpen ? "bg-[#3fae5a]" : "bg-[#e0654f]"}`} />
            {s.isOpen ? t.openNow : t.closedNow}
          </span>

          <nav aria-label={t.mainMenu} className="space-y-1.5">
            {(
              [
                ["home", t.navHome, Home],
                ["items", t.navItems, UtensilsCrossed],
                ["about", t.navAbout, Info],
                ["contact", t.navContact, Phone],
              ] as const
            ).map(([page, label, Icon]) => (
              <button
                key={page}
                type="button"
                aria-current={view === page ? "page" : undefined}
                onClick={() => goPage(page)}
                className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-start font-bold transition-colors duration-200 ${
                  view === page
                    ? "bg-[var(--accent)] text-[var(--on-accent)] shadow-[0_10px_24px_var(--accent-shadow)]"
                    : "text-[var(--text)] hover:bg-[var(--surface-alt)]"
                }`}
              >
                <Icon size={19} className="flex-none" />
                <span className="min-w-0 flex-1 truncate">{label}</span>
                {view === page && <span className="h-2 w-2 flex-none rounded-full bg-[var(--on-accent)]" aria-hidden="true" />}
              </button>
            ))}
          </nav>

          {/* The cart entry only appears once products are added,
              same as the floating cart button. */}
          {cartCount > 0 && (
            <button
              type="button"
              aria-label={`${t.viewCart} (${cartCount})`}
              onClick={() => {
                closeSidebar();
                setCartOpen(true);
              }}
              className="mt-4 flex w-full items-center gap-3 rounded-2xl bg-[var(--gold-bright)] px-4 py-3 font-bold text-[var(--on-gold)] shadow-[0_10px_24px_rgba(238,176,46,.4)] transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.99]"
            >
              <ShoppingBasket size={19} className="flex-none" />
              <span className="min-w-0 flex-1 truncate text-start">{t.viewCart}</span>
              <Price value={subtotal} sarLabel={t.sarFull} />
              <span className="flex h-6 min-w-6 flex-none items-center justify-center rounded-full bg-[#163f1e] px-1.5 text-xs font-bold text-[#fffdf8]">
                {cartCount}
              </span>
            </button>
          )}

          <div className="mt-6">
            <p className="flex items-center gap-2 text-sm font-bold text-[var(--accent)]">
              <Globe size={16} /> {t.language}
            </p>
            {/* One dropdown button for all five languages. */}
            <div className="relative mt-2">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={langOpen}
                aria-label={`${t.language}: ${LANGS.find((l) => l.code === lang)?.label ?? lang}`}
                onClick={() => setLangOpen((o) => !o)}
                className="flex w-full items-center gap-2 rounded-xl bg-[var(--surface-alt)] px-3.5 py-2.5 text-sm font-bold ring-1 ring-[var(--glass-border)] transition-colors duration-200 hover:ring-[var(--gold)]"
              >
                <Globe size={16} className="flex-none text-[var(--accent)]" />
                <span className="min-w-0 flex-1 truncate text-start" lang={lang}>
                  {LANGS.find((l) => l.code === lang)?.label}
                </span>
                <ChevronDown size={17} className={`flex-none text-[var(--dim)] transition-transform duration-200 ${langOpen ? "rotate-180" : ""}`} />
              </button>
              {langOpen && (
                <ul
                  role="listbox"
                  aria-label={t.language}
                  className="glass-strong pop-in absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-2xl p-1.5"
                >
                  {LANGS.map((l) => (
                    <li key={l.code}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={lang === l.code}
                        lang={l.code}
                        dir={l.dir}
                        onClick={() => { chooseLang(l.code); setLangOpen(false); }}
                        className={`flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-start text-sm font-bold transition-colors duration-150 ${
                          lang === l.code
                            ? "bg-[var(--accent)] text-[var(--on-accent)]"
                            : "text-[var(--text)] hover:bg-[var(--surface-alt)]"
                        }`}
                      >
                        <span className="min-w-0 flex-1 truncate">{l.label}</span>
                        {lang === l.code && <Check size={16} className="flex-none" />}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="mt-6">
            <p className="flex items-center gap-2 text-sm font-bold text-[var(--accent)]">
              {theme === "dark" ? <Moon size={16} /> : <Sun size={16} />} {t.appearance}
            </p>
            {/* Toggle switch like the owner's reference: purple track with
                a white knob when dark mode is on. */}
            <div className="mt-2 flex items-center justify-between gap-3 rounded-xl bg-[var(--surface-alt)] px-3.5 py-2.5 ring-1 ring-[var(--glass-border)]">
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold">{t.darkMode}</span>
                <span className="block text-xs text-[var(--dim)]">{theme === "dark" ? t.darkMode : t.lightMode}</span>
              </span>
              <button
                type="button"
                role="switch"
                dir="ltr"
                aria-checked={theme === "dark"}
                aria-label={theme === "dark" ? t.themeLight : t.themeDark}
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                className={`relative h-9 w-16 flex-none rounded-full shadow-inner transition-colors duration-300 ${
                  theme === "dark" ? "bg-[#7b2d6b] shadow-[0_6px_18px_rgba(123,45,107,.45)]" : "bg-[#c9c2b4]"
                }`}
              >
                <span
                  className={`absolute top-1 h-7 w-7 rounded-full bg-white shadow transition-all duration-300 ${
                    theme === "dark" ? "left-[33px]" : "left-1"
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="mt-auto pt-8">
            <div className="pattern-band h-2 rounded-full opacity-70" aria-hidden="true" />
            <p className="mt-3 flex items-center gap-2 text-xs text-[var(--dim)]">
              <Clock size={14} className="flex-none text-[var(--gold)]" /> {settingsText(s.hours, lang)}
            </p>
            <p className="mt-1.5 flex items-center gap-2 text-xs text-[var(--dim)]">
              <MapPin size={14} className="flex-none text-[var(--gold)]" /> {settingsText(s.address, lang)}
            </p>
          </div>
        </div>
      </aside>
      )}
    </>
  );

  // Mobile bottom tabs (الرئيسية / الأصناف / من نحن / اتصل بنا):
  // a floating glass bar pinned to the bottom on phones; wide
  // screens keep the pinned sidebar instead. The accent pill slides
  // to the selected tab with a spring overshoot, the tapped icon
  // pops with a ripple, and tapping the current tab scrolls back to
  // the top. On scroll the bar reacts (see navCompact above): it
  // compacts and turns more translucent on the way down, expands on
  // the way up, and its gold hairline fills with page progress. It
  // slides away while the side menu or the cart sheet is open.
  const bottomTabs = (
    [
      ["home", t.navHome, Home],
      ["items", t.navItems, UtensilsCrossed],
      ["about", t.navAbout, Info],
      ["contact", t.navContact, Phone],
    ] as const
  );
  const activeTabIndex = Math.max(0, bottomTabs.findIndex(([page]) => page === view));
  const bottomNav = (
    <nav
      aria-label={t.mainMenu}
      className={`bottom-nav fixed inset-x-3 bottom-safe-offset-3 z-40 lg:hidden ${navCompact ? "bottom-nav-compact" : ""} ${sidebarOpen || cartOpen ? "bottom-nav-hidden" : ""}`}
    >
      <span ref={navProgressRef} className="bottom-nav-progress" aria-hidden="true" />
      <span
        className="bottom-nav-indicator"
        aria-hidden="true"
        style={{
          transform: `translateX(${(langDir(lang) === "rtl" ? -1 : 1) * activeTabIndex * 100}%)`,
        }}
      />
      <div className="relative grid grid-cols-4">
        {bottomTabs.map(([page, label, Icon]) => {
          const active = view === page;
          return (
            <button
              key={page}
              type="button"
              aria-current={active ? "page" : undefined}
              aria-label={label}
              onClick={() => {
                setTabTap((prev) => ({ page, nonce: (prev?.nonce ?? 0) + 1 }));
                goPage(page);
              }}
              className={`bottom-tab ${active ? "bottom-tab-active" : ""}`}
            >
              {tabTap?.page === page && (
                <span key={tabTap.nonce} className="bottom-tab-ripple" aria-hidden="true" />
              )}
              <span key={active ? `on-${tabTap?.page === page ? tabTap.nonce : 0}` : "off"} className="bottom-tab-icon">
                <Icon size={22} strokeWidth={active ? 2.4 : 2} />
              </span>
              <span className="bottom-tab-label">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen overflow-x-clip pb-36 lg:ps-[290px] lg:pb-28">
      <div className="ambient-bg" aria-hidden="true" />
      {fixedControls}
      {view === "home" ? (
      <>
      {/* Hero like the owner's reference: the dish image (or the owner's
          uploaded image/video from the panel) is the background, shrunk
          by 20% from the text side (the right in Arabic) so the dark
          gradient there no longer hides most of the picture — the media
          runs from the far edge to 80% of the width and the remaining
          20% is the deep-green gradient zone behind the headline. It
          still fades under the gradient from the text side and from
          the top. The sloped curve along the bottom is drawn in code
          (SVG) in the page background color. */}
      <header className="hero relative overflow-hidden">
        <div className="hero-media absolute inset-y-0" aria-hidden="false">
          <HeroMedia hero={data.hero} alt={`${restaurantName} — ${settingsText(s.tagline, lang)}`} />
        </div>
        <div className="hero-fade absolute inset-0" aria-hidden="true" />
        <div className="relative">
          <div className="pt-safe">
            <div className="mx-auto max-w-5xl px-4 py-3">
              {headerControls}
            </div>
          </div>
          {/* Name + logo across the top, over the top fade, like the
              reference. */}
          <div className="mx-auto flex max-w-5xl items-center justify-center gap-3 px-4 pt-1 text-center">
            <img src={logoUrl} alt={fmt(t.logoAlt, { name: restaurantName })} width={56} height={56} className="h-12 w-12 flex-none rounded-full bg-[#fffdf8] object-cover ring-[3px] ring-[var(--gold-bright)] sm:h-14 sm:w-14" />
            <div className="min-w-0">
              <h1 className="text-xl font-bold leading-tight text-[var(--hero-name-ink)] sm:text-3xl">{restaurantName}</h1>
              <p className="text-[11px] font-semibold text-[var(--hero-name-sub)] sm:text-xs">{settingsText(s.tagline, lang)}</p>
            </div>
          </div>
          {/* Headline over the side gradient; the dish shows through on
              the opposite side. Bottom padding clears the code-drawn
              slope so nothing sits under it. */}
          <div className="mx-auto max-w-5xl px-4 pb-28 pt-8 sm:pb-36 sm:pt-12">
            <div className="flex min-w-0 max-w-[62%] flex-col items-start sm:max-w-[52%]">
              <p className="hero-headline text-[27px] font-bold leading-snug text-[var(--hero-ink)] sm:text-5xl sm:leading-tight">
                {settingsText(s.heroTitle, lang)}
              </p>
              <svg className="mt-1 h-3 w-28 text-[var(--gold-bright)] sm:w-40" viewBox="0 0 160 14" fill="none" aria-hidden="true">
                <path d="M4 10 C 48 2, 112 2, 156 8" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
              </svg>
              <p className="hero-headline mt-2 text-[13px] leading-relaxed text-[var(--hero-sub)] sm:text-lg">
                {settingsText(s.heroSubtitle, lang)}
              </p>
              <button
                type="button"
                onClick={() => goPage("items")}
                className="mt-4 flex items-center gap-2 rounded-full bg-[var(--gold-bright)] px-6 py-3 text-sm font-bold text-[var(--on-gold)] shadow-[0_10px_24px_rgba(238,176,46,.45)] transition-transform duration-150 hover:-translate-y-0.5 active:scale-95 sm:mt-6 sm:px-8 sm:py-3.5 sm:text-base"
              >
                <ShoppingBasket size={18} /> {t.orderNow}
              </button>
            </div>
          </div>
        </div>
        {/* The sloped bottom edge, drawn in code: a page-colored wave
            with a gold line along its crest. Mirrored in LTR so the
            slope always rises toward the text side. */}
        <svg
          className="hero-wave pointer-events-none absolute inset-x-0 bottom-0 h-16 w-full sm:h-24"
          viewBox="0 0 1440 120"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 78 C 260 116, 560 120, 860 88 C 1100 62, 1290 34, 1440 46 L1440 120 L0 120 Z"
            fill="var(--bg)"
          />
          <path
            d="M0 78 C 260 116, 560 120, 860 88 C 1100 62, 1290 34, 1440 46"
            fill="none"
            stroke="var(--gold-bright)"
            strokeWidth="3"
            opacity="0.85"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </header>
      </>
      ) : (
        compactHeader
      )}

      <main className="mx-auto max-w-5xl px-4">
        {view === "about" && aboutPage}
        {view === "contact" && contactPage}
        {view === "home" && (
          <>
        {/* Info strip */}
        <section className="mt-4" aria-label={restaurantName}>
          <p className="text-[15px] leading-relaxed">{settingsText(s.welcome, lang)}</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <a href={`tel:${s.phone}`} className="flex items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-4 py-3 font-bold text-[var(--on-accent)] shadow-[0_10px_26px_var(--accent-shadow)]">
              <Phone size={17} /> {t.call}
            </a>
            <a href={s.googleUrl} target="_blank" rel="noreferrer" className="glass flex items-center justify-center gap-2 rounded-full px-4 py-3 font-bold">
              <Navigation size={17} /> {t.directions}
            </a>
          </div>
          <p className="mt-3 text-center text-xs text-[var(--dim)]">{t.pricesNote}</p>
        </section>
          </>
        )}
        {view === "items" && (
          <>
        <div className="flex items-end justify-between gap-3 pt-5">
          <h1 className="text-2xl font-bold">{t.navItems}</h1>
          <span className="chip">{fmt(t.itemsCount, { count: data.items.length })}</span>
        </div>
        {/* White capsule search, like the template's third screen */}
        <div className="mt-4">
          <label
            className="flex items-center gap-2 rounded-full px-4 py-1 shadow-lg ring-1 ring-[var(--glass-border)]"
            style={{ background: "var(--search-bg)", color: "var(--search-text)" }}
          >
            <Search size={18} className="flex-none opacity-60" />
            <input
              aria-label={t.searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full bg-transparent py-2 text-base outline-none placeholder:opacity-75"
            />
            {search && (
              <button type="button" aria-label={t.clearSearch} onClick={() => setSearch("")} className="flex h-8 w-8 flex-none items-center justify-center opacity-70">
                <X size={17} />
              </button>
            )}
          </label>
        </div>

        {/* Floating transparent frosted-glass category bar: sticks
            near the top on scroll with the products showing through
            it, blurred, across the full width — the side-menu button
            now sits at the bottom on phones, so nothing crowds the
            category chips. */}
        <div className="sticky top-safe-offset-3 z-30 mt-3">
          <nav
            ref={categoryBarRef}
            aria-label={t.all}
            className="category-bar no-scrollbar flex gap-1 overflow-x-auto rounded-[2rem] px-2 py-1.5"
          >
            {chip(
              "popular",
              t.mostOrdered,
              <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#fbc849] to-[#eeb02e] text-[#163f1e]">
                <Flame size={26} fill="currentColor" />
              </span>,
            )}
            {chip(
              "all",
              t.all,
              <span className="flex h-full w-full items-center justify-center bg-[var(--surface-alt)] text-[var(--accent)]"><LayoutGrid size={24} /></span>,
            )}
            {chip(
              "fav",
              t.favorites,
              <span className="flex h-full w-full items-center justify-center bg-[var(--surface-alt)] text-[var(--accent)]"><Heart size={24} fill="currentColor" /></span>,
            )}
            {data.categories.map((cat) => {
              const img = categoryImage(cat, data.items);
              const label = categoryName(cat, lang);
              return chip(
                cat.id,
                label,
                img ? (
                  // Decorative here: the chip button itself is labelled
                  // with the category name for assistive technology.
                  <img src={img} alt="" width={800} height={800} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center bg-[var(--surface-alt)] text-[var(--accent)]"><LayoutGrid size={24} /></span>
                ),
              );
            })}
          </nav>
        </div>

        <div
          ref={(el) => {
            if (el) sectionRefs.current.set("menu-start", el);
          }}
          className="scroll-mt-36"
        />
          </>
        )}

        {/* Most ordered: home showcase and items page alike */}
        {(view === "home" ? popularItems.length > 0 : view === "items" && showPopular) && (
          <section
            aria-label={t.mostOrdered}
            data-section="popular"
            ref={(el) => {
              if (el) sectionRefs.current.set("popular", el);
            }}
            className="scroll-mt-36 pt-6"
          >
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <SectionTitle icon={<Flame size={20} className="text-[var(--accent)]" />} title={t.mostOrdered} />
              </div>
              <button
                type="button"
                aria-label={marqueePaused ? t.resumeMotion : t.pauseMotion}
                aria-pressed={marqueePaused}
                onClick={() => setMarqueePaused((p) => !p)}
                className="glass flex h-9 w-9 flex-none items-center justify-center rounded-full text-[var(--accent)]"
              >
                {marqueePaused ? <Play size={16} fill="currentColor" /> : <Pause size={16} fill="currentColor" />}
              </button>
            </div>
            {/* Continuous marquee: cards enter from the left and exit at
                the right; hovering or clicking the strip pauses it, and
                clicking again (or leaving) resumes the motion. Dragging
                (touch or mouse) scrubs the strip by hand; on release the
                automatic motion carries on from wherever it was left. */}
            <ItemMarquee
              items={popularItems}
              lang={lang}
              direction={stripDirection(0)}
              paused={marqueePaused}
              onTogglePause={() => setMarqueePaused((p) => !p)}
              renderCard={(item, decorative) => <ItemCard {...cardProps(item)} decorative={decorative} />}
            />
          </section>
        )}

        {view === "home" && categoriesSection}
        {view === "items" && (
          <>
        {/* Menu */}
        {grouped.length === 0 && (
          <p className="py-16 text-center text-[var(--dim)]">
            {filter === "fav" && !q ? t.noFavorites : t.noResults}
          </p>
        )}
        {grouped.map(({ cat, items }, index) => {
          const display = categoryDisplay(cat, index);
          const sub = lang === "ar" ? cat.nameEn : cat.nameAr;
          const subDir = lang === "ar" ? "ltr" : "rtl";
          const renderCard = (item: MenuItem, decorative: boolean) => (
            <ItemCard {...cardProps(item)} decorative={decorative} />
          );
          return (
            <section
              key={cat.id}
              data-section={String(cat.id)}
              ref={(el) => {
                if (el) sectionRefs.current.set(String(cat.id), el);
              }}
              className="scroll-mt-36 pt-7"
              aria-label={categoryName(cat, lang)}
            >
              {display.kind === "strip" ? (
                <MotionStrip
                  name={categoryName(cat, lang)}
                  sub={sub}
                  subDir={subDir}
                  items={items}
                  lang={lang}
                  t={t}
                  direction={display.direction}
                  renderCard={renderCard}
                />
              ) : display.kind === "coverflow" ? (
                <CoverflowStrip
                  name={categoryName(cat, lang)}
                  sub={sub}
                  subDir={subDir}
                  items={items}
                  lang={lang}
                  t={t}
                  renderCard={renderCard}
                />
              ) : (
                <>
                  <SectionTitle title={categoryName(cat, lang)} sub={sub} subDir={subDir} />
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {items.map((item) => (
                      <ItemCard key={item.id} {...cardProps(item)} />
                    ))}
                  </div>
                </>
              )}
            </section>
          );
        })}
          </>
        )}

        <footer className="mt-12 border-t border-[var(--border)] pt-6 text-center text-sm text-[var(--dim)]">
          <img src={logoUrl} alt={fmt(t.logoAlt, { name: restaurantName })} width={52} height={52} loading="lazy" decoding="async" className="mx-auto h-[52px] w-[52px] rounded-full bg-[#fffdf8] object-cover ring-2 ring-[var(--gold)]" />
          <p className="mt-3 font-bold text-[var(--text)]">{restaurantName}</p>
          <p className="mt-1">{settingsText(s.address, lang)}</p>
          <p>{settingsText(s.hours, lang)}</p>
          <p dir="ltr" className="mt-1">{s.phone}</p>
          <nav aria-label={`${t.navAbout} / ${t.navContact}`} className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {(
              [
                ["home", t.navHome],
                ["items", t.navItems],
                ["about", t.navAbout],
                ["contact", t.navContact],
              ] as const
            ).map(([page, label]) => (
              <button
                key={page}
                type="button"
                aria-current={view === page ? "page" : undefined}
                onClick={() => goPage(page)}
                className={`glass rounded-full px-4 py-2 text-sm font-bold ${view === page ? "text-[var(--accent)]" : ""}`}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="pattern-band mx-auto mt-5 h-2 max-w-xs rounded-full opacity-60" aria-hidden="true" />
        </footer>
      </main>

      {bottomNav}

      {sidebar}

      {cartOpen && (
        <CartSheet
          lines={cartLines}
          subtotal={subtotal}
          settings={s}
          lang={lang}
          t={t}
          onQty={setQty}
          onClose={() => setCartOpen(false)}
          onClearCart={() => setCart({})}
          onDone={() => {
            setCart({});
            setCartOpen(false);
          }}
        />
      )}

    </div>
  );
}


/**
 * The hero background media: the owner's uploaded/linked image or video
 * from the control panel, or the bundled dish photo by default. Video
 * plays muted, looping and inline; with reduced-motion preference or
 * if the file fails to load, the default photo shows instead.
 */
function HeroMedia({ hero, alt }: { hero: { kind: "image" | "video"; url: string } | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(
    () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
  );
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  useEffect(() => { setFailed(false); }, [hero?.url]);
  // Pause the loop while the hero is scrolled out of view.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry?.isIntersecting) void v.play().catch(() => {}); else v.pause(); },
      { threshold: 0.15 },
    );
    observer.observe(v);
    return () => observer.disconnect();
  }, [hero?.url, reducedMotion, failed]);

  if (!hero || failed || hero.kind === "image" || reducedMotion)
    return (
      <img
        src={hero && hero.kind === "image" && !failed ? hero.url : heroUrl}
        alt={alt}
        width={1200}
        height={900}
        fetchPriority="high"
        decoding="async"
        onError={() => setFailed(true)}
        className="absolute inset-0 h-full w-full object-cover"
      />
    );
  return (
    <video
      ref={videoRef}
      src={hero.url}
      poster={heroUrl}
      autoPlay
      muted
      loop
      playsInline
      preload="metadata"
      aria-label={alt}
      onError={() => setFailed(true)}
      className="absolute inset-0 h-full w-full object-cover"
    />
  );
}

/**
 * One category in the motion template: its title, left/right nudge
 * arrows and a pause/play button above the moving strip. Each strip
 * pauses independently; dragging it by hand works too.
 */
function MotionStrip({
  name, sub, subDir, items, lang, t, direction, renderCard,
}: {
  name: string;
  sub: string;
  subDir: "ltr" | "rtl";
  items: MenuItem[];
  lang: Lang;
  t: Strings;
  direction: 1 | -1;
  renderCard: (item: MenuItem, decorative: boolean) => ReactNode;
}) {
  const [paused, setPaused] = useState(false);
  const [nudge, setNudge] = useState<{ dir: number; nonce: number }>({ dir: 0, nonce: 0 });
  const controlBtn =
    "glass flex h-9 w-9 flex-none items-center justify-center rounded-full text-[var(--accent)] transition-transform duration-150 hover:-translate-y-0.5 active:scale-95";
  return (
    <>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <SectionTitle title={name} sub={sub} subDir={subDir} />
        </div>
        <div className="flex flex-none gap-1.5" dir="ltr">
          <button
            type="button"
            aria-label={`${t.moveStripLeft}: ${name}`}
            onClick={() => setNudge((n) => ({ dir: -1, nonce: n.nonce + 1 }))}
            className={controlBtn}
          >
            <ChevronLeft size={17} />
          </button>
          <button
            type="button"
            aria-label={fmt(paused ? t.resumeStrip : t.pauseStrip, { name })}
            aria-pressed={paused}
            onClick={() => setPaused((v) => !v)}
            className={controlBtn}
          >
            {paused ? <Play size={15} fill="currentColor" /> : <Pause size={15} fill="currentColor" />}
          </button>
          <button
            type="button"
            aria-label={`${t.moveStripRight}: ${name}`}
            onClick={() => setNudge((n) => ({ dir: 1, nonce: n.nonce + 1 }))}
            className={controlBtn}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
      <ItemMarquee
        items={items}
        lang={lang}
        direction={direction}
        paused={paused}
        onTogglePause={() => setPaused((v) => !v)}
        nudge={nudge}
        renderCard={renderCard}
      />
    </>
  );
}

/**
 * Circular 3D coverflow for one category (the owner's reference
 * images): a front-facing card in the middle with clear air around
 * it, neighbours tilted away in perspective on both sides, and the
 * edges of the cards behind them peeking out beyond the neighbours —
 * never packed tight against the centre card. Dragging with finger
 * or mouse rotates through the items endlessly: the position is a
 * continuous number and each card's offset wraps around the slot
 * count, so there is no first or last card. A category with two or
 * three items is repeated once visually (2 → 4 cards, 3 → 6) so the
 * ring has enough cards for that layered depth; every repeated card
 * is a real card — add-to-cart and favorite work on it exactly as on
 * the original — while the dots and counter still count the real
 * items. A single item simply sits centred on its own. Between the
 * product cards, half a step behind them, sit the cards' sugary
 * cream backs with the official circular logo in the centre of each
 * (the dark backs in the owner's reference, in the site palette
 * instead of black). Like the reference, a back is smaller than a
 * front card and sits deeper, so only a limited part of it shows in
 * the near gap between two fronts — never a wide slab extending
 * past the neighbours or repeated edges at the stage sides; backs
 * further around the ring fade away before they could. They tilt
 * in perspective and, as the far side of the ring, travel against
 * the fronts: product cards left to right on the automatic
 * advance, back cards right to left. They are
 * decorative and pointer-transparent,
 * so they never cover a front card or block a tap, drag, or
 * add-to-cart. The ring also
 * advances on its own every few seconds; any manual control (drag,
 * arrows, dots, tapping a side card) holds the automatic motion for
 * a while before it resumes, and a pause/play button switches it off
 * or on. It never runs while the section is off-screen, the page is
 * hidden, focus is inside the cards, or the visitor prefers reduced
 * motion (unless they press play themselves). Motion is
 * transform/opacity only, driven straight on the DOM nodes (no React
 * re-render per frame); a flick keeps its momentum and a soft spring
 * then snaps the nearest card to the centre. Vertical page scrolling
 * is never blocked (touch-action: pan-y), and a plain tap still
 * reaches the add-to-cart and favorite buttons.
 */
function CoverflowStrip({
  name, sub, subDir, items, lang, t, renderCard,
}: {
  name: string;
  sub: string;
  subDir: "ltr" | "rtl";
  items: MenuItem[];
  lang: Lang;
  t: Strings;
  renderCard: (item: MenuItem, decorative: boolean) => ReactNode;
}) {
  const n = items.length;
  // Two or three items repeat once visually (2 → 4 slots, 3 → 6) so
  // the ring can show neighbours and back-card edges on both sides
  // instead of three cards squeezed together. One item stays single.
  const slots = n === 2 || n === 3 ? [...items, ...items] : items;
  const m = slots.length;
  const stageRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef(new Map<number, HTMLDivElement>());
  const backRefs = useRef(new Map<number, HTMLDivElement>());
  // Continuous rotation position in items; integer = a card centred.
  const posRef = useRef(0);
  const velRef = useRef(0); // items per second
  const targetRef = useRef<number | null>(null);
  const rafRef = useRef(0);
  const suppressClickUntilRef = useRef(0);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startPos: number;
    lastX: number;
    lastT: number;
    velocityPx: number;
    moved: boolean;
  } | null>(null);
  const [active, setActive] = useState(0);
  const [stageW, setStageW] = useState(0);
  const [stageH, setStageH] = useState(0);
  const [dragging, setDragging] = useState(false);
  // Automatic advance: on by default, off from the start for
  // reduced-motion visitors (the play button can still start it —
  // that is the visitor's own choice). Manual control holds it for a
  // few seconds; it also waits while the section is off-screen, the
  // page is hidden, or keyboard focus is inside the cards.
  const [autoOn, setAutoOn] = useState(
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const autoOnRef = useRef(autoOn);
  autoOnRef.current = autoOn;
  const autoHoldUntilRef = useRef(0);
  const autoLastStepRef = useRef(performance.now());
  const stageVisibleRef = useRef(false);
  const focusWithinRef = useRef(false);
  const holdAuto = () => {
    autoHoldUntilRef.current = Date.now() + 6000;
  };

  // The centre card takes well under half the stage so the tilted
  // neighbours sit clear of it with a real gap between — the near
  // gap the smaller sugary back card shows through, logo and all,
  // as in the owner's reference. On wide stages the ring spreads a
  // little further instead of leaving the cards clustered in the
  // middle, but not so far that the backs float free of the fronts.
  const cardW = stageW > 0 ? Math.max(148, Math.min(238, stageW * 0.4)) : 180;
  const spread = stageW > 0 ? Math.max(1, Math.min(1.18, stageW / (cardW * 2.9))) : 1;
  const geometryRef = useRef({ cardW, spread });
  geometryRef.current = { cardW, spread };
  // Finger travel that moves the ring by one card: roughly the
  // centre card's own travel per step, so the card tracks the finger.
  const spacingRef = useRef(cardW);
  spacingRef.current = cardW * spread;
  const mRef = useRef(m);
  mRef.current = m;

  // Signed distance of card i from the centre, wrapped to [-n/2, n/2)
  // so the ring has no ends: the card after the last is the first.
  const wrapOffset = (i: number, pos: number, count: number) => {
    const raw = i - pos;
    return raw - count * Math.round(raw / count);
  };

  const apply = () => {
    const count = mRef.current;
    if (count < 3) return;
    const pos = posRef.current;
    const { cardW: w, spread: sp } = geometryRef.current;
    slots.forEach((_item, i) => {
      const el = cardRefs.current.get(i);
      if (!el) return;
      const off = wrapOffset(i, pos, count);
      const abs = Math.abs(off);
      // Layered ring geometry: the sideways travel eases out with
      // distance (tanh), so the neighbour stands clear of the centre
      // card while the card behind it only steps a little further —
      // its tilted edge peeks out beyond the neighbour instead of
      // flying off the stage. Tilt, depth and scale ease the same
      // way, so every layer reads as behind the one in front.
      const x = w * sp * 1.28 * Math.tanh(off / 1.05);
      // The main cards keep their original tilt (the owner's
      // reference look); only the automatic travel direction below
      // was changed, never the cards' tilt or shape.
      const tilt = 70 * Math.tanh(off / 0.92);
      const z = -170 * Math.tanh(abs / 1.25);
      const scale = 1 - 0.1 * Math.tanh(abs / 1.3);
      el.style.transform =
        `translate(-50%, 0) translate3d(${x.toFixed(2)}px, 0, ${z.toFixed(1)}px)` +
        ` rotateY(${tilt.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
      let opacity = 1 - 0.18 * Math.tanh(abs / 1.6);
      // Cards past the back layer fade out before the wrap point so
      // nothing pops from one side to the other. (With four slots
      // the back card itself is the deepest layer and stays visible.)
      if (count >= 6 && abs > 2.4) opacity *= Math.max(0, 1 - (abs - 2.4) / 0.7);
      el.style.opacity = opacity.toFixed(3);
      el.style.zIndex = String(100 - Math.round(abs * 10));
      el.style.visibility = opacity <= 0.01 ? "hidden" : "visible";
      el.style.pointerEvents = abs > 2.6 ? "none" : "auto";
    });
    // The sugary back cards ride half a step behind the fronts, so
    // one sits centred in every near gap between two product cards.
    // Following the owner's reference, a back is clearly smaller
    // than a front (narrower and shorter in the markup below, scaled
    // down further here), pushed deeper, travels a shorter sideways
    // arc, keeping its own gentler tilt. Only the near backs show: past the
    // neighbours they fade out completely, so no wide cream slab or
    // repeated back edges extend along the stage sides. They are
    // the far side of the ring, so their sideways travel and tilt
    // are mirrored against the fronts: while the product cards
    // travel left to right on the automatic advance, the back
    // cards travel right to left, exactly as the far side of a
    // real rotating ring does (and the reverse under a drag the
    // other way). The backs are identical, so mirroring changes
    // only their direction of travel — at rest one still sits in
    // each near gap with the same tilt as before. Always behind
    // every front card and pointer-transparent (set in CSS), so
    // taps and drags pass straight through to the products.
    slots.forEach((_item, i) => {
      const el = backRefs.current.get(i);
      if (!el) return;
      const off = wrapOffset(i + 0.5, pos, count);
      const abs = Math.abs(off);
      const x = -w * sp * 1.14 * Math.tanh(off / 0.98);
      const tilt = 36 * Math.tanh(off / 0.92);
      const z = -330 * Math.tanh(abs / 1.15);
      const scale = 0.9 - 0.07 * Math.tanh(abs / 1.2);
      el.style.transform =
        `translate(-50%, 0) translate3d(${x.toFixed(2)}px, 0, ${z.toFixed(1)}px)` +
        ` rotateY(${tilt.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
      let opacity = 0.98 - 0.08 * Math.tanh(abs / 1.6);
      // Fade out beyond the neighbours: the back at ±1.5 is at most
      // a faint sliver behind the side cards, and anything further
      // around the ring is gone — no excess shape at the sides.
      if (abs > 1.15) opacity *= Math.max(0, 1 - (abs - 1.15) / 0.55);
      el.style.opacity = opacity.toFixed(3);
      el.style.zIndex = String(55 - Math.round(abs * 10));
      el.style.visibility = opacity <= 0.01 ? "hidden" : "visible";
    });
    const idx = ((Math.round(pos) % count) + count) % count;
    setActive((prev) => (prev === idx ? prev : idx));
  };
  const applyRef = useRef(apply);
  applyRef.current = apply;

  const reducedMotion = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Spring toward the target card, carrying the flick's velocity so
  // the release feels continuous, then settle exactly on the card.
  const startLoop = () => {
    if (rafRef.current) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000));
      last = now;
      const target = targetRef.current;
      if (target === null || dragRef.current) {
        rafRef.current = 0;
        return;
      }
      const stiffness = 95;
      const damping = 17.5; // just under critical: a hint of elasticity
      velRef.current += ((target - posRef.current) * stiffness - velRef.current * damping) * dt;
      posRef.current += velRef.current * dt;
      if (Math.abs(target - posRef.current) < 0.0012 && Math.abs(velRef.current) < 0.02) {
        const count = mRef.current;
        posRef.current = ((target % count) + count) % count;
        velRef.current = 0;
        targetRef.current = null;
        applyRef.current();
        rafRef.current = 0;
        return;
      }
      applyRef.current();
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const goTo = (target: number, velocity = 0) => {
    if (reducedMotion()) {
      const count = mRef.current;
      posRef.current = ((target % count) + count) % count;
      velRef.current = 0;
      targetRef.current = null;
      applyRef.current();
      return;
    }
    targetRef.current = target;
    velRef.current = velocity;
    startLoop();
  };

  // Arrow/dot/side-card navigation bases itself on the card we are
  // already heading to, so repeated taps step one card each time.
  const basePos = () => targetRef.current ?? Math.round(posRef.current);
  // Manual steps hold the automatic advance; the automatic step
  // itself passes manual=false so it does not hold itself back.
  const stepBy = (delta: number, manual = true) => {
    if (manual) holdAuto();
    goTo(basePos() + delta, velRef.current);
  };
  // Tapping a side card centres that exact slot (original or repeat).
  const goToSlot = (i: number) => {
    holdAuto();
    const base = basePos();
    goTo(base + wrapOffset(i, base, m), velRef.current);
  };
  // Dots address real items: centre whichever copy of the item is
  // nearest, so a repeated item never spins the long way round.
  const goToItem = (i: number) => {
    holdAuto();
    const base = basePos();
    let best = wrapOffset(i, base, m);
    for (let slot = i + n; slot < m; slot += n) {
      const off = wrapOffset(slot, base, m);
      if (Math.abs(off) < Math.abs(best)) best = off;
    }
    goTo(base + best, velRef.current);
  };

  // Measure the stage and a card so the stage height fits the card
  // exactly at any phone width; re-apply transforms after layout.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || m < 3) return;
    const measure = () => {
      setStageW(stage.clientWidth);
      const first = cardRefs.current.get(0);
      if (first) setStageH(first.offsetHeight + 10);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    const first = cardRefs.current.get(0);
    if (first) ro.observe(first);
    return () => ro.disconnect();
    // items identity changes only when the menu data reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, items[0]?.id]);

  useLayoutEffect(() => {
    applyRef.current();
  });

  useEffect(
    () => () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    },
    [],
  );

  // Automatic advance, one card every two seconds with the same soft
  // spring as a manual step. A light interval re-checks every gate —
  // switched on, section on screen, page visible, not dragging, no
  // spring already running, manual-control hold expired, focus not
  // inside the cards — so it pauses and resumes on its own.
  // The automatic path travels from left to right: stepping the
  // position down moves every product card rightward along the
  // ring (the next card enters from the left), while the sugary
  // back cards — the ring's far side — travel right to left.
  // Manual arrows and dragging keep their own intuitive
  // directions, unchanged.
  const autoStepRef = useRef(() => stepBy(-1, false));
  autoStepRef.current = () => stepBy(-1, false);
  useEffect(() => {
    if (m < 3) return;
    const stage = stageRef.current;
    if (!stage) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) stageVisibleRef.current = e.isIntersecting;
      },
      { threshold: 0.25 },
    );
    io.observe(stage);
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotionChange = () => {
      if (mq.matches) setAutoOn(false);
    };
    mq.addEventListener("change", onMotionChange);
    const timer = window.setInterval(() => {
      if (!autoOnRef.current || !stageVisibleRef.current || document.hidden) return;
      if (dragRef.current || targetRef.current !== null || focusWithinRef.current) return;
      if (Date.now() < autoHoldUntilRef.current) return;
      if (performance.now() - autoLastStepRef.current < 2000) return;
      autoLastStepRef.current = performance.now();
      autoStepRef.current();
    }, 200);
    return () => {
      io.disconnect();
      mq.removeEventListener("change", onMotionChange);
      window.clearInterval(timer);
    };
  }, [m]);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // Grabbing the ring stops any spring where it is and holds the
    // automatic advance; a plain tap still reaches the card buttons.
    holdAuto();
    targetRef.current = null;
    velRef.current = 0;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startPos: posRef.current,
      lastX: e.clientX,
      lastT: performance.now(),
      velocityPx: 0,
      moved: false,
    };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const dx = e.clientX - d.startX;
    if (!d.moved) {
      if (Math.abs(dx) < 6) return;
      d.moved = true;
      setDragging(true);
      stageRef.current?.setPointerCapture(e.pointerId);
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && stageRef.current?.contains(focused)) focused.blur();
    }
    const now = performance.now();
    const dt = (now - d.lastT) / 1000;
    if (dt > 0) {
      const instant = (e.clientX - d.lastX) / dt;
      d.velocityPx = d.velocityPx * 0.65 + instant * 0.35;
      d.lastX = e.clientX;
      d.lastT = now;
    }
    // Dragging left brings the next card in from the right.
    posRef.current = d.startPos - dx / spacingRef.current;
    applyRef.current();
  };

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    dragRef.current = null;
    if (!d.moved) return;
    holdAuto();
    setDragging(false);
    suppressClickUntilRef.current = Date.now() + 350;
    const stale = performance.now() - d.lastT > 90;
    const velocity = cancelled || stale
      ? 0
      : Math.max(-10, Math.min(10, -d.velocityPx / spacingRef.current));
    // Project the flick a little, then snap to that card.
    goTo(Math.round(posRef.current + velocity * 0.22), velocity);
  };

  const controlBtn =
    "glass flex h-9 w-9 flex-none items-center justify-center rounded-full text-[var(--accent)] transition-transform duration-150 hover:-translate-y-0.5 active:scale-95";
  // Dots and the counter count real items, not repeated slots.
  const activeItemIndex = n > 0 ? active % n : 0;
  const activeItem = items[activeItemIndex];
  // Back cards are smaller than the fronts in both dimensions and
  // centred on them vertically, so their top and bottom edges stay
  // inside the fronts' silhouette — the realistic depth cue of the
  // reference, instead of full-height slabs beside the products.
  const frontH = stageH > 0 ? stageH - 10 : cardW + 162;
  const backH = frontH * 0.88;
  const backTop = 1 + (frontH - backH) / 2;

  return (
    <>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <SectionTitle title={name} sub={sub} subDir={subDir} />
        </div>
        {m >= 3 && (
          <div className="flex flex-none gap-1.5" dir="ltr">
            <button
              type="button"
              aria-label={fmt(autoOn ? t.pauseStrip : t.resumeStrip, { name })}
              aria-pressed={autoOn}
              onClick={() => {
                // Restarting counts from now, so the first automatic
                // step comes a full interval after pressing play.
                autoLastStepRef.current = performance.now();
                autoHoldUntilRef.current = 0;
                setAutoOn((v) => !v);
              }}
              className={controlBtn}
            >
              {autoOn ? <Pause size={16} /> : <Play size={16} />}
            </button>
            <button
              type="button"
              aria-label={`${t.moveStripLeft}: ${name}`}
              onClick={() => stepBy(1)}
              className={controlBtn}
            >
              <ChevronLeft size={17} />
            </button>
            <button
              type="button"
              aria-label={`${t.moveStripRight}: ${name}`}
              onClick={() => stepBy(-1)}
              className={controlBtn}
            >
              <ChevronRight size={17} />
            </button>
          </div>
        )}
      </div>

      {m < 3 ? (
        // A single item: no ring to rotate — the card sits centred
        // on its own rather than pretending to be several products.
        <div className="mx-auto grid max-w-[240px] grid-cols-1 gap-3">
          {items.map((item) => (
            <div key={item.id}>{renderCard(item, false)}</div>
          ))}
        </div>
      ) : (
        <>
          <div
            ref={stageRef}
            dir="ltr"
            role="group"
            aria-label={`${name} — ${t.dragToBrowse}`}
            className={`coverflow relative -mx-4 overflow-hidden ${dragging ? "coverflow-dragging" : ""}`}
            style={{ height: stageH > 0 ? stageH : cardW + 196 }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={(e) => endDrag(e, false)}
            onPointerCancel={(e) => endDrag(e, true)}
            onFocus={() => {
              focusWithinRef.current = true;
            }}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                focusWithinRef.current = false;
                holdAuto();
              }
            }}
            onDragStart={(e) => e.preventDefault()}
            onClickCapture={(e) => {
              if (Date.now() < suppressClickUntilRef.current) {
                e.preventDefault();
                e.stopPropagation();
                suppressClickUntilRef.current = 0;
              }
            }}
            onClick={(e) => {
              // Tapping a side card (not its buttons) brings it centre.
              if ((e.target as HTMLElement).closest("button")) return;
              const holder = (e.target as HTMLElement).closest<HTMLElement>("[data-cover-index]");
              const i = holder ? Number(holder.dataset.coverIndex) : NaN;
              if (Number.isInteger(i) && i !== active) goToSlot(i);
            }}
          >
            {/* Sugary cream back cards with the official circular
                logo in the centre of each, half a step behind the
                product cards and smaller than them: only a limited
                part shows in the near gaps between the fronts, and
                as the ring's far side they travel against the
                fronts (right to left while the products go left to
                right). Decorative and
                pointer-transparent, so they never cover a front
                card or block a tap, drag, or add-to-cart. */}
            {slots.map((item, i) => (
              <div
                key={`back-${item.id}-${i}`}
                ref={(el) => {
                  if (el) backRefs.current.set(i, el);
                  else backRefs.current.delete(i);
                }}
                aria-hidden="true"
                className="coverflow-back absolute left-1/2"
                style={{
                  width: cardW * 0.84,
                  height: backH,
                  top: backTop,
                }}
              >
                <span className="coverflow-back-frame" />
                <span className="coverflow-back-rule" />
                <img
                  src={logoUrl}
                  alt=""
                  draggable={false}
                  decoding="async"
                  className="coverflow-back-logo"
                />
                <span className="coverflow-back-rule" />
              </div>
            ))}
            {slots.map((item, i) => (
              <div
                key={`${item.id}-${i}`}
                ref={(el) => {
                  if (el) cardRefs.current.set(i, el);
                  else cardRefs.current.delete(i);
                }}
                data-cover-index={i}
                dir={langDir(lang)}
                className="coverflow-card absolute left-1/2 top-1"
                style={{ width: cardW }}
              >
                {renderCard(item, Math.abs(wrapOffset(i, active, m)) > 2)}
              </div>
            ))}
          </div>
          <p className="sr-only" aria-live="polite">
            {activeItem ? `${itemName(activeItem, lang)} — ${activeItemIndex + 1} / ${n}` : ""}
          </p>
          <div className="mt-1 flex items-center justify-center gap-3">
            <span className="flex items-center gap-1 text-xs text-[var(--dim)]">
              <MoveHorizontal size={14} className="flex-none text-[var(--gold)]" />
              {t.dragToBrowse}
            </span>
            <span className="text-xs font-bold tabular-nums text-[var(--dim)]" dir="ltr">
              {activeItemIndex + 1} / {n}
            </span>
          </div>
          {n <= 12 && (
            <div className="mt-1 flex flex-wrap items-center justify-center" dir="ltr">
              {items.map((item, i) => (
                <button
                  key={item.id}
                  type="button"
                  aria-label={fmt(t.showItem, { name: itemName(item, lang) })}
                  aria-current={i === activeItemIndex || undefined}
                  onClick={() => goToItem(i)}
                  className="group flex h-9 w-7 items-center justify-center"
                >
                  <span
                    className={`block h-2.5 rounded-full transition-all duration-300 ${
                      i === activeItemIndex ? "w-6 bg-[var(--accent)]" : "w-2.5 bg-[var(--border)] group-hover:bg-[var(--gold)]"
                    }`}
                  />
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

/**
 * Moving strip ( «الأكثر طلبًا» and, in the motion template, every
 * category): the list is rendered twice and slid in the chosen
 * direction — rightward (cards enter from the left) or leftward — in a
 * seamless loop. The offset is driven from JS rather than a CSS
 * animation so the visitor can also drag/swipe the strip by hand —
 * with a flick's momentum — nudge it with the arrow buttons, and the
 * automatic motion then resumes from the new position instead of
 * jumping back. Hover or keyboard focus pauses it, a plain click/tap
 * toggles pause, and the pause button still works. Reduced-motion
 * visitors get no automatic motion, only their own drag and nudges.
 * Short lists repeat inside each copy so the loop never shows a gap;
 * strips off-screen do not animate.
 */
function ItemMarquee({
  items, lang, direction, paused, onTogglePause, nudge, renderCard,
}: {
  items: MenuItem[];
  lang: Lang;
  /** 1 = moves rightward, -1 = moves leftward. */
  direction: 1 | -1;
  paused: boolean;
  onTogglePause: () => void;
  /** Arrow-button nudge: dir -1 left / +1 right, nonce increments. */
  nudge?: { dir: number; nonce: number };
  renderCard: (item: MenuItem, decorative: boolean) => ReactNode;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const stateRef = useRef({
    offset: null as number | null,
    copyWidth: 0,
    hover: false,
    focusWithin: false,
    // After a drag the pointer is still hovering; don't let that keep the
    // strip paused — hover pauses again only after leaving and returning.
    suppressHover: false,
    momentum: 0,
    suppressClickUntil: 0,
    visible: true,
  });
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startOffset: number;
    lastX: number;
    lastT: number;
    velocity: number;
    moved: boolean;
  } | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const directionRef = useRef(direction);
  directionRef.current = direction;
  // Repeat short lists inside each copy so one copy is always wider
  // than the viewport and the loop stays seamless.
  const repeats = Math.max(1, Math.ceil(6 / Math.max(1, items.length)));
  const countRef = useRef(items.length * repeats);
  countRef.current = items.length * repeats;

  // Keep the offset in (-copyWidth, 0]: the two copies are identical, so
  // wrapping there is invisible and the loop never shows a gap.
  const normalize = (x: number, w: number) => {
    if (w <= 0) return x;
    const v = x % w;
    return v > 0 ? v - w : v;
  };
  const apply = () => {
    const s = stateRef.current;
    if (trackRef.current && s.offset !== null)
      trackRef.current.style.transform = `translate3d(${s.offset}px, 0, 0)`;
  };

  useEffect(() => {
    const copy = copyRef.current;
    if (!copy) return;
    const measure = () => {
      const w = copy.offsetWidth;
      const s = stateRef.current;
      if (w <= 0) return;
      s.copyWidth = w;
      s.offset = s.offset === null ? (directionRef.current > 0 ? -w : 0) : normalize(s.offset, w);
      apply();
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(copy);
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) stateRef.current.visible = e.isIntersecting;
      },
      { rootMargin: "120px 0px" },
    );
    if (viewportRef.current) io.observe(viewportRef.current);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = stateRef.current;
      const canMove =
        !pausedRef.current &&
        !dragRef.current &&
        !(s.hover && !s.suppressHover) &&
        !s.focusWithin &&
        !reduced.matches &&
        s.visible &&
        s.copyWidth > 0 &&
        s.offset !== null;
      if (s.offset !== null && s.copyWidth > 0 && !dragRef.current && s.visible) {
        let delta = 0;
        if (canMove) {
          // Same pace as before: one full copy every max(20, items × 5)s.
          const speed = s.copyWidth / Math.max(20, countRef.current * 5);
          delta += directionRef.current * speed * dt;
        }
        // Flick / arrow momentum carries on even while paused, so the
        // left/right arrows always move the strip.
        if (s.momentum !== 0 && !reduced.matches) {
          delta += s.momentum * dt;
          s.momentum *= Math.exp(-2.4 * dt);
          if (Math.abs(s.momentum) < 1) s.momentum = 0;
        }
        if (delta !== 0) {
          s.offset = normalize(s.offset + delta, s.copyWidth);
          apply();
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
    // Refs only: the loop reads live values through them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Left/right arrow buttons: give the strip a push in that direction
  // (an instant step for reduced-motion visitors).
  const nudgeNonce = nudge?.nonce ?? 0;
  const nudgeDir = nudge?.dir ?? 0;
  useEffect(() => {
    if (!nudgeNonce || !nudgeDir) return;
    const s = stateRef.current;
    if (s.offset === null || s.copyWidth <= 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      s.offset = normalize(s.offset + nudgeDir * 360, s.copyWidth);
      apply();
    } else {
      s.momentum = nudgeDir * 750;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nudgeNonce]);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const s = stateRef.current;
    if (s.offset === null || s.copyWidth <= 0) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startOffset: s.offset,
      lastX: e.clientX,
      lastT: performance.now(),
      velocity: 0,
      moved: false,
    };
    s.momentum = 0;
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const dx = e.clientX - d.startX;
    if (!d.moved) {
      // Below the threshold this is still a tap/click on a card button.
      if (Math.abs(dx) < 6) return;
      d.moved = true;
      setDragging(true);
      // Capture only now, so plain taps still reach the card buttons.
      viewportRef.current?.setPointerCapture(e.pointerId);
      // A drag that started on a button focused it; blur so focus-pause
      // doesn't hold the strip still after the drag ends.
      const active = document.activeElement;
      if (active instanceof HTMLElement && viewportRef.current?.contains(active)) active.blur();
    }
    const now = performance.now();
    const dt = (now - d.lastT) / 1000;
    if (dt > 0) {
      const instant = (e.clientX - d.lastX) / dt;
      d.velocity = d.velocity * 0.65 + instant * 0.35;
      d.lastX = e.clientX;
      d.lastT = now;
    }
    const s = stateRef.current;
    s.offset = normalize(d.startOffset + dx, s.copyWidth);
    apply();
  };

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    dragRef.current = null;
    if (!d.moved) return;
    setDragging(false);
    const s = stateRef.current;
    // The release click must not toggle pause or press a card button.
    s.suppressClickUntil = Date.now() + 350;
    s.suppressHover = true;
    const stale = performance.now() - d.lastT > 90;
    s.momentum = cancelled || stale ? 0 : Math.max(-1400, Math.min(1400, d.velocity));
  };

  return (
    <div
      ref={viewportRef}
      className={`marquee -mx-4 px-4 ${dragging ? "marquee-dragging" : ""}`}
      dir="ltr"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e, false)}
      onPointerCancel={(e) => endDrag(e, true)}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") stateRef.current.hover = true;
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") {
          stateRef.current.hover = false;
          stateRef.current.suppressHover = false;
        }
      }}
      onFocus={() => {
        stateRef.current.focusWithin = true;
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          stateRef.current.focusWithin = false;
      }}
      onDragStart={(e) => e.preventDefault()}
      onClickCapture={(e) => {
        if (Date.now() < stateRef.current.suppressClickUntil) {
          e.preventDefault();
          e.stopPropagation();
          stateRef.current.suppressClickUntil = 0;
        }
      }}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        onTogglePause();
      }}
    >
      <div ref={trackRef} className="marquee-track py-1">
        {[0, 1].map((copy) => (
          <div
            key={copy}
            ref={copy === 0 ? copyRef : undefined}
            aria-hidden={copy === 1 || undefined}
            className={`flex gap-3 pr-3 ${copy === 1 ? "marquee-copy" : ""}`}
          >
            {Array.from({ length: repeats }, (_, rep) =>
              items.map((item) => (
                <div key={`${rep}-${item.id}`} dir={langDir(lang)} className="w-[168px] flex-none sm:w-[196px]">
                  {renderCard(item, copy === 1 || rep > 0)}
                </div>
              )),
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function SectionTitle({ title, sub, subDir, icon }: { title: string; sub?: string; subDir?: "ltr" | "rtl"; icon?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-3">
      {icon}
      <h2 className="text-lg font-bold">{title}</h2>
      {sub && <span className="text-xs text-[var(--dim)]" dir={subDir ?? "ltr"}>{sub}</span>}
      <span className="h-px flex-1 bg-[var(--border)]" aria-hidden="true" />
    </div>
  );
}

/**
 * One unified frosted-glass card for every item, everywhere: same square
 * image (dish photos keep their unified deep-green canvas), same fixed-height
 * name (2 lines), secondary name (1 line), description (2 lines, reserved
 * even when empty), and price/add row. Lifts and shines on hover/touch,
 * pops when added to the cart.
 */
function ItemCard({ item, lang, t, productBg, categoryName: catName, qty, fav, onQty, onFav, decorative = false }: {
  item: MenuItem; lang: Lang; t: Strings; productBg: ProductBg; categoryName: string; qty: number; fav: boolean;
  onQty: (n: number) => void; onFav: () => void;
  /** Marquee loop copy: same card, kept out of the tab order. */
  decorative?: boolean;
}) {
  const tabIndex = decorative ? -1 : undefined;
  const bg = PRODUCT_BG[productBg];
  const img = itemImage(item);
  const name = itemName(item, lang);
  const secondaryRaw = lang === "ar" ? item.nameEn : item.nameAr;
  const secondary = secondaryRaw === name ? "" : secondaryRaw;
  const [justAdded, setJustAdded] = useState(false);

  const add = () => {
    onQty(1);
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 900);
  };

  return (
    <article className={`glass-card flex h-full flex-col rounded-[1.75rem] p-2.5 ${justAdded ? "card-pop" : ""}`}>
      <div
        className="relative aspect-square w-full flex-none overflow-hidden rounded-[1.35rem]"
        style={{ background: bg.background }}
      >
        {img ? (
          // The dish photo keeps its own baked-in green ground; a
          // chosen colour frames it inset on that colour with a
          // soft-light tint leaning the ground toward the colour.
          // "current" is full-bleed exactly as before.
          <div className={`absolute overflow-hidden ${bg.inset ? "inset-[6%] rounded-[1.05rem]" : "inset-0"}`}>
            <img
              src={img}
              alt={catName ? `${name} — ${catName}` : name}
              width={800}
              height={800}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-contain"
            />
            {bg.tint && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{ background: bg.tint, mixBlendMode: "soft-light" }}
              />
            )}
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-1" style={{ color: bg.placeholderInk }}>
            <ShoppingBasket size={34} />
            <span className="px-2 text-center text-sm font-bold">{name}</span>
          </div>
        )}
        <button
          type="button"
          tabIndex={tabIndex}
          aria-label={`${fav ? t.removeFavorite : t.addFavorite}: ${name}`}
          aria-pressed={fav}
          onClick={onFav}
          className="absolute start-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-black/45 backdrop-blur transition-transform duration-200 hover:scale-110 active:scale-95"
        >
          <Heart size={18} className={fav ? "text-[var(--gold-bright)]" : "text-white"} fill={fav ? "currentColor" : "none"} />
        </button>
        {justAdded && (
          <span className="fade-in absolute bottom-2 end-2 flex items-center gap-1 rounded-full bg-[#0f7a3d] px-2.5 py-1 text-xs font-bold text-white shadow-lg">
            <Check size={14} /> {t.added}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col px-1 pt-2.5">
        <h3 title={name} className="h-12 text-[15px] font-bold leading-6 line-clamp-2">{name}</h3>
        <p
          className="h-4 truncate text-xs leading-4 text-[var(--dim)]"
          dir={lang === "ar" ? "ltr" : "rtl"}
          style={{ textAlign: langDir(lang) === "rtl" ? "right" : "left" }}
        >
          {secondary || " "}
        </p>
        <p title={itemDesc(item, lang) || undefined} className="mt-1 h-10 text-xs leading-5 text-[var(--dim)] line-clamp-2">
          {itemDesc(item, lang)}
        </p>
        <div className="mt-auto flex h-11 items-center justify-between gap-1.5 pt-1.5">
          <Price value={item.price} sarLabel={t.sarFull} className="min-w-0 text-base sm:text-lg" />
          {qty === 0 ? (
            <button
              type="button"
              tabIndex={tabIndex}
              aria-label={`${t.addToCart}: ${name}`}
              onClick={add}
              className="flex flex-none items-center gap-0.5 whitespace-nowrap rounded-full bg-[var(--accent)] px-2.5 py-2 text-[13px] font-bold text-[var(--on-accent)] shadow-[0_8px_20px_var(--accent-shadow)] transition-transform duration-200 hover:scale-105 active:scale-95 sm:px-3.5 sm:text-sm"
            >
              <Plus size={15} /> {t.addToCart}
            </button>
          ) : (
            <div className="flex flex-none items-center gap-1 rounded-full bg-[var(--surface-alt)] p-1">
              <button type="button" tabIndex={tabIndex} aria-label={`${t.decreaseQty}: ${name}`} onClick={() => onQty(qty - 1)} className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--surface)] transition-transform duration-150 active:scale-90">
                <Minus size={16} />
              </button>
              <span className="min-w-6 text-center font-bold tabular-nums" aria-label={`${t.quantity} ${qty}`}>{qty}</span>
              <button type="button" tabIndex={tabIndex} aria-label={`${t.increaseQty}: ${name}`} onClick={() => onQty(qty + 1)} className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] transition-transform duration-150 active:scale-90">
                <Plus size={16} />
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

/**
 * «اتصل بنا» message form: builds the message and opens it in WhatsApp,
 * ready to send to the restaurant's number from the settings.
 */
function ContactForm({ settings, t }: { settings: Settings; t: Strings }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const send = () => {
    if (!message.trim()) {
      setError(t.formErrMessage);
      return;
    }
    setError("");
    const lines = [
      name.trim() && `${t.formName}: ${name.trim()}`,
      phone.trim() && `${t.formPhone}: ${phone.trim()}`,
      message.trim(),
    ].filter(Boolean);
    window.open(
      `https://wa.me/${waNumber(settings.whatsapp)}?text=${encodeURIComponent(lines.join("\n"))}`,
      "_blank",
      "noreferrer",
    );
  };

  return (
    <form
      className="glass mt-4 rounded-[2rem] p-5"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <h2 className="flex items-center gap-2 font-bold">
        <Send size={18} className="text-[var(--accent)]" /> {t.formTitle}
      </h2>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="contact-name" className={labelCls}>{t.formName}</label>
          <input
            id="contact-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t.formNamePlaceholder}
            maxLength={80}
            autoComplete="name"
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="contact-phone" className={labelCls}>{t.formPhone}</label>
          <input
            id="contact-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="05xxxxxxxx"
            maxLength={30}
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
            className={inputCls}
          />
        </div>
      </div>
      <div className="mt-3">
        <label htmlFor="contact-message" className={labelCls}>{t.formMessage}</label>
        <textarea
          id="contact-message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={t.formMessagePlaceholder}
          maxLength={1000}
          rows={4}
          aria-invalid={!!error}
          className={`${inputCls} resize-y`}
        />
        {error && (
          <p role="alert" className="mt-2 rounded-2xl px-3 py-2 text-sm font-semibold" style={{ background: "var(--error-bg)", color: "var(--error-text)" }}>
            {error}
          </p>
        )}
      </div>
      <button type="submit" className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[#0f7a3d] py-3.5 font-bold text-white shadow-lg transition-transform duration-200 hover:scale-[1.01] active:scale-[0.99]">
        <MessageCircle size={18} /> {t.formSend}
      </button>
      <p className="mt-2.5 text-center text-xs text-[var(--dim)]">{t.formNote}</p>
    </form>
  );
}

function CartSheet({
  lines, subtotal, settings, lang, t, onQty, onClose, onClearCart, onDone,
}: {
  lines: { item: MenuItem; qty: number }[];
  subtotal: number;
  settings: Settings;
  lang: Lang;
  t: Strings;
  onQty: (id: number, qty: number) => void;
  onClose: () => void;
  onClearCart: () => void;
  onDone: () => void;
}) {
  const [type, setType] = useState<"pickup" | "delivery">("pickup");
  const [address, setAddress] = useState("");
  // «موقعي»: the customer's device location as a maps link, attached
  // to the delivery order. Writing the address stays optional.
  const [locationUrl, setLocationUrl] = useState("");
  const [locationState, setLocationState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const deliveryFee = type === "delivery" ? settings.deliveryFee : 0;
  const total = subtotal + deliveryFee;
  const restaurantName = settingsText(settings.restaurantName, lang);

  const submit = useMutation({
    mutationFn: () =>
      api.submitOrder({
        customerName: "",
        orderType: type,
        address:
          type === "delivery"
            ? [address.trim(), locationUrl].filter(Boolean).join(" — ")
            : "",
        notes: "",
        lines: lines.map((l) => ({ itemId: l.item.id, nameAr: l.item.nameAr, price: l.item.price, qty: l.qty })),
      }),
    onError: () => setError(t.errSaveOrder),
  });

  const requestLocation = () => {
    if (!("geolocation" in navigator)) {
      setLocationState("error");
      return;
    }
    setLocationState("loading");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setLocationUrl(`https://www.google.com/maps?q=${latitude.toFixed(6)},${longitude.toFixed(6)}`);
        setLocationState("ready");
      },
      () => setLocationState("error"),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  };

  const sendWhatsApp = async () => {
    setError("");
    // The written address is optional for delivery: the customer can
    // attach «موقعي», write the address, both, or neither.
    if (settings.minOrder > 0 && subtotal < settings.minOrder)
      return setError(fmt(t.errMinOrder, { amount: formatPrice(settings.minOrder) }));
    const saved = await submit.mutateAsync().catch(() => null);
    const orderNo = saved?.orderId ? fmt(t.waOrderNo, { id: saved.orderId }) : t.waNewOrder;
    // Item lines carry the Arabic name in parentheses (outside Arabic)
    // so the restaurant always understands the order.
    const lineText = (l: { item: MenuItem; qty: number }) => {
      const localized = itemName(l.item, lang);
      const label = lang === "ar" || localized === l.item.nameAr ? localized : `${localized} (${l.item.nameAr})`;
      return `• ${label} × ${l.qty} = ${formatPrice(l.item.price * l.qty)} ${t.sar}`;
    };
    const textLines = [
      fmt(t.waGreeting, { order: orderNo, restaurant: restaurantName }),
      `${t.waType}: ${type === "delivery" ? t.delivery : t.pickup}`,
      ...(type === "delivery" && address.trim() ? [`${t.waAddress}: ${address.trim()}`] : []),
      ...(type === "delivery" && locationUrl ? [`${t.waLocation}: ${locationUrl}`] : []),
      "",
      ...lines.map(lineText),
      "",
      `${t.waSubtotal}: ${formatPrice(subtotal)} ${t.sar}`,
      ...(type === "delivery" ? [`${t.waDeliveryFee}: ${formatPrice(deliveryFee)} ${t.sar}`] : []),
      `${t.waTotal}: ${formatPrice(total)} ${t.sar} (${t.waInclVat})`,
    ];
    const url = `https://wa.me/${waNumber(settings.whatsapp)}?text=${encodeURIComponent(textLines.join("\n"))}`;
    const opened = window.open(url, "_blank");
    if (!opened) {
      // WhatsApp never opened (pop-up blocked): keep the products
      // in the cart so the visitor can allow pop-ups and retry,
      // instead of losing the order and the cart together.
      setError(t.errPopupBlocked);
      return;
    }
    // The order has been sent: empty the cart right away (and its
    // saved copy), not only when the visitor taps «done» — closing
    // this sheet or returning from WhatsApp must not resurrect the
    // sent products. The confirmation below stays on screen.
    onClearCart();
    setSent(true);
  };

  return (
    <div className="fade-in fixed inset-0 z-[60] flex items-end justify-center bg-[#0d2916]/60 backdrop-blur-sm sm:items-center" role="dialog" aria-label={t.cartTitle}>
      <div className="glass-strong pop-in max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-[2rem] p-4 pb-safe sm:rounded-[2rem]">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-bold"><ShoppingBasket size={20} className="text-[var(--accent)]" /> {t.cartTitle}</h2>
          <button type="button" aria-label={t.closeCart} onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface)]">
            <X size={18} />
          </button>
        </div>

        {sent ? (
          <div className="py-8 text-center">
            <p className="text-lg font-bold">{t.sentTitle}</p>
            <p className="mt-2 text-sm text-[var(--dim)]">{t.sentNote}</p>
            <button type="button" onClick={onDone} className="mt-5 rounded-full bg-[var(--accent)] px-6 py-2.5 font-bold text-[var(--on-accent)]">
              {t.doneBrowse}
            </button>
          </div>
        ) : lines.length === 0 ? (
          <p className="py-10 text-center text-[var(--dim)]">{t.emptyCart}</p>
        ) : (
          <>
            <ul className="space-y-2">
              {lines.map(({ item, qty }) => (
                <li key={item.id} className="glass flex items-center gap-3 rounded-[1.35rem] p-3">
                  {itemImage(item) && <img src={itemImage(item) ?? ""} alt="" width={800} height={800} className="h-14 w-14 flex-none rounded-2xl bg-[#133b1c] object-contain" />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{itemName(item, lang)}</p>
                    {lang !== "ar" && itemName(item, lang) !== item.nameAr && <p className="truncate text-xs text-[var(--dim)]" dir="rtl">{item.nameAr}</p>}
                    <Price value={item.price * qty} sarLabel={t.sarFull} className="text-[var(--accent)]" />
                  </div>
                  <div className="flex items-center gap-1 rounded-full bg-[var(--surface-alt)] p-1">
                    <button type="button" aria-label={`${t.decreaseQty}: ${itemName(item, lang)}`} onClick={() => onQty(item.id, qty - 1)} className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--surface)]">
                      {qty === 1 ? <Trash2 size={15} /> : <Minus size={15} />}
                    </button>
                    <span className="min-w-6 text-center font-bold tabular-nums">{qty}</span>
                    <button type="button" aria-label={`${t.increaseQty}: ${itemName(item, lang)}`} onClick={() => onQty(item.id, qty + 1)} className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)]">
                      <Plus size={15} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label={t.orderType}>
              <button type="button" aria-pressed={type === "pickup"} onClick={() => setType("pickup")} className={`glass flex items-center justify-center gap-2 rounded-[1.35rem] py-3 font-bold ${type === "pickup" ? "ring-2 ring-[var(--accent)]" : "text-[var(--dim)]"}`}>
                <Store size={18} /> {t.pickup}
              </button>
              <button type="button" aria-pressed={type === "delivery"} onClick={() => setType("delivery")} className={`glass flex items-center justify-center gap-2 rounded-[1.35rem] py-3 font-bold ${type === "delivery" ? "ring-2 ring-[var(--accent)]" : "text-[var(--dim)]"}`}>
                <Bike size={18} /> {t.delivery}
              </button>
            </div>

            {type === "delivery" && (
              <div className="mt-4">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={requestLocation}
                    disabled={locationState === "loading"}
                    aria-pressed={locationState === "ready"}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-full py-3 font-bold transition-transform duration-150 active:scale-[0.99] disabled:opacity-60 ${
                      locationState === "ready"
                        ? "bg-[var(--accent)] text-[var(--on-accent)] shadow-[0_10px_26px_var(--accent-shadow)]"
                        : "glass text-[var(--accent)] ring-1 ring-[var(--accent)]"
                    }`}
                  >
                    {locationState === "ready" ? <Check size={18} /> : <MapPin size={18} />}
                    {locationState === "loading"
                      ? t.locationLoading
                      : locationState === "ready"
                        ? t.locationAttached
                        : t.myLocation}
                  </button>
                  {locationState === "ready" && (
                    <button
                      type="button"
                      aria-label={t.removeLocation}
                      onClick={() => {
                        setLocationUrl("");
                        setLocationState("idle");
                      }}
                      className="glass flex h-11 w-11 flex-none items-center justify-center rounded-full text-[var(--dim)]"
                    >
                      <X size={17} />
                    </button>
                  )}
                </div>
                {locationState === "error" ? (
                  <p role="alert" className="mt-2 rounded-2xl px-3 py-2 text-sm font-semibold" style={{ background: "var(--error-bg)", color: "var(--error-text)" }}>
                    {t.locationError}
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-[var(--dim)]">{t.locationHint}</p>
                )}
                <label htmlFor="cust-address" className={`${labelCls} mt-3`}>
                  {t.deliveryAddress} <span className="font-semibold text-[var(--dim)]">({t.optional})</span>
                </label>
                <input {...FIELDS.submitOrder.address} id="cust-address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t.addressPlaceholder} className={inputCls} />
              </div>
            )}

            <dl className="glass mt-4 space-y-1.5 rounded-[1.35rem] p-4">
              <div className="flex justify-between"><dt className="text-[var(--dim)]">{t.subtotal}</dt><dd><Price value={subtotal} sarLabel={t.sarFull} /></dd></div>
              {type === "delivery" && (
                <div className="flex justify-between"><dt className="text-[var(--dim)]">{t.deliveryFee}</dt><dd><Price value={deliveryFee} sarLabel={t.sarFull} /></dd></div>
              )}
              <div className="flex justify-between border-t border-[var(--border)] pt-2 text-lg">
                <dt className="font-bold">{t.totalInclVat}</dt>
                <dd><Price value={total} sarLabel={t.sarFull} className="text-[var(--accent)]" /></dd>
              </div>
              {settings.minOrder > 0 && <p className="text-xs text-[var(--dim)]">{t.minOrderLabel}: <Price value={settings.minOrder} sarLabel={t.sarFull} /></p>}
            </dl>

            {error && (
              <p role="alert" className="mt-3 rounded-2xl px-3 py-2 text-sm font-semibold" style={{ background: "var(--error-bg)", color: "var(--error-text)" }}>
                {error}
              </p>
            )}
            {!settings.isOpen && (
              <p className="mt-3 rounded-2xl px-3 py-2 text-sm font-semibold" style={{ background: "var(--error-bg)", color: "var(--error-text)" }}>
                {t.closedWarn}
              </p>
            )}

            <button
              type="button"
              onClick={sendWhatsApp}
              disabled={submit.isPending}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-[#0f7a3d] py-3.5 text-lg font-bold text-white shadow-lg transition-transform duration-200 hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60"
            >
              {submit.isPending ? t.preparing : t.sendWhatsApp}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
