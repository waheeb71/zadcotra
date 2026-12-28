import type { Site } from "./ui";
import { itemImage, waNumber } from "./ui";

/**
 * SEO injection from the live site data (owner-editable in the control
 * panel): title, meta description, hidden meta keywords, Open Graph /
 * Twitter cards, and schema.org Restaurant + Menu structured data with
 * every item and its SAR price, so the full menu is machine-readable
 * even though the page renders client-side. Hidden keywords live only
 * in meta/structured data — never as visible or stuffed body text.
 */
export function applySeo(data: Site, heroImageUrl: string) {
  const s = data.settings;
  const title = s.seoTitle.trim() || `${s.restaurantName} | ${s.tagline}`;
  const description = s.seoDescription.trim() || s.welcome;
  const itemKeywords = data.items.map((i) => i.keywords.trim()).filter(Boolean);
  const keywords = [s.seoKeywords.trim(), ...itemKeywords].filter(Boolean).join(", ");

  document.title = title;
  setMeta("name", "description", description);
  if (keywords) setMeta("name", "keywords", keywords);
  setMeta("name", "robots", "index, follow");
  setMeta("name", "author", s.restaurantName);
  setMeta("property", "og:type", "website");
  setMeta("property", "og:locale", "ar_SA");
  setMeta("property", "og:site_name", s.restaurantName);
  setMeta("property", "og:title", title);
  setMeta("property", "og:description", description);
  setMeta("property", "og:image", heroImageUrl);
  setMeta("property", "og:image:alt", `${s.restaurantName} — ${s.tagline}`);
  setMeta("name", "twitter:card", "summary_large_image");
  setMeta("name", "twitter:title", title);
  setMeta("name", "twitter:description", description);
  setMeta("name", "twitter:image", heroImageUrl);
  setMeta("name", "twitter:image:alt", `${s.restaurantName} — ${s.tagline}`);
  // Local-search geo hints for the Khobar location.
  setMeta("name", "geo.region", "SA-04");
  setMeta("name", "geo.placename", "الخبر");

  const rating = parseRating(s.rating);
  const prices = data.items.map((i) => i.price).filter((p) => p > 0);
  const priceRange = prices.length
    ? `SAR ${Math.min(...prices)}-${Math.max(...prices)}`
    : undefined;
  const structured = {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    name: s.restaurantName,
    alternateName: "Fawal Zad Socotra",
    description,
    ...(keywords ? { keywords } : {}),
    image: heroImageUrl,
    telephone: `+${waNumber(s.phone)}`,
    servesCuisine: ["Yemeni", "مطعم يمني", "فطور يمني"],
    ...(priceRange ? { priceRange } : {}),
    currenciesAccepted: "SAR",
    paymentAccepted: "Cash",
    address: {
      "@type": "PostalAddress",
      streetAddress: s.address,
      addressLocality: "الخبر",
      addressRegion: "المنطقة الشرقية",
      addressCountry: "SA",
    },
    ...(s.googleUrl ? { sameAs: [s.googleUrl], hasMap: s.googleUrl } : {}),
    ...(rating
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: rating.value,
            reviewCount: rating.count,
          },
        }
      : {}),
    hasMenu: {
      "@type": "Menu",
      name: `منيو ${s.restaurantName}`,
      inLanguage: "ar",
      hasMenuSection: data.categories.map((cat) => ({
        "@type": "MenuSection",
        name: cat.nameAr,
        ...(cat.nameEn ? { alternateName: cat.nameEn } : {}),
        hasMenuItem: data.items
          .filter((i) => i.categoryId === cat.id)
          .map((i) => ({
            "@type": "MenuItem",
            name: i.nameAr,
            ...(itemImage(i) ? { image: itemImage(i) } : {}),
            ...(i.nameEn ? { alternateName: i.nameEn } : {}),
            ...(i.description ? { description: i.description } : {}),
            ...(i.keywords.trim() ? { keywords: i.keywords.trim() } : {}),
            offers: {
              "@type": "Offer",
              price: i.price,
              priceCurrency: "SAR",
              availability: "https://schema.org/InStock",
            },
          })),
      })),
    },
  };

  let script = document.getElementById("zad-structured-data") as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement("script");
    script.id = "zad-structured-data";
    script.type = "application/ld+json";
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(structured);
}

function setMeta(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

/** "4.4 من 417 مراجعة على Google" -> { value: 4.4, count: 417 } */
function parseRating(text: string): { value: number; count: number } | null {
  const nums = text.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).match(/[\d.]+/g);
  if (!nums || nums.length < 2) return null;
  const value = Number(nums[0]);
  const count = Number(nums[1]);
  if (!(value > 0 && value <= 5) || !(count > 0)) return null;
  return { value, count };
}
