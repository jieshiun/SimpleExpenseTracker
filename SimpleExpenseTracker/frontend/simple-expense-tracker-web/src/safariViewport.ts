type SafariNavigator = Pick<Navigator, "userAgent" | "maxTouchPoints"> & { standalone?: boolean };

// Safari honours maximum-scale for automatic form-focus zoom, while allowing
// manual pinch zoom for accessibility (WebKit's iOS 10+ interaction behaviour).
// Do not apply this to Android or embedded/other browsers, which may restrict
// manual zoom when given the same directive.
export function configureSafariViewport(doc: Document, browser: SafariNavigator) {
  const ua = browser.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && browser.maxTouchPoints > 1);
  const otherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA|FBAN|FBAV|Instagram/.test(ua);
  const safari = /Version\/.+Safari\//.test(ua) || browser.standalone === true;
  if (!ios || !safari || otherBrowser) return;
  const viewport = doc.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!viewport) return;
  const directives = viewport.content.split(",").map(value => value.trim()).filter(value => value && !/^maximum-scale\s*=/i.test(value));
  viewport.content = [...directives, "maximum-scale=1"].join(", ");
}
