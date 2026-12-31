import { describe, expect, it } from 'vitest';
import {
  deriveSectorSeed,
  fbm2D,
  generateReadableSeed,
  hashStringToSeed,
  mulberry32,
  SeededRng,
  valueNoise2D,
} from '../prng';

describe('prng', () => {
  it('produces deterministic 32-bit unsigned hashes for identical strings', () => {
    const a = hashStringToSeed('HELIOS-265X');
    const b = hashStringToSeed('HELIOS-265X');
    const c = hashStringToSeed('HELIOS-265Y');

    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(Number.isInteger(a)).toBe(true);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(0xffffffff);
  });

  it('derives distinct deterministic sector seeds per coordinate', () => {
    const s1 = deriveSectorSeed('HELIOS-265X', 16, 16);
    const s2 = deriveSectorSeed('HELIOS-265X', 16, 16);
    const s3 = deriveSectorSeed('HELIOS-265X', 16, 17);
    const s4 = deriveSectorSeed('HELIOS-265X', 17, 16);

    expect(s1).toBe(s2);
    expect(new Set([s1, s3, s4]).size).toBe(3);
  });

  it('produces reproducible sequences in [0, 1) from mulberry32 and SeededRng', () => {
    const fnA = mulberry32(123456);
    const fnB = mulberry32(123456);
    const seqA = Array.from({ length: 16 }, () => fnA());
    const seqB = Array.from({ length: 16 }, () => fnB());

    expect(seqA).toEqual(seqB);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }

    const rng = new SeededRng(987654);
    for (let i = 0; i < 50; i++) {
      const n = rng.int(3, 7);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(7);
      const r = rng.range(-10, 10);
      expect(r).toBeGreaterThanOrEqual(-10);
      expect(r).toBeLessThan(10);
    }
  });

  it('keeps valueNoise2D and fbm2D deterministic and bounded within [0, 1]', () => {
    const seed = hashStringToSeed('NOISE-TEST');
    for (let x = -5; x <= 5; x += 0.7) {
      for (let y = -5; y <= 5; y += 0.9) {
        const vn = valueNoise2D(x, y, seed);
        const fb = fbm2D(x, y, seed, 4);
        expect(vn).toBeGreaterThanOrEqual(0);
        expect(vn).toBeLessThanOrEqual(1);
        expect(fb).toBeGreaterThanOrEqual(0);
        expect(fb).toBeLessThanOrEqual(1);
      }
    }
    expect(fbm2D(1.25, -3.5, seed, 3)).toBe(fbm2D(1.25, -3.5, seed, 3));
  });

  it('generates deterministic readable seeds matching PREFIX-NNNA format', () => {
    const s1 = generateReadableSeed(42);
    const s2 = generateReadableSeed(42);
    const s3 = generateReadableSeed(43);

    expect(s1).toBe(s2);
    expect(s1).not.toBe(s3);
    expect(s1).toMatch(/^[A-Z]+-\d{3}[A-Z]$/);
  });
});
