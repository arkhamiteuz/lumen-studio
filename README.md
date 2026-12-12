# Lumen Studio

Lumen Studio is a browser-based photo and video lighting simulator built with Vite, React, TypeScript, Tailwind CSS, and Three.js. It includes five studio presets, an interactive 3D cyclorama, a live virtual camera, and progressive GPU path tracing.

## Preview

[Open live demo](https://arkhamiteuz.github.io/lumen-studio/)

[![Lumen Studio interface](docs/preview.jpg)](https://arkhamiteuz.github.io/lumen-studio/)

## Run the production build offline

If you cloned the repository, run `npm ci` and `npm run build` to create `dist`. The downloadable archive already includes this directory. Serve it with a local static HTTP server. The build includes the JavaScript, shaders, fonts, and procedural scene geometry.

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Open [Lumen Studio on port 4173](http://127.0.0.1:4173/) in a WebGL2-capable browser.

## Develop from source

Use Node.js 22.12+, 24, or 26+.

```sh
npm ci
npm run dev
npm test
npm run build
```

## Studio controls

- Click an object in the viewport or Scene panel to inspect it. Use **G** to move, **R** to rotate, and **B** to switch between Orbit and Top View. Drag to orbit, scroll to zoom, and right-drag to pan.
- Select **Camera A** to adjust the lens, exposure, and focus. The Camera View toolbar controls aspect ratio, rule of thirds, zebras, and Path Trace. Camera Scopes shows RGB or luminance data from the output.
- Select the subject to load a self-contained GLB. For uncompressed glTF with external resources, select or drop the model, buffers, and textures together. A saved setup can embed the uploaded files so it can reopen offline.
- Use **Export** to save a photo PNG, a printable lighting plan with meter distances, or the complete studio setup as JSON. Live photos export with a 1920-pixel long edge. Path Trace photo export saves the current accumulated view at its native canvas resolution.

## Rendering

Exposure controls follow EV₁₀₀. Fixture output uses scene-relative values and a fixed exposure calibration. Live PBR uses rectangular area lights, shadow-map approximations, and depth-buffer blur. Path Trace models light transport through the scene and accumulates up to 256 samples. It restarts after edits and falls back to Live PBR when required GPU features are unavailable.

The path tracer uses Three.js 0.180.0, three-gpu-pathtracer 0.0.24, and three-mesh-bvh 0.9.1. Frame rate and path trace convergence time depend on the browser, GPU, and model complexity.

## License

The project source code is licensed under the [MIT License](LICENSE).
