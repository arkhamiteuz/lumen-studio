declare module 'three-gpu-pathtracer' {
  import { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
  export class PhysicalCamera extends PerspectiveCamera {
    fStop: number;
    focusDistance: number;
    apertureBlades: number;
  }
  export class WebGLPathTracer {
    constructor(renderer: WebGLRenderer);
    samples: number;
    renderScale: number;
    bounces: number;
    tiles: {set(x: number,y: number): void};
    renderDelay: number;
    fadeDuration: number;
    minSamples: number;
    rasterizeScene: boolean;
    isCompiling: boolean;
    dynamicLowRes: boolean;
    setScene(scene: Scene, camera: PerspectiveCamera): void;
    renderSample(): void;
    dispose(): void;
  }
}
