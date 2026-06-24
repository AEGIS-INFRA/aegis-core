import type { Bounds, VisualCapture } from "../contracts";
import type { ScreenshotProvider } from "./ScreenshotProvider";

export interface RegionCaptureOptions {
  captureScreenshot: boolean;
  /** Cross-origin targets cannot be captured regardless of the flag. */
  isCrossOrigin: boolean;
}

export interface RegionCaptureResult {
  visualCapture?: VisualCapture;
  /** Notes explaining what was/wasn't captured. */
  notes: string[];
}

/**
 * Orchestrates visual region capture with privacy gating.
 *
 * Rules (D1, D6):
 *  - `captureScreenshot: false` (default) → no-op; no provider called.
 *  - `isCrossOrigin: true`               → always records unavailable, never calls provider.
 *  - Otherwise                            → delegates to the injected ScreenshotProvider.
 */
export class RegionCaptureService {
  constructor(private readonly provider?: ScreenshotProvider) {}

  async capture(
    bounds: Bounds,
    options: RegionCaptureOptions
  ): Promise<RegionCaptureResult> {
    if (!options.captureScreenshot) {
      return { notes: ["capture_disabled"] };
    }

    if (options.isCrossOrigin) {
      return { notes: ["capture_unavailable_cross_origin"] };
    }

    if (this.provider === undefined) {
      return { notes: ["capture_no_provider"] };
    }

    try {
      const visualCapture = await this.provider.capture(bounds);
      return { visualCapture, notes: ["capture_success"] };
    } catch {
      return { notes: ["capture_failed"] };
    }
  }
}
