import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import * as T from 'three';
import {
  Aperture, ArrowDownToLine, AudioLines, Box, Camera, ChevronDown, ChevronRight, Circle, CircleDot, Clapperboard, Copy,
  Eclipse, Eye, EyeOff, Film, Grid2X2, Layers3, Lightbulb, Maximize, Move, PanelTop, Plus,
  Rotate3D, RotateCcw, ScanLine, SlidersHorizontal, Sparkles, Square, Trash2, Upload, Video, X,
} from 'lucide-react';
import { backgrounds, gearIsActive, makeGear, makePreset, presets, ratios, readSetup, subjects, types, type CameraRig, type Gear, type GearType, type ModelAsset, type Setup, type Vec } from './model';
import { LENS_PRESETS, computeEV100 } from './physics/optics';
import { Studio, type RenderStatus } from './scene/studio';
import { disposeTree } from './scene/gear';
import { loadModel, subjectTarget } from './scene/subjects';
import { exportDiagram, packModel, saveSetup } from './exports';
import { drawHistogram, makeScopeReader } from './scopes';

const gearIcons = {softbox:PanelTop,octabox:Circle,spot:Lightbulb,tube:ScanLine,reflector:Eclipse,flag:Square};
const presetIcons = [Aperture,Video,Film,Box,AudioLines];
const initial = makePreset(0);
const liveStatus: RenderStatus = {mode:'live',samples:0};

function IconButton({ label, children, onClick, active, disabled }: { label: string; children: ReactNode; onClick: () => void; active?: boolean; disabled?: boolean }) {
  return <button className={'icon-button'+(active?' is-active':'')} type="button" title={label} aria-label={label} aria-pressed={active} onClick={onClick} disabled={disabled}>{children}</button>;
}

function Range({ label, value, min, max, step=1, unit='', onChange, prefix='' }: { label:string; value:number; min:number; max:number; step?:number; unit?:string; prefix?:string; onChange:(value:number)=>void }) {
  return <label className="range-control">
    <span className="range-label"><span>{label}</span><span className="range-value">{prefix}{value.toLocaleString('en-US',{maximumFractionDigits:2})}{unit}</span></span>
    <input aria-label={label} type="range" min={min} max={max} step={step} value={value} onChange={e=>onChange(+e.target.value)} style={{'--progress':((value-min)/(max-min)*100)+'%'} as CSSProperties}/>
  </label>;
}

function Toggle({ label, checked, onChange }: {label: string;checked:boolean;onChange:(value:boolean)=>void}) {
  return <label className="toggle-row"><span>{label}</span><input type="checkbox" checked={checked} onChange={event=>onChange(event.target.checked)}/><i aria-hidden="true"/></label>;
}

function VectorFields({ label, value, unit, onChange }: {label:string;value:Vec;unit:string;onChange:(value:Vec)=>void}) {
  return <div className="vector-control">
    <div className="range-label"><span>{label}</span><span className="range-value">{unit}</span></div>
    <div className="axis-fields">{value.map((axis,index)=><label key={index}><b>{'XYZ'[index]}</b><input key={axis} aria-label={label+' '+'XYZ'[index]} type="number" step="any" defaultValue={axis.toFixed(2)} onBlur={e=>{
      const number = Number(e.target.value);
      if (!e.target.value || !Number.isFinite(number)) {e.target.value=axis.toFixed(2);return;}
      if (number===Number(axis.toFixed(2))) return;
      const next=[...value] as Vec;next[index]=Math.max(unit==='°'?-360:-100,Math.min(unit==='°'?360:100,number));onChange(next);
    }} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();}}/></label>)}</div>
  </div>;
}

function ViewControls({ value, update, setup }: {value:CameraRig;update:(patch:Partial<CameraRig>)=>void;setup:Setup}) {
  const focus = Math.hypot(value.position[0]-setup.subjectPosition[0],value.position[1]-setup.subjectPosition[1]-subjectTarget(setup.subject),value.position[2]-setup.subjectPosition[2]);
  return <>
    <div className="section-caption">LENS & EXPOSURE</div>
    <Range label="Focal length" min={16} max={200} value={value.focal} unit=" mm" onChange={focal=>update({focal})}/>
    <div className="lens-presets">{LENS_PRESETS.map(lens=><button key={lens} className={lens===value.focal?'is-active':''} onClick={()=>update({focal:lens})}>{lens}</button>)}</div>
    <Range label="Aperture" min={1.2} max={22} step={.1} value={value.aperture} prefix="f/" onChange={aperture=>update({aperture})}/>
    <Range label="Shutter speed" min={30} max={4000} value={value.shutter} prefix="1/" unit=" s" onChange={shutter=>update({shutter})}/>
    <Range label="ISO" min={100} max={6400} step={100} value={value.iso} onChange={iso=>update({iso})}/>
    <div className="section-caption">FOCUS <span>{computeEV100(value.aperture,value.shutter,value.iso).toFixed(1)} EV₁₀₀</span></div>
    <Toggle label="Auto-focus on subject" checked={value.autofocus} onChange={autofocus=>update({autofocus})}/>
    {value.autofocus ? <div className="toggle-row"><span>Focus distance</span><span className="range-value">{focus.toFixed(2)} m</span></div>
      :<Range label="Focus distance" min={.3} max={20} step={.01} unit=" m" value={value.focus} onChange={focus=>update({focus})}/>}
  </>;
}

export default function App() {
  const [setup,setSetup]=useState(initial);
  const [preset,setPreset]=useState<number|null>(0);
  const [selected,setSelected]=useState(initial.gear[0].id);
  const [mode,setMode]=useState<'translate'|'rotate'>('translate');
  const [blueprint,setBlueprint]=useState(false);
  const [guides,setGuides]=useState(true);
  const [thirds,setThirds]=useState(false);
  const [zebra,setZebra]=useState(false);
  const [scopes,setScopes]=useState(true);
  const [rgb,setRgb]=useState(true);
  const [trace,setTrace]=useState(false);
  const [status,setStatus]=useState<RenderStatus>(liveStatus);
  const [menu,setMenu]=useState<'gear'|'export'|null>(null);
  const [inspection,setInspection]=useState<'settings'|'transform'>('settings');
  const [toast,setToast]=useState('');
  const [glError,setGlError]=useState('');
  const [custom,setCustom]=useState<T.Group>();
  const [dragging,setDragging]=useState(false);
  const [view,setView]=useState<'split'|'studio'|'camera'>('split');
  const [clipping,setClipping]=useState(0);
  const studio=useRef<Studio>(null);
  const editor=useRef<HTMLDivElement>(null);
  const cameraHost=useRef<HTMLDivElement>(null);
  const histogram=useRef<HTMLCanvasElement>(null);
  const zebraCanvas=useRef<HTMLCanvasElement>(null);
  const fileInput=useRef<HTMLInputElement>(null);
  const modelInput=useRef<HTMLInputElement>(null);
  const assetRequest=useRef(0);
  const noticeTimer=useRef<number>(0);
  const assetRef=useRef<T.Group>(undefined);
  const gear = setup.gear.find(item=>item.id===selected);
  const cameraSettings=setup.camera;

  const notify=(message:string)=>{
    setToast(message);window.clearTimeout(noticeTimer.current);
    noticeTimer.current=window.setTimeout(()=>setToast(''),3300);
  };
  const inspect=(id:string)=>{setSelected(id);setInspection('settings');};
  useEffect(()=>{
    if(!editor.current||!cameraHost.current)return;
    try{
      studio.current=new Studio(editor.current,cameraHost.current,initial,{
        select:inspect,
        status:setStatus,
        place:(id,position,rotation,mode)=>setSetup(current=>{
          if(id==='subject')return {...current,subjectPosition:position,subjectRotation:rotation};
          if(id==='camera')return {...current,camera:{...current.camera,position,rotation,aim:mode==='rotate'?false:current.camera.aim}};
          return {...current,gear:current.gear.map(g=>g.id===id?{...g,position,rotation,aim:mode==='rotate'?false:g.aim}:g)};
        }),
      });
    }catch(error){setGlError(error instanceof Error ? error.message : 'WebGL2 is unavailable.');}
    return ()=>{studio.current?.dispose();studio.current=null;if(assetRef.current)disposeTree(assetRef.current);};
  },[]);
  useEffect(()=>{
    studio.current?.apply(setup,custom);
    if(assetRef.current&&assetRef.current!==custom)disposeTree(assetRef.current);
    assetRef.current=custom;
  },[setup,custom]);
  useEffect(()=>{studio.current?.select(selected);},[selected]);
  useEffect(()=>{studio.current?.setMode(mode);},[mode]);
  useEffect(()=>{studio.current?.setBlueprint(blueprint);},[blueprint]);
  useEffect(()=>{studio.current?.setGuides(guides);},[guides]);
  useEffect(()=>{studio.current?.setTrace(trace);},[trace]);
  useEffect(()=>{
    const read=makeScopeReader();
    const refresh=()=>{
      const source=studio.current?.cameraCanvas;
      if (!source || (!scopes&&!zebra)) return;
      const data=read(source);
      if (histogram.current&&scopes) drawHistogram(histogram.current,data,rgb);
      if (zebraCanvas.current&&zebra){
        const canvas=zebraCanvas.current;
        if(canvas.width!==data.width||canvas.height!==data.height){canvas.width=data.width;canvas.height=data.height;}
        const pixels=new ImageData(data.width,data.height);
        pixels.data.set(data.pixels);
        canvas.getContext('2d')!.putImageData(pixels,0,0);
      }
      setClipping(data.clipping);
    };
    const timer=window.setInterval(refresh,280);
    refresh();
    return ()=>window.clearInterval(timer);
  },[scopes,zebra,rgb,view]);

  function updateGear(patch:Partial<Gear>){
    setSetup(current=>({...current,gear:current.gear.map(item=>item.id===selected?{...item,...patch}:item)}));
  }
  function updateCamera(patch:Partial<CameraRig>){
    setSetup(current=>({...current,camera:{...current.camera,...patch}}));
  }
  function orientManually(){
    if(gear?.aim||(selected==='camera'&&cameraSettings.aim))setAim(false);
  }
  function rotate(){
    orientManually();setMode('rotate');
  }
  function pickPreset(index:number){
    const next=makePreset(index);
    assetRequest.current++;setCustom(undefined);setSetup(next);setPreset(index);inspect(next.gear[0].id);
  }
  function addGear(type:GearType){
    const names = new Set(setup.gear.map(item=>item.name));
    let name=types[type], number=2;
    while(names.has(name)) name=types[type]+' '+number++;
    const next=makeGear(type,name,{position:[
      -2.2+((setup.gear.length%4)*1.25),type==='tube'?1.45:2.3,2.05+(setup.gear.length%3)*.28,
    ]});
    setSetup(current=>({...current,gear:[...current.gear,next]}));inspect(next.id);setMenu(null);
  }
  function duplicate(){
    if(!gear)return;
    const next:Gear={...gear,id:crypto.randomUUID(),name:gear.name+' copy',solo:false,position:[gear.position[0]+.4,gear.position[1],gear.position[2]+.3]};
    setSetup(current=>({...current,gear:[...current.gear,next]}));inspect(next.id);
  }
  function remove(){
    if(!gear)return;
    const rest=setup.gear.filter(item=>item.id!==gear.id);
    setSetup(current=>({...current,gear:rest}));inspect(rest[0]?.id ?? 'camera');
  }
  async function importAsset(files:File[]){
    if(!files.length)return;
    const request=++assetRequest.current;
    try{
      const asset=await packModel(files);
      await activateAsset(asset,request);
    }catch(error){if(request===assetRequest.current)notify(error instanceof Error?error.message:'Could not load the model.');}
  }
  async function activateAsset(asset:ModelAsset,request:number,loadedSetup?:Setup){
    const mesh=await loadModel(asset);
    if(request!==assetRequest.current){disposeTree(mesh);return;}
    setCustom(mesh);
    if(loadedSetup){setSetup(loadedSetup);setPreset(null);inspect(loadedSetup.gear[0]?.id??'camera');notify('Setup loaded');}
    else {
      setSetup(current=>({...current,subject:'custom',asset,subjectPosition:[0,0,0],subjectRotation:[0,0,0]}));
      inspect('subject');notify('Model loaded');
    }
  }
  async function importSetup(file:File){
    const request=++assetRequest.current;
    try{
      const next=readSetup(await file.text());
      if(request!==assetRequest.current)return;
      if(next.asset){await activateAsset(next.asset,request,next);return;}
      setCustom(undefined);setSetup(next);setPreset(null);inspect(next.gear[0]?.id??'camera');notify('Setup loaded');
    }catch(error){if(request===assetRequest.current)notify(error instanceof Error?error.message:'Could not load the setup.');}
  }
  function setSubject(subject:Setup['subject']){
    assetRequest.current++;
    setSetup(current=>({...current,subject}));inspect('subject');
  }
  function toggleMute(item:Gear){
    setSetup(current=>({...current,gear:current.gear.map(g=>g.id===item.id?{...g,muted:!g.muted}:g)}));
  }
  function setAim(aim:boolean){
    // Preserve the current pointing direction when releasing an aim lock.
    const target=new T.Vector3(0,subjectTarget(setup.subject),setup.subject==='portrait'?.14:0).applyEuler(new T.Euler(...setup.subjectRotation)).add(new T.Vector3(...setup.subjectPosition));
    const current=gear??cameraSettings;
    const rotation=!aim&&current.aim?new T.Euler().setFromRotationMatrix(new T.Matrix4().lookAt(new T.Vector3(...current.position),target,new T.Vector3(0,1,0))).toArray().slice(0,3) as Vec:current.rotation;
    if(gear)updateGear({aim,rotation});
    else updateCamera({aim,rotation});
  }
  function selectMode(next:'studio'|'camera'){
    setView(current=>current===next?'split':next);
  }
  useEffect(()=>{
    function handle(event:KeyboardEvent){
      if(event.target instanceof HTMLInputElement||event.target instanceof HTMLSelectElement||event.target instanceof HTMLTextAreaElement || event.ctrlKey||event.metaKey||event.altKey)return;
      const key=event.key.toLowerCase();
      if(key==='g')setMode('translate');
      if(key==='r') rotate();
      if(key==='b')setBlueprint(value=>!value);
      if(key==='escape')setMenu(null);
      if(key==='delete'&&gear)remove();
    }
    window.addEventListener('keydown',handle);
    return()=>window.removeEventListener('keydown',handle);
  });

  const transformTarget=gear??(selected==='camera'?cameraSettings:{position:setup.subjectPosition,rotation:setup.subjectRotation});
  const objectName=gear?.name??(selected==='camera'?'Camera A':subjects[setup.subject]);
  const ObjectIcon=gear?gearIcons[gear.type]:selected==='camera'?Camera:Box;
  const capacity=setup.gear.filter(item=>gearIsActive(item,setup.gear)).length;
  return <div className={'app view-'+view} onClick={()=>menu&&setMenu(null)}
    onDragOver={event=>{if(event.dataTransfer.types.includes('Files')){event.preventDefault();setDragging(true);}}}
    onDragLeave={event=>{if(!event.relatedTarget)setDragging(false);}}
    onDrop={event=>{event.preventDefault();setDragging(false);const files=Array.from(event.dataTransfer.files);if(files[0]?.name.endsWith('.json'))void importSetup(files[0]);else void importAsset(files);}}>
    <input ref={fileInput} className="hidden" type="file" accept=".json,application/json" onChange={e=>{if(e.target.files?.[0])void importSetup(e.target.files[0]);e.target.value='';}}/>
    <input ref={modelInput} className="hidden" type="file" multiple onChange={e=>{if(e.target.files)void importAsset(Array.from(e.target.files));e.target.value='';}}/>
    {dragging&&<div className="drop-overlay"><Upload size={38}/><strong>Drop a model or studio setup</strong><span>.glb, .gltf with resources, or .json</span></div>}
    <header className="app-header">
      <div className="brand"><span className="brand-symbol"><Aperture size={21} strokeWidth={1.65}/></span><span>LUMEN<span className="brand-studio"> STUDIO</span></span></div>
      <div className="header-breadcrumb"><span>Workspace</span><ChevronRight size={13}/><b>{setup.name}</b></div>
      <div className="header-actions">
        <button className="button understated" onClick={()=>fileInput.current?.click()}><Upload size={15}/> <span>Load setup</span></button>
        <div className="menu-anchor" onClick={e=>e.stopPropagation()}>
          <button className="button primary" aria-expanded={menu==='export'} onClick={()=>setMenu(menu==='export'?null:'export')}><ArrowDownToLine size={16}/> Export <ChevronDown size={13}/></button>
          {menu==='export'&&<div className="popover export-popover">
            <button onClick={()=>{studio.current?.capture();setMenu(null);}}><Camera size={16}/>Capture photo <small>PNG</small></button>
            <button onClick={()=>{exportDiagram(setup);setMenu(null);}}><Grid2X2 size={16}/>Lighting diagram <small>PNG</small></button>
            <button onClick={()=>{saveSetup(setup);setMenu(null);}}><Layers3 size={16}/>Save setup <small>JSON</small></button>
          </div>}
        </div>
      </div>
    </header>
    <section className="project-bar">
      <div><div className="project-kicker"><span/> LIGHTING WORKSPACE</div><h1>{setup.name}</h1></div>
      <div className="project-meta">
        <span><Box size={15}/>{subjects[setup.subject]}</span>
        <span><Lightbulb size={15}/>{capacity} active {capacity===1?'fixture':'fixtures'}</span>
      </div>
    </section>
    <main className="workspace">
      <aside className="left-column">
        <section className="panel scene-panel">
          <div className="panel-head"><h2><Layers3 size={16}/> Scene</h2>
            <div className="menu-anchor" onClick={e=>e.stopPropagation()}>
              <button className="button add-button" aria-expanded={menu==='gear'} onClick={()=>setMenu(menu==='gear'?null:'gear')}><Plus size={14}/> Add</button>
              {menu==='gear'&&<div className="popover gear-popover">{Object.entries(types).map(([type,label])=>{
                const Icon=gearIcons[type as GearType];
                return <button key={type} onClick={()=>addGear(type as GearType)}><Icon size={15}/>{label}</button>;
              })}</div>}
            </div>
          </div>
          <div className="outliner-group"><span>STUDIO OBJECTS</span><span>{String(setup.gear.length+2).padStart(2,'0')}</span></div>
          <div className="outliner">
            <button className={'scene-row'+(selected==='subject'?' selected':'')} onClick={()=>inspect('subject')}><span className="scene-glyph subject-glyph"><Box size={15}/></span><span>{subjects[setup.subject]} <small>Subject</small></span></button>
            <button className={'scene-row'+(selected==='camera'?' selected':'')} onClick={()=>inspect('camera')}><span className="scene-glyph camera-glyph"><Camera size={15}/></span><span>Camera A <small>Virtual camera</small></span></button>
            {setup.gear.map(item=>{
              const Icon=gearIcons[item.type];
              return <div className={'scene-row gear-row'+(item.id===selected?' selected':'')+(!gearIsActive(item,setup.gear)?' muted':'')} key={item.id}>
                <button className="scene-select" onClick={()=>inspect(item.id)}><span className="scene-glyph fixture-glyph"><Icon size={15}/></span><span>{item.name}<small>{types[item.type]}{item.solo?' · Solo':''}</small></span></button>
                <IconButton label={item.muted?'Unmute '+item.name:'Mute '+item.name} onClick={()=>toggleMute(item)}>{item.muted?<EyeOff size={14}/>:<Eye size={14}/>}</IconButton>
              </div>;
            })}
          </div>
          <div className="backdrop-row"><div className="small-title">Backdrop</div><div className="swatches">
            {backgrounds.map(item=><button key={item.color} title={item.name} aria-label={item.name} aria-pressed={setup.backdrop===item.color} className={'swatch'+(setup.backdrop===item.color?' chosen':'')} style={{background:item.color}} onClick={()=>setSetup(current=>({...current,backdrop:item.color}))}/>)}
            <label className="swatch custom-color" title="Custom backdrop color"><input aria-label="Custom backdrop color" type="color" value={setup.backdrop} onChange={e=>setSetup(current=>({...current,backdrop:e.target.value}))}/></label>
          </div></div>
        </section>
        <section className="panel presets-panel">
          <div className="panel-head"><h2><Clapperboard size={16}/> Studio Presets</h2></div>
          <div className="preset-list">
            {presets.map((item,index)=>{
              const Icon=presetIcons[index];
              return <button key={item.name} aria-label={item.name} aria-pressed={preset===index} className={'preset'+(preset===index?' picked':'')} onClick={()=>pickPreset(index)}>
                <span className="preset-glyph" style={{'--preset':item.color} as CSSProperties}><Icon size={17} strokeWidth={1.55}/></span>
                <span>{item.label}<small>{item.category}</small></span>
                {preset===index?<span className="preset-dot"/>:<ChevronRight className="preset-chevron" size={13}/>}
              </button>;
            })}
          </div>
        </section>
      </aside>

      <div className="center-column">
        <section className="panel studio-panel">
          <div className="panel-head viewport-head"><h2><Box size={16}/> Studio View</h2>
            <div className="viewport-actions">
              <div className="segmented view-segments"><button className={!blueprint?'is-active':''} onClick={()=>setBlueprint(false)}><Box size={13}/> 3D Orbit</button><button className={blueprint?'is-active':''} onClick={()=>setBlueprint(true)}><Grid2X2 size={13}/> Top View</button></div>
              <div className="action-divider"/>
              <IconButton label="Reset studio view" onClick={()=>studio.current?.resetView()}><RotateCcw size={15}/></IconButton>
              <IconButton label="Expand studio view" active={view==='studio'} onClick={()=>selectMode('studio')}><Maximize size={15}/></IconButton>
            </div>
          </div>
          <div className="editor-frame">
            <div className="editor-host" ref={editor}/>
            <div className="view-hud"><span className="hud-dot"/>{blueprint?'ORTHOGRAPHIC':'PERSPECTIVE'}</div>
            <div className="viewport-toolbox">
              <IconButton label="Move (G)" active={mode==='translate'} onClick={()=>setMode('translate')}><Move size={17}/></IconButton>
              <IconButton label="Rotate (R)" active={mode==='rotate'} onClick={rotate}><Rotate3D size={17}/></IconButton>
              <div/>
              <IconButton label="Show guides" active={guides} onClick={()=>setGuides(value=>!value)}><Grid2X2 size={16}/></IconButton>
            </div>
            <div className="viewport-scale"><span/>1 m GRID</div>
            <svg className="axis-cube" viewBox="0 0 66 66" aria-label="World axes" role="img">
              <path d="M31 36V11 M31 36L12 48 M31 36L52 48" fill="none" stroke="#5c6061" strokeWidth="1.1"/>
              <circle cx="31" cy="36" r="3" fill="#909596"/>
              <circle cx="31" cy="11" r="8" fill="#283b35"/><text x="31" y="14" fill="#a6c7b1">Y</text>
              <circle cx="12" cy="48" r="8" fill="#49332e"/><text x="12" y="51" fill="#e9a38d">X</text>
              <circle cx="52" cy="48" r="8" fill="#303849"/><text x="52" y="51" fill="#9bb3d9">Z</text>
            </svg>
            {glError&&<div className="viewport-error">WebGL2 is required for 3D previews.<small>{glError}</small></div>}
          </div>
          <div className="viewport-foot"><span><span className="live-dot"/> Scene ready</span><span className="viewport-gestures"><span><kbd>Drag</kbd> Orbit</span><span><kbd>Scroll</kbd> Zoom</span><span><kbd>RMB</kbd> Pan</span></span></div>
        </section>

        <section className="panel scope-panel">
          <div className="panel-head"><h2><AudioLines size={16}/> Camera Scopes</h2>
            <div className="scope-actions"><div className="segmented"><button className={rgb?'is-active':''} onClick={()=>{setRgb(true);setScopes(true);}}>RGB</button><button className={!rgb?'is-active':''} onClick={()=>{setRgb(false);setScopes(true);}}>Luma</button></div>
              <IconButton label="Toggle histogram" active={scopes} onClick={()=>setScopes(value=>!value)}>{scopes?<Eye size={15}/>:<EyeOff size={15}/>}</IconButton></div>
          </div>
          {scopes&&<div className="scopes-content"><div className="scope-chart"><canvas ref={histogram} aria-label="Camera image histogram"/><div className="scope-ticks"><span>0</span><span>64</span><span>128</span><span>192</span><span>255</span></div></div>
            <div className="scope-summary"><div className="small-title">HIGHLIGHT CLIPPING</div><strong>{(clipping*100).toFixed(1)}<small>%</small></strong><span><i/> {clipping>.005?'Clipping detected':'Within range'}</span></div></div>}
        </section>
      </div>

      <aside className="right-column">
        <section className="panel camera-panel">
          <div className="panel-head"><h2><Camera size={16}/> Camera View</h2><div className="camera-heading-actions">
            <span className={'live-badge '+status.mode} title={status.message}><i/>{status.mode==='fallback'?'PBR FALLBACK':status.mode==='trace'?'PATH TRACE':'LIVE PBR'}</span>
            <IconButton label="Expand camera view" active={view==='camera'} onClick={()=>selectMode('camera')}><Maximize size={15}/></IconButton></div>
          </div>
          <div className="camera-preview">
            <div className="camera-window" style={{'--ratio':ratios[cameraSettings.ratio]} as CSSProperties}>
              <div className="camera-host" ref={cameraHost}/>
              {thirds&&<div className="thirds"><i/><i/><i/><i/></div>}
              {zebra&&<canvas className="zebra-overlay" ref={zebraCanvas}/>}
              <span className="camera-index">CAM A</span>
              <div className="camera-corner tl"/><div className="camera-corner tr"/><div className="camera-corner bl"/><div className="camera-corner br"/>
            </div>
          </div>
          <div className="camera-tools">
            <label className="ratio-control"><select aria-label="Aspect ratio" value={cameraSettings.ratio} onChange={e=>updateCamera({ratio:e.target.value})}>{Object.keys(ratios).map(ratio=><option key={ratio}>{ratio}</option>)}</select><ChevronDown size={12}/></label>
            <div className="camera-tool-icons">
              <IconButton label="Rule of thirds" active={thirds} onClick={()=>setThirds(value=>!value)}><Grid2X2 size={15}/></IconButton>
              <IconButton label="Zebra overexposure warning" active={zebra} onClick={()=>setZebra(value=>!value)}><ScanLine size={15}/></IconButton>
              <IconButton label="Capture photo" onClick={()=>studio.current?.capture()} disabled={Boolean(glError)}><Camera size={15}/></IconButton>
            </div>
            <button className={'button trace-button'+(trace?' is-active':'')} onClick={()=>setTrace(value=>!value)} disabled={Boolean(glError)}><Sparkles size={14}/> Path Trace</button>
          </div>
          {status.mode==='trace'&&<div className="trace-progress"><span style={{width:status.samples/256*100+'%'}}/><b>{status.samples?'Samples: '+status.samples+' / 256':'Preparing path trace…'}</b></div>}
          {status.mode==='fallback'&&<p className="trace-notice">{status.message}</p>}
          <button className="camera-readout" title="Inspect camera" onClick={()=>inspect('camera')}>
            <span>{cameraSettings.focal} mm</span><span>f/{cameraSettings.aperture}</span><span>1/{cameraSettings.shutter}</span><span>ISO {cameraSettings.iso}</span>
          </button>
        </section>

        <section className="panel inspector-panel">
          <div className="panel-head"><h2><SlidersHorizontal size={16}/> Inspector</h2>
            {gear&&<div className="inspector-tools"><IconButton label="Duplicate fixture" onClick={duplicate}><Copy size={15}/></IconButton><IconButton label="Delete fixture" onClick={remove}><Trash2 size={15}/></IconButton></div>}
          </div>
          <div className="object-card"><span className="object-icon"><ObjectIcon size={20}/></span><div><strong>{objectName}</strong><small>{gear?types[gear.type]:selected==='camera'?'VIRTUAL CAMERA':'STUDIO SUBJECT'}</small></div>
            {gear&&<button className={'solo-button'+(gear.solo?' is-active':'')} aria-pressed={gear.solo} title="Solo fixture" aria-label="Solo fixture" onClick={()=>updateGear({solo:!gear.solo})}>S</button>}
          </div>
          <div className="inspector-tabs"><button className={inspection==='settings'?'tab-active':''} onClick={()=>setInspection('settings')}>{gear&&(gear.type==='flag'||gear.type==='reflector')?'Modifier':gear?'Light':selected==='camera'?'Camera':'Subject'}</button><button className={inspection==='transform'?'tab-active':''} onClick={()=>setInspection('transform')}>Transform</button></div>
          <div className="inspector-content">
            {inspection==='transform' ? <>
              <VectorFields label="Position" unit="m" value={transformTarget.position} onChange={position=>gear?updateGear({position}):selected==='camera'?updateCamera({position}):setSetup(current=>({...current,subjectPosition:position}))}/>
              <VectorFields label="Rotation" unit="°" value={transformTarget.rotation.map(T.MathUtils.radToDeg) as Vec} onChange={degrees=>{
                const rotation=degrees.map(T.MathUtils.degToRad) as Vec;
                if(gear)updateGear({rotation,aim:false});else if(selected==='camera')updateCamera({rotation,aim:false});else setSetup(current=>({...current,subjectRotation:rotation}));
              }}/>
              {selected!=='subject'&&<Toggle label="Aim at subject" checked={gear?.aim??cameraSettings.aim} onChange={setAim}/>}
            </> : gear ? <>
              <div className="section-caption">{gear.type==='flag'||gear.type==='reflector'?'MODIFIER SETTINGS':'LIGHT OUTPUT'} <span>{gearIsActive(gear,setup.gear)?'ACTIVE':'INACTIVE'}</span></div>
              {gear.type!=='flag'&&<Range label={gear.type==='reflector'?'Bounce fill':'Power'} min={0} max={gear.type==='reflector'?1500:10000} step={10} value={gear.power} onChange={power=>updateGear({power})}/>}
              {gear.type==='reflector'&&<label className="select-field">Surface<select value={gear.surface} onChange={e=>updateGear({surface:e.target.value as Gear['surface']})}><option value="white">White Matte</option><option value="silver">Silver Specular</option><option value="gold">Gold Warm</option></select></label>}
              {!['flag','reflector'].includes(gear.type)&&<>
                <div className="color-mode"><span>Color mode</span><div className="segmented"><button className={gear.colorMode==='kelvin'?'is-active':''} onClick={()=>updateGear({colorMode:'kelvin'})}>Kelvin</button><button className={gear.colorMode==='gel'?'is-active':''} onClick={()=>updateGear({colorMode:'gel'})}>RGB Gel</button></div></div>
                {gear.colorMode==='kelvin'?<Range label="Temperature" min={2000} max={10000} step={50} value={gear.kelvin} unit=" K" onChange={kelvin=>updateGear({kelvin})}/>:<label className="gel-picker">Gel color <span>{gear.gel.toUpperCase()} <input type="color" aria-label="Gel color" value={gear.gel} onChange={e=>updateGear({gel:e.target.value})}/></span></label>}
              </>}
              {gear.type==='spot'?<>
                <Range label="Beam angle" min={8} max={140} unit="°" value={gear.beam} onChange={beam=>updateGear({beam})}/>
                <Range label="Hardness" min={0} max={100} unit="%" value={Math.round(gear.hardness*100)} onChange={hardness=>updateGear({hardness:hardness/100})}/>
              </>:<>
                <div className="dimensions">
                  <Range label={gear.type==='octabox'?'Diameter':'Width'} min={.05} max={3} step={.01} value={gear.width} unit=" m" onChange={width=>updateGear(gear.type==='octabox'?{width,height:width}:{width})}/>
                  {gear.type!=='octabox'&&<Range label="Height" min={.1} max={3} step={.01} value={gear.height} unit=" m" onChange={height=>updateGear({height})}/>}
                </div>
                {gear.type==='softbox'&&<Toggle label="Egg-crate grid" checked={gear.grid} onChange={grid=>updateGear({grid})}/>}
              </>}
              <Toggle label="Aim at subject" checked={gear.aim} onChange={setAim}/>
            </> : selected==='camera' ? <ViewControls value={cameraSettings} update={updateCamera} setup={setup}/> : <>
              <div className="section-caption">STUDIO SUBJECT</div>
              <label className="select-field">Model<select value={setup.subject} onChange={e=>setSubject(e.target.value as Setup['subject'])}>
                {Object.entries(subjects).filter(([key])=>key!=='custom'||custom).map(([key,value])=><option key={key} value={key}>{value}</option>)}
              </select></label>
              <button className="button import-model" onClick={()=>modelInput.current?.click()}><Upload size={14}/> Upload GLB or glTF</button>
              <p className="file-hint">For glTF, select the model and its local resources together.</p>
            </>}
          </div>
        </section>
      </aside>
    </main>
    <footer className="app-footer"><span><Aperture size={13}/> LUMEN STUDIO</span><span><kbd>G</kbd> Move <kbd>R</kbd> Rotate <kbd>B</kbd> Top View</span><span><i/> {glError?'WebGL unavailable':'Studio engine online'}</span></footer>
    {toast&&<div className="toast" role="status"><CircleDot size={15}/>{toast}<IconButton label="Dismiss message" onClick={()=>setToast('')}><X size={14}/></IconButton></div>}
  </div>;
}
