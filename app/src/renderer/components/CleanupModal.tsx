import { AlertTriangle, CheckCircle2, Info, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CleanupDeleteMode, MediaItem } from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { formatBytes } from '../utils/formatters';

export type CleanupModalConfirmOutcome =
  | { closed: true }
  | { closed: false; fallbackItems: MediaItem[]; errorDetail?: string };

interface CleanupModalProps {
  isOpen: boolean;
  items: MediaItem[];
  onClose: () => void;
  onConfirm: (
    selectedItems: MediaItem[],
    removeFromList: boolean,
    mode: CleanupDeleteMode,
  ) => Promise<CleanupModalConfirmOutcome>;
}

function getBaseName(filePath: string): string {
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] || filePath;
}

function getDirName(filePath: string): string {
  const idx = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  return idx > 0 ? filePath.slice(0, idx) : '';
}

export function CleanupModal({
  isOpen,
  items,
  onClose,
  onConfirm,
}: CleanupModalProps) {
  const { t } = useI18n();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [removeFromList, setRemoveFromList] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [trashFallback, setTrashFallback] = useState<{ errorDetail?: string } | null>(
    null,
  );
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      setTrashFallback(null);
      return;
    }
    setSelectedIds(new Set(items.map((item) => item.id)));
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setRemoveFromList(false);
      setSubmitting(false);
      setTrashFallback(null);
    }
  }, [isOpen, items]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, submitting, onClose]);

  const selectedItems = useMemo(
    () => items.filter((item) => selectedIds.has(item.id)),
    [items, selectedIds],
  );

  const totalSelectedBytes = useMemo(
    () => selectedItems.reduce((sum, item) => sum + (item.fileSizeBytes || 0), 0),
    [selectedItems],
  );

  if (!isOpen) return null;

  const allSelected = items.length > 0 && selectedItems.length === items.length;
  const isPermanentStep = trashFallback !== null;

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((item) => item.id)));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirm = async () => {
    if (selectedItems.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const mode: CleanupDeleteMode = isPermanentStep ? 'permanent' : 'trash';
      const outcome = await onConfirm(selectedItems, removeFromList, mode);
      if (!outcome.closed) {
        setTrashFallback({ errorDetail: outcome.errorDetail });
        setSelectedIds(new Set(outcome.fallbackItems.map((i) => i.id)));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cleanup-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[88vh] rounded-xl bg-[#181A1E] border border-[#2C313A] shadow-2xl overflow-hidden flex flex-col">
        {/* En-tête */}
        <div className="px-5 py-3.5 border-b border-[#262930] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                isPermanentStep
                  ? 'bg-[#C45C5C]/15 border-[#C45C5C]/45'
                  : 'bg-[#C49A45]/15 border-[#C49A45]/40'
              }`}
            >
              {isPermanentStep ? (
                <AlertTriangle className="w-4 h-4 text-[#C45C5C]" />
              ) : (
                <Trash2 className="w-4 h-4 text-[#C49A45]" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="cleanup-modal-title"
                className="text-[14px] font-semibold text-[#ECEEF2] truncate"
              >
                {t('cleanup.modalTitle')}
              </h2>
              <p className="text-[11px] text-[#9BA1AE] truncate">
                {t('cleanup.modalSubtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1.5 rounded-md text-[#9BA1AE] hover:text-[#ECEEF2] hover:bg-[#1F2228] disabled:opacity-50 cursor-pointer"
            aria-label={t('cleanup.cancel')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Corps */}
        <div className="p-5 space-y-3.5 overflow-y-auto flex-1">
          {isPermanentStep ? (
            <div className="rounded-lg bg-[#231719] border border-[#C45C5C]/45 px-3.5 py-2.5 flex items-start gap-2.5 text-[11.5px]">
              <AlertTriangle className="w-4 h-4 text-[#C45C5C] shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <div className="font-semibold text-[#ECEEF2]">
                  {t('cleanup.trashUnavailableTitle')}
                </div>
                <p className="leading-relaxed text-[#E5B8BC]">
                  {t('cleanup.trashUnavailableDesc')}
                </p>
                {trashFallback?.errorDetail && (
                  <p className="text-[10.5px] font-mono-nums text-[#C9969B] break-words">
                    {trashFallback.errorDetail}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-lg bg-[#111214] border border-[#4F7CAC]/35 px-3.5 py-2.5 flex items-start gap-2.5 text-[11.5px] text-[#ECEEF2]">
              <Info className="w-4 h-4 text-[#4F7CAC] shrink-0 mt-0.5" />
              <p className="leading-relaxed text-[#D0D5DF]">{t('cleanup.trashNotice')}</p>
            </div>
          )}

          <div className="rounded-lg bg-[#111214] border border-[#262930] overflow-hidden">
            <div className="px-3.5 py-2 border-b border-[#262930] bg-[#14161A] flex items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-[12px] font-medium text-[#ECEEF2] cursor-pointer">
                <input
                  type="checkbox"
                  checked={allSelected}
                  disabled={submitting || items.length === 0}
                  onChange={toggleAll}
                  className="w-3.5 h-3.5 accent-[#4F7CAC] rounded cursor-pointer"
                />
                <span>{t('cleanup.selectAll')}</span>
              </label>
              <span className="font-mono-nums text-[11px] text-[#9BA1AE]">
                {t('cleanup.summary', {
                  count: selectedItems.length,
                  size: formatBytes(totalSelectedBytes),
                })}
              </span>
            </div>

            <div className="max-h-[320px] overflow-y-auto divide-y divide-[#1E2127]">
              {items.map((item) => {
                const checked = selectedIds.has(item.id);
                const parentDir = getDirName(item.filePath);
                const outputName = item.outputPath ? getBaseName(item.outputPath) : '';

                return (
                  <label
                    key={item.id}
                    className={`px-3.5 py-2.5 flex items-start gap-3 transition-colors cursor-pointer ${
                      checked ? 'bg-[#181A1E]/45 hover:bg-[#1F2228]/70' : 'opacity-65 hover:bg-[#181A1E]/30'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={submitting}
                      onChange={() => toggleOne(item.id)}
                      className="w-3.5 h-3.5 mt-0.5 accent-[#4F7CAC] rounded cursor-pointer shrink-0"
                    />
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="flex items-center justify-between gap-3">
                        <span
                          className="text-[12.5px] font-medium text-[#ECEEF2] truncate"
                          title={item.filePath}
                        >
                          {item.fileName}
                        </span>
                        <span className="font-mono-nums text-[11px] text-[#9BA1AE] shrink-0">
                          {formatBytes(item.fileSizeBytes)}
                        </span>
                      </div>
                      {parentDir && (
                        <div className="text-[10.5px] text-[#636A78] truncate" title={parentDir}>
                          {parentDir}
                        </div>
                      )}
                      {outputName && (
                        <div className="flex items-center gap-1 text-[11px] text-[#4D9A70] truncate" title={item.outputPath}>
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {t('cleanup.keptPrefix')} {outputName}
                          </span>
                        </div>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-[12px] text-[#9BA1AE] hover:text-[#ECEEF2] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={removeFromList}
              disabled={submitting}
              onChange={(e) => setRemoveFromList(e.target.checked)}
              className="w-3.5 h-3.5 accent-[#4F7CAC] rounded cursor-pointer"
            />
            <span>{t('cleanup.removeFromList')}</span>
          </label>
        </div>

        {/* Pied */}
        <div className="px-5 py-3.5 bg-[#111214] border-t border-[#262930] flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-md bg-[#181A1E] hover:bg-[#1F2228] border border-[#262930] disabled:opacity-50 text-[12px] text-[#ECEEF2] cursor-pointer"
          >
            {t('cleanup.cancel')}
          </button>
          <button
            type="button"
            disabled={selectedItems.length === 0 || submitting}
            onClick={() => void handleConfirm()}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md disabled:bg-[#262930] disabled:text-[#636A78] disabled:cursor-not-allowed font-semibold text-[12px] transition-colors cursor-pointer ${
              isPermanentStep
                ? 'bg-[#C45C5C] hover:bg-[#D16B6B] text-[#ECEEF2]'
                : 'bg-[#C49A45] hover:bg-[#D1A854] text-[#111214]'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            {submitting
              ? isPermanentStep
                ? t('cleanup.deleting')
                : t('cleanup.cleaning')
              : isPermanentStep
                ? t('cleanup.confirmPermanent', { count: selectedItems.length })
                : t('cleanup.confirm', { count: selectedItems.length })}
          </button>
        </div>
      </div>
    </div>
  );
}
