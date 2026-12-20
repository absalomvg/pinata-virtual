import { describe, expect, it } from 'vitest';
import { PINATA_PRESETS } from '../host/pinataPresets';
import { PINATA_PRESETS_EN, TRANSLATIONS } from './translations';

function extractPlaceholders(str: string): string[] {
  return [...str.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

describe('i18n translations', () => {
  it('has identical non-empty keys in es and en', () => {
    const esKeys = Object.keys(TRANSLATIONS.es).sort();
    const enKeys = Object.keys(TRANSLATIONS.en).sort();
    expect(enKeys).toEqual(esKeys);

    for (const key of esKeys) {
      const esVal = TRANSLATIONS.es[key as keyof typeof TRANSLATIONS.es];
      const enVal = TRANSLATIONS.en[key as keyof typeof TRANSLATIONS.en];
      expect(esVal.trim().length, `empty es key: ${key}`).toBeGreaterThan(0);
      expect(enVal.trim().length, `empty en key: ${key}`).toBeGreaterThan(0);
    }
  });

  it('keeps placeholder sets aligned between es and en', () => {
    for (const key of Object.keys(TRANSLATIONS.es)) {
      const esVal = TRANSLATIONS.es[key as keyof typeof TRANSLATIONS.es];
      const enVal = TRANSLATIONS.en[key as keyof typeof TRANSLATIONS.en];
      expect(extractPlaceholders(enVal), `placeholder mismatch: ${key}`).toEqual(
        extractPlaceholders(esVal),
      );
    }
  });

  it('provides English names and subtitles for every piñata preset', () => {
    for (const preset of PINATA_PRESETS) {
      const en = PINATA_PRESETS_EN[preset.id];
      expect(en, `missing EN preset: ${preset.id}`).toBeDefined();
      expect(en.name.trim().length, `empty EN name: ${preset.id}`).toBeGreaterThan(0);
      expect(en.subtitle.trim().length, `empty EN subtitle: ${preset.id}`).toBeGreaterThan(0);
    }
  });
});
