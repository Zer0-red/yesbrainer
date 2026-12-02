# Changelog

The version, build commit and build date are shown in the top-left corner of the 3D view.
Bump `version` in `package.json` when you release a change.

## 1.2.0 — 2026-12-02

- Smoother rotation:
  - the cortex now draws before the deep structures it hides, so the GPU
    skips shading them;
  - the blue rim glow is part of the cortex shader instead of a second
    draw of each hemisphere (X-ray mode still uses the separate pass);
  - render density is capped at 1.5× on high-DPI screens (was 2×).
- The version label also shows the branch the build came from.

## 1.1.0 — 2026-12-02

- Much faster hover and selection: picking uses a BVH (three-mesh-bvh) and the
  cortex is coloured from a 23-colour palette in the shader instead of
  rewriting ~112k vertex colours on every hover.
- Better-looking cortex: rounder gyri, deeper warm-toned folds, thin outlines
  between regions in atlas mode (tuning in `LOOK` in `src/brain.js`).
- Version label in the top-left corner of the 3D view.

## 1.0.0 — 2026-11-30

- Single-file app ported to Vite modules on three.js r187, with the colour
  fixes needed to match the original r147 look.
- GitHub Pages deployment.
