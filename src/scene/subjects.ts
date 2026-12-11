import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { ModelAsset, Subject } from '../model';

export const standard = (color: T.ColorRepresentation, roughness = .55, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });
export const glass = (color: T.ColorRepresentation, thickness: number, transmission = 1) => new T.MeshPhysicalMaterial({ color, roughness: .055, transmission, thickness, ior: 1.48, metalness: 0, side: T.DoubleSide });
export const rounded = (x: number, y: number, z: number, radius = .035) => new RoundedBoxGeometry(x, y, z, 3, radius);

export function mesh(parent: T.Object3D, geometry: T.BufferGeometry, material: T.Material, x = 0, y = 0, z = 0) {
  const object = new T.Mesh(geometry, material);
  object.position.set(x,y,z);
  object.castShadow = true;
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

function ellipse(group: T.Group, material: T.Material, position: number[], scale: number[], rotation = 0) {
  const shape = mesh(group, new T.SphereGeometry(1, 36, 24), material, ...position as [number,number,number]);
  shape.scale.set(...scale as [number,number,number]);
  shape.rotation.z = rotation;
  return shape;
}

function face(group: T.Group, material: T.Material) {
  // Height, half-width, depth, and fore-aft center of the jaw-to-crown profile.
  const profile = [
    [1.31,.002,.008,.08], [1.347,.11,.112,.055], [1.39,.163,.164,.018], [1.47,.203,.198,.004],
    [1.59,.236,.218,-.01], [1.69,.244,.226,-.028], [1.79,.229,.224,-.033],
    [1.91,.207,.204,-.042], [2.01,.146,.145,-.044], [2.064,.002,.004,-.035],
  ];
  const curve = new T.SplineCurve(profile.map(([y,x]) => new T.Vector2(y,x)));
  const depth = new T.SplineCurve(profile.map(([y,,z]) => new T.Vector2(y,z)));
  const center = new T.SplineCurve(profile.map(([y,,,z]) => new T.Vector2(y,z)));
  const bump = (x: number, y: number, cx: number, cy: number, sx: number, sy: number) =>
    Math.exp(-(((x-cx)/sx) ** 2 + ((y-cy)/sy) ** 2));
  const positions: number[] = [], indices: number[] = [];
  const rows = 90, segments = 112, stride = segments + 1;
  for (let row = 0; row <= rows; row++) {
    const {x:y,y:radius} = curve.getPoint(row / rows);
    const d = depth.getPoint(row / rows).y, c = center.getPoint(row / rows).y;
    for (let segment = 0; segment <= segments; segment++) {
      const angle = segment / segments * Math.PI * 2;
      const front = Math.cos(angle);
      const x = Math.sin(angle) * radius;
      const ax = Math.abs(x);
      const structure =
        .095 * bump(ax,y,0,1.604,.060,.145) + .108 * bump(ax,y,0,1.561,.048,.044)
        + .065 * bump(ax,y,.049,1.555,.035,.032) - .067 * bump(ax,y,.098,1.685,.061,.052)
        + .042 * bump(ax,y,.098,1.737,.095,.035) + .059 * bump(ax,y,.143,1.603,.070,.064)
        + .045 * bump(ax,y,0,1.463,.110,.050) + .042 * bump(ax,y,0,1.377,.108,.036);
      positions.push(x,y,c + front*d + Math.max(0,front) * structure);
      const i = row * stride + segment;
      if (row < rows && segment < segments) indices.push(i,i+1,i+stride,i+1,i+stride+1,i+stride);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  mesh(group, geometry, material);
}

function torso(group: T.Group, material: T.Material) {
  const profile = [[.811,.19,.121],[.85,.35,.19],[.91,.49,.225],[.967,.58,.224],[1.034,.571,.223],[1.095,.478,.212],[1.147,.29,.17],[1.195,.154,.127],[1.21,.147,.125]];
  const width = new T.SplineCurve(profile.map(([y,x]) => new T.Vector2(x,y)));
  const depth = new T.SplineCurve(profile.map(([y,,z]) => new T.Vector2(z,y)));
  const vertices: number[] = [], indices: number[] = [];
  const stride = 65;
  for(let row=0;row<=48;row++){
    const point = width.getPoint(row/48), thickness = depth.getPoint(row/48).x;
    for(let column=0;column<stride;column++){
      const angle = column/64*Math.PI*2, front = Math.cos(angle), side = Math.sin(angle);
      const shoulder = Math.abs(side)**2 * Math.sin(row/48*Math.PI) * .065;
      vertices.push(side*point.x,point.y-shoulder,front*thickness-.041);
      const i=row*stride+column;
      if(row<48&&column<64)indices.push(i,i+1,i+stride,i+1,i+stride+1,i+stride);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  mesh(group,geometry,material);
}

function portrait(group: T.Group) {
  const skin = standard('#ad785f',.51);
  const deep = standard('#754737', .75), lip = standard('#94564e', .56), dark = standard('#422820', .67);
  const clothing = new T.MeshPhysicalMaterial({color: '#242625', roughness: .74, sheen: .65, sheenColor: new T.Color('#515350')});
  mesh(group, new T.CylinderGeometry(.43,.50,.12,64), standard('#323333',.32,.25),0,.07);
  mesh(group, new T.CylinderGeometry(.34,.37,.68,64), standard('#444341',.55),0,.45);
  mesh(group, new T.CylinderGeometry(.31,.36,.045,64), standard('#67615a',.43,.2),0,.803);
  torso(group, clothing);
  ellipse(group, skin, [0,1.229,-.025],[.159,.281,.134]);
  const seam = mesh(group, new T.TorusGeometry(.149,.008,12,72),standard('#363632',.92),0,1.198,-.042);
  seam.rotation.x=Math.PI/2;
  seam.scale.y=.86;
  face(group, skin);
  for (const direction of [-1,1]) {
    const x = .103 * direction;
    ellipse(group, skin, [.231*direction,1.602,-.031],[.054,.104,.057], direction * -.17);
    ellipse(group, deep, [.249*direction,1.607,.013],[.019,.060,.021], direction * -.17);
    ellipse(group, dark, [x,1.684,.165],[.062,.030,.034], direction * .085);
    ellipse(group, new T.MeshPhysicalMaterial({color:'#cfbcb0', roughness:.2, clearcoat:1}), [x,1.683,.177],[.050,.019,.028],direction * .085);
    ellipse(group, new T.MeshPhysicalMaterial({color:'#43392c', roughness:.16, clearcoat:1}), [x+.004,1.684,.200],[.018,.019,.009]);
    ellipse(group, new T.MeshPhysicalMaterial({color:'#11100d', roughness:.12, clearcoat:1}), [x+.004,1.684,.207],[.008,.010,.004]);
    ellipse(group, deep, [x,1.737,.208],[.048,.009,.012], direction * -.14);
    ellipse(group, dark, [.049*direction,1.529,.274],[.018,.011,.014], direction * .16);
    ellipse(group, lip, [.033*direction,1.458,.228],[.043,.012,.023], direction * -.13);
  }
  ellipse(group, deep,[0,1.449,.233],[.075,.006,.022]);
  ellipse(group, lip,[0,1.436,.230],[.061,.014,.026]);
}

function labelTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 320;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ede3ca'; ctx.fillRect(0,0,512,320);
  ctx.strokeStyle = '#91754b'; ctx.lineWidth = 4; ctx.strokeRect(20,20,472,280);
  ctx.textAlign = 'center'; ctx.fillStyle = '#332719'; ctx.font = '70px Georgia';
  ctx.fillText('AMBRE', 256, 151);
  ctx.font = '22px Georgia'; ctx.fillText('EAU DE PARFUM', 256, 202);
  ctx.font = '16px Georgia'; ctx.fillText('50 mL', 256, 255);
  const texture = new T.CanvasTexture(canvas); texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function product(group: T.Group) {
  mesh(group, new T.CylinderGeometry(.71,.73,1,80), standard('#777069',.55),0,.5);
  const gold = standard('#c19652',.22,.82);
  mesh(group, rounded(.44,.56,.33,.064), glass('#ffffff',.34),-.17,1.308,.14);
  mesh(group, rounded(.36,.37,.256,.048), glass('#e6a248',.23,.76),-.17,1.259,.14);
  mesh(group, new T.CylinderGeometry(.101,.101,.17,48),gold,-.17,1.655,.14);
  for(let i=0;i<4;i++) mesh(group,new T.CylinderGeometry(.104,.104,.009,48), gold,-.17,1.59+i*.038,.14);
  mesh(group,new T.PlaneGeometry(.305,.189),new T.MeshStandardMaterial({map:labelTexture(),roughness:.78}),-.17,1.302,.307);
  const box = mesh(group, rounded(.32,.60,.33,.014),standard('#504036',.71),.32,1.3,-.08);
  box.rotation.y = -.24;
  mesh(box, new T.PlaneGeometry(.235,.11),new T.MeshStandardMaterial({map:labelTexture(),roughness:.86}),0,.06,.168);
}

function calibration(group: T.Group) {
  mesh(group,rounded(1.5,.83,.8),standard('#62615a'),0,.415);
  const materials = [standard('#777777',.9),standard('#f7f7f7',.045,1),glass('#ffffff',.25)];
  materials.forEach((material,i) => ellipse(group,material,[(i-1)*.44,1.019,.10],[.19,.19,.19]));
  const card = new T.Group(); card.position.set(0,1.37,-.22); card.rotation.x = -.16; group.add(card);
  mesh(card,rounded(.64,.36,.026,.009),standard('#171717'));
  const colors = ['#735244','#c29682','#627a9d','#576c43','#8580b1','#67bdaa','#d67e2c','#505ba6','#c15a63','#5e3c6c','#9dbc40','#e0a32e','#383d96','#469449','#af363c','#e7c71f','#bb5695','#0885a1','#f3f3f2','#c8c8c8','#a0a0a0','#7a7a7a','#555555','#272727'];
  colors.forEach((color,i) => mesh(card,new T.PlaneGeometry(.085,.067),standard(color,.94),(i%6-2.5)*.102,(1.5-Math.floor(i/6))*.082,.014));
}

export function makeSubject(subject: Subject, custom?: T.Group) {
  const group = new T.Group();
  if (subject === 'product') product(group);
  else if (subject === 'calibration') calibration(group);
  else if (subject === 'custom' && custom) group.add(custom);
  else portrait(group);
  return group;
}

export const subjectTarget = (kind: Subject) => ({portrait:1.55,product:1.34,calibration:1.12,custom:.95}[kind]);

export async function loadModel(model: ModelAsset) {
  const loader = new GLTFLoader(new T.LoadingManager().setURLModifier(url => {
    if (/^(data:|blob:)/i.test(url)) return url;
    const parts = decodeURIComponent(url).split('/');
    for (let index = 0; index < parts.length; index++) {
      const name = parts.slice(index).join('/');
      if (Object.hasOwn(model.files, name)) return model.files[name];
    }
    throw new Error('Missing model resource: ' + parts.at(-1));
  }));
  const bytes = await (await fetch(model.files[model.entry])).arrayBuffer();
  const result = await loader.parseAsync(bytes,'');
  const content = result.scene;
  const bounds = new T.Box3().setFromObject(content);
  if (bounds.isEmpty()) throw new Error('This model does not contain any visible geometry.');
  const center = bounds.getCenter(new T.Vector3());
  const size = bounds.getSize(new T.Vector3());
  const scale = Math.min(2 / Math.max(size.y, .001), 3.4 / Math.max(size.x, size.z, .001));
  const normalized = new T.Group();
  normalized.add(content);
  normalized.scale.setScalar(scale);
  normalized.position.set(-center.x * scale,-bounds.min.y * scale,-center.z * scale);
  content.traverse(object => {
    if (object instanceof T.Mesh) { object.castShadow = true; object.receiveShadow = true; }
  });
  return normalized;
}
