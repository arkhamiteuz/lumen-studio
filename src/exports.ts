import { gearIsActive, subjects, types, type ModelAsset, type Setup, type Vec } from './model';

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}

export function saveSetup(setup: Setup) {
  downloadBlob(new Blob([JSON.stringify(setup,null,2)],{type:'application/json'}),'lumen-setup.json');
}

export async function packModel(files: File[]): Promise<ModelAsset> {
  const entry = files.find(file => /\.(gltf|glb)$/i.test(file.name));
  if (!entry) throw new Error('Choose a .glb or .gltf file.');
  const entries = await Promise.all(files.map(file => new Promise<[string,string]>((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const data = String(reader.result);
      const type = /\.gltf$/i.test(file.name) ? 'model/gltf+json' : /\.glb$/i.test(file.name) ? 'model/gltf-binary' : null;
      resolve([file.name, type ? data.replace(/^data:[^;]*/, 'data:'+type) : data]);
    };
    reader.onerror = () => reject(new Error('Could not read '+file.name));
    reader.readAsDataURL(file);
  })));
  return { entry:entry.name,files:Object.fromEntries(entries) };
}

export function exportDiagram(setup: Setup) {
  const canvas = document.createElement('canvas');
  canvas.width = 1700; canvas.height = Math.max(1120,553+setup.gear.length*104);
  const c = canvas.getContext('2d')!;
  const w=canvas.width,h=canvas.height;
  const ink='#292c2e', muted='#62676a', line='#d4d6d3', grid='#e4e5df', accent='#9b4c24';
  const font = (size: number, weight=500) => {c.font = weight+' '+size+'px Inter, sans-serif';};
  const text = (value: string,x: number,y: number,color=ink) => {c.fillStyle=color;c.fillText(value,x,y);};
  const stroke = (x: number,y: number,ex: number,ey: number,color=line) => {
    c.strokeStyle=color;c.beginPath();c.moveTo(x,y);c.lineTo(ex,ey);c.stroke();
  };
  c.fillStyle='#f8f7f2';c.fillRect(0,0,w,h);
  font(20,700);text('LUMEN STUDIO  /  LIGHTING DIAGRAM',64,64,accent);
  font(47,700);text(setup.name,64,130);
  font(18);text('TOP-DOWN PLAN   ·   METERS',67,169,muted);
  stroke(64,200,w-64,200);
  const all = [...setup.gear.map(gear => gear.position),setup.camera.position,setup.subjectPosition];
  const edge = Math.max(6,Math.ceil(Math.max(...all.flatMap(([x,,z]) => [Math.abs(x),Math.abs(z)])))+1);
  const area = {left:65,top:244,width:1015,height:h-350};
  const scale = Math.min(area.width,area.height)/(2*edge+.7);
  const cx = area.left+area.width/2, cy=area.top+area.height/2;
  const point = ([x,,z]: Vec) => [cx+x*scale,cy+z*scale];
  for(let i=-edge;i<=edge;i++){
    const x=cx+i*scale,y=cy+i*scale;
    stroke(x,cy-edge*scale,x,cy+edge*scale,i===0?line:grid);
    stroke(cx-edge*scale,y,cx+edge*scale,y,i===0?line:grid);
    font(13);text(String(i),x+4,cy+edge*scale+24,muted);
    text(String(i),cx-edge*scale-28,y+5,muted);
  }
  c.setLineDash([8,7]);
  const [sx,sy] = point(setup.subjectPosition);
  const gearMarks = setup.gear.map((gear,i) => ({...gear, mark:String(i+1).padStart(2,'0'), color:gearIsActive(gear,setup.gear)?accent:muted}));
  for(const entry of [...gearMarks,{...setup.camera,mark:'C',color:'#365e76'}]){
    const [x,y]=point(entry.position);
    stroke(sx,sy,x,y,'#aa9d90');
    const meters=Math.hypot(entry.position[0]-setup.subjectPosition[0],entry.position[2]-setup.subjectPosition[2]);
    font(16,700);
    const label=meters.toFixed(2)+' m', lx=x*.50+sx*.50+8, ly=y*.50+sy*.50-8;
    c.fillStyle='#f8f7f2';c.fillRect(lx-3,ly-15,c.measureText(label).width+6,19);text(label,lx,ly,muted);
  }
  c.setLineDash([]);
  c.textAlign='center';
  for (const entry of [...gearMarks,{...setup.camera,mark:'C',color:'#365e76',type:'camera'}]) {
    const [x,y]=point(entry.position);
    const angle=entry.aim ? Math.atan2(sy-y,sx-x)+Math.PI/2 : -entry.rotation[1];
    c.save();c.translate(x,y);c.rotate(angle);
    c.fillStyle=entry.color;c.strokeStyle=entry.color;c.lineWidth=3;c.beginPath();
    if(entry.type==='spot' || entry.type==='octabox') c.arc(0,0,17,0,Math.PI*2);
    else if(entry.type==='tube') c.roundRect(-5,-23,10,46,5);
    else if(entry.type==='reflector' || entry.type==='flag') c.rect(-24,-4,48,8);
    else c.roundRect(-21,-13,42,26,4);
    c.fill();c.lineWidth=2;
    c.beginPath();c.moveTo(0,-14);c.lineTo(0,-32);c.lineTo(-5,-25);c.moveTo(0,-32);c.lineTo(5,-25);c.stroke();c.restore();
    c.lineWidth=1;font(16,700);text(entry.mark,x,y+39,entry.color);
  }
  c.fillStyle='#434743';c.beginPath();c.arc(sx,sy,18,0,Math.PI*2);c.fill();
  font(14,700);text('S',sx,sy+5,'#fff');c.textAlign='left';
  const keyX=1135;
  stroke(1100,242,1100,h-110);
  font(24,700);text('GEAR & CAMERA',keyX,267);
  font(18);text('S   '+subjects[setup.subject],keyX,310,muted);
  gearMarks.forEach((gear,i) => {
    const y=361+i*104;
    font(21,700);text(gear.mark+'   '+gear.name,keyX,y,gear.color);
    const illumination=gear.type==='reflector'?gear.surface+' surface  ·  '+gear.power+' fill':gear.type==='flag'?'negative fill':gear.power+' power  ·  '+(gear.colorMode==='gel'?gear.gel:gear.kelvin+' K');
    font(16);text(types[gear.type]+'  ·  '+illumination,keyX+45,y+28,muted);
    text(gear.position[1].toFixed(2)+' m height'+(gearIsActive(gear,setup.gear)?'':'  ·  inactive'),keyX+45,y+54,muted);
  });
  const cam=setup.camera,y=361+setup.gear.length*104;
  font(21,700);text('C    Camera A',keyX,y,'#365e76');
  font(17);text(cam.focal+' mm  ·  f/'+cam.aperture+'  ·  1/'+cam.shutter+' s  ·  ISO '+cam.iso,keyX+45,y+30,muted);
  text(cam.ratio+'  ·  '+cam.position[1].toFixed(2)+' m height',keyX+45,y+58,muted);
  stroke(64,h-87,w-64,h-87);
  font(17);text('LUMEN STUDIO',64,h-48,muted);
  text('DISTANCES MEASURED FROM SUBJECT ON FLOOR PLANE',w-558,h-48,muted);
  canvas.toBlob(blob => {if(blob) downloadBlob(blob,'lumen-lighting-diagram.png');},'image/png');
}
