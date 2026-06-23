export interface PromotionalFeatures {
  ctaDensity: number;              // 0–1: saturates at 1.0 when CTA phrases are present
  recommendationLanguage: boolean; // recommendation-widget phrases detected
}

const CTA_PHRASES = [
  "buy now",
  "shop now",
  "shop",
  "install",
  "get started",
  "sign up",
  "subscribe",
  "download",
  "try free",
  "try now",
  "start free",
  "claim",
  "get a free",
  "free trial",
  "free quote",
  "learn more",
  "order now",
  "add to cart",
];

const REC_PHRASES = [
  "recommended for you",
  "you might like",
  "you might also like",
  "more like this",
  "suggested for you",
  "because you viewed",
  "people also viewed",
  "sponsored recommendations",
  "promoted stories",
];

export function extractPromotionalFeatures(node: Element): PromotionalFeatures {
  const text = (node.textContent ?? "").toLowerCase();
  const matchCount = CTA_PHRASES.filter((phrase) => text.includes(phrase)).length;
  const ctaDensity = Math.min(1, matchCount);
  const recommendationLanguage = REC_PHRASES.some((phrase) => text.includes(phrase));

  return { ctaDensity, recommendationLanguage };
}
