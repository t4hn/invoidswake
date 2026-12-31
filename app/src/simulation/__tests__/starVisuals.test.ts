import { describe, expect, it } from 'vitest';
import { getMainSequenceStarVisualProfile } from '../../canvas/celestial';
import {
  evaluateSolarFlarePrecursors,
  evaluateSolarFlares,
} from '../phenomena';
import { generateSector } from '../worldGen';
import { SpectralClass } from '../../types/universe';

describe('Main-Sequence Star Visual Profiles & Pre-Flare Telegraphing', () => {
  it('provides distinct photosphere, prominence, corona, and spike profiles across all spectral classes', () => {
    const classes: SpectralClass[] = ['O', 'B', 'A', 'F', 'G', 'K', 'M'];
    for (const cls of classes) {
      const profile = getMainSequenceStarVisualProfile(cls);
      expect(profile.spectralClass).toBe(cls);
      // Two photosphere layers counter-rotate
      expect(profile.rotationSpeedA).toBeGreaterThan(0);
      expect(profile.rotationSpeedB).toBeLessThan(0);
      // 3-6 coronal loops along the rim
      expect(profile.prominenceCount).toBeGreaterThanOrEqual(3);
      expect(profile.prominenceCount).toBeLessThanOrEqual(6);
      // Real limb darkening present on every main-sequence star
      expect(profile.limbDarkeningStrength).toBeGreaterThan(0.65);
    }

    const oStar = getMainSequenceStarVisualProfile('O');
    const bStar = getMainSequenceStarVisualProfile('B');
    const gStar = getMainSequenceStarVisualProfile('G');
    const kStar = getMainSequenceStarVisualProfile('K');
    const mStar = getMainSequenceStarVisualProfile('M');

    // O/B supergiants feel blinding compared to brooding M-dwarfs
    expect(oStar.spikeIntensity).toBeGreaterThan(bStar.spikeIntensity);
    expect(bStar.spikeIntensity).toBeGreaterThan(gStar.spikeIntensity);
    expect(gStar.spikeIntensity).toBeGreaterThan(mStar.spikeIntensity);
    expect(oStar.spikeLengthScale).toBeGreaterThan(mStar.spikeLengthScale * 2.5);
    expect(oStar.coronaScale).toBeGreaterThan(mStar.coronaScale);

    // Active M/K/O stars exhibit stronger coronal loop / prominence activity than calm A/F stars
    const aStar = getMainSequenceStarVisualProfile('A');
    expect(mStar.prominenceActivity).toBeGreaterThan(aStar.prominenceActivity);
    expect(kStar.prominenceActivity).toBeGreaterThan(aStar.prominenceActivity);
    expect(oStar.prominenceActivity).toBeGreaterThan(aStar.prominenceActivity);
  });

  it('telegraphs impending Solar Flares at the exact eruption angle right before eruption', () => {
    // Find a deterministic sector with an active M/K/B main-sequence star
    let activeSector = generateSector('STAR-VIS-TEST', 0, 0);
    for (let x = -6; x <= 6; x++) {
      const candidate = generateSector('STAR-VIS-TEST', x, 0);
      const hasFlareStar = candidate.stars.some(
        (s) =>
          s.objectKind === 'MAIN_SEQUENCE' &&
          (s.spectralClass === 'M' ||
            s.spectralClass === 'K' ||
            s.spectralClass === 'B'),
      );
      if (hasFlareStar) {
        activeSector = candidate;
        break;
      }
    }

    // Scan forward in time to find a flare onset transition
    let foundPrecursorAndOnset = false;
    for (let t = 0; t < 40; t += 0.25) {
      const prevFlares = evaluateSolarFlares(activeSector, t);
      const nextFlares = evaluateSolarFlares(activeSector, t + 0.25);
      const newFlare = nextFlares.find(
        (nf) => !prevFlares.some((pf) => pf.id === nf.id),
      );
      if (!newFlare) continue;

      // Immediately before eruption (t - 0.5s), a precursor should be building at the exact same angle
      const precursorsBefore = evaluateSolarFlarePrecursors(
        activeSector,
        Math.max(0, t - 0.5),
      );
      const matching = precursorsBefore.find(
        (p) =>
          p.starId === newFlare.starId &&
          Math.abs(p.angle - newFlare.angle) < 1e-6,
      );
      if (matching) {
        expect(matching.buildup).toBeGreaterThan(0.5);
        expect(matching.buildup).toBeLessThanOrEqual(1);
        foundPrecursorAndOnset = true;
        break;
      }
    }

    expect(foundPrecursorAndOnset).toBe(true);
  });

  it('generates black hole singularities with wide variation across STELLAR, MASSIVE, and SUPERMASSIVE tiers', () => {
    const seen = new Map<
      string,
      { radius: number; gravityRadius: number; gravityStrength: number; tidalDamageScale: number }
    >();

    for (let x = -25; x <= 25 && seen.size < 3; x++) {
      for (let y = -15; y <= 15 && seen.size < 3; y++) {
        if (Math.abs(x) <= 1 && Math.abs(y) <= 1) continue;
        const sec = generateSector('BH-VARIATION-TEST', x, y);
        const bh = sec.stars.find((s) => s.objectKind === 'BLACK_HOLE');
        if (bh && bh.singularityClass && !seen.has(bh.singularityClass)) {
          seen.set(bh.singularityClass, {
            radius: bh.radius,
            gravityRadius: bh.gravityRadius,
            gravityStrength: bh.gravityStrength,
            tidalDamageScale: bh.tidalDamageScale ?? 1,
          });
        }
      }
    }

    expect(seen.has('STELLAR')).toBe(true);
    expect(seen.has('MASSIVE')).toBe(true);
    expect(seen.has('SUPERMASSIVE')).toBe(true);

    const stellar = seen.get('STELLAR')!;
    const massive = seen.get('MASSIVE')!;
    const supermassive = seen.get('SUPERMASSIVE')!;

    expect(supermassive.radius).toBeGreaterThan(massive.radius);
    expect(massive.radius).toBeGreaterThan(stellar.radius);
    expect(supermassive.gravityStrength).toBeGreaterThan(massive.gravityStrength);
    expect(massive.gravityStrength).toBeGreaterThan(stellar.gravityStrength);
    expect(supermassive.tidalDamageScale).toBeGreaterThan(massive.tidalDamageScale);
    expect(massive.tidalDamageScale).toBeGreaterThan(stellar.tidalDamageScale);
  });
});
