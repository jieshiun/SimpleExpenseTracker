import { afterEach, expect, it } from "vitest";
import { configureSafariViewport } from "./safariViewport";

const initial = "width=device-width, initial-scale=1.0, viewport-fit=cover";
const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1";
function meta() { const element = document.createElement("meta"); element.name = "viewport"; element.content = initial; document.head.append(element); return element; }
afterEach(() => { document.querySelectorAll('meta[name="viewport"]').forEach(element => element.remove()); });

it("adds the Safari focus guard before rendering without dropping safe-area or width directives", () => {
  const viewport = meta();
  configureSafariViewport(document, { userAgent: iphone, maxTouchPoints: 5 });
  configureSafariViewport(document, { userAgent: iphone, maxTouchPoints: 5 });
  expect(viewport.content).toBe(initial + ", maximum-scale=1");
  expect(viewport.content).not.toContain("user-scalable=no");
});
it("covers Safari standalone PWA and iPad desktop user agents", () => {
  const viewport = meta();
  configureSafariViewport(document, { userAgent: "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148", maxTouchPoints: 5, standalone: true });
  expect(viewport.content).toContain("maximum-scale=1");
  viewport.content = initial;
  configureSafariViewport(document, { userAgent: "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15", maxTouchPoints: 5 });
  expect(viewport.content).toContain("maximum-scale=1");
});
it("leaves Android, desktop, other iOS browsers and embedded webviews unchanged", () => {
  const viewport = meta();
  for (const userAgent of ["Mozilla/5.0 (Linux; Android 16) Chrome/140.0 Mobile Safari/537.36", iphone.replace("Version/26.0", "CriOS/140.0"), iphone.replace("Version/26.0", "FxiOS/140.0"), "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148", "Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15"])
    configureSafariViewport(document, { userAgent, maxTouchPoints: 0 });
  expect(viewport.content).toBe(initial);
});
it("replaces an existing maximum directive without duplicating it", () => {
  const viewport = meta(); viewport.content += ", maximum-scale=5";
  configureSafariViewport(document, { userAgent: iphone, maxTouchPoints: 5 });
  expect(viewport.content).toBe(initial + ", maximum-scale=1");
});
