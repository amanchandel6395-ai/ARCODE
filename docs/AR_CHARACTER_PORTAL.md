# AR Character Portal — Bolta Poster 3D

## Overview
**AR Character Portal (Bolta Poster 3D)** is an isolated, additive module in **Zuit Ar Studio** that brings physical printed wall posters to life with a rigged 3D (or 2.5D video) character emerging through a WebGL depth/stencil portal onto the floor and speaking with synchronised lip movements.

## Architecture
- **Database**: `PortalExperience` & `PortalAnalytics` in `prisma/schema.prisma` (linked to `User` and `ARCode`).
- **APIs**:
  - `GET / POST /api/portal-experiences` (creates permanent `slug` + PNG/SVG QR codes + auto-seeds `bolta-poster-demo`)
  - `GET / PATCH / POST / DELETE /api/portal-experiences/[id]` (updates poster/avatar/audio/animation without changing the QR code or `slug`)
  - `POST / GET /api/portal-experiences/[id]/analytics` (privacy-conscious counters; zero camera footage stored)
  - `GET /api/portal-experiences/demo-poster` (printable high-contrast SVG test poster)
- **Portal Rendering Engine** (`src/lib/portal/portal-renderer.ts`):
  - Three.js `WebGLRenderer` with `stencil: true` and `localClippingEnabled: true`.
  - Invisible wall occlusion cloak (`colorWrite: false, depthWrite: true`) + stencil portal aperture + dynamic `THREE.Plane` clipping boundary at `z = 0` so only body parts crossing the poster plane appear outside.
  - 6 portal effects: `invisible` (default), `glowing`, `tearing`, `digital`, `particles`, `cinematic`.
- **Lip-Sync Engine** (`src/lib/portal/lip-sync.ts`):
  - Synchronised to `audio.currentTime` + Rhubarb viseme cues (`A–H, X`) + Web Audio API `AnalyserNode` FFT formant bands for MP3/WAV, plus `SpeechSynthesisUtterance.onboundary` for Hindi (`hi-IN`) & English TTS.

## Tracking Provider Evaluation & Cost Matrix

| Provider | License & Cost | Image Tracking | Independent World Anchoring | Device Compatibility | Notes |
| --- | --- | --- | --- | --- | --- |
| **Hybrid WebXR + MindAR** (Default) | MIT / Open Web Standard ($0) | Yes (MindAR) | Yes on Android Chrome ARCore (`immersive-ar` + `anchors` + `hit-test`) | Android Chrome, Desktop, iOS Safari (Level 2) | Honest capability detection; no fake gyro world tracking |
| **MindAR Only** | MIT ($0) | Yes | **No** | Android Chrome, iOS Safari | Character remains poster-relative; does not track once poster exits frame |
| **Onirix WebAR SDK** | Commercial SaaS (Paid) | Yes | Yes (incl. iOS Safari SLAM) | Android Chrome + iOS Safari | Requires `NEXT_PUBLIC_ONIRIX_TOKEN` |
| **Zappar Universal AR** | Commercial (Free watermarked dev / Paid prod) | Yes | Yes (incl. iOS Safari) | Android Chrome + iOS Safari | Requires `ZAPPAR_LICENSE_KEY` |

### iOS Safari Limitation
Apple iOS Safari does **not** expose the W3C WebXR `immersive-ar` API. Therefore:
- On **iPhone / iPad Safari**, ZuitAR automatically selects **Level 2 — Image-Tracked AR** (MindAR) and clearly informs the user.
- Genuine independent world anchoring on iOS Safari requires enabling a commercial SDK adapter (Onirix or Zappar) or a native iOS App Clip (ARKit).

## Testing with a Real Printed Poster
1. Open `/dashboard/tools/character-portal` or `/portal/bolta-poster-demo`.
2. Click **Download Printable Poster** and print `/api/portal-experiences/demo-poster` (42 cm × 59.4 cm or A4 proportional).
3. Attach the poster flat on a well-lit wall.
4. Scan the experience QR code with Android Chrome (Level 1/2) or iPhone Safari (Level 2).
5. Verify progressive emergence through the poster plane, floor standing, and audio-synced lip movement.
