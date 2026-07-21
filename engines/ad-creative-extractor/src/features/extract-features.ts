import type { FeatureSet } from "../scoring";
import { extractDisclosureFeatures } from "./disclosure";
import { extractAttributeFeatures } from "./attributes";
import { extractPromotionalFeatures } from "./promotional";
import { extractGeometryFeatures } from "./geometry";

/**
 * Compose all feature extractors into a single FeatureSet keyed by signal name.
 * Only non-zero entries are included — absent keys are treated as 0 by the scorer.
 */
export function extractFeatures(node: Element): FeatureSet {
  const disclosure = extractDisclosureFeatures(node);
  const attrs = extractAttributeFeatures(node);
  const promo = extractPromotionalFeatures(node);
  const geo = extractGeometryFeatures(node);

  // Ad-slot container elements often carry the class/data-attr tokens while the
  // iframe child carries the src. Check the parent when evaluating an iframe.
  const parentAttrs =
    attrs.isIframe && node.parentElement !== null
      ? extractAttributeFeatures(node.parentElement)
      : null;

  const hasDisclosure =
    disclosure.explicitDisclosure ||
    disclosure.accessibilityLabel ||
    disclosure.nearbyDisclosure;

  const hasAdTokens = attrs.adAttrTokens || (parentAttrs?.adAttrTokens ?? false);

  const features: FeatureSet = {};

  if (hasDisclosure)              features["explicit_disclosure_label"] = 1;
  if (hasAdTokens)                features["ad_attr_tokens"]            = 1;
  if (attrs.crossOriginHint)      features["cross_origin_iframe"]       = 1;
  if (promo.recommendationLanguage) features["recommendation_language"] = 1;
  if (promo.promotionalLanguage) features["promotional_language"] = 1;
  if (disclosure.weakDisclosure) features["weak_disclosure_label"] = 1;
  if (promo.ctaDensity > 0)       features["cta_density"]               = promo.ctaDensity;
  if (geo.sticky)                 features["sticky_placement"]          = 1;
  if (geo.standardAdSize)         features["standard_ad_dimensions"]    = 1;
  if (geo.editorialMarker)        features["editorial_marker_penalty"]  = 1;
  if (geo.navOrHeader)            features["nav_or_header_penalty"]     = 1;

  return features;
}
