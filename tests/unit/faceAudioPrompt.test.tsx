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
});
