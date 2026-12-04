import { useCallback, useEffect, useRef } from "react";
import { useApplication, useExtend } from "@pixi/react";
import { Container, Graphics, Rectangle } from "pixi.js";
import { iconPaths } from "@peerbots/core";
import {
  useFaceFullscreenContext,
  useFullscreen,
} from "../hooks/useFullscreen";

const BUTTON_HIT_AREA = new Rectangle(0, 0, 50, 50);

function drawFullscreenIcon(graphics: Graphics, isFullscreen: boolean): void {
  graphics.clear();
  const pathD = isFullscreen
    ? iconPaths.arrowsPointingIn
    : iconPaths.arrowsPointingOut;
  graphics.svg(`
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="black">
      <path stroke-linecap="round" stroke-linejoin="round" d="${pathD}" />
    </svg>
  `);
}

export function FaceFullScreenButton() {
  useExtend({ Graphics, Container });
  const { app } = useApplication();
  const contextFullscreen = useFaceFullscreenContext();
  const fallbackRef = useRef<HTMLElement | null>(null);
  const fallbackFullscreen = useFullscreen(fallbackRef, {
    disabled: Boolean(contextFullscreen),
  });
  const graphicsRef = useRef<Graphics>(null);

  const isFullscreen = contextFullscreen
    ? contextFullscreen.isFullscreen
    : fallbackFullscreen.isFullscreen;
  const isFullscreenRef = useRef(isFullscreen);
  isFullscreenRef.current = isFullscreen;

  const toggleFullScreen = useCallback(() => {
    if (contextFullscreen) {
      void contextFullscreen.toggleFullscreen();
      return;
    }
    if (typeof document !== "undefined") {
      fallbackRef.current =
        document.getElementById("face-view-container") ??
        (app?.canvas instanceof HTMLElement ? app.canvas : null);
    }
    void fallbackFullscreen.toggleFullscreen();
  }, [app, contextFullscreen, fallbackFullscreen]);

  const drawIcon = useCallback((graphics: Graphics) => {
    drawFullscreenIcon(graphics, isFullscreenRef.current);
  }, []);

  useEffect(() => {
    if (graphicsRef.current && typeof graphicsRef.current.clear === "function") {
      drawFullscreenIcon(graphicsRef.current, isFullscreen);
    }
  }, [isFullscreen]);

  return (
    <pixiContainer
      label="FullScreenToggle"
      x={20}
      y={20}
      eventMode="static"
      onPointerDown={toggleFullScreen}
      hitArea={BUTTON_HIT_AREA}
    >
      <pixiGraphics ref={graphicsRef} eventMode="static" draw={drawIcon} />
    </pixiContainer>
  );
}

export default FaceFullScreenButton;
