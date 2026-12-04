---
"@peerbots/face": patch
---

Use an opaque white background (`pbf:bg-white`) and high-contrast text (`pbf:text-gray-900`) on `FaceAudioPrompt`'s hint pill so automated WCAG 2.1 AA contrast checkers (axe-core / Pa11y) can verify contrast reliably when overlaid on a WebGL `<canvas>`.
