import { IMAGE_FOOTER, cardLines, type CardLine } from "@/lib/stats/cardImage";
import type { WrappedCard } from "@/lib/stats/wrappedScript";

// Draws a card onto a canvas in the browser (no DOM screenshot library needed: the card is text).

const WIDTH = 1080; // a 4:5 portrait image, the common size for sharing to social apps
const HEIGHT = 1350;
const PADDING = 96;
const FONT_PX: Record<CardLine["size"], number> = { title: 72, value: 96, label: 40 };
const LINE_HEIGHT = 1.35;
const FONT = "system-ui, -apple-system, sans-serif";

/** The card as a PNG file, named after it. */
export async function cardImageFile(card: WrappedCard): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");

  const background = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  background.addColorStop(0, "#059669"); // emerald-600, like the on-screen card
  background.addColorStop(1, "#0f172a"); // slate-900
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "top";
  let y = PADDING;
  for (const { text, size } of cardLines(card)) {
    ctx.font = `${size === "label" ? 500 : 700} ${FONT_PX[size]}px ${FONT}`;
    ctx.fillText(text, PADDING, y, WIDTH - 2 * PADDING); // maxWidth squeezes a long meal name to fit
    y += FONT_PX[size] * LINE_HEIGHT;
  }
  ctx.font = `500 ${FONT_PX.label}px ${FONT}`;
  ctx.fillText(IMAGE_FOOTER, PADDING, HEIGHT - PADDING - FONT_PX.label);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not make the image");
  return new File([blob], `wrapped-${card.id}.png`, { type: "image/png" });
}

const REVOKE_AFTER_MS = 10_000; // revoking at once can cancel the download in some browsers (Safari)

/** Saves the file through a temporary download link. */
export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
