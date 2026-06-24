import { describe, it, expect, vi } from "vitest";
import { RegionCaptureService } from "./RegionCaptureService";
import type { ScreenshotProvider } from "./ScreenshotProvider";
import type { Bounds, VisualCapture } from "../contracts";

const BOUNDS: Bounds = { x: 0, y: 0, width: 300, height: 250 };

const VISUAL_CAPTURE: VisualCapture = {
  localRef: "local://captures/abc123.png",
  width: 300,
  height: 250,
  format: "png",
};

function makeProvider(result: VisualCapture = VISUAL_CAPTURE): ScreenshotProvider {
  return { capture: vi.fn().mockResolvedValue(result) };
}

describe("RegionCaptureService — captureScreenshot disabled (default)", () => {
  it("returns no visualCapture when captureScreenshot is false", async () => {
    const service = new RegionCaptureService(makeProvider());
    const result = await service.capture(BOUNDS, {
      captureScreenshot: false,
      isCrossOrigin: false,
    });
    expect(result.visualCapture).toBeUndefined();
  });

  it("records capture_disabled note", async () => {
    const service = new RegionCaptureService(makeProvider());
    const result = await service.capture(BOUNDS, {
      captureScreenshot: false,
      isCrossOrigin: false,
    });
    expect(result.notes).toContain("capture_disabled");
  });

  it("never calls the provider when flag is false", async () => {
    const provider = makeProvider();
    const service = new RegionCaptureService(provider);
    await service.capture(BOUNDS, { captureScreenshot: false, isCrossOrigin: false });
    expect(provider.capture).not.toHaveBeenCalled();
  });
});

describe("RegionCaptureService — cross-origin target", () => {
  it("returns no visualCapture for cross-origin targets even when flag is true", async () => {
    const service = new RegionCaptureService(makeProvider());
    const result = await service.capture(BOUNDS, {
      captureScreenshot: true,
      isCrossOrigin: true,
    });
    expect(result.visualCapture).toBeUndefined();
  });

  it("records capture_unavailable_cross_origin note", async () => {
    const service = new RegionCaptureService(makeProvider());
    const result = await service.capture(BOUNDS, {
      captureScreenshot: true,
      isCrossOrigin: true,
    });
    expect(result.notes).toContain("capture_unavailable_cross_origin");
  });

  it("never calls the provider for cross-origin targets", async () => {
    const provider = makeProvider();
    const service = new RegionCaptureService(provider);
    await service.capture(BOUNDS, { captureScreenshot: true, isCrossOrigin: true });
    expect(provider.capture).not.toHaveBeenCalled();
  });
});

describe("RegionCaptureService — capture enabled, same-origin", () => {
  it("calls the provider with the supplied bounds", async () => {
    const provider = makeProvider();
    const service = new RegionCaptureService(provider);
    await service.capture(BOUNDS, { captureScreenshot: true, isCrossOrigin: false });
    expect(provider.capture).toHaveBeenCalledWith(BOUNDS);
  });

  it("returns the VisualCapture from the provider", async () => {
    const service = new RegionCaptureService(makeProvider());
    const result = await service.capture(BOUNDS, {
      captureScreenshot: true,
      isCrossOrigin: false,
    });
    expect(result.visualCapture).toEqual(VISUAL_CAPTURE);
  });

  it("records capture_success note", async () => {
    const service = new RegionCaptureService(makeProvider());
    const result = await service.capture(BOUNDS, {
      captureScreenshot: true,
      isCrossOrigin: false,
    });
    expect(result.notes).toContain("capture_success");
  });

  it("records capture_no_provider when no provider is injected", async () => {
    const service = new RegionCaptureService();
    const result = await service.capture(BOUNDS, {
      captureScreenshot: true,
      isCrossOrigin: false,
    });
    expect(result.visualCapture).toBeUndefined();
    expect(result.notes).toContain("capture_no_provider");
  });

  it("records capture_failed when the provider throws", async () => {
    const provider: ScreenshotProvider = {
      capture: vi.fn().mockRejectedValue(new Error("GPU error")),
    };
    const service = new RegionCaptureService(provider);
    const result = await service.capture(BOUNDS, {
      captureScreenshot: true,
      isCrossOrigin: false,
    });
    expect(result.visualCapture).toBeUndefined();
    expect(result.notes).toContain("capture_failed");
  });
});
