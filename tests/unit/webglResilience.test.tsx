import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import {
  FaceFullscreenContext,
  FaceRendererRegistry,
  FaceStoreProvider,
  FaceView,
  StaticFaceFallback,
  builtInFaces,
  createPeerbotsFaceStore,
  isWebGLAvailable,
  resetWebGLAvailabilityCache,
  type FullscreenState,
} from "../../src";

describe("WebGL context leak prevention and FaceView resilience", () => {
  afterEach(() => {
    resetWebGLAvailabilityCache();
    vi.restoreAllMocks();
  });

  it("probes WebGL at most once and immediately releases the probe context via WEBGL_lose_context", () => {
    const loseContext = vi.fn();
    const fakeGl = {
      getExtension: vi.fn((name: string) =>
        name === "WEBGL_lose_context" ? { loseContext } : null,
      ),
    };
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(fakeGl as never);

    for (let i = 0; i < 20; i += 1) {
      expect(isWebGLAvailable()).toBe(true);
    }

    expect(getContextSpy).toHaveBeenCalledTimes(1);
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it("caches false safely when getContext throws and resets cleanly via resetWebGLAvailabilityCache", () => {
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockImplementation(() => {
        throw new Error("GPU process unavailable");
      });

    expect(isWebGLAvailable()).toBe(false);
    expect(isWebGLAvailable()).toBe(false);
    expect(getContextSpy).toHaveBeenCalledTimes(1);

    resetWebGLAvailabilityCache();
    getContextSpy.mockReturnValue({
      getExtension: () => null,
    } as never);

    expect(isWebGLAvailable()).toBe(true);
    expect(getContextSpy).toHaveBeenCalledTimes(2);
  });

  it("does not leak WebGL contexts across repeated FaceView re-renders in an interactive browser", () => {
    const loseContext = vi.fn();
    const fakeGl = {
      getExtension: vi.fn((name: string) =>
        name === "WEBGL_lose_context" ? { loseContext } : null,
      ),
    };
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(fakeGl as never);

    const originalUa = navigator.userAgent;
    const originalWebdriver = navigator.webdriver;
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 Chrome/132.0.0.0 Safari/537.36",
    });
    Object.defineProperty(navigator, "webdriver", {
      configurable: true,
      value: false,
    });

    const liveRegistry = new FaceRendererRegistry([
      {
        kind: "PixiFace",
        displayName: "Live WebGL Strategy",
        requiresWebGL: true,
        render: () => <div data-testid="live-webgl-face">Live WebGL</div>,
      },
    ]);

    const store = createPeerbotsFaceStore({
      isSilent: true,
      initialFace: builtInFaces[0],
    });

    try {
      const { rerender } = render(
        <FaceStoreProvider store={store}>
          <FaceView registry={liveRegistry} labels={{ loading: "Render 0" }} />
        </FaceStoreProvider>,
      );

      for (let i = 1; i <= 25; i += 1) {
        rerender(
          <FaceStoreProvider store={store}>
            <FaceView
              registry={liveRegistry}
              labels={{ loading: `Render ${i}` }}
            />
          </FaceStoreProvider>,
        );
      }

      expect(screen.getByTestId("live-webgl-face")).toBeInTheDocument();
      expect(getContextSpy).toHaveBeenCalledTimes(1);
      expect(loseContext).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value: originalUa,
      });
      Object.defineProperty(navigator, "webdriver", {
        configurable: true,
        value: originalWebdriver,
      });
    }
  });

  it("catches live WebGL renderer crashes in FaceView and recovers when switching faces", () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    let shouldThrow = true;
    function UnstableRenderer() {
      if (shouldThrow) {
        throw new Error("Simulated WebGL renderer crash");
      }
      return <div data-testid="recovered-face">Recovered</div>;
    }

    const unstableRegistry = new FaceRendererRegistry([
      {
        kind: "PixiFace",
        displayName: "Unstable Pixi Strategy",
        requiresWebGL: true,
        render: () => <UnstableRenderer />,
      },
    ]);

    const store = createPeerbotsFaceStore({
      isSilent: true,
      initialFace: builtInFaces[0],
    });

    try {
      const { rerender } = render(
        <FaceStoreProvider store={store}>
          <FaceView renderMode="live" registry={unstableRegistry} />
        </FaceStoreProvider>,
      );

      expect(screen.getByTestId("static-face-fallback")).toBeInTheDocument();

      shouldThrow = false;
      act(() => {
        store.getState().setFace(builtInFaces[1]);
      });
      rerender(
        <FaceStoreProvider store={store}>
          <FaceView renderMode="live" registry={unstableRegistry} />
        </FaceStoreProvider>,
      );

      expect(screen.getByTestId("recovered-face")).toBeInTheDocument();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("delegates fullscreen state to an ancestor FaceFullscreenContext without duplicating pseudo-fullscreen chrome", () => {
    const parentState: FullscreenState = {
      isFullscreen: true,
      isPseudoFullscreen: true,
      enterFullscreen: vi.fn().mockResolvedValue(undefined),
      exitFullscreen: vi.fn().mockResolvedValue(undefined),
      toggleFullscreen: vi.fn().mockResolvedValue(undefined),
    };

    const store = createPeerbotsFaceStore({
      isSilent: true,
      initialFace: builtInFaces[0],
    });

    const { container } = render(
      <FaceFullscreenContext.Provider value={parentState}>
        <FaceStoreProvider store={store}>
          <FaceView />
        </FaceStoreProvider>
      </FaceFullscreenContext.Provider>,
    );

    const viewContainer = container.querySelector("#face-view-container");
    expect(viewContainer).not.toHaveAttribute("data-pseudo-fullscreen");
  });

  it("replaces broken fallback images cleanly for Robotic and Hugo faces without accessibility violations", async () => {
    const store = createPeerbotsFaceStore({
      isSilent: true,
      initialFace: builtInFaces[2], // Robotic -> renders emotionIconPath
      initialMessage: {
        title: "Hi",
        speech: "",
        color: "Light Blue",
        emotion: "Happy",
      },
    });

    const { container, rerender } = render(
      <FaceStoreProvider store={store}>
        <StaticFaceFallback showSprites />
      </FaceStoreProvider>,
    );

    const roboticImg = container.querySelector("img");
    expect(roboticImg).not.toBeNull();

    act(() => {
      fireEvent.error(roboticImg!);
    });

    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText(":D")).toBeInTheDocument();

    const roboticAxe = await axe(container);
    expect(roboticAxe).toHaveNoViolations();

    // Switch to Hugo and simulate eye + cheek sprite errors
    act(() => {
      store.getState().setFace(builtInFaces[0]);
    });
    rerender(
      <FaceStoreProvider store={store}>
        <StaticFaceFallback showSprites />
      </FaceStoreProvider>,
    );

    const hugoImgs = container.querySelectorAll("img");
    expect(hugoImgs.length).toBeGreaterThanOrEqual(2);

    // First break a cheek image (eyes should remain)
    act(() => {
      fireEvent.error(hugoImgs[1]);
    });
    // Now break an eye image (falls back cleanly to emoticon since robotic icon already failed)
    act(() => {
      fireEvent.error(hugoImgs[0]);
    });

    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText(":D")).toBeInTheDocument();

    const hugoAxe = await axe(container);
    expect(hugoAxe).toHaveNoViolations();
  });
});
