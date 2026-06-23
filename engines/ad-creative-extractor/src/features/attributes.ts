export interface AttributeFeatures {
  adAttrTokens: boolean;   // class or data-* attributes contain ad-like tokens
  isIframe: boolean;        // the node is an iframe element
  crossOriginHint: boolean; // iframe src is on a different origin than the page
}

// Class tokens that reliably indicate an ad container.
const AD_CLASS_PREFIXES = ["ad-", "ads-"];
const AD_CLASS_SUFFIXES = ["-ad", "_ad"];
const AD_CLASS_EXACT = new Set(["ad", "ads"]);
const AD_CLASS_SUBSTRINGS = ["advertisement", "sponsored", "native-ad"];

function hasAdClassToken(className: string): boolean {
  return className.toLowerCase().split(/\s+/).some((token) => {
    if (token === "") return false;
    if (AD_CLASS_EXACT.has(token)) return true;
    if (AD_CLASS_PREFIXES.some((p) => token.startsWith(p))) return true;
    if (AD_CLASS_SUFFIXES.some((s) => token.endsWith(s))) return true;
    if (AD_CLASS_SUBSTRINGS.some((sub) => token.includes(sub))) return true;
    return false;
  });
}

// data-* attribute names that signal ad content.
function hasAdDataAttr(node: Element): boolean {
  for (const attr of Array.from(node.attributes)) {
    const name = attr.name.toLowerCase();
    if (name.startsWith("data-ad") || name.includes("sponsored")) return true;
  }
  return false;
}

function isCrossOriginSrc(src: string | null): boolean {
  if (!src || src === "about:blank") return false;
  try {
    return new URL(src).origin !== window.location.origin;
  } catch {
    return false;
  }
}

export function extractAttributeFeatures(node: Element): AttributeFeatures {
  const adAttrTokens = hasAdClassToken(node.className) || hasAdDataAttr(node);

  const isIframe = node.tagName === "IFRAME";
  const crossOriginHint =
    isIframe && isCrossOriginSrc(node.getAttribute("src"));

  return { adAttrTokens, isIframe, crossOriginHint };
}
