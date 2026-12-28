import riyalUrl from "./assets/riyal.png";
import type { ApiResponse } from "./api";
import type { api } from "./api";

export type Site = ApiResponse<typeof api, "getSite">;
export type MenuItem = Site["items"][number];
export type Category = Site["categories"][number];
export type Settings = Site["settings"];

import { MENU_IMAGES } from "./menu-images";

export type ProductBg = Settings["productBg"];

/**
 * Product-photo background choices (panel → settings). The dish
 * photos carry their green ground baked into the image, so the
 * chosen colour is the card photo area's background: "current" is
 * exactly today's full-bleed deep-green radial; "deep" (the logo
 * photo's deep green) and "olive" (a lighter warm olive) frame the
 * photo inset on that colour with a soft-light tint over the photo
 * so its baked ground leans toward the chosen colour, while the
 * dish itself stays untouched. Shared by the storefront card and
 * the panel preview so the preview is exact.
 */
export const PRODUCT_BG: Record<
  ProductBg,
  { background: string; inset: boolean; tint: string | null; placeholderInk: string }
> = {
  current: {
    background: "radial-gradient(120% 120% at 50% 42%, #fdf6e7 0%, #f7e8d0 55%, #efe0c2 100%)",
    inset: false,
    tint: null,
    placeholderInk: "#163f1e",
  },
  deep: {
    background: "radial-gradient(120% 120% at 50% 42%, #175c33 0%, #0c4527 55%, #06331c 100%)",
    inset: true,
    tint: "rgba(6, 51, 28, 0.4)",
    placeholderInk: "#fffdf8",
  },
  olive: {
    background: "radial-gradient(120% 120% at 50% 42%, #9aa35e 0%, #7d8747 55%, #5f6a33 100%)",
    inset: true,
    tint: "rgba(154, 163, 94, 0.5)",
    placeholderInk: "#163f1e",
  },
};

export function itemImage(item: MenuItem): string | null {
  if (item.imageUrl) return item.imageUrl;
  if (item.imageAsset) return MENU_IMAGES[item.imageAsset] ?? null;
  return null;
}

/**
 * The category's own photo (uploaded or assigned in the panel); when none
 * is set, the first item in the category that has a photo.
 */
export function categoryImage(cat: Category, items: MenuItem[]): string | null {
  if (cat.imageUrl) return cat.imageUrl;
  if (cat.imageAsset) return MENU_IMAGES[cat.imageAsset] ?? null;
  const first = items.find((i) => i.categoryId === cat.id && itemImage(i));
  return first ? itemImage(first) : null;
}

export function formatPrice(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, "");
}

/** Price with the official Saudi Riyal symbol beside the number. */
export function Price({ value, className = "", sarLabel = "ريال سعودي" }: { value: number; className?: string; sarLabel?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 font-bold tabular-nums ${className}`} aria-label={`${formatPrice(value)} ${sarLabel}`}>
      <span aria-hidden="true">{formatPrice(value)}</span>
      <span
        aria-hidden="true"
        className="riyal-symbol"
        style={{ WebkitMaskImage: `url(${riyalUrl})`, maskImage: `url(${riyalUrl})` }}
      />
      <span className="sr-only">{sarLabel}</span>
    </span>
  );
}

export function waNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("966")) return digits;
  if (digits.startsWith("0")) return `966${digits.slice(1)}`;
  return digits;
}

export const inputCls =
  "w-full rounded-2xl border border-[var(--glass-border)] bg-[var(--surface)] px-3.5 py-2.5 text-base text-[var(--text)] shadow-[inset_0_1px_0_var(--glass-highlight)] outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-[var(--dim)] focus:border-[var(--accent)] focus:ring-4 focus:ring-[var(--accent-soft)]";
export const labelCls = "mb-1 block text-sm font-semibold text-[var(--text)]";
