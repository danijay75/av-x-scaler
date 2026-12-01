import { getLandingPageUrl, WEBSITE_URL, DONATION_URL } from '../../shared/appInfo';
import { useI18n } from '../i18n/I18nContext';

interface CreditsBarProps {
  onOpenUrl: (url: string) => void;
}

export function CreditsBar({ onOpenUrl }: CreditsBarProps) {
  const { lang, t } = useI18n();
  const year = new Date().getFullYear();
  const landingUrl = getLandingPageUrl(lang);

  return (
    <div className="h-7 shrink-0 bg-[#14161A] border-t border-[#262930] px-4 flex items-center justify-between gap-4 text-[11px]">
      <div className="text-[#636A78] truncate">
        <span>© {year} </span>
        <button
          type="button"
          onClick={() => onOpenUrl(WEBSITE_URL)}
          title={t('credits.websiteTitle')}
          className="text-[#9BA1AE] hover:text-[#4F7CAC] hover:underline transition-colors cursor-pointer"
        >
          Angeli Visions
        </button>
        <span>{t('credits.copyrightAfter')}</span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onOpenUrl(landingUrl)}
          title={landingUrl}
          className="text-[#9BA1AE] hover:text-[#4F7CAC] hover:underline transition-colors cursor-pointer"
        >
          angelivisions.com
        </button>
        <span className="text-[#636A78]" aria-hidden="true">
          ·
        </span>
        <button
          type="button"
          onClick={() => onOpenUrl(DONATION_URL)}
          title={DONATION_URL}
          className="font-semibold text-[#4F7CAC] hover:text-[#6D98C4] hover:underline transition-colors cursor-pointer"
        >
          {t('credits.donate')}
        </button>
      </div>
    </div>
  );
}
