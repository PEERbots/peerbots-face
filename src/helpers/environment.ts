let cachedWebGLAvailable: boolean | null = null;

/**
 * Resets the cached WebGL availability result. Intended for tests that stub
 * `HTMLCanvasElement.prototype.getContext` across cases.
 */
export function resetWebGLAvailabilityCache(): void {
  cachedWebGLAvailable = null;
}

export function isWebGLAvailable(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  if (cachedWebGLAvailable !== null) {
    return cachedWebGLAvailable;
  }
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2") ||
      canvas.getContext("webgl") ||
      canvas.getContext("experimental-webgl");
    const available = Boolean(gl);
    if (
      gl &&
      "getExtension" in gl &&
      typeof gl.getExtension === "function"
    ) {
      const loseContextExt = gl.getExtension("WEBGL_lose_context");
      if (
        loseContextExt &&
        typeof loseContextExt.loseContext === "function"
      ) {
        loseContextExt.loseContext();
      }
    }
    canvas.width = 0;
    canvas.height = 0;
    cachedWebGLAvailable = available;
    return available;
  } catch (err) {
    void err;
    cachedWebGLAvailable = false;
    return false;
  }
}

export function isHeadlessOrTestEnvironment(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return true;
  }
  const ua = navigator.userAgent || "";
  if (
    ua.includes("peerbots-pa11y-ci") ||
    ua.toLowerCase().includes("jsdom") ||
    Boolean(navigator.webdriver) ||
    Boolean((window as unknown as { __VITEST_BROWSER__?: boolean }).__VITEST_BROWSER__)
  ) {
    return true;
  }
  return !isWebGLAvailable();
}
