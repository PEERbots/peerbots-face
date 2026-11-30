---
"@peerbots/face": patch
---

Fix iPadOS/iOS Safari silent audio unlock by playing the all-zero silent WAV unmuted (`audio.muted = false`) during user-gesture priming so WebKit grants unmuted async playback permission.
