import { useEffect } from 'react';
import { useI18n } from '../i18n/I18nContext';
import { TERMS_CONTENT } from '../i18n/termsContent';
import { LanguageSelector } from './LanguageSelector';

interface TermsModalProps {
  isOpen: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

export function TermsModal({ isOpen, onAccept, onDecline }: TermsModalProps) {
  const { lang, t } = useI18n();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onDecline();
      } else if (e.key === 'Enter') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'BUTTON') {
          e.preventDefault();
          onAccept();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onAccept, onDecline]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#111214]/95 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="terms-modal-title"
    >
      <div className="w-full max-w-[740px] max-h-[85vh] rounded-xl bg-[#181A1E] border border-[#2C313A] shadow-2xl overflow-hidden flex flex-col">
        {/* En-tête */}
        <div className="px-6 pt-5 pb-3 border-b border-[#262930] space-y-2.5 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#4F7CAC]/15 border border-[#4F7CAC]/30 flex items-center justify-center shrink-0">
                <span className="text-[16px] font-bold text-[#4F7CAC]">§</span>
              </div>
              <h2
                id="terms-modal-title"
                className="text-[15px] font-semibold text-[#ECEEF2] truncate"
              >
                {t('terms.title')}
              </h2>
            </div>
            <LanguageSelector />
          </div>
          <p className="text-[12px] text-[#9BA1AE] leading-snug">
            {t('terms.intro')}
          </p>
        </div>

        {/* Texte défilant des conditions & RGPD */}
        <div className="flex-1 min-h-0 p-5 flex">
          <div
            tabIndex={0}
            aria-label={t('terms.title')}
            className="flex-1 overflow-y-auto rounded-lg bg-[#111214] border border-[#262930] p-4 text-[12.5px] leading-relaxed text-[#ECEEF2] whitespace-pre-line select-text focus:outline-none focus:border-[#4F7CAC]"
          >
            {TERMS_CONTENT[lang]}
          </div>
        </div>

        {/* Pied : mention vie privée + boutons Refuser / Accepter */}
        <div className="px-6 py-4 bg-[#111214]/70 border-t border-[#262930] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-[11.5px] text-[#9BA1AE]">
            {t('terms.privacyNote')}
          </span>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onDecline}
              title={t('terms.declineTitle')}
              className="px-4 py-2 rounded-md bg-[#1F2228] hover:bg-[#262930] border border-[#2C313A] text-[12px] font-medium text-[#ECEEF2] transition-colors cursor-pointer"
            >
              {t('terms.decline')}
            </button>
            <button
              type="button"
              onClick={onAccept}
              title={t('terms.acceptTitle')}
              autoFocus
              className="px-4 py-2 rounded-md bg-[#4F7CAC] hover:bg-[#5D8BBA] text-[12px] font-semibold text-[#ECEEF2] transition-colors cursor-pointer"
            >
              {t('terms.accept')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
