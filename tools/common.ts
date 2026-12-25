export type Lang = "en" | "es";

/** A problem to show the user as is: no stack trace. */
export class Fail extends Error {}

const SUPERSCRIPTS = "⁰¹²³⁴⁵⁶⁷⁸⁹";

/** Superscript digits (⁴⁶, and ˸ between chapter and verse) as plain ones. */
export function plainDigits(s: string): string {
  return s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹˸]/g, (c) => (c === "˸" ? ":" : String(SUPERSCRIPTS.indexOf(c))));
}

/** Letters and digits only, in lower case, for comparing text. Accents are kept. */
export function plain(s: string): string {
  return plainDigits(s).toLowerCase().replace(/[^\p{L}\p{Nd}]/gu, "");
}

/** Lower case, no accents, everything else a hyphen: "Un Hombre Atento" -> "un-hombre-atento". */
export function slug(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "section";
}

export function short(s: string): string {
  return s.length > 90 ? `${s.slice(0, 90)}…` : s;
}
