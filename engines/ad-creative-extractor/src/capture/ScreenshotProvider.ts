import type { Bounds, VisualCapture } from "../contracts";

/**
 * Injectable provider for visual region capture.
 * Implementations are supplied by the host environment (browser extension,
 * test harness, etc.). The SDK itself ships no capture implementation — D6.
 */
export interface ScreenshotProvider {
  capture(bounds: Bounds): Promise<VisualCapture>;
}
