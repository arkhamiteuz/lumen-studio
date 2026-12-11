import { describe, expect, it } from 'vitest';
import { circleOfConfusionMm, computeEV100, computeExposureMultiplier, focalLengthToVerticalFov, kelvinToRgb } from './optics';

describe('full-frame optics', () => {
  it('computes a 27° vertical field of view at 50mm', () => {
    expect(focalLengthToVerticalFov(50)).toBeCloseTo(26.9915, 4);
    expect(focalLengthToVerticalFov(24)).toBeGreaterThan(focalLengthToVerticalFov(85));
  });
  it('scales exposure one stop for shutter, aperture, and sensitivity', () => {
    const base = computeExposureMultiplier(4, 125, 100);
    expect(computeEV100(4, 250, 100) - computeEV100(4, 125, 100)).toBe(1);
    expect(computeExposureMultiplier(4, 250, 100) / base).toBeCloseTo(0.5);
    expect(computeExposureMultiplier(4 / Math.SQRT2, 125, 100) / base).toBeCloseTo(2);
    expect(computeExposureMultiplier(4, 125, 200) / base).toBeCloseTo(2);
  });
  it('distinguishes warm tungsten and cool daylight', () => {
    const warm = kelvinToRgb(2000);
    const cool = kelvinToRgb(10000);
    expect(warm).toEqual([255, 137, 14]);
    expect(cool).toEqual([202, 218, 255]);
  });
  it('focuses at the subject and increases blur at wider apertures', () => {
    expect(circleOfConfusionMm(85, 2.8, 3, 3)).toBe(0);
    expect(circleOfConfusionMm(85, 2, 3, 6)).toBeCloseTo(2 * circleOfConfusionMm(85, 4, 3, 6));
  });
});
