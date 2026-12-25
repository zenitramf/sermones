import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { defineCollection } from "astro:content";

/** Written by `sermon publish` from the Obsidian notes (tools/convert.ts). The id is the sermon's date. */
const sermons = defineCollection({
  loader: glob({ base: "./src/content/sermons", pattern: "*.mdx" }),
  schema: z.object({
    title: z.string(),
    subtitle: z.string().optional(),
    lang: z.enum(["en", "es"]),
    reference: z.string().optional(),
    /** Sorts references in Bible order. */
    referenceOrder: z.number().optional(),
    cover: z.object({ width: z.number(), height: z.number() }).optional(),
    scriptures: z.array(z.string()),
    sections: z.array(z.object({ id: z.string(), title: z.string(), number: z.number().optional(), sub: z.boolean().optional() })),
    source: z.string(),
  }),
});

export const collections = { sermons };
