export type Vec = [number, number, number];
export type GearType = 'softbox' | 'octabox' | 'spot' | 'tube' | 'reflector' | 'flag';
export type Subject = 'portrait' | 'product' | 'calibration' | 'custom';
export type Positionable = { position: Vec; rotation: Vec; aim: boolean };
export type Gear = Positionable & {
  id: string; name: string; type: GearType; power: number; kelvin: number; gel: string;
  colorMode: 'kelvin' | 'gel'; width: number; height: number; beam: number; hardness: number;
  grid: boolean; muted: boolean; solo: boolean; surface: 'silver' | 'white' | 'gold';
};
export type CameraRig = Positionable & { focal: number; aperture: number; shutter: number; iso: number; focus: number; autofocus: boolean; ratio: string };
export type ModelAsset = { entry: string; files: Record<string, string> };
export type Setup = { version: 1; name: string; subject: Subject; subjectPosition: Vec; subjectRotation: Vec; backdrop: string; gear: Gear[]; camera: CameraRig; asset?: ModelAsset };

export const types: Record<GearType, string> = { softbox: 'Softbox', octabox: 'Octabox', spot: 'Fresnel', tube: 'LED tube', reflector: 'Reflector', flag: 'Black flag' };
export const subjects: Record<Subject, string> = { portrait: 'Portrait bust', product: 'Perfume tabletop', calibration: 'Calibration kit', custom: 'Custom model' };
export const backgrounds = [
  {name: 'Studio Grey', color: '#414247'}, {name: 'Seamless White', color: '#e9e9e4'},
  {name: 'Matte Black', color: '#161616'}, {name: 'Chroma Green', color: '#259941'},
];
export const ratios: Record<string, number> = { '16:9': 16/9, '9:16': 9/16, '4:5': 4/5, '3:2': 1.5, '1:1': 1 };
export const baseCamera: CameraRig = { position: [0, 1.66, 4.75], rotation: [0,0,0], aim: true, focal: 65, aperture: 4, shutter: 125, iso: 400, focus: 4.75, autofocus: true, ratio: '16:9' };

export function makeGear(type: GearType, name = types[type], options: Partial<Gear> = {}): Gear {
  const size = { softbox: [1.15, 0.87], octabox: [1.2,1.2], spot: [.32,.32], tube: [.10,1.6], reflector: [.75,1.05], flag: [.85,1.22] }[type];
  return {
    id: crypto.randomUUID(), type, name, position: [-2.2, 2.3, 1.8], rotation: [0,0,0], aim: true,
    power: 1800, kelvin: 5600, width: size[0], height: size[1], colorMode: 'kelvin', gel: '#72c9ff',
    beam: 42, hardness: .7, grid: false, muted: false, solo: false, surface: 'silver', ...options,
  };
}

const gel = (gel: string) => ({ gel, colorMode: 'gel' as const });
export const presets = [
  { name: 'Rembrandt Portrait', label: 'Rembrandt Portrait', category: 'PORTRAIT', color: '#eea366' },
  { name: 'YouTube / Creator Studio', label: 'Creator Studio', category: 'VIDEO', color: '#92bb9d' },
  { name: 'Moody Film Noir', label: 'Moody Film Noir', category: 'CINEMATIC', color: '#a3a0a6' },
  { name: 'Commercial Product Shoot', label: 'Commercial Product', category: 'PRODUCT', color: '#dcc095' },
  { name: 'Cyberpunk Music Video', label: 'Cyberpunk', category: 'MUSIC VIDEO', color: '#b397df' },
];

export function makePreset(index: number): Setup {
  const setup: Setup = { version: 1, name: presets[index].name, subject: 'portrait', subjectPosition: [0,0,0], subjectRotation: [0,0,0], backdrop: '#414247', camera: { ...baseCamera }, gear: [] };
  const key = () => makeGear('softbox', 'Key Softbox', { position: [-2.2,2.95,1.9], power: 2700, kelvin: 4250 });
  const rim = () => makeGear('spot', 'Rim Fresnel', { position: [1.65,2.7,-1.7], power: 2300, kelvin: 6200, beam: 52 });
  if (index === 0) setup.gear = [key(), makeGear('reflector', 'Silver Reflector', { position: [2.0,1.48,1.05], power: 280 }), rim()];
  if (index === 1) {
    setup.backdrop = '#35383b';
    setup.gear = [key(), makeGear('tube', 'Teal LED Tube', { position: [-1.45,1.15,-1.1], power: 890, ...gel('#4bdacc') }), makeGear('tube', 'Amber LED Tube', { position: [1.55,1.25,-1.25], power: 1100, ...gel('#ff883f') })];
  }
  if (index === 2) {
    setup.backdrop = '#161616';
    setup.gear = [makeGear('spot', 'Hard Fresnel', { position: [-1.6,2.65,1.55], power: 2450, kelvin: 5400, hardness: .96, beam: 43 }), makeGear('flag', 'Negative Fill', { position: [1.25,1.55,.2] })];
  }
  if (index === 3) {
    setup.subject = 'product';
    setup.backdrop = '#e9e9e4';
    setup.camera = { ...baseCamera, position: [0,1.53,3.65], focal: 70, aperture: 5.6, iso: 400 };
    setup.gear = [
      makeGear('softbox', 'Left Strip Softbox', { position: [-1.65,1.95,1.12], width: .36, height: 1.5, power: 3200 }),
      makeGear('softbox', 'Right Strip Softbox', { position: [1.7,1.87,.25], width: .36, height: 1.5, power: 2800 }),
      makeGear('octabox', 'Overhead Fill', { position: [0,2.9,-.15], power: 1600 }),
    ];
  }
  if (index === 4) {
    setup.backdrop = '#303044';
    setup.gear = [
      makeGear('tube', 'Magenta LED Tube', { position: [-1.35,1.67,.8], power: 1350, ...gel('#ff42ae') }),
      makeGear('tube', 'Cyan LED Tube', { position: [1.38,1.75,.55], power: 1320, ...gel('#41dafa') }),
      rim(),
    ];
  }
  return setup;
}

export function gearIsActive(gear: Gear, rig: Gear[]) {
  return !gear.muted && (!rig.some(item => item.solo && !item.muted) || gear.solo);
}

export function readSetup(json: string): Setup {
  const data = JSON.parse(json);
  const vec = (item: unknown) => Array.isArray(item) && item.length === 3 && item.every(Number.isFinite);
  const hex = (item: unknown) => typeof item === 'string' && /^#[0-9a-f]{6}$/i.test(item);
  const positive = (item: unknown) => typeof item === 'number' && Number.isFinite(item) && item > 0;
  const placement = (item: Positionable) => item && vec(item.position) && vec(item.rotation) && typeof item.aim === 'boolean';
  if (!data || data.version !== 1 || typeof data.name !== 'string' || !Object.hasOwn(subjects, data.subject) || !vec(data.subjectPosition) || !vec(data.subjectRotation) || !hex(data.backdrop)) throw new Error('Invalid studio setup.');
  const camera = data.camera as CameraRig;
  if (!placement(camera) || !Object.hasOwn(ratios, camera.ratio) || ![camera.focal, camera.aperture, camera.shutter, camera.iso, camera.focus].every(positive) || typeof camera.autofocus !== 'boolean') throw new Error('Invalid camera settings.');
  if (!Array.isArray(data.gear) || !data.gear.every((g: Gear) => placement(g) && typeof g.id === 'string' && typeof g.name === 'string' && Object.hasOwn(types, g.type) && hex(g.gel) && ['kelvin','gel'].includes(g.colorMode) && ['silver','white','gold'].includes(g.surface) && [g.width,g.height,g.beam,g.kelvin].every(positive) && [g.power,g.hardness].every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0) && g.hardness <= 1 && [g.grid,g.muted,g.solo].every(value => typeof value === 'boolean'))) throw new Error('Invalid lighting gear.');
  if (new Set((data.gear as Gear[]).map(g => g.id)).size !== data.gear.length) throw new Error('Duplicate gear identifiers.');
  if (data.subject === 'custom' || data.asset) {
    const asset = data.asset;
    if (!asset || typeof asset.entry !== 'string' || !asset.files || !Object.hasOwn(asset.files, asset.entry) || !Object.values(asset.files).every(value => typeof value === 'string' && value.startsWith('data:'))) throw new Error('Invalid embedded model.');
  }
  return data;
}
