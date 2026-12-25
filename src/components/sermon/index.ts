import Ask from "./Ask.astro";
import H2 from "./H2.astro";
import H3 from "./H3.astro";
import H4 from "./H4.astro";
import Illustration from "./Illustration.astro";
import Num from "./Num.astro";
import Scripture from "./Scripture.astro";
import Section from "./Section.astro";
import Statement from "./Statement.astro";
import Verse from "./Verse.astro";

/** What the .mdx files can use. tools/convert.ts writes them. */
export const components = { Ask, Illustration, Num, Scripture, Section, Statement, Verse, h2: H2, h3: H3, h4: H4 };
