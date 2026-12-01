import type { AppLanguage } from './types';

export const APP_NAME = 'AV X-Scaler';
export const APP_VERSION = '1.4';
export const APP_VERSION_LABEL = `v${APP_VERSION}`;
export const WEBSITE_URL = 'https://www.angelivisions.com';
export const DONATION_URL =
  'https://www.paypal.com/donate/?hosted_button_id=WZBCQXPEHHDDC';

export function getLandingPageUrl(lang: AppLanguage): string {
  return `https://www.angelivisions.com/${lang}/av-x-scaler`;
}
