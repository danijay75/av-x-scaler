import { Download, FolderMinus, FolderPlus, Search, Settings, Trash2, X } from 'lucide-react';
import { APP_VERSION_LABEL } from '../../shared/appInfo';
import type { UpdateCheckResult } from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { LanguageSelector } from './LanguageSelector';

interface TopBarProps {
  mediaCount: number;
  cleanableCount: number;
  isExporting: boolean;
  searchQuery: string;
  updateInfo: UpdateCheckResult | null;
  onSearchChange: (value: string) => void;
  onImportClick: () => void;
  onClearAll: () => void;
  onOpenCleanup: () => void;
  onOpenSettings: () => void;
  onOpenUpdate: (url: string) => void;
}

export function TopBar({
  mediaCount,
  cleanableCount,
  isExporting,
  searchQuery,
  updateInfo,
  onSearchChange,
  onImportClick,
  onClearAll,
  onOpenCleanup,
  onOpenSettings,
  onOpenUpdate,
}: TopBarProps) {
  const { t } = useI18n();

  return (
    <header className="h-14 shrink-0 bg-[#181A1E] border-b border-[#262930] px-4 flex items-center justify-between gap-4">
      {/* Identité AV Xscaler */}
      <div className="flex items-center gap-3 shrink-0">
        <div className="w-8 h-8 rounded-lg bg-[#111214] border border-[#2C313A] flex items-center justify-center">
          <svg width="20" height="20" viewBox="0 0 64 64" fill="none" aria-hidden="true">
            <rect x="12" y="38" width="14" height="14" rx="3" fill="#4F7CAC" />
            <path
              d="M14 26H35A3 3 0 0 1 38 29V50"
              stroke="#ECEEF2"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M14 14H47A3 3 0 0 1 50 17V50"
              stroke="#ECEEF2"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-[15px] font-semibold tracking-tight text-[#ECEEF2]">
            AV X-Scaler
          </span>
          <span className="text-[11px] font-mono-nums text-[#636A78] bg-[#111214] border border-[#262930] px-1.5 py-0.5 rounded">
            {APP_VERSION_LABEL}
          </span>
        </div>
      </div>

      {/* Actions principales + recherche */}
      <div className="flex items-center gap-2.5 flex-1 max-w-2xl">
        <button
          type="button"
          onClick={onImportClick}
          disabled={isExporting}
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md bg-[#4F7CAC] hover:bg-[#5D8BBA] disabled:opacity-50 disabled:cursor-not-allowed text-[#ECEEF2] font-medium text-[13px] transition-colors cursor-pointer shrink-0"
        >
          <FolderPlus className="w-4 h-4" />
          {t('topbar.import')}
        </button>

        {mediaCount > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            disabled={isExporting}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#111214] hover:bg-[#1F2228] border border-[#262930] disabled:opacity-50 disabled:cursor-not-allowed text-[#9BA1AE] hover:text-[#ECEEF2] text-[12px] transition-colors cursor-pointer shrink-0"
            title={t('topbar.clearTitle')}
          >
            <Trash2 className="w-3.5 h-3.5" />
            {t('topbar.clear')}
          </button>
        )}

        {cleanableCount > 0 && (
          <button
            type="button"
            onClick={onOpenCleanup}
            disabled={isExporting}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#111214] hover:bg-[#231D14] border border-[#C49A45]/40 hover:border-[#C49A45]/70 disabled:opacity-50 disabled:cursor-not-allowed text-[#D7B267] hover:text-[#ECCB82] text-[12px] font-medium transition-colors cursor-pointer shrink-0"
            title={t('topbar.cleanupTitle')}
          >
            <FolderMinus className="w-3.5 h-3.5" />
            {t('topbar.cleanup', { count: cleanableCount })}
          </button>
        )}

        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-[#636A78] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t('topbar.searchPlaceholder')}
            className="w-full h-8 pl-8 pr-7 rounded-md bg-[#111214] border border-[#262930] focus:border-[#4F7CAC] focus:outline-none text-[12px] text-[#ECEEF2] placeholder:text-[#636A78] transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#636A78] hover:text-[#ECEEF2] cursor-pointer"
              aria-label={t('topbar.clearSearch')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Alerte mise à jour + Sélecteur de langue + Bouton Paramètres */}
      <div className="flex items-center gap-2 shrink-0">
        {updateInfo?.updateAvailable && updateInfo.latestVersion && (
          <button
            type="button"
            onClick={() => onOpenUpdate(updateInfo.releaseUrl)}
            title={t('update.topbarTooltip', {
              latest: updateInfo.latestVersion,
              current: updateInfo.currentVersion,
            })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#34A86B] hover:bg-[#3EBC7A] text-[#09130E] font-semibold text-[12px] transition-colors cursor-pointer shadow-sm shadow-[#34A86B]/25"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t('update.topbarBtn', { version: updateInfo.latestVersion })}</span>
          </button>
        )}
        <LanguageSelector />
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#111214] hover:bg-[#1F2228] border border-[#262930] text-[12px] text-[#9BA1AE] hover:text-[#ECEEF2] transition-colors cursor-pointer"
          aria-label={t('topbar.settings')}
          title={t('topbar.settingsTitle')}
        >
          <Settings className="w-3.5 h-3.5 text-[#4F7CAC]" />
          <span>{t('topbar.settings')}</span>
        </button>
      </div>
    </header>
  );
}
