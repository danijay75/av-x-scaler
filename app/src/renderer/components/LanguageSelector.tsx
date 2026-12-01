import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import type { AppLanguage } from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { APP_LANGUAGES } from '../i18n/translations';

function FlagIcon({ language }: { language: AppLanguage }) {
  switch (language) {
    case 'fr':
      return (
        <svg viewBox="0 0 24 16" className="w-[18px] h-[12px] rounded-[2px] shrink-0 ring-1 ring-white/15" aria-hidden="true">
          <rect width="8" height="16" x="0" fill="#1D4ED8" />
          <rect width="8" height="16" x="8" fill="#F8FAFC" />
          <rect width="8" height="16" x="16" fill="#DC2626" />
        </svg>
      );
    case 'en':
      return (
        <svg viewBox="0 0 24 16" className="w-[18px] h-[12px] rounded-[2px] shrink-0 ring-1 ring-white/15" aria-hidden="true">
          <rect width="24" height="16" fill="#012169" />
          <path d="M0 0L24 16M24 0L0 16" stroke="#FFFFFF" strokeWidth="3.2" />
          <path d="M0 0L24 16M24 0L0 16" stroke="#C8102E" strokeWidth="1.6" />
          <path d="M12 0V16M0 8H24" stroke="#FFFFFF" strokeWidth="5" />
          <path d="M12 0V16M0 8H24" stroke="#C8102E" strokeWidth="3" />
        </svg>
      );
    case 'es':
      return (
        <svg viewBox="0 0 24 16" className="w-[18px] h-[12px] rounded-[2px] shrink-0 ring-1 ring-white/15" aria-hidden="true">
          <rect width="24" height="4" y="0" fill="#AA151B" />
          <rect width="24" height="8" y="4" fill="#F1BF00" />
          <rect width="24" height="4" y="12" fill="#AA151B" />
        </svg>
      );
    case 'de':
      return (
        <svg viewBox="0 0 24 16" className="w-[18px] h-[12px] rounded-[2px] shrink-0 ring-1 ring-white/15" aria-hidden="true">
          <rect width="24" height="5.34" y="0" fill="#111111" />
          <rect width="24" height="5.34" y="5.33" fill="#DD0000" />
          <rect width="24" height="5.34" y="10.66" fill="#FFCE00" />
        </svg>
      );
  }
}

export function LanguageSelector() {
  const { lang, setLang, t } = useI18n();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const active = APP_LANGUAGES.find((l) => l.id === lang) ?? APP_LANGUAGES[0];

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title={t('lang.changeTooltip')}
        aria-label={t('lang.ariaLabel')}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-md border text-[12px] font-semibold transition-colors cursor-pointer ${
          open
            ? 'bg-[#1F2228] border-[#3A404D] text-[#ECEEF2]'
            : 'bg-[#111214] hover:bg-[#1F2228] border-[#262930] text-[#ECEEF2]'
        }`}
      >
        <FlagIcon language={active.id} />
        <span className="tracking-wide">{active.code}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#9BA1AE] transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={t('lang.ariaLabel')}
          className="absolute right-0 mt-1.5 w-44 rounded-lg bg-[#181A1E] border border-[#2C313A] shadow-2xl py-1 z-50"
        >
          {APP_LANGUAGES.map((option) => {
            const isSelected = option.id === lang;
            return (
              <button
                key={option.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  setLang(option.id);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-[12px] transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#4F7CAC]/15 text-[#ECEEF2] font-semibold'
                    : 'text-[#9BA1AE] hover:bg-[#1F2228] hover:text-[#ECEEF2]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <FlagIcon language={option.id} />
                  <span>{option.nativeName}</span>
                </span>
                {isSelected && <Check className="w-3.5 h-3.5 text-[#4F7CAC] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
