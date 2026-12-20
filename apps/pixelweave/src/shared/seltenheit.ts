/** Wie selten ein Wesen ist — Ruhe-Safari und Pixel-Kreaturen. */

export type Seltenheit = "haeufig" | "ungewoehnlich" | "selten" | "episch";

/** von häufig nach episch */
export const SELTENHEITEN: Seltenheit[] = ["haeufig", "ungewoehnlich", "selten", "episch"];
export const SELTENHEIT_NAME: Record<Seltenheit, string> = {
  haeufig: "Häufig", ungewoehnlich: "Ungewöhnlich", selten: "Selten", episch: "Episch",
};
export const SELTENHEIT_ZEICHEN: Record<Seltenheit, string> = { haeufig: "", ungewoehnlich: "◆", selten: "✨", episch: "🌟" };
