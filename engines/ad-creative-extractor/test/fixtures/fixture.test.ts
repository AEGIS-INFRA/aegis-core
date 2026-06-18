import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const VALID_ACCESS_MODES = [
  "dom_subtree_accessible",
  "cross_origin_iframe_metadata_only",
  "shadow_host_only",
  "canvas_region_only",
  "video_container_only",
  "metadata_and_bounds_only",
] as const;

const VALID_SNAPSHOT_TYPES = [
  "dom_text_and_image",
  "image_only",
  "iframe_region",
  "canvas_region",
  "video_container",
  "metadata_only",
] as const;

const VALID_DECISIONS = ["extract", "ignore"] as const;
const VALID_LIKELIHOOD_BANDS = [
  "high-confidence",
  "likely",
  "possible",
  "unlikely",
] as const;

type AccessMode = (typeof VALID_ACCESS_MODES)[number];
type SnapshotType = (typeof VALID_SNAPSHOT_TYPES)[number];
type Decision = (typeof VALID_DECISIONS)[number];
type LikelihoodBand = (typeof VALID_LIKELIHOOD_BANDS)[number];

interface ExpectedSurface {
  surfaceId: string;
  description: string;
  expectedAdLikelihood: number;
  likelihoodBand: LikelihoodBand;
  likelihoodRange: { min: number; max: number };
  decision: Decision;
  accessMode: AccessMode;
  snapshotType: SnapshotType | null;
}

const fixturesDir = join(__dirname);

let surfaces: ExpectedSurface[];
let pageHtml: string;

beforeAll(() => {
  surfaces = JSON.parse(
    readFileSync(join(fixturesDir, "expected.json"), "utf-8")
  ) as ExpectedSurface[];

  pageHtml = readFileSync(join(fixturesDir, "news-page.html"), "utf-8");

  // Set only the body content. Replace iframe srcs with about:blank so happy-dom
  // does not attempt real network requests during structural DOM tests.
  const bodyContent = pageHtml.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";
  document.body.innerHTML = bodyContent.replace(
    /(<iframe[^>]*)\bsrc="[^"]*"/gi,
    '$1src="about:blank"'
  );
});

describe("golden fixture — expected.json", () => {
  it("defines exactly 4 surfaces", () => {
    expect(surfaces).toHaveLength(4);
  });

  it("every surface has a valid accessMode", () => {
    for (const surface of surfaces) {
      expect(VALID_ACCESS_MODES).toContain(surface.accessMode);
    }
  });

  it("every surface has a valid snapshotType or null", () => {
    for (const surface of surfaces) {
      if (surface.snapshotType !== null) {
        expect(VALID_SNAPSHOT_TYPES).toContain(surface.snapshotType);
      }
    }
  });

  it("every surface has a valid decision", () => {
    for (const surface of surfaces) {
      expect(VALID_DECISIONS).toContain(surface.decision);
    }
  });

  it("every surface has a valid likelihood band", () => {
    for (const surface of surfaces) {
      expect(VALID_LIKELIHOOD_BANDS).toContain(surface.likelihoodBand);
    }
  });

  it("expectedAdLikelihood falls within its declared likelihoodRange", () => {
    for (const surface of surfaces) {
      const { expectedAdLikelihood, likelihoodRange } = surface;
      expect(expectedAdLikelihood).toBeGreaterThanOrEqual(likelihoodRange.min);
      expect(expectedAdLikelihood).toBeLessThanOrEqual(likelihoodRange.max);
    }
  });

  it("ignored surfaces have no snapshotType", () => {
    for (const surface of surfaces) {
      if (surface.decision === "ignore") {
        expect(surface.snapshotType).toBeNull();
      }
    }
  });

  it("extracted surfaces have a snapshotType", () => {
    for (const surface of surfaces) {
      if (surface.decision === "extract") {
        expect(surface.snapshotType).not.toBeNull();
      }
    }
  });
});

describe("golden fixture — news-page.html", () => {
  it("contains every surface id from expected.json", () => {
    for (const surface of surfaces) {
      const el = document.getElementById(surface.surfaceId);
      expect(el, `missing element #${surface.surfaceId}`).not.toBeNull();
    }
  });

  it("sidebar iframe has a cross-origin src in the fixture HTML", () => {
    // Check the raw HTML rather than the DOM — the DOM has about:blank to
    // prevent happy-dom from making real network requests during tests.
    expect(pageHtml).toMatch(/id="sidebar-iframe"/);
    expect(pageHtml).toMatch(/src="https?:\/\//);
  });

  it("sponsored card has an explicit disclosure label", () => {
    const card = document.getElementById("sponsored-card");
    expect(card?.textContent).toMatch(/sponsored/i);
  });

  it("sticky promo is fixed to the bottom of the viewport", () => {
    const promo = document.getElementById("sticky-promo");
    expect(promo?.style.position).toBe("fixed");
    expect(promo?.style.bottom).toBe("0px");
  });

  it("editorial block has the editorial data attribute", () => {
    const editorial = document.getElementById("editorial-recommendations");
    expect(editorial?.dataset["editorial"]).toBe("true");
  });
});
