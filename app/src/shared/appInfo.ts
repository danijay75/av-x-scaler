import type { AppLanguage } from './types';

export const APP_NAME = 'AV X-Scaler';
export const APP_VERSION = '1.5';
export const APP_VERSION_LABEL = `v${APP_VERSION}`;
export const WEBSITE_URL = 'https://www.angelivisions.com';
export const DONATION_URL =
  'https://www.paypal.com/donate/?hosted_button_id=WZBCQXPEHHDDC';
export const GITHUB_REPO_OWNER = 'danijay75';
export const GITHUB_REPO_NAME = 'av-x-scaler';
export const GITHUB_RELEASES_URL =
  `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases`;

export function getLandingPageUrl(lang: AppLanguage): string {
  return `https://www.angelivisions.com/${lang}/av-x-scaler`;
}
