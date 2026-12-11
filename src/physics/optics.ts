export const SENSOR_HEIGHT_MM = 24;
export const LENS_PRESETS = [24, 35, 50, 85, 135];

export function focalLengthToVerticalFov(focalLengthMm: number): number {
  return 2 * Math.atan(SENSOR_HEIGHT_MM / (2 * focalLengthMm)) * 180 / Math.PI;
}

export function computeEV100(aperture: number, shutterDenom: number, iso: number): number {
  return Math.log2(aperture ** 2 * shutterDenom) - Math.log2(iso / 100);
}

// ISO 12232 saturation-based exposure. Scene light values are relative luminance.
export function computeExposureMultiplier(aperture: number, shutterDenom: number, iso: number): number {
  return 1 / (1.2 * 2 ** computeEV100(aperture, shutterDenom, iso));
}

export function circleOfConfusionMm(focalLength: number, aperture: number, focusM: number, objectM: number): number {
  const focus = Math.max(focalLength + 0.01, focusM * 1000);
  const distance = Math.max(focalLength + 0.01, objectM * 1000);
  return (focalLength ** 2 / aperture) * Math.abs(distance - focus) / (distance * (focus - focalLength));
}

export function kelvinToRgb(kelvin: number): [number, number, number] {
  const t = Math.max(2000, Math.min(10000, kelvin)) / 100;
  const red = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
  const green = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492;
  const blue = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.044792731;
  return [red, green, blue].map(value => Math.round(Math.min(255, Math.max(0, value)))) as [number, number, number];
}
