// Guards the things search engines rely on: every sitemap page exists, tool pages keep their
// explanation outside #root (so it survives the app loading), and the 404 and IndexNow files are in place.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");
const sitemap = read("public/sitemap.xml");
const urls = [...sitemap.matchAll(/<loc>https:\/\/tabandtally\.co\.uk\/([^<]*)<\/loc>/g)].map((m) => m[1]);
const tools = ["quidsin", "santa", "whipround", "tally", "killerpool", "pickers", "sweepstake", "quiz", "league",
  "signup", "finddate", "giftlist", "predictions", "knockout", "darts"];

describe("search basics", () => {
  it("every sitemap address has a page and a date", () => {
    expect(urls.length).toBeGreaterThan(30);
    for (const u of urls) expect(existsSync(resolve(root, u, "index.html")), u).toBe(true);
    expect(sitemap.match(/<url>/g)?.length).toBe(sitemap.match(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/g)?.length);
  });

  it("tool pages keep their explanation outside the app root", () => {
    for (const t of tools) {
      const html = read(`${t}/index.html`);
      expect(html, t).toMatch(/<div id="root"><\/div>\s*<!-- seo-more:start -->/);
      expect(html, t).toContain("<h2>Questions</h2>");
      expect(html, t).toContain('rel="canonical"');
      expect(urls, t).toContain(`${t}/`);
    }
  });

  it("builds every sitemap page and lists every guide on the home page", () => {
    const vite = read("vite.config.ts");
    const home = read("index.html");
    for (const u of urls.filter(Boolean)) expect(vite, u).toContain(`"${u}index.html"`);
    const guides = [...vite.matchAll(/"([a-z0-9-]+)": resolve\(import\.meta\.dirname, "\1\/index\.html"\)/g)].map((m) => m[1]);
    expect(guides.length).toBeGreaterThan(15);
    for (const g of guides) expect(home, g).toContain(`href="/${g}/"`);
  });

  it("has a noindex 404 page", () => {
    expect(read("404.html")).toContain('name="robots" content="noindex"');
    expect(read("wrangler.toml")).toMatch(/not_found_handling = "404-page"/);
  });

  it("serves the IndexNow key the workflow sends", () => {
    const keys = readdirSync(resolve(root, "public")).filter((f) => /^[0-9a-f]{32}\.txt$/.test(f));
    expect(keys).toHaveLength(1);
    const key = keys[0].slice(0, 32);
    expect(read(`public/${keys[0]}`)).toBe(key);
    expect(read(".github/workflows/android.yml")).toContain(`key:"${key}"`);
  });
});
