import * as T from 'three';
import { kelvinToRgb } from '../physics/optics';
import type { Gear, Vec } from '../model';
import { mesh, rounded, standard } from './subjects';

export const EDITOR_LAYER = 1;
export const LIVE_LAYER = 2;
const matrix = new T.Matrix4();
const up = new T.Vector3(0,1,0);
const pos = new T.Vector3();
const end = new T.Vector3();

export function orient(object: T.Object3D, position: Vec, rotation: Vec, aim: boolean, target: T.Vector3) {
  object.position.fromArray(position);
  if (aim && object.position.distanceToSquared(target) > 1e-7) {
    object.quaternion.setFromRotationMatrix(matrix.lookAt(object.position,target,up));
  } else object.rotation.set(...rotation);
}

export function gearColor(gear: Gear) {
  if (gear.colorMode === 'gel') return new T.Color(gear.gel);
  const [red, green, blue] = kelvinToRgb(gear.kelvin);
  return new T.Color().setRGB(red/255,green/255,blue/255,T.SRGBColorSpace);
}

export function line(parent: T.Object3D, points: T.Vector3[], color: T.ColorRepresentation, opacity = 1) {
  const object = new T.LineSegments(new T.BufferGeometry().setFromPoints(points), new T.LineBasicMaterial({ color, transparent: opacity < 1, opacity }));
  object.layers.set(EDITOR_LAYER);
  parent.add(object);
  return object;
}

export function rod(parent: T.Object3D, a: T.Vector3, b: T.Vector3, radius: number, material: T.Material) {
  const item = mesh(parent, new T.CylinderGeometry(radius,radius,a.distanceTo(b),10), material);
  item.position.copy(a).add(b).multiplyScalar(.5);
  item.quaternion.setFromUnitVectors(up, end.subVectors(b,a).normalize());
  return item;
}

export function editorOnly(object: T.Object3D) {
  object.traverse(child => { child.layers.set(EDITOR_LAYER); if (child instanceof T.Mesh) child.castShadow = false; });
  return object;
}

export function makeFixture(gear: Gear, active: boolean) {
  const root = new T.Group(), editor = new T.Group();
  root.userData.id = gear.id;
  editor.add(root);
  const hardware = standard('#313334', .36, .6);
  const dark = standard('#111213', .72, .12);
  const color = gearColor(gear);
  const width = gear.width, height = gear.height;
  if (gear.type === 'flag' || gear.type === 'reflector') {
    const reflector = gear.type === 'reflector';
    const surface = gear.surface === 'silver' ? standard('#c6c8cc',.23,.76)
      : gear.surface === 'gold' ? standard('#e4b760',.32,.66) : standard('#efeeea',.83);
    const panel = mesh(root,rounded(width,height,.047,.018), reflector && active ? surface : dark);
    if (!active) editorOnly(panel);
    if (active && reflector) {
      const bounce = new T.RectAreaLight('#fff2df', 0, width, height);
      bounce.userData.bounce = true;
      bounce.position.z = -.034;
      bounce.layers.set(LIVE_LAYER);
      root.add(bounce);
    }
  } else if (gear.type === 'spot') {
    const housing = mesh(root,new T.CylinderGeometry(width*.64,width*.48,.42,24),hardware,0,0,.19);
    housing.rotation.x = Math.PI / 2;
    const front = new T.CircleGeometry(width*.50,40); front.rotateY(Math.PI);
    mesh(root,front,new T.MeshBasicMaterial({ color: active ? color : '#4b4b4b' }),0,0,-.034);
    if (active) addSpot(root, color, gear.power, gear.beam / 2, 1-gear.hardness);
  } else {
    const isOcta = gear.type === 'octabox';
    const isTube = gear.type === 'tube';
    const housing = isOcta ? new T.CylinderGeometry(width/2,width*.30,.23,8) : rounded(width+.09,height+.09,isTube ? .075 : .20,.035);
    const shell = mesh(root,housing,hardware,0,0,.11);
    if (isOcta) shell.rotation.x = -Math.PI/2;
    const front = isOcta ? new T.CircleGeometry(width/2-.024,8,Math.PI/8) : new T.PlaneGeometry(width,height);
    front.rotateY(Math.PI);
    mesh(root,front,new T.MeshBasicMaterial({ color: active ? color : '#505154', side: T.DoubleSide }),0,0,-.003);
    const border: T.Vector3[] = [];
    const factor = isOcta ? .5 : .51;
    for (const a of [-1,1]) {
      border.push(new T.Vector3(a*width*factor,-height*factor,-.007),new T.Vector3(a*width*factor,height*factor,-.007));
      border.push(new T.Vector3(-width*factor,a*height*factor,-.007),new T.Vector3(width*factor,a*height*factor,-.007));
    }
    if (!isOcta) line(root,border,active ? color : '#3e4040',.6);
    if (isTube) {
      for (const offset of [-1,1]) mesh(root,rounded(width+.09,.12,.102,.028),hardware,0,offset*height*.505,.075);
    }
    if (gear.grid && gear.type === 'softbox') {
      const slats: T.Vector3[] = [];
      for (let i=-3;i<=3;i++) {
        slats.push(new T.Vector3(i*width/8,-height/2,-.009),new T.Vector3(i*width/8,height/2,-.009));
        slats.push(new T.Vector3(-width/2,i*height/8,-.009),new T.Vector3(width/2,i*height/8,-.009));
      }
      line(root,slats,'#4a352a');
    }
    if (active) {
      const light = new T.RectAreaLight(color,gear.power * (gear.grid ? .68 : 1) / (Math.PI*width*height),width,height);
      light.position.z = -.012;
      if (isOcta) Object.assign(light,{ isCircular: true });
      root.add(light);
      // LTC area lights illuminate directly. A low-power shadow light adds contact and spill shadows in Live.
      addSpot(root,color,gear.power*.19,gear.grid ? 29 : 63,gear.grid ? .45 : .85,true);
    }
  }
  root.children.forEach(child => {
    if (child instanceof T.Mesh && gear.type !== 'flag' && gear.type !== 'reflector') {
      editorOnly(child);
    }
  });
  const stand = new T.Group();
  const floorHeight = Math.max(.22, gear.position[1]);
  rod(stand,new T.Vector3(0,.07,0),new T.Vector3(0,floorHeight,0),.017,hardware);
  rod(stand,new T.Vector3(0,.11,0),new T.Vector3(0,floorHeight*.54,0),.029,hardware);
  for(let index=0;index<3;index++) {
    const angle = index * Math.PI * 2/3;
    rod(stand,new T.Vector3(0,.29,0),new T.Vector3(Math.cos(angle)*.39,.035,Math.sin(angle)*.39),.016,hardware);
  }
  stand.position.set(gear.position[0],0,gear.position[2]);
  stand.userData.id = gear.id;
  editor.add(editorOnly(stand));
  return {root, editor, stand};
}

function addSpot(root: T.Group, color: T.Color, power: number, angle: number, penumbra: number, approximation = false) {
  const spot = new T.SpotLight(color,power,28,T.MathUtils.degToRad(angle),penumbra,2);
  spot.target.position.set(0,0,-1);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024,1024);
  spot.shadow.camera.near = .06;
  spot.shadow.camera.far = 20;
  spot.shadow.bias = -.00025;
  spot.shadow.normalBias = .015;
  spot.shadow.radius = 3;
  if (approximation) spot.layers.set(LIVE_LAYER);
  root.add(spot,spot.target);
}

export function fixtureGuide(parent: T.Object3D, gear: Gear, root: T.Object3D, distance: number, selected: boolean) {
  const points: T.Vector3[] = [];
  const color = selected ? '#e99c61' : gear.type === 'reflector' ? '#9fb9ac' : '#a9a8aa';
  const start = new T.Vector3();
  const depth = Math.min(distance, 4.8);
  if (gear.type === 'spot') {
    const radius = Math.tan(T.MathUtils.degToRad(gear.beam/2)) * depth;
    for(let index=0;index<32;index++) {
      const a = index/32*Math.PI*2, b = (index+1)/32*Math.PI*2;
      const point = new T.Vector3(Math.cos(a)*radius,Math.sin(a)*radius,-depth);
      points.push(point,new T.Vector3(Math.cos(b)*radius,Math.sin(b)*radius,-depth));
      if (index % 8 === 0) points.push(start,point);
    }
  } else {
    for (const x of [-1,1]) for (const y of [-1,1]) {
      pos.set(x*gear.width/2,y*gear.height/2,-.02);
      points.push(pos.clone(), new T.Vector3(x*(gear.width*.21),y*(gear.height*.20),-depth));
    }
  }
  const guide = line(parent,points,color,selected ? .51 : .2);
  guide.position.copy(root.position);
  guide.quaternion.copy(root.quaternion);
}

export function disposeTree(root: T.Object3D) {
  const materials = new Set<T.Material>();
  const textures = new Set<T.Texture>();
  root.traverse(item => {
    if (item instanceof T.SpotLight) item.shadow.dispose();
    if (item instanceof T.Mesh || item instanceof T.Line) {
      item.geometry.dispose();
      for (const material of Array.isArray(item.material) ? item.material : [item.material]) {
        materials.add(material);
        for (const value of Object.values(material)) if (value instanceof T.Texture) textures.add(value);
      }
    }
  });
  textures.forEach(texture => texture.dispose());
  materials.forEach(material => material.dispose());
  root.removeFromParent();
}
