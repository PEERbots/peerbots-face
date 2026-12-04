---
"@peerbots/face": patch
---

Fix WebGL context exhaustion on fullscreen/re-renders, add WebGL context-loss recovery and error boundary fallbacks, prevent broken images in `StaticFaceFallback`, and eliminate unnecessary per-frame PixiJS `Graphics.clear()` redraws and GPU texture leaks.
