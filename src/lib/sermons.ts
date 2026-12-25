import { getCollection, type CollectionEntry } from "astro:content";

export type Sermon = CollectionEntry<"sermons">;
export const LANGUAGE = { en: "English", es: "Spanish" } as const;

/** Newest first. */
export async function allSermons(): Promise<Sermon[]> {
  return (await getCollection("sermons")).sort((a, b) => b.id.localeCompare(a.id));
}

export function formatDate(date: string, month: "long" | "short" = "long"): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month, day: "numeric", timeZone: "UTC" });
}
