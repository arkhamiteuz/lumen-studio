import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PhysicalCamera, WebGLPathTracer } from 'three-gpu-pathtracer';
import { computeExposureMultiplier, focalLengthToVerticalFov } from '../physics/optics';
import { gearIsActive, ratios, type Gear, type Setup, type Vec } from '../model';
import { disposeTree, EDITOR_LAYER, editorOnly, fixtureGuide, line, LIVE_LAYER, makeFixture, orient, rod } from './gear';
import { LiveCameraPass } from './dof';
import { makeSubject, mesh, rounded, standard, subjectTarget } from './subjects';
import { downloadBlob } from '../exports';

export type RenderStatus = { mode: 'live' | 'trace' | 'fallback'; samples: number; message?: string };
type Callbacks = {
  select: (id: string) => void;
  place: (id: string, position: Vec, rotation: Vec, mode: string) => void;
  status: (value: RenderStatus) => void;
};

const exposureBaseline = computeExposureMultiplier(4,125,400) / .15;
function renderer() {
  const result = new T.WebGLRenderer({ antialias:true, alpha:false, powerPreference:'high-performance', preserveDrawingBuffer:true });
  result.toneMapping = T.ACESFilmicToneMapping;
  result.outputColorSpace = T.SRGBColorSpace;
  result.shadowMap.enabled = true;
  result.shadowMap.type = T.PCFSoftShadowMap;
  return result;
}

function sweep(material: T.Material) {
  const crossSection: [number,number][] = [[0,8],[0,-3.2]];
  const radius = 2.1;
  for(let i=1;i<=30;i++){
    const a = i/30*Math.PI/2;
    crossSection.push([radius*(1-Math.cos(a)),-3.2-radius*Math.sin(a)]);
  }
  crossSection.push([8,-5.3]);
  const positions: number[] = [], triangles: number[] = [], uv: number[] = [];
  crossSection.forEach(([y,z],i) => {
    positions.push(-55,y,z,55,y,z);
    uv.push(0,i/(crossSection.length-1),1,i/(crossSection.length-1));
    if(i) triangles.push(i*2-2,i*2-1,i*2,i*2-1,i*2+1,i*2);
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(triangles);
  geo.computeVertexNormals();
  const object = new T.Mesh(geo,material);
  object.receiveShadow = true;
  return object;
}

export class Studio {
  private readonly scene = new T.Scene();
  private readonly editRenderer = renderer();
  private readonly camRenderer = renderer();
  private readonly viewport = new T.PerspectiveCamera(37,1,.05,85);
  private readonly top = new T.OrthographicCamera(-6,6,6,-6,.05,50);
  private readonly camera = new PhysicalCamera(30,16/9,.05,40);
  private readonly orbit: OrbitControls;
  private readonly transform: TransformControls;
  private readonly gizmo: T.Object3D;
  private readonly backdropMaterial = standard('#414247', .9);
  private readonly room = sweep(this.backdropMaterial);
  private readonly grid = new T.Group();
  private readonly fixtures = new Map<string, ReturnType<typeof makeFixture> & {gear: Gear; active:boolean}>();
  private readonly cameraProp = new T.Group();
  private readonly guides = new T.Group();
  private readonly labels = new Map<string,HTMLSpanElement>();
  private readonly resize: ResizeObserver;
  private readonly dof = new LiveCameraPass();
  private readonly liveFill = new T.HemisphereLight('#dae3ee','#797064',2.8);
  private readonly target = new T.Vector3();
  private readonly projector = new T.Vector3();
  private readonly mouse = new T.Vector2();
  private readonly raycaster = new T.Raycaster();
  private readonly env: T.WebGLRenderTarget;
  private readonly editorEnv: T.WebGLRenderTarget;
  private readonly editLook = new T.DirectionalLight('#e2eaff', 7);
  private readonly editorBg = new T.Color('#25272a');
  private readonly cameraBg = new T.Color('#181719');
  private setup: Setup;
  private custom?: T.Group;
  private subject: T.Group;
  private subjectKind: Setup['subject'];
  private tracer?: WebGLPathTracer;
  private traceEnabled = false;
  private traceDirty = true;
  private traceAvailable = true;
  private tracePendingUntil = 0;
  private lastSample = -1;
  private traceWarmup = 0;
  private active = true;
  private frame = 0;
  private selected = '';
  private blueprint = false;
  private guidesVisible = true;
  private dragging = false;
  private down = new T.Vector2();
  private cameraDirty = true;
  private editorDirty = true;
  private status: RenderStatus = {mode:'live',samples:0};

  constructor(private readonly editorHost: HTMLElement, private readonly cameraHost: HTMLElement, setup: Setup, private readonly callbacks: Callbacks) {
    this.setup = setup;
    this.subjectKind = setup.subject;
    this.subject = makeSubject(setup.subject);
    RectAreaLightUniformsLib.init();
    this.editRenderer.setPixelRatio(Math.min(window.devicePixelRatio,1.75));
    this.camRenderer.setPixelRatio(1);
    this.editRenderer.domElement.setAttribute('aria-label','Interactive 3D studio viewport');
    this.camRenderer.domElement.setAttribute('aria-label','Virtual studio camera image');
    editorHost.append(this.editRenderer.domElement);
    cameraHost.append(this.camRenderer.domElement);
    this.viewport.layers.enable(EDITOR_LAYER);
    this.viewport.layers.enable(LIVE_LAYER);
    this.top.layers.mask = this.viewport.layers.mask;
    this.camera.layers.enable(LIVE_LAYER);
    this.orbit = new OrbitControls(this.viewport,this.editRenderer.domElement);
    this.orbit.enableDamping = true;
    this.orbit.minDistance = 3;
    this.orbit.maxDistance = 28;
    this.orbit.maxPolarAngle = Math.PI/2-.05;
    this.resetView();
    this.top.position.set(0,15,.9);
    this.top.up.set(0,0,-1);
    this.top.lookAt(0,0,.9);
    this.transform = new TransformControls(this.viewport,this.editRenderer.domElement);
    this.transform.setSize(.76);
    this.gizmo = editorOnly(this.transform.getHelper());
    this.scene.add(this.gizmo);
    this.transform.getRaycaster().layers.enable(EDITOR_LAYER);
    this.transform.addEventListener('dragging-changed', e => {
      this.dragging = Boolean(e.value);
      this.orbit.enabled = !this.dragging && !this.blueprint;
      if (!this.dragging && this.transform.object) {
        const item = this.transform.object;
        this.callbacks.place(this.selected,item.position.toArray(),item.rotation.toArray().slice(0,3) as Vec,this.transform.mode);
      }
    });
    this.transform.addEventListener('change', () => { this.editorDirty = true; });
    this.transform.addEventListener('objectChange', () => {
      this.syncDrag();
      this.cameraDirty = true;
    });
    this.editRenderer.domElement.addEventListener('pointerdown',this.pointerDown);
    this.editRenderer.domElement.addEventListener('pointerup',this.pointerUp);
    this.camRenderer.domElement.addEventListener('webglcontextlost',this.contextLost);
    this.camRenderer.domElement.addEventListener('webglcontextrestored',this.contextRestored);
    this.raycaster.layers.mask = this.viewport.layers.mask;

    const pmrem = new T.PMREMGenerator(this.camRenderer);
    const roomEnv = new RoomEnvironment();
    this.env = pmrem.fromScene(roomEnv,.02);
    const editorPmrem = new T.PMREMGenerator(this.editRenderer);
    this.editorEnv = editorPmrem.fromScene(roomEnv,.02);
    editorPmrem.dispose();
    roomEnv.dispose();
    pmrem.dispose();
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = 2.1;
    this.liveFill.layers.set(LIVE_LAYER);
    this.editLook.position.set(3,7,4);
    this.editLook.layers.set(EDITOR_LAYER);
    this.scene.add(this.liveFill,this.editLook,this.room,this.subject,this.grid,this.cameraProp,this.guides);
    const fine = new T.GridHelper(16,64,'#6c6a68','#6c6a68');
    const coarse = new T.GridHelper(16,16,'#8b8780','#8b8780');
    for (const [grid, opacity] of [[fine,.19],[coarse,.39]] as const) {
      grid.material.transparent = true;
      grid.material.opacity = opacity;
      grid.material.depthWrite = false;
      grid.position.y = opacity*.01;
      grid.layers.set(EDITOR_LAYER);
      this.grid.add(grid);
    }
    this.makeCameraProp();
    this.apply(setup,undefined);
    this.resize = new ResizeObserver(this.handleResize);
    this.resize.observe(this.editorHost);
    this.resize.observe(this.cameraHost);
    this.handleResize();
    this.loop();
  }

  apply(setup: Setup, custom?: T.Group) {
    if (this.subjectKind !== setup.subject || this.custom !== custom) {
      if (this.custom) this.custom.removeFromParent();
      disposeTree(this.subject);
      this.subject = makeSubject(setup.subject,custom);
      this.scene.add(this.subject);
      this.subjectKind = setup.subject;
      this.custom = custom;
    }
    this.setup = setup;
    this.backdropMaterial.color.set(setup.backdrop);
    this.subject.position.fromArray(setup.subjectPosition);
    this.subject.rotation.set(...setup.subjectRotation);
    this.target.set(0,subjectTarget(setup.subject),setup.subject === 'portrait' ? .14 : 0).applyEuler(this.subject.rotation).add(this.subject.position);
    this.subject.userData.id = 'subject';
    const ids = new Set(setup.gear.map(gear => gear.id));
    for (const [id,fixture] of this.fixtures) {
      if (!ids.has(id)) {
        disposeTree(fixture.editor);
        this.fixtures.delete(id);
      }
    }
    for (const gear of setup.gear) {
      const active = gearIsActive(gear,setup.gear);
      let fixture = this.fixtures.get(gear.id);
      if (!fixture || fixture.gear !== gear || fixture.active !== active) {
        if (fixture) disposeTree(fixture.editor);
        fixture = { ...makeFixture(gear,active),gear,active };
        this.fixtures.set(gear.id,fixture);
        this.scene.add(fixture.editor);
      }
      orient(fixture.root,gear.position,gear.rotation,gear.aim,this.target);
    }
    this.syncCamera();
    this.updateBounce();
    this.refreshGuides();
    this.attachTransform();
    this.syncLabels();
    this.cameraDirty = true;
    this.traceDirty = true;
    this.tracePendingUntil = performance.now()+300;
    this.handleResize();
  }

  select(id: string) {
    if (this.selected === id) return;
    this.selected = id;
    this.attachTransform();
    this.refreshGuides();
  }

  setMode(mode: 'translate' | 'rotate') {
    this.transform.setMode(mode);
    this.attachTransform();
  }

  setBlueprint(enabled: boolean) {
    this.blueprint = enabled;
    this.editorDirty = true;
    this.orbit.enabled = !enabled;
    this.transform.camera = enabled ? this.top : this.viewport;
    this.attachTransform();
  }

  setGuides(enabled: boolean) {
    this.guidesVisible = enabled;
    this.editorDirty = true;
    this.guides.visible = enabled;
    this.grid.visible = enabled || this.blueprint;
  }

  resetView() {
    this.editorDirty = true;
    this.viewport.position.set(7.8,5.4,9.1);
    this.orbit.target.set(0,1.13,.38);
    this.orbit.update();
  }

  setTrace(enabled: boolean) {
    this.traceEnabled = enabled;
    this.traceDirty = true;
    this.cameraDirty = true;
    this.traceWarmup = performance.now();
    if (!enabled) {
      this.tracer?.dispose();
      this.tracer = undefined;
      this.report({mode:'live',samples:0});
    }
  }

  get cameraCanvas() { return this.camRenderer.domElement; }

  capture() {
    const canvas = this.cameraCanvas;
    const save = () => canvas.toBlob(blob => { if (blob) downloadBlob(blob,'lumen-camera.png'); },'image/png');
    if (this.traceEnabled && this.tracer && this.lastSample >= 1 && !this.traceDirty) {
      save();
    } else {
      const ratio = ratios[this.setup.camera.ratio];
      const width = ratio > 1 ? 1920 : Math.round(1920*ratio);
      const height = ratio > 1 ? Math.round(1920/ratio) : 1920;
      this.camRenderer.setSize(width,height,false);
      this.renderLive();
      save();
      this.handleResize();
      this.cameraDirty = true;
    }
  }

  dispose() {
    this.active = false;
    cancelAnimationFrame(this.frame);
    this.resize.disconnect();
    this.transform.dispose();
    this.orbit.dispose();
    this.editRenderer.domElement.removeEventListener('pointerdown',this.pointerDown);
    this.editRenderer.domElement.removeEventListener('pointerup',this.pointerUp);
    this.camRenderer.domElement.removeEventListener('webglcontextlost',this.contextLost);
    this.camRenderer.domElement.removeEventListener('webglcontextrestored',this.contextRestored);
    this.tracer?.dispose();
    this.dof.dispose();
    this.env.dispose();
    this.editorEnv.dispose();
    this.custom?.removeFromParent();
    disposeTree(this.scene);
    this.editRenderer.dispose();
    this.camRenderer.dispose();
    this.editRenderer.domElement.remove();
    this.camRenderer.domElement.remove();
    this.labels.forEach(label => label.remove());
  }

  private handleResize = () => {
    this.editorDirty = true;
    const {clientWidth:w, clientHeight:h} = this.editorHost;
    if (w && h) {
      if (this.viewport.aspect !== w/h || this.editRenderer.domElement.style.width !== w+'px' || this.editRenderer.domElement.style.height !== h+'px') this.editRenderer.setSize(w,h);
      this.viewport.aspect = w/h;
      this.viewport.updateProjectionMatrix();
      this.top.left = -Math.max(5.6,5.1*w/h);
      this.top.right = -this.top.left;
      this.top.top = this.top.right/(w/h);
      this.top.bottom = -this.top.top;
      this.top.updateProjectionMatrix();
    }
    const ratio = ratios[this.setup.camera.ratio];
    const width = Math.round(Math.max(640,Math.min(1100,(this.cameraHost.clientWidth || 420)*1.6)));
    const height = Math.round(width/ratio);
    if (this.cameraCanvas.width !== width || this.cameraCanvas.height !== height) {
      this.camRenderer.setSize(width,height,false);
      this.cameraDirty = true;
      this.traceDirty = true;
    }
  };

  private makeCameraProp() {
    const material = standard('#3a3d40',.34,.48);
    const camera = this.cameraProp;
    mesh(camera,rounded(.48,.29,.29,.043),material);
    mesh(camera,rounded(.19,.085,.13,.015),material,-.03,.17,.01);
    const lens = mesh(camera,new T.CylinderGeometry(.111,.126,.20,32),standard('#16191d',.28,.69),0,0,-.21);
    lens.rotation.x = Math.PI/2;
    const ring = mesh(camera,new T.CylinderGeometry(.084,.084,.027,32),standard('#627181',.16,.7),0,0,-.32);
    ring.rotation.x = Math.PI/2;
    mesh(camera,rounded(.034,.032,.014,.006),new T.MeshBasicMaterial({color:'#d68857'}),.165,.065,-.151);
    editorOnly(camera);
    camera.userData.id = 'camera';
  }

  private syncCamera() {
    const settings = this.setup.camera;
    orient(this.camera,settings.position,settings.rotation,settings.aim,this.target);
    this.camera.fov = focalLengthToVerticalFov(settings.focal);
    this.camera.aspect = ratios[settings.ratio];
    this.camera.filmGauge = 24 * Math.max(1,this.camera.aspect);
    this.camera.fStop = settings.aperture;
    this.camera.apertureBlades = 9;
    this.camera.focusDistance = settings.autofocus ? this.camera.position.distanceTo(this.target) : settings.focus;
    this.camera.updateProjectionMatrix();
    this.cameraProp.position.copy(this.camera.position);
    this.cameraProp.quaternion.copy(this.camera.quaternion);
    this.camRenderer.toneMappingExposure = computeExposureMultiplier(settings.aperture,settings.shutter,settings.iso)/exposureBaseline;
  }

  private refreshGuides() {
    this.editorDirty = true;
    for (const child of [...this.guides.children]) disposeTree(child);
    this.computeCameraGuide();
    for (const fixture of this.fixtures.values()) {
      if (!['reflector','flag'].includes(fixture.gear.type) && fixture.active) fixtureGuide(this.guides,fixture.gear,fixture.root,fixture.root.position.distanceTo(this.target)*.83,fixture.gear.id === this.selected);
    }
  }

  private computeCameraGuide() {
    const camera = this.cameraProp;
    const d = Math.min(1.65,camera.position.distanceTo(this.target)*.62);
    const height = Math.tan(T.MathUtils.degToRad(this.camera.fov/2))*d, width = height*this.camera.aspect;
    const points = [new T.Vector3(-width,-height,-d),new T.Vector3(width,-height,-d),new T.Vector3(width,height,-d),new T.Vector3(-width,height,-d)];
    const color = this.selected === 'camera' ? '#eea269' : '#a5b6cf';
    const frustum = line(this.guides,points.flatMap((point,i) => [new T.Vector3(),point,point,points[(i+1)%4]]),color,.52);
    frustum.position.copy(camera.position);
    frustum.quaternion.copy(camera.quaternion);
    const stand = new T.Group();
    const base = new T.Vector3(camera.position.x,Math.max(.25,camera.position.y-.09),camera.position.z);
    const metal = standard('#37393b',.42,.48);
    for (let i=0;i<3;i++){
      const a = i*Math.PI*2/3;
      rod(stand,base,new T.Vector3(base.x+Math.cos(a)*.39,.018,base.z+Math.sin(a)*.39),.019,metal);
    }
    this.guides.add(editorOnly(stand));
  }

  private attachTransform() {
    const object = this.selected === 'camera' ? this.cameraProp : this.selected === 'subject' ? this.subject : this.fixtures.get(this.selected)?.root;
    if (object) {
      this.transform.attach(object);
      this.transform.showY = this.transform.mode === 'rotate' || !this.blueprint;
    } else this.transform.detach();
  }

  private syncDrag() {
    if (this.selected === 'camera') {
      this.camera.position.copy(this.cameraProp.position);
      if (this.setup.camera.aim && this.transform.mode === 'translate') {
        this.camera.lookAt(this.target);
        this.cameraProp.quaternion.copy(this.camera.quaternion);
      } else this.camera.quaternion.copy(this.cameraProp.quaternion);
    } else if (this.selected === 'subject') {
      this.target.set(0,subjectTarget(this.setup.subject),this.setup.subject === 'portrait' ? .14 : 0).applyEuler(this.subject.rotation).add(this.subject.position);
      for (const fixture of this.fixtures.values()) if (fixture.gear.aim) orient(fixture.root,fixture.root.position.toArray(),fixture.gear.rotation,true,this.target);
      if (this.setup.camera.aim) {
        this.camera.lookAt(this.target);
        this.cameraProp.quaternion.copy(this.camera.quaternion);
      }
    } else {
      const fixture = this.fixtures.get(this.selected);
      if (fixture) {
        const { x,y,z } = fixture.root.position;
        fixture.stand.position.set(x,0,z);
        fixture.stand.scale.y = Math.max(.1,y)/Math.max(.22,fixture.gear.position[1]);
        if (fixture.gear.aim && this.transform.mode === 'translate') orient(fixture.root,[x,y,z],fixture.gear.rotation,true,this.target);
      }
    }
    if (this.setup.camera.autofocus) this.camera.focusDistance = this.camera.position.distanceTo(this.target);
    this.updateBounce();
    this.refreshGuides();
  }

  private updateBounce() {
    const sources = [...this.fixtures.values()].filter(({ gear,active }) => active && gear.type !== 'reflector' && gear.type !== 'flag');
    const incoming = new T.Vector3(), normal = new T.Vector3(), direction = new T.Vector3();
    for (const { root, gear } of this.fixtures.values()) {
      const bounce = root.children.find(item => item.userData.bounce) as T.RectAreaLight | undefined;
      if (!bounce) continue;
      const color = new T.Color(0,0,0);
      normal.set(0,0,-1).applyQuaternion(root.quaternion);
      for (const source of sources) {
        const light = source.root.children.find(item => item instanceof T.Light) as T.Light | undefined;
        if (!light) continue;
        incoming.subVectors(source.root.position,root.position);
        const distance = Math.max(.35,incoming.length());
        incoming.normalize();
        direction.set(0,0,-1).applyQuaternion(source.root.quaternion);
        const cosine = Math.max(0,normal.dot(incoming));
        const falloff = Math.max(0,-direction.dot(incoming));
        const lightOnBoard = source.gear.power * cosine * falloff / (Math.PI * distance ** 2);
        color.r += light.color.r * lightOnBoard;
        color.g += light.color.g * lightOnBoard;
        color.b += light.color.b * lightOnBoard;
      }
      color.multiply(new T.Color(gear.surface === 'gold' ? '#e6b05d' : gear.surface === 'silver' ? '#d4d5d6' : '#eeeae0'));
      const peak = Math.max(color.r,color.g,color.b);
      bounce.intensity = peak * gear.power / (280 * Math.PI);
      if (peak>0) bounce.color.copy(color).multiplyScalar(1/peak);
    }
  }

  private syncLabels() {
    const items = [...this.setup.gear.map(item => [item.id,item.name] as const),['camera','Camera A'],['subject',this.setup.subject === 'portrait' ? 'Portrait Bust' : 'Subject']];
    const ids = new Set(items.map(([id]) => id));
    for (const [id, label] of this.labels) if (!ids.has(id)) {
      label.remove();
      this.labels.delete(id);
    }
    for (const [id,name] of items) {
      let label = this.labels.get(id);
      if (!label) {
        label = document.createElement('span');
        label.className = 'stage-label';
        this.labels.set(id,label);
        this.editorHost.append(label);
      }
      label.textContent = name;
    }
  }

  private labelPositions(view: T.Camera) {
    for (const [id,label] of this.labels) {
      const fixture = this.fixtures.get(id);
      if (id === 'subject') this.projector.copy(this.subject.position).add(new T.Vector3(0,.11,.38));
      else if (id === 'camera') this.projector.copy(this.cameraProp.position).add(new T.Vector3(0,.32,0));
      else if (fixture) this.projector.copy(fixture.root.position).add(new T.Vector3(0,fixture.gear.height*.57+.12,0));
      this.projector.project(view);
      label.hidden = !this.guidesVisible || this.projector.z > 1 || Math.abs(this.projector.x) > .93 || Math.abs(this.projector.y) > .81;
      label.classList.toggle('stage-label-active',id === this.selected);
      label.style.left = ((this.projector.x*.5+.5)*100)+'%';
      label.style.top = ((.5-this.projector.y*.5)*100)+'%';
    }
  }

  private pointerDown = (event: PointerEvent) => {
    if (event.button === 0) this.down.set(event.clientX,event.clientY);
  };

  private pointerUp = (event: PointerEvent) => {
    if (event.button !== 0 || this.transform.axis || this.down.distanceTo(this.mouse.set(event.clientX,event.clientY)) > 5) return;
    const rect = this.editRenderer.domElement.getBoundingClientRect();
    this.mouse.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);
    this.raycaster.setFromCamera(this.mouse,this.blueprint ? this.top : this.viewport);
    const objects = [...[...this.fixtures.values()].map(entry => entry.editor),this.cameraProp,this.subject];
    for (const hit of this.raycaster.intersectObjects(objects,true)) {
      if (!(hit.object instanceof T.Mesh)) continue;
      let current: T.Object3D | null = hit.object;
      while (current && !current.userData.id) current = current.parent;
      if (current?.userData.id) {
        this.callbacks.select(current.userData.id);
        break;
      }
    }
  };

  private contextLost = (event: Event) => {
    event.preventDefault();
    this.report({mode:'fallback',samples:0,message:'GPU context lost. Waiting for the browser to restore it.'});
  };
  private contextRestored = () => {
    this.traceAvailable = false;
    this.tracer?.dispose();
    this.tracer = undefined;
    this.cameraDirty = true;
  };

  private renderLive() {
    this.scene.background = this.cameraBg;
    this.dof.render(this.camRenderer,this.scene,this.camera,this.camera.focusDistance,this.setup.camera.focal,this.setup.camera.aperture);
  }

  private report(status: RenderStatus) {
    if (this.status.mode === status.mode && this.status.samples === status.samples && this.status.message === status.message) return;
    this.status = status;
    this.callbacks.status(status);
  }

  private renderTrace() {
    if (!this.traceAvailable) {
      this.report({mode:'fallback',samples:0,message:'GPU path tracing is unavailable. Live PBR is active.'});
      if (this.cameraDirty) { this.renderLive(); this.cameraDirty = false; }
      return;
    }
    if (this.dragging || (this.traceDirty && performance.now() < this.tracePendingUntil)) {
      if (this.cameraDirty) { this.renderLive(); this.cameraDirty = false; }
      this.report({mode:'trace',samples:0});
      return;
    }
    try {
      const gl = this.camRenderer.getContext() as WebGL2RenderingContext;
      if (!this.tracer) {
        if (gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) < 16 || gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) < 32 || !gl.getExtension('EXT_color_buffer_float')) throw new Error('Required WebGL2 extensions are unavailable.');
        this.tracer = new WebGLPathTracer(this.camRenderer);
        this.tracer.bounces = 7;
        this.tracer.renderScale = .8;
        this.tracer.tiles.set(2,2);
        this.tracer.minSamples = 1;
        this.tracer.renderDelay = 0;
        this.tracer.fadeDuration = 0;
        this.tracer.dynamicLowRes = false;
        this.tracer.rasterizeScene = false;
      }
      this.scene.background = this.cameraBg;
      if (this.traceDirty) {
        this.renderLive();
        const hidden: T.Object3D[] = [];
        this.scene.traverse(item => {
          if (item.visible && (item.layers.mask === 1 << EDITOR_LAYER || item.layers.mask === 1 << LIVE_LAYER)) {
            hidden.push(item);
            item.visible = false;
          }
        });
        const environment = this.scene.environment;
        this.scene.environment = null;
        try { this.tracer.setScene(this.scene,this.camera); }
        finally {
          hidden.forEach(item => { item.visible = true; });
          this.scene.environment = environment;
        }
        this.traceWarmup = performance.now();
        this.traceDirty = false;
        this.cameraDirty = false;
        this.lastSample = -1;
      }
      if (this.tracer.samples < 256) this.tracer.renderSample();
      if (this.tracer.isCompiling && performance.now()-this.traceWarmup > 15000) throw new Error('The path tracing shader timed out.');
      if (gl.isContextLost()) throw new Error('The GPU context was lost.');
      const samples = Math.min(256,Math.floor(this.tracer.samples));
      if (samples !== this.lastSample) {
        this.lastSample = samples;
        this.report({mode:'trace',samples});
      }
    } catch (error) {
      console.info('Path tracing fallback:',error);
      this.traceAvailable = false;
      this.tracer?.dispose();
      this.tracer = undefined;
      this.cameraDirty = true;
      this.renderTrace();
    }
  }

  private loop = () => {
    if (!this.active) return;
    this.frame = requestAnimationFrame(this.loop);
    const orbitChanged = this.orbit.update();
    if (this.editorDirty || orbitChanged) {
      this.grid.visible = this.guidesVisible || this.blueprint;
      this.scene.background = this.editorBg;
      this.backdropMaterial.color.set(this.setup.backdrop).lerp(this.editorBg,.28);
      this.editRenderer.toneMappingExposure = .24;
      this.scene.environment = this.editorEnv.texture;
      const view = this.blueprint ? this.top : this.viewport;
      this.editRenderer.render(this.scene,view);
      this.scene.environment = this.env.texture;
      this.labelPositions(view);
      this.backdropMaterial.color.set(this.setup.backdrop);
      this.editorDirty = false;
    }
    if (this.camRenderer.getContext().isContextLost()) return;
    if (this.traceEnabled) this.renderTrace();
    else if (this.cameraDirty) {
      this.renderLive();
      this.cameraDirty = false;
    }
  };
}
