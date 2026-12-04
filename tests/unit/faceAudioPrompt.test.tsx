import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  FaceAudioPrompt,
  FaceStoreContext,
  createPeerbotsFaceStore,
} from "../../src";

describe("FaceAudioPrompt hints", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows the iOS Silent Mode and volume hint on iPad/iPhone", () => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1",
    );
    const store = createPeerbotsFaceStore();

    render(
      <FaceStoreContext.Provider value={store}>
        <FaceAudioPrompt />
      </FaceStoreContext.Provider>,
    );

    expect(screen.getByTestId("face-audio-hint")).toHaveTextContent(
      /Silent Mode is off and volume is up/i,
    );
  });

  it("shows the check-volume hint on non-iOS devices", () => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120.0.0.0 Safari/537.36",
    );
    const store = createPeerbotsFaceStore();

    render(
      <FaceStoreContext.Provider value={store}>
        <FaceAudioPrompt />
      </FaceStoreContext.Provider>,
    );

    expect(screen.getByTestId("face-audio-hint")).toHaveTextContent(
      /device volume is turned up/i,
    );
  });

  it("preserves inline-flex for inline positioning and constrains width for floating positions", () => {
    const store = createPeerbotsFaceStore();

    const { rerender } = render(
      <FaceStoreContext.Provider value={store}>
        <FaceAudioPrompt position="inline" />
      </FaceStoreContext.Provider>,
    );
    const inlineContainer = screen.getByTestId("face-audio-prompt");
    expect(inlineContainer.className).toContain("pbf:inline-flex");
    expect(inlineContainer.className).not.toMatch(/(^|\s)pbf:flex(\s|$)/);

    rerender(
      <FaceStoreContext.Provider value={store}>
        <FaceAudioPrompt position="fixed" />
      </FaceStoreContext.Provider>,
    );
    const fixedContainer = screen.getByTestId("face-audio-prompt");
    expect(fixedContainer.className).toContain("pbf:w-max");
    expect(fixedContainer.className).toContain("pbf:max-w-[calc(100%-2rem)]");
  });

  it("omits the hint pill when the configured hint label is empty", () => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120.0.0.0 Safari/537.36",
    );
    const store = createPeerbotsFaceStore();

    render(
      <FaceStoreContext.Provider value={store}>
        <FaceAudioPrompt labels={{ checkVolumeHint: "   " }} />
      </FaceStoreContext.Provider>,
    );

    expect(screen.queryByTestId("face-audio-hint")).not.toBeInTheDocument();
  });

  it("uses an opaque high-contrast background on the hint pill so axe-core/Pa11y can verify contrast over WebGL canvases", () => {
    const store = createPeerbotsFaceStore();

    render(
      <FaceStoreContext.Provider value={store}>
        <FaceAudioPrompt />
      </FaceStoreContext.Provider>,
    );

    const hint = screen.getByTestId("face-audio-hint");
    expect(hint.className).toContain("pbf:bg-white");
    expect(hint.className).not.toContain("pbf:bg-white/");
    expect(hint.className).toContain("pbf:text-gray-900");
  });
});
