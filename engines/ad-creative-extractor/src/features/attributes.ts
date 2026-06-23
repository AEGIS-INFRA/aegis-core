export interface AttributeFeatures {
  adAttrTokens: boolean;   // class or data-* attributes contain ad-like tokens
  isIframe: boolean;        // the node is an iframe element
  crossOriginHint: boolean; // iframe src is on a different origin than the page
}
