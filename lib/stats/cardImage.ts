import { describeChange, describeValue } from "@/lib/stats/wrappedFormat";
import type { WrappedCard } from "@/lib/stats/wrappedScript";

// A Wrapped card as a shareable image (W7, decision 5: one card as an image, no public links). The
// image holds only what the card shows.

export interface CardLine {
  text: string;
  size: "title" | "value" | "label";
}

const MAX_RANKING_ITEMS = 5;
export const IMAGE_FOOTER = "NutriPlan Wrapped";

/** The card's text from top to bottom, as the image draws it. */
export function cardLines(card: WrappedCard): CardLine[] {
  const stats = card.stats.flatMap(({ stat, change }): CardLine[] => {
    const { value } = stat;
    const shown: CardLine[] =
      value.kind === "ranking"
        ? value.items.slice(0, MAX_RANKING_ITEMS).map((item, i) => ({ text: `${i + 1}. ${item.label} · ${item.value.toLocaleString("en-US")}`, size: "label" }))
        : [{ text: describeValue(value), size: "value" }];
    const changed: CardLine[] = change !== undefined && value.kind === "number" ? [{ text: describeChange(change, value.unit), size: "label" }] : [];
    return [{ text: stat.title, size: "label" }, ...shown, ...changed];
  });
  return [{ text: card.title, size: "title" }, ...stats];
}

/**
 * Opens the share sheet with the image where the browser can share files (most phones), otherwise
 * downloads it. Closing the share sheet is not an error.
 */
export async function shareOrDownload(file: File, download: (file: File) => void): Promise<void> {
  if (!navigator.canShare?.({ files: [file] })) return download(file);
  try {
    await navigator.share({ files: [file], title: IMAGE_FOOTER });
  } catch (err) {
    if (!(err instanceof DOMException && err.name === "AbortError")) throw err;
  }
}
