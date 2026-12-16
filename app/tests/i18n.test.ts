import { describe, expect, it } from 'vitest';
import {
  APP_NAME,
  APP_VERSION,
  DONATION_URL,
  WEBSITE_URL,
  getLandingPageUrl,
} from '../src/shared/appInfo';
import { TERMS_CONTENT } from '../src/renderer/i18n/termsContent';
import {
  APP_LANGUAGES,
  TRANSLATIONS,
  translate,
  type TranslationKey,
} from '../src/renderer/i18n/translations';
import { DEFAULT_EXPORT_CONFIG } from '../src/shared/types';

describe('Défauts & internationalisation 4 langues', () => {
  it('désactive par défaut toute amélioration IA et conserve les FPS d’origine à l’ouverture', () => {
    expect(DEFAULT_EXPORT_CONFIG.aiModelPreset).toBe('none');
    expect(DEFAULT_EXPORT_CONFIG.aiSharpness).toBe(0);
    expect(DEFAULT_EXPORT_CONFIG.aiNoiseReduction).toBe(0);
    expect(DEFAULT_EXPORT_CONFIG.targetFps).toBe('source');
    expect(DEFAULT_EXPORT_CONFIG.fpsMode).toBe('standard');
  });

  it('fournit FR, EN, ES, DE avec les mêmes clés complètes et aucune chaîne vide', () => {
    expect(APP_LANGUAGES.map((l) => l.id)).toEqual(['fr', 'en', 'es', 'de']);

    const frKeys = Object.keys(TRANSLATIONS.fr).sort() as TranslationKey[];
    for (const lang of ['en', 'es', 'de'] as const) {
      const langKeys = Object.keys(TRANSLATIONS[lang]).sort();
      expect(langKeys).toEqual(frKeys);
      for (const key of frKeys) {
        expect(TRANSLATIONS[lang][key].trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('interpole correctement les variables dans chaque langue', () => {
    expect(translate('fr', 'bottom.start', { count: 3 })).toBe('Lancer la conversion (3)');
    expect(translate('en', 'bottom.start', { count: 3 })).toBe('Start conversion (3)');
    expect(translate('es', 'bottom.start', { count: 3 })).toBe('Iniciar conversión (3)');
    expect(translate('de', 'bottom.start', { count: 3 })).toBe('Konvertierung starten (3)');
  });

  it('expose les métadonnées Angeli Visions, les liens localisés et les CGU dans les 4 langues', () => {
    expect(APP_NAME).toBe('AV X-Scaler');
    expect(APP_VERSION).toBe('1.5');
    expect(WEBSITE_URL).toBe('https://www.angelivisions.com');
    expect(DONATION_URL).toContain('paypal.com/donate');

    for (const { id } of APP_LANGUAGES) {
      expect(getLandingPageUrl(id)).toBe(
        `https://www.angelivisions.com/${id}/av-x-scaler`,
      );
      expect(TERMS_CONTENT[id]).toContain('AV X-Scaler');
      expect(TERMS_CONTENT[id]).toContain('Angeli Visions');
      expect(TERMS_CONTENT[id].length).toBeGreaterThan(300);
    }
  });
});
