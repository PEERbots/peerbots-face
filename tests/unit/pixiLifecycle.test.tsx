import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { useEffect, type ReactNode } from "react";

const tickCallbacks: Array<(ticker: { deltaTime: number; lastTime: number }) => void> = [];
let mockApplicationMountCount = 0;

const mockTextureDestroy = vi.fn();
const mockTextureFrom = vi.fn(() => ({
  destroy: mockTextureDestroy,
}));

const mockApp = {
  canvas: null as unknown as HTMLCanvasElement,
  resize: vi.fn(),
  renderer: {
    screen: { width: 800, height: 600 },
    width: 800,
    height: 600,
    background: { color: { toHex: () => "#abe3fa" } },
    on: vi.fn(),
    off: vi.fn(),
  },
};
const mockUseApplicationResult = {
  app: mockApp,
  isInitialised: true,
};

vi.mock("@pixi/react", () => ({
  Application: ({ children }: { children?: ReactNode }) => {
    useEffect(() => {
      mockApplicationMountCount += 1;
    }, []);
    return <div data-testid="mock-pixi-application">{children}</div>;
  },
  useApplication: () => mockUseApplicationResult,
  useExtend: () => undefined,
  useTick: (cb: (ticker: { deltaTime: number; lastTime: number }) => void) => {
    tickCallbacks.push(cb);
  },
}));

vi.mock("pixi.js", () => ({
  Container: class {},
  Graphics: class {},
  Sprite: class {},
  Text: class {},
  Spritesheet: class {},
  Assets: {
    load: vi.fn().mockResolvedValue(null),
  },
  Texture: {
    EMPTY: { destroy: vi.fn() },
    from: () => mockTextureFrom(),
  },
  Rectangle: class {
    constructor(
      public x: number,
      public y: number,
      public width: number,
      public height: number,
    ) {}
  },
}));

import {
  FaceStoreProvider,
  builtInFaces,
  createPeerbotsFaceStore,
} from "../../src";
import { PixiFaceView } from "../../src/components/PixiFaceView";
import { FaceBackground } from "../../src/components/FaceBackground";
import { FaceEyes } from "../../src/components/FaceEyes";
import { FaceMouth } from "../../src/components/FaceMouth";

function getReactProps(el: Element): Record<string, unknown> {
  const key = Object.keys(el).find((k) => k.startsWith("__reactProps$"));
  return key
    ? ((el as unknown as Record<string, unknown>)[key] as Record<
        string,
        unknown
      >)
    : {};
}

describe("PixiFaceView WebGL context-loss recovery and GPU resource hygiene", () => {
  afterEach(() => {
    tickCallbacks.length = 0;
    mockApplicationMountCount = 0;
    mockTextureDestroy.mockClear();
    mockTextureFrom.mockClear();
    mockApp.resize.mockClear();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("handles webglcontextlost by calling preventDefault, showing StaticFaceFallback, and restoring on webglcontextrestored", () => {
    const canvas = document.createElement("canvas");
    mockApp.canvas = canvas;

    const store = createPeerbotsFaceStore({
      isSilent: true,
      initialFace: builtInFaces[0],
    });

    render(
      <FaceStoreProvider store={store}>
        <PixiFaceView />
      </FaceStoreProvider>,
    );

    expect(screen.queryByTestId("static-face-fallback")).not.toBeInTheDocument();

    const lostEvent = new Event("webglcontextlost", { cancelable: true });
    act(() => {
      canvas.dispatchEvent(lostEvent);
    });

    expect(lostEvent.defaultPrevented).toBe(true);
    expect(screen.getByTestId("static-face-fallback")).toBeInTheDocument();

    act(() => {
      canvas.dispatchEvent(new Event("webglcontextrestored"));
    });

    expect(screen.queryByTestId("static-face-fallback")).not.toBeInTheDocument();
    expect(mockApp.resize).toHaveBeenCalled();
  });

  it("remounts Pixi Application after restore timeout and falls back permanently once retries are exhausted", () => {
    vi.useFakeTimers();
    const canvas = document.createElement("canvas");
    mockApp.canvas = canvas;

    const store = createPeerbotsFaceStore({
      isSilent: true,
      initialFace: builtInFaces[0],
    });

    render(
      <FaceStoreProvider store={store}>
        <PixiFaceView />
      </FaceStoreProvider>,
    );

    expect(mockApplicationMountCount).toBe(1);

    // Trigger 3 recovery remounts when webglcontextrestored never fires
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      act(() => {
        canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
      });
      expect(screen.getByTestId("static-face-fallback")).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(mockApplicationMountCount).toBe(attempt + 1);
    }

    // 4th loss exhausts retries and stays permanently on StaticFaceFallback
    act(() => {
      canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
      vi.advanceTimersByTime(4000);
    });
    expect(screen.getByTestId("static-face-fallback")).toBeInTheDocument();
    expect(screen.queryByTestId("mock-pixi-application")).not.toBeInTheDocument();
  });

  it("triggers app.resize() when fullscreen state changes", () => {
    const canvas = document.createElement("canvas");
    mockApp.canvas = canvas;

    const store = createPeerbotsFaceStore({
      isSilent: true,
      initialFace: builtInFaces[0],
    });

    render(
      <FaceStoreProvider store={store}>
        <PixiFaceView />
      </FaceStoreProvider>,
    );

    mockApp.resize.mockClear();
    act(() => {
      document.dispatchEvent(new Event("fullscreenchange"));
    });
    expect(mockApp.resize).toHaveBeenCalledTimes(1);
  });

  it("destroys the procedural radial gradient Texture when FaceBackground unmounts", () => {
    mockApp.canvas = document.createElement("canvas");

    const fake2d = {
      createRadialGradient: () => ({ addColorStop: vi.fn() }),
      fillStyle: "",
      fillRect: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      fake2d as never,
    );

    const { unmount } = render(<FaceBackground />);
    expect(mockTextureFrom).toHaveBeenCalledTimes(1);
    expect(mockTextureDestroy).not.toHaveBeenCalled();

    unmount();
    expect(mockTextureDestroy).toHaveBeenCalledWith(true);
  });

  it("animates FaceEyes eyebrows via transform scale without calling clear() on every tick", () => {
    mockApp.canvas = document.createElement("canvas");
    const spriteAvatarFace = builtInFaces.find(
      (f) =>
        f.kind === "PixiFace" &&
        f.type === "avatar" &&
        f.eyes.kind === "spritesheet",
    );
    expect(spriteAvatarFace).toBeDefined();
    const store = createPeerbotsFaceStore({
      isSilent: true,
      initialFace:
        spriteAvatarFace &&
        spriteAvatarFace.kind === "PixiFace" &&
        spriteAvatarFace.type === "avatar"
          ? { ...spriteAvatarFace, eyebrows: "delicateArch" }
          : builtInFaces[0],
    });

    const { container } = render(
      <FaceStoreProvider store={store}>
        <FaceEyes scale={1} />
      </FaceStoreProvider>,
    );

    const spriteEls = container.querySelectorAll("pixisprite");
    spriteEls.forEach((el) => {
      Object.assign(el as object, { scale: { x: 1, y: 1 } });
    });

    const eyebrowEls = container.querySelectorAll("pixigraphics");
    expect(eyebrowEls.length).toBe(2);

    const clearSpies = [vi.fn(), vi.fn()];
    const scales = [
      { x: 1, y: 1 },
      { x: 1, y: 1 },
    ];
    eyebrowEls.forEach((el, idx) => {
      Object.assign(el as object, {
        clear: clearSpies[idx],
        scale: scales[idx],
      });
    });

    const tick = tickCallbacks[tickCallbacks.length - 1];
    expect(tick).toBeDefined();
    for (let i = 0; i < 60; i += 1) {
      tick({ deltaTime: 1, lastTime: i * 16 });
    }

    expect(clearSpies[0]).not.toHaveBeenCalled();
    expect(clearSpies[1]).not.toHaveBeenCalled();
    expect(scales[0].x).not.toBe(1);
    expect(scales[1].x).not.toBe(1);
  });

  it("does not clear and redraw FaceMouth graphics every tick when idle and keeps draw prop identity stable", () => {
    mockApp.canvas = document.createElement("canvas");

    const store = createPeerbotsFaceStore({
      isSilent: true,
      initialFace: builtInFaces[0],
    });

    const clearSpy = vi.fn();
    const fakeGraphics = {
      clear: clearSpy,
      moveTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      lineTo: vi.fn(),
      ellipse: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
    };

    const { container, rerender } = render(
      <FaceStoreProvider store={store}>
        <FaceMouth scale={1} />
      </FaceStoreProvider>,
    );

    const pixiGraphicsEl = container.querySelector("pixigraphics");
    expect(pixiGraphicsEl).not.toBeNull();
    const initialDrawProp = getReactProps(pixiGraphicsEl!).draw;
    Object.assign(pixiGraphicsEl as object, fakeGraphics);

    const tick = tickCallbacks[tickCallbacks.length - 1];
    expect(tick).toBeDefined();
    for (let i = 0; i < 60; i += 1) {
      tick({ deltaTime: 1, lastTime: i * 16 });
    }

    expect(clearSpy.mock.calls.length).toBeLessThan(5);

    // Re-rendering with a new scale keeps the draw prop function identity stable
    rerender(
      <FaceStoreProvider store={store}>
        <FaceMouth scale={1.5} />
      </FaceStoreProvider>,
    );
    expect(getReactProps(pixiGraphicsEl!).draw).toBe(initialDrawProp);
  });

  it("scales FaceContainer to fit both width and height so the mouth stays inside wide short containers", () => {
    const prevScreen = mockApp.renderer.screen;
    const prevWidth = mockApp.renderer.width;
    const prevHeight = mockApp.renderer.height;
    mockApp.canvas = document.createElement("canvas");
    mockApp.renderer.screen = { width: 1280, height: 420 };
    mockApp.renderer.width = 1280;
    mockApp.renderer.height = 420;

    const spriteAvatarFace =
      builtInFaces.find(
        (f) =>
          f.kind === "PixiFace" &&
          f.type === "avatar" &&
          f.eyes.kind === "spritesheet",
      ) ?? builtInFaces[0];
    const store = createPeerbotsFaceStore({
      isSilent: true,
      initialFace: spriteAvatarFace,
    });

    try {
      const { container } = render(
        <FaceStoreProvider store={store}>
          <PixiFaceView />
        </FaceStoreProvider>,
      );

      // Find LeftEyeContainer (positioned at -300 * scale)
      const containers = Array.from(container.querySelectorAll("pixicontainer"));
      const leftEye = containers.find(
        (el) => getReactProps(el).label === "LeftEyeContainer",
      );
      expect(leftEye).toBeDefined();
      const leftEyePos = getReactProps(leftEye!).position as { x: number; y: number };
      const effectiveScale = Math.abs(leftEyePos.x) / 300;
      const mouthCenterY = 420 / 2 + effectiveScale * 240;

      // Mouth center + open-mouth depth must remain strictly within the 420px canvas height
      expect(mouthCenterY).toBeLessThan(400);
    } finally {
      mockApp.renderer.screen = prevScreen;
      mockApp.renderer.width = prevWidth;
      mockApp.renderer.height = prevHeight;
    }
  });
});
