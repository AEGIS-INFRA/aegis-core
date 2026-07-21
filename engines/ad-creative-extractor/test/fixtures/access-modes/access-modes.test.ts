/**
 * Access-mode and frame-handling coverage fixtures (groups D and E).
 *
 * These differ from the golden fixture in intent. `news-page.html` asserts that
 * a realistic page produces sensible output; these assert *which code path* each
 * DOM construct takes, one construct per page, so a routing regression names its
 * own culprit.
 *
 * Every `expected` block below is measured from the current implementation, not
 * predicted — the suite is green on main. Where a case also carries a `target`,
 * the measured behaviour is known-wrong and the extra "documents gap" test
 * asserts the divergence still exists. Those gap tests are the regression gate:
 * fixing the underlying defect makes them fail, which forces the expectation to
 * be updated in the same commit as the fix.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { extractFeatures } from "../../../src/features";
import { scoreWithBreakdown } from "../../../src/scoring";
import { extract } from "../../../src/extraction";
import { resolveAccessMode } from "../../../src/resolver/AccessModeResolver";
import { getBounds } from "../../../src/features/geometry";
import { ACCESS_MODES, SNAPSHOT_TYPES } from "../../../src/contracts";
import type {
  AccessMode,
  AdCandidate,
  CreativeSnapshot,
  SnapshotType,
} from "../../../src/contracts";

interface Observed {
  score: number;
  firedSignals: string[];
  accessMode: AccessMode;
  snapshotType: SnapshotType;
  hasDomText: boolean;
  linkCount: number;
  extractionNotes: string[];
  resolverAccessMode: AccessMode;
}

interface CoverageCase {
  caseId: string;
  file: string;
  surfaceId: string;
  description: string;
  expected: Omit<Observed, "resolverAccessMode">;
  target: {
    accessMode?: AccessMode;
    snapshotType?: SnapshotType;
    extractionNotes?: string[];
    gap: string;
  } | null;
}

const dir = join(__dirname);
const cases = JSON.parse(
  readFileSync(join(dir, "expected.json"), "utf-8")
) as CoverageCase[];

beforeAll(() => {
  // Frame srcs must be readable as attributes without happy-dom fetching them.
  const w = window as unknown as {
    happyDOM?: { settings: { disableIframePageLoading?: boolean } };
  };
  if (w.happyDOM?.settings) w.happyDOM.settings.disableIframePageLoading = true;
});

/**
 * Mount a fixture body and run its inline scripts (innerHTML does not).
 *
 * happy-dom logs `NotSupportedError: Iframe page loading is disabled` to stderr
 * for every frame here. That is expected and harmless — the src attribute still
 * lands, which is all the scorer reads — and the golden acceptance suite emits
 * the same noise. Suppressing it would mean stubbing the parser, which is not
 * worth it.
 */
function mount(file: string): void {
  const html = readFileSync(join(dir, file), "utf-8");
  document.body.innerHTML =
    html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";
  for (const s of Array.from(document.body.querySelectorAll("script"))) {
    try {
      new Function(s.textContent ?? "")();
    } catch {
      /* shadow attach is best-effort under happy-dom */
    }
  }
}

/**
 * Mirrors CandidateDetector.evaluate: score the element, then derive the access
 * mode the way the *live* detector does — iframe+cross-origin, else DOM subtree.
 * `resolverAccessMode` is what AccessModeResolver would have said, so the two can
 * be compared. That comparison is the whole point of the D-group.
 */
function observe(el: Element): Observed {
  const features = extractFeatures(el);
  const { score, signals } = scoreWithBreakdown(features);
  const crossOrigin = (features["cross_origin_iframe"] ?? 0) > 0;
  const isIframe = el.tagName === "IFRAME";
  const accessMode: AccessMode =
    isIframe && crossOrigin
      ? "cross_origin_iframe_metadata_only"
      : "dom_subtree_accessible";

  const candidate = {
    candidateId: `cov-${el.id}`,
    adLikelihood: score,
    accessMode,
    bounds: getBounds(el),
    signals,
    source: { frameUrl: "about:blank", tagName: el.tagName.toLowerCase() },
    detectedAt: 0,
  } as unknown as AdCandidate;

  const snap: CreativeSnapshot = extract(candidate, el);

  return {
    score: Number(score.toFixed(3)),
    firedSignals: Object.entries(features)
      .filter(([, v]) => (v as number) > 0)
      .map(([k]) => k),
    accessMode,
    snapshotType: snap.snapshotType,
    hasDomText: (snap.domText ?? "").length > 0,
    linkCount: snap.linkUrls?.length ?? 0,
    extractionNotes: snap.extractionNotes ?? [],
    resolverAccessMode: resolveAccessMode(candidate),
  };
}

describe("access-mode fixtures — manifest integrity", () => {
  it("declares 14 cases with unique ids", () => {
    expect(cases).toHaveLength(14);
    expect(new Set(cases.map((c) => c.caseId)).size).toBe(14);
  });

  it("every declared access mode and snapshot type is a real contract value", () => {
    for (const c of cases) {
      expect(ACCESS_MODES).toContain(c.expected.accessMode);
      expect(SNAPSHOT_TYPES).toContain(c.expected.snapshotType);
      if (c.target?.accessMode) expect(ACCESS_MODES).toContain(c.target.accessMode);
      if (c.target?.snapshotType) expect(SNAPSHOT_TYPES).toContain(c.target.snapshotType);
    }
  });

  it("every target documents its gap", () => {
    for (const c of cases) {
      if (c.target) expect(c.target.gap.length).toBeGreaterThan(40);
    }
  });
});

describe.each(cases)("$caseId — $description", (c) => {
  let observed: Observed;

  beforeAll(() => {
    mount(c.file);
    const el = document.getElementById(c.surfaceId);
    expect(el, `missing #${c.surfaceId} in ${c.file}`).not.toBeNull();
    observed = observe(el as Element);
  });

  it("scores as expected", () => {
    expect(observed.score).toBe(c.expected.score);
  });

  it("fires exactly the expected signals", () => {
    expect(observed.firedSignals.sort()).toEqual([...c.expected.firedSignals].sort());
  });

  it("takes the expected access mode and snapshot type", () => {
    expect(observed.accessMode).toBe(c.expected.accessMode);
    expect(observed.snapshotType).toBe(c.expected.snapshotType);
  });

  it("produces the expected extraction payload", () => {
    expect(observed.hasDomText).toBe(c.expected.hasDomText);
    expect(observed.linkCount).toBe(c.expected.linkCount);
    expect(observed.extractionNotes.sort()).toEqual(
      [...c.expected.extractionNotes].sort()
    );
  });

  if (c.target) {
    it(`documents gap: ${c.target.gap.slice(0, 70)}...`, () => {
      if (c.target?.accessMode) {
        // The live detector still disagrees with the intended routing.
        expect(observed.accessMode).not.toBe(c.target.accessMode);
      }
      if (c.target?.snapshotType) {
        expect(observed.snapshotType).not.toBe(c.target.snapshotType);
      }
      if (c.target?.extractionNotes) {
        for (const note of c.target.extractionNotes) {
          expect(observed.extractionNotes).not.toContain(note);
        }
      }
    });
  }
});

describe("D32 — resolver parity across every construct on one page", () => {
  beforeAll(() => mount("mode-resolver-parity.html"));

  const constructs = [
    { id: "parity-canvas", live: "dom_subtree_accessible", resolver: "canvas_region_only" },
    { id: "parity-video", live: "dom_subtree_accessible", resolver: "video_container_only" },
    { id: "parity-empty", live: "dom_subtree_accessible", resolver: "dom_subtree_accessible" },
    {
      id: "parity-frame",
      live: "cross_origin_iframe_metadata_only",
      resolver: "cross_origin_iframe_metadata_only",
    },
  ] as const;

  it.each(constructs)("$id routes live=$live resolver=$resolver", (con) => {
    const o = observe(document.getElementById(con.id) as Element);
    expect(o.accessMode).toBe(con.live);
    expect(o.resolverAccessMode).toBe(con.resolver);
  });

  it("documents gap: canvas and video diverge; wiring the resolver closes D27-D30", () => {
    const diverging = constructs
      .filter((con) => {
        const o = observe(document.getElementById(con.id) as Element);
        return o.accessMode !== o.resolverAccessMode;
      })
      .map((con) => con.id);
    expect(diverging).toEqual(["parity-canvas", "parity-video"]);
  });
});
