import { useCallback, useEffect, useRef, useState } from "react";
import { Application, useApplication, useExtend } from "@pixi/react";
import { Container, Graphics, Sprite, Text } from "pixi.js";
import { addFullscreenChangeListener } from "../helpers/fullscreen";
import {
  FaceStoreContext,
  useFaceStore,
  useFaceStoreInstance,
} from "../store/FaceStoreContext";
import { FaceContainer } from "./FaceContainer";
import { FaceFullScreenButton } from "./FaceFullScreenButton";
import { FaceScrollToTopButton } from "./FaceScrollToTopButton";
import { StaticFaceFallback } from "./StaticFaceFallback";

const CONTEXT_RESTORE_TIMEOUT_MS = 4000;
const MAX_RECOVERY_ATTEMPTS = 3;

interface PixiContextLifecycleGuardProps {
  containerEl: HTMLDivElement;
  onContextLost: () => void;
  onContextRestored: () => void;
}

function PixiContextLifecycleGuard({
  containerEl,
  onContextLost,
  onContextRestored,
}: PixiContextLifecycleGuardProps) {
  const { app, isInitialised } = useApplication();
  const onLostRef = useRef(onContextLost);
  const onRestoredRef = useRef(onContextRestored);
  onLostRef.current = onContextLost;
  onRestoredRef.current = onContextRestored;

  useEffect(() => {
    if (!app || !isInitialised) {
      return;
    }

    const safeResize = () => {
      try {
        if (typeof app.resize === "function") {
          app.resize();
        }
      } catch (err) {
        console.warn("PixiFaceView resize warning:", err);
      }
    };

    const canvas = app.canvas;
    const handleContextLost = (event: Event) => {
      event.preventDefault();
      onLostRef.current();
    };
    const handleContextRestored = () => {
      safeResize();
      onRestoredRef.current();
    };

    if (canvas && typeof canvas.addEventListener === "function") {
      canvas.addEventListener("webglcontextlost", handleContextLost, false);
      canvas.addEventListener(
        "webglcontextrestored",
        handleContextRestored,
        false,
      );
    }

    const removeFullscreenListener = addFullscreenChangeListener(() => {
      safeResize();
    });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        safeResize();
      });
      resizeObserver.observe(containerEl);
    }

    return () => {
      if (canvas && typeof canvas.removeEventListener === "function") {
        canvas.removeEventListener("webglcontextlost", handleContextLost, false);
        canvas.removeEventListener(
          "webglcontextrestored",
          handleContextRestored,
          false,
        );
      }
      removeFullscreenListener();
      resizeObserver?.disconnect();
    };
  }, [app, isInitialised, containerEl]);

  return null;
}

export interface PixiFaceViewProps {
  isPreview?: boolean;
  frozen?: boolean;
}

export function PixiFaceView({
  isPreview = false,
  frozen = false,
}: PixiFaceViewProps = {}) {
  useExtend({ Container, Graphics, Sprite, Text });
  const settings = useFaceStore((state) => state.faceSettings);
  const currentStore = useFaceStoreInstance();
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [recoveryExhausted, setRecoveryExhausted] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState(0);
  const recoveryAttemptsRef = useRef(0);
  const recoveryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearRecoveryTimer = useCallback(() => {
    if (recoveryTimerRef.current !== null) {
      clearTimeout(recoveryTimerRef.current);
      recoveryTimerRef.current = null;
    }
  }, []);

  const handleContextLost = useCallback(() => {
    setContextLost(true);
    clearRecoveryTimer();
    recoveryTimerRef.current = setTimeout(() => {
      recoveryTimerRef.current = null;
      if (recoveryAttemptsRef.current < MAX_RECOVERY_ATTEMPTS) {
        recoveryAttemptsRef.current += 1;
        setContextLost(false);
        setRecoveryKey((prev) => prev + 1);
      } else {
        setRecoveryExhausted(true);
      }
    }, CONTEXT_RESTORE_TIMEOUT_MS);
  }, [clearRecoveryTimer]);

  const handleContextRestored = useCallback(() => {
    clearRecoveryTimer();
    recoveryAttemptsRef.current = 0;
    setContextLost(false);
    setRecoveryExhausted(false);
  }, [clearRecoveryTimer]);

  useEffect(() => clearRecoveryTimer, [clearRecoveryTimer]);

  return (
    <div
      ref={setContainerEl}
      className="pbf:w-full pbf:h-full pbf:relative pbf:overflow-hidden"
      data-testid="pixi-face-view"
    >
      {containerEl && !recoveryExhausted ? (
        <Application
          key={recoveryKey}
          resizeTo={containerEl}
          backgroundColor="#ABE3FA"
          className="pbf:w-full pbf:h-full pbf:block"
        >
          <FaceStoreContext.Provider value={currentStore}>
            <PixiContextLifecycleGuard
              containerEl={containerEl}
              onContextLost={handleContextLost}
              onContextRestored={handleContextRestored}
            />
            {!isPreview && settings.showFullScreenButton && (
              <FaceFullScreenButton />
            )}
            {!isPreview && settings.showScrollButton && (
              <FaceScrollToTopButton />
            )}
            <FaceContainer frozen={frozen} />
          </FaceStoreContext.Provider>
        </Application>
      ) : null}
      {(contextLost || recoveryExhausted) && (
        <div className="pbf:absolute pbf:inset-0 pbf:z-40">
          <StaticFaceFallback />
        </div>
      )}
    </div>
  );
}

export { FaceContainer } from "./FaceContainer";
export { FaceEyes } from "./FaceEyes";
export { FaceMouth } from "./FaceMouth";
export { FaceText } from "./FaceText";
export { FaceBackground } from "./FaceBackground";
export { FaceFullScreenButton } from "./FaceFullScreenButton";
export { FaceScrollToTopButton } from "./FaceScrollToTopButton";
export default PixiFaceView;

