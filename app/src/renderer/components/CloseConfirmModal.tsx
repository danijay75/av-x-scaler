import { useEffect } from 'react';
import { AlertTriangle, ExternalLink, Heart, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';

interface CloseConfirmModalProps {
  isOpen: boolean;
  isExporting: boolean;
  activeStageLabel: string;
  globalProgress: number;
  donationQrUrl: string | null;
  onCancel: () => void;
  onConfirmClose: () => void;
  onOpenDonation: () => void;
}

export function CloseConfirmModal({
  isOpen,
  isExporting,
  activeStageLabel,
  globalProgress,
  donationQrUrl,
  onCancel,
  onConfirmClose,
  onOpenDonation,
}: CloseConfirmModalProps) {
  const { t } = useI18n();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="close-confirm-title"
    >
      <div className="w-full max-w-2xl rounded-xl bg-[#181A1E] border border-[#2C313A] shadow-2xl overflow-hidden">
        {/* En-tête */}
        <div className="px-5 py-4 border-b border-[#262930] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {isExporting ? (
              <div className="w-8 h-8 rounded-lg bg-[#C49A45]/15 border border-[#C49A45]/40 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4 text-[#C49A45]" />
              </div>
            ) : (
              <div className="w-8 h-8 rounded-lg bg-[#4F7CAC]/15 border border-[#4F7CAC]/40 flex items-center justify-center shrink-0">
                <Heart className="w-4 h-4 text-[#4F7CAC]" />
              </div>
            )}
            <h2
              id="close-confirm-title"
              className="text-[14px] font-semibold text-[#ECEEF2]"
            >
              {isExporting ? t('closeConfirm.title') : t('quit.title')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-md text-[#9BA1AE] hover:text-[#ECEEF2] hover:bg-[#1F2228] transition-colors cursor-pointer"
            aria-label={t('closeConfirm.closeAria')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Corps 2 colonnes : message à gauche + carte don PayPal / QR code à droite */}
        <div className="p-5 flex flex-col sm:flex-row gap-5">
          <div className="flex-1 space-y-3 min-w-0">
            <p className="text-[13px] text-[#ECEEF2] leading-relaxed">
              {isExporting ? t('closeConfirm.message') : t('quit.idleMessage')}
            </p>

            {isExporting && (activeStageLabel || globalProgress > 0) && (
              <div className="rounded-lg bg-[#111214] border border-[#262930] px-3 py-2 flex items-center justify-between gap-3 text-[11px]">
                <span className="text-[#9BA1AE] truncate">
                  {activeStageLabel || t('closeConfirm.activeFallback')}
                </span>
                <span className="font-mono-nums text-[#4F7CAC] font-medium shrink-0">
                  {globalProgress}%
                </span>
              </div>
            )}
          </div>

          <div className="sm:w-[236px] shrink-0 rounded-lg bg-[#111214] border border-[#262930] p-3.5 flex flex-col items-center text-center gap-2.5">
            <div className="text-[12px] font-semibold text-[#ECEEF2]">
              {t('quit.donateTitle')}
            </div>
            <p className="text-[11px] text-[#9BA1AE] leading-snug">
              {donationQrUrl ? t('quit.donateText') : t('quit.donateTextFallback')}
            </p>

            {donationQrUrl && (
              <button
                type="button"
                onClick={onOpenDonation}
                title={t('quit.openDonateLink')}
                className="p-2 rounded-md bg-white border border-[#2C313A] hover:ring-2 hover:ring-[#4F7CAC] transition-all cursor-pointer"
              >
                <img
                  src={donationQrUrl}
                  alt={t('quit.qrAlt')}
                  className="w-32 h-32 object-contain block"
                  draggable={false}
                />
              </button>
            )}

            <button
              type="button"
              onClick={onOpenDonation}
              className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#4F7CAC] hover:text-[#6D98C4] hover:underline transition-colors cursor-pointer"
            >
              <ExternalLink className="w-3 h-3 shrink-0" />
              <span>{t('quit.openDonateLink')}</span>
            </button>
          </div>
        </div>

        {/* Pied */}
        <div className="px-5 py-3.5 bg-[#111214]/60 border-t border-[#262930] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            autoFocus={!isExporting}
            className="px-3.5 py-2 rounded-md bg-[#1F2228] hover:bg-[#262930] border border-[#2C313A] text-[12px] font-medium text-[#ECEEF2] transition-colors cursor-pointer"
          >
            {isExporting ? t('closeConfirm.cancel') : t('quit.stay')}
          </button>
          <button
            type="button"
            onClick={onConfirmClose}
            className={`px-4 py-2 rounded-md text-[12px] font-semibold text-[#ECEEF2] transition-colors cursor-pointer ${
              isExporting
                ? 'bg-[#C45C5C] hover:bg-[#D16B6B]'
                : 'bg-[#4F7CAC] hover:bg-[#5D8BBA]'
            }`}
          >
            {isExporting ? t('closeConfirm.confirm') : t('quit.quit')}
          </button>
        </div>
      </div>
    </div>
  );
}
