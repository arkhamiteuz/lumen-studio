import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SENSOR_HEIGHT_MM } from '../physics/optics';

export class LiveCameraPass {
  private sceneTarget = new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)});
  private blurTarget = new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false});
  private output = new OutputPass();
  private material = new T.ShaderMaterial({
    depthWrite:false, depthTest:false,
    uniforms:{ image:{value:this.sceneTarget.texture}, depth:{value:this.sceneTarget.depthTexture}, size:{value:new T.Vector2()}, near:{value:.05}, far:{value:40}, focus:{value:4.75}, focalMm:{value:65}, aperture:{value:4}, sensorMm:{value:SENSOR_HEIGHT_MM}},
    vertexShader: 'varying vec2 uvP; void main(){uvP=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
      varying vec2 uvP;
      uniform sampler2D image;
      uniform sampler2D depth;
      uniform vec2 size;
      uniform float near, far, focus, focalMm, aperture, sensorMm;
      float mm(vec2 uv) {
        float z = texture2D(depth,uv).r;
        return 1000. * near * far / (far - z*(far-near));
      }
      void main(){
        float objectMm = max(focalMm+.01, mm(uvP));
        float focusMm = max(focalMm+.01, focus * 1000.);
        float coc = focalMm*focalMm/aperture * abs(objectMm-focusMm)/(objectMm*(focusMm-focalMm));
        float radius = min(36., .5 * coc * size.y / sensorMm);
        vec4 sum = texture2D(image,uvP);
        if(radius < .48){gl_FragColor=sum;return;}
        float weightSum=1.;
        for(int i=1;i<=18;i++){
          float idx=float(i);
          float r=sqrt(idx/18.)*radius;
          vec2 pt=clamp(uvP+vec2(cos(idx*2.39996),sin(idx*2.39996))*r/size,vec2(0.),vec2(1.));
          float weight=smoothstep(-max(45.,objectMm*.07),0.,mm(pt)-objectMm);
          sum+=weight*texture2D(image,pt);
          weightSum+=weight;
        }
        gl_FragColor=sum/weightSum;
      }`,
  });
  private quad = new FullScreenQuad(this.material);

  render(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera, focus: number, focal: number, aperture: number) {
    const size = renderer.getDrawingBufferSize(this.material.uniforms.size.value);
    if (size.x !== this.sceneTarget.width || size.y !== this.sceneTarget.height) {
      this.sceneTarget.setSize(size.x,size.y);
      this.blurTarget.setSize(size.x,size.y);
    }
    Object.assign(this.material.uniforms.focus,{ value:focus });
    this.material.uniforms.focalMm.value = focal;
    this.material.uniforms.aperture.value = aperture;
    this.material.uniforms.near.value = camera.near;
    this.material.uniforms.far.value = camera.far;
    renderer.setRenderTarget(this.sceneTarget);
    renderer.render(scene,camera);
    renderer.setRenderTarget(this.blurTarget);
    this.quad.render(renderer);
    renderer.setRenderTarget(null);
    this.output.renderToScreen = true;
    this.output.render(renderer,this.sceneTarget,this.blurTarget,0,false);
  }

  dispose() {
    this.sceneTarget.dispose();
    this.blurTarget.dispose();
    this.material.dispose();
    this.quad.dispose();
    this.output.dispose();
  }
}
