import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, CheckCircle2, Copy, Trash2, X } from 'lucide-react';
import { DONATION_URL } from '../shared/appInfo';
import { evaluateCompatibility, resolveTargetGpu } from '../shared/exportLogic';
import {
  DEFAULT_EXPORT_CONFIG,
  type AiModelInfo,
  type AiModelPresetId,
  type AppLanguage,
  type AppSettings,
  type BinaryStatus,
  type CleanupDeleteMode,
  type ExportConfig,
  type MediaItem,
  type ModelDownloadProgressEvent,
  type SystemMetricsSnapshot,
  type UpdateCheckResult,
} from '../shared/types';
import { BottomBar } from './components/BottomBar';
import {
  CleanupModal,
  type CleanupModalConfirmOutcome,
} from './components/CleanupModal';
import { CloseConfirmModal } from './components/CloseConfirmModal';
import { CreditsBar } from './components/CreditsBar';
import { ExportPanel } from './components/ExportPanel';
import { FilterBar } from './components/FilterBar';
import { MediaTable } from './components/MediaTable';
import { PreviewModal } from './components/PreviewModal';
import { SettingsModal } from './components/SettingsModal';
import { TermsModal } from './components/TermsModal';
import { TopBar } from './components/TopBar';
import { I18nProvider, useI18n } from './i18n/I18nContext';
import {
  computeBatchProgress,
  summarizeMediaStatuses,
} from './utils/exportStatus';
import { formatBytes } from './utils/formatters';
import {
  DEFAULT_FILTERS,
  filterAndSortMediaItems,
  type SortColumn,
  type TableFilters,
  type TableSortState,
} from './utils/tableFilterSort';

export function App() {
  const [language, setLanguage] = useState<AppLanguage>('fr');
  const [items, setItems] = useState<MediaItem[]>([]);
  const [config, setConfig] = useState<ExportConfig>(DEFAULT_EXPORT_CONFIG);
  const [settings, setSettings] = useState<AppSettings>({
    language: 'fr',
    termsAccepted: false,
    ffmpegPath: '',
    ffprobePath: '',
    video2xPath: '',
    hardwareAccel: 'auto',
    gpuIndex: 'auto',
    lastExportConfig: DEFAULT_EXPORT_CONFIG,
  });

  const handleLanguageChange = (nextLang: AppLanguage) => {
    setLanguage(nextLang);
    const updatedSettings: AppSettings = {
      ...settings,
      language: nextLang,
    };
    setSettings(updatedSettings);
    void window.avXscaler.saveSettings(updatedSettings);
  };

  return (
    <I18nProvider lang={language} onChangeLang={handleLanguageChange}>
      <AppContent
        items={items}
        setItems={setItems}
        config={config}
        setConfig={setConfig}
        settings={settings}
        setSettings={setSettings}
        setLanguage={setLanguage}
      />
    </I18nProvider>
  );
}

interface AppContentProps {
  items: MediaItem[];
  setItems: React.Dispatch<React.SetStateAction<MediaItem[]>>;
  config: ExportConfig;
  setConfig: React.Dispatch<React.SetStateAction<ExportConfig>>;
  settings: AppSettings;
  setSettings: React.Dispatch<React.SetStateAction<AppSettings>>;
  setLanguage: React.Dispatch<React.SetStateAction<AppLanguage>>;
}

function AppContent({
  items,
  setItems,
  config,
  setConfig,
  settings,
  setSettings,
  setLanguage,
}: AppContentProps) {
  const { t } = useI18n();
  const [binaries, setBinaries] = useState<BinaryStatus | null>(null);
  const [aiModels, setAiModels] = useState<AiModelInfo[]>([]);
  const [downloadingModels, setDownloadingModels] = useState<
    Record<string, ModelDownloadProgressEvent>
  >({});
  const [filters, setFilters] = useState<TableFilters>(DEFAULT_FILTERS);
  const [sort, setSort] = useState<TableSortState>({
    column: 'fileName',
    direction: 'asc',
  });
  const [isExporting, setIsExporting] = useState(false);
  const [activeBatchIds, setActiveBatchIds] = useState<string[]>([]);
  const [activeStageLabel, setActiveStageLabel] = useState('');
  const [etaSeconds, setEtaSeconds] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [donationQrUrl, setDonationQrUrl] = useState<string | null>(null);
  const [closeConfirmState, setCloseConfirmState] = useState<{
    open: boolean;
    isExporting: boolean;
  }>({ open: false, isExporting: false });
  const [previewItemId, setPreviewItemId] = useState<string | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);
  const [toastSuccess, setToastSuccess] = useState<string | null>(null);
  const [cleanupModalItems, setCleanupModalItems] = useState<MediaItem[] | null>(null);
  const [showCleanupBanner, setShowCleanupBanner] = useState(false);
  const [activeErrorDetail, setActiveErrorDetail] = useState<{
    fileName: string;
    message: string;
  } | null>(null);
  const [copiedError, setCopiedError] = useState(false);
  const [systemMetrics, setSystemMetrics] = useState<SystemMetricsSnapshot | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      const [loadedSettings, detected, models, qrDataUrl, initialMetrics, initialUpdate] =
        await Promise.all([
          window.avXscaler.getSettings(),
          window.avXscaler.detectBinaries(),
          window.avXscaler.listAiModels(),
          window.avXscaler.getDonationQr(),
          window.avXscaler.getSystemMetrics(),
          window.avXscaler.getUpdateStatus(),
        ]);
      if (!mounted) return;
      setAiModels(models);
      setSettings(loadedSettings);
      setTermsAccepted(Boolean(loadedSettings.termsAccepted));
      setDonationQrUrl(qrDataUrl);
      setSystemMetrics(initialMetrics);
      setUpdateInfo(initialUpdate);
      setSettingsLoaded(true);
      if (loadedSettings.language) {
        setLanguage(loadedSettings.language);
      }
      if (loadedSettings.lastExportConfig) {
        // Toujours démarrer sur « Aucun » pour l'IA et « Conserver » pour les FPS à l'ouverture.
        setConfig({
          ...loadedSettings.lastExportConfig,
          aiModelPreset: 'none',
          aiSharpness: 0,
          aiNoiseReduction: 0,
          targetFps: 'source',
          fpsMode: 'standard',
          hardwareAccel: loadedSettings.hardwareAccel,
          gpuIndex: loadedSettings.gpuIndex,
          useHardwareAccel: loadedSettings.hardwareAccel !== 'none',
        });
      } else {
        setConfig((prev) => ({
          ...prev,
          aiModelPreset: 'none',
          aiSharpness: 0,
          aiNoiseReduction: 0,
          targetFps: 'source',
          fpsMode: 'standard',
          hardwareAccel: loadedSettings.hardwareAccel,
          gpuIndex: loadedSettings.gpuIndex,
          useHardwareAccel: loadedSettings.hardwareAccel !== 'none',
        }));
      }
      setBinaries(detected);
    };
    void init();

    const offProgress = window.avXscaler.onJobProgress((event) => {
      setActiveStageLabel(event.stageLabel);
      setEtaSeconds(event.etaSeconds);
      setItems((prev) =>
        prev.map((item) =>
          item.id === event.mediaId
            ? {
                ...item,
                status: event.status,
                progress: event.progress,
                stageLabel: event.stageLabel,
                etaSeconds: event.etaSeconds,
              }
            : item,
        ),
      );
    });

    const offDone = window.avXscaler.onJobDone((event) => {
      setItems((prev) => {
        const targetItem = prev.find((i) => i.id === event.mediaId);
        if (event.status === 'error') {
          setActiveErrorDetail({
            fileName: targetItem?.fileName ?? t('app.mediaFallback'),
            message: event.errorMessage || t('app.unknownError'),
          });
          setCopiedError(false);
        }
        return prev.map((item) =>
          item.id === event.mediaId
            ? {
                ...item,
                status: event.status,
                progress: event.status === 'done' ? 100 : item.progress,
                stageLabel: undefined,
                etaSeconds: null,
                outputPath: event.status === 'done' ? event.outputPath : undefined,
                errorMessage: event.errorMessage,
              }
            : item,
        );
      });
      void window.avXscaler.listAiModels().then(setAiModels);
    });

    const offFinished = window.avXscaler.onQueueFinished((event) => {
      setIsExporting(false);
      setActiveBatchIds([]);
      setActiveStageLabel('');
      setEtaSeconds(null);
      setCloseConfirmState((prev) => ({ ...prev, isExporting: false }));
      if (event.completed > 0) {
        setShowCleanupBanner(true);
      }
      void window.avXscaler.listAiModels().then(setAiModels);
    });

    const offModelDl = window.avXscaler.onModelDownloadProgress((ev) => {
      setDownloadingModels((prev) => ({ ...prev, [ev.modelId]: ev }));
    });

    const offCloseReq = window.avXscaler.onAppCloseRequested((payload) => {
      setCloseConfirmState({
        open: true,
        isExporting: Boolean(payload?.isExporting),
      });
    });

    const offMetrics = window.avXscaler.onSystemMetrics((snapshot) => {
      setSystemMetrics(snapshot);
    });

    const offUpdate = window.avXscaler.onUpdateStatus((status) => {
      setUpdateInfo(status);
    });

    return () => {
      mounted = false;
      offProgress();
      offDone();
      offFinished();
      offModelDl();
      offCloseReq();
      offMetrics();
      offUpdate();
    };
  }, []);

  const handleImportPaths = async (paths: string[]) => {
    if (paths.length === 0) return;
    const existingPaths = new Set(items.map((item) => item.filePath));
    const uniqueNewPaths = paths.filter((p) => !existingPaths.has(p));
    if (uniqueNewPaths.length === 0) return;

    const res = await window.avXscaler.probeMedia(uniqueNewPaths);
    if (res.items.length > 0) {
      setItems((prev) => [...prev, ...res.items]);
    }
    if (res.errors.length > 0) {
      setToastError(res.errors[0].message);
      setTimeout(() => setToastError(null), 5000);
    }
  };

  const handleImportClick = async () => {
    const picked = await window.avXscaler.pickFiles();
    await handleImportPaths(picked);
  };

  const handleSortChange = (column: SortColumn) => {
    setSort((prev) =>
      prev.column === column
        ? { column, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
        : { column, direction: 'asc' },
    );
  };

  const handleToggleSelect = (id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, selected: !item.selected } : item,
      ),
    );
  };

  const filteredItems = useMemo(
    () => filterAndSortMediaItems(items, filters, sort),
    [items, filters, sort],
  );

  const handleToggleSelectAll = (checked: boolean) => {
    const visibleIds = new Set(filteredItems.map((i) => i.id));
    setItems((prev) =>
      prev.map((item) =>
        visibleIds.has(item.id) ? { ...item, selected: checked } : item,
      ),
    );
  };

  const availableVideoCodecs = useMemo(
    () => Array.from(new Set(items.map((i) => i.videoCodec))).sort(),
    [items],
  );

  const availableAudioCodecs = useMemo(
    () => Array.from(new Set(items.map((i) => i.audioCodec))).sort(),
    [items],
  );

  const selectedItems = useMemo(
    () => items.filter((item) => item.selected),
    [items],
  );

  const cleanableItems = useMemo(
    () =>
      items.filter(
        (item) =>
          item.status === 'done' &&
          Boolean(item.outputPath) &&
          !item.sourceTrashed,
      ),
    [items],
  );

  const cleanableTotalBytes = useMemo(
    () =>
      cleanableItems.reduce(
        (sum, item) => sum + (item.fileSizeBytes || 0),
        0,
      ),
    [cleanableItems],
  );

  const previewItem = useMemo(
    () => (previewItemId ? items.find((i) => i.id === previewItemId) ?? null : null),
    [items, previewItemId],
  );

  const notices = useMemo(
    () => evaluateCompatibility(config, selectedItems),
    [config, selectedItems],
  );

  const targetGpu = useMemo(
    () =>
      resolveTargetGpu(
        config,
        binaries?.gpus ?? [],
        binaries?.encoders,
        binaries?.platform,
      ),
    [config, binaries],
  );

  const hasBlockingError = notices.some((n) => n.level === 'error');
  const ffmpegReady = Boolean(binaries?.ffmpeg.found && binaries?.ffprobe.found);
  const canStart = selectedItems.length > 0 && !hasBlockingError && ffmpegReady && !isExporting;

  const batchProgress = useMemo(
    () => computeBatchProgress(items, activeBatchIds),
    [items, activeBatchIds],
  );
  const globalProgress = batchProgress.percent;

  const statusSummary = useMemo(
    () => summarizeMediaStatuses(items),
    [items],
  );

  const handleSelectUnprocessed = () => {
    setItems((prev) =>
      prev.map((item) => ({
        ...item,
        selected: item.status !== 'done' && !item.sourceTrashed,
      })),
    );
  };

  const handleConfigChange = (next: ExportConfig) => {
    setConfig(next);
    void window.avXscaler.saveSettings({
      ...settings,
      lastExportConfig: next,
    });
  };

  const handleStartExport = async () => {
    if (!canStart) return;
    setActiveErrorDetail(null);
    setShowCleanupBanner(false);
    const batchIds = selectedItems.map((i) => i.id);
    const selectedIds = new Set(batchIds);
    setActiveBatchIds(batchIds);
    setItems((prev) =>
      prev.map((item) =>
        selectedIds.has(item.id)
          ? {
              ...item,
              status: 'queued',
              progress: 0,
              stageLabel: undefined,
              etaSeconds: null,
              outputPath: undefined,
              errorMessage: undefined,
            }
          : item,
      ),
    );
    setIsExporting(true);
    setActiveStageLabel(t('bottom.preparing'));
    await window.avXscaler.startQueue(selectedItems, config);
  };

  const handleCancelExport = async () => {
    await window.avXscaler.cancelQueue();
  };

  const handlePickDirectory = async () => {
    const dir = await window.avXscaler.pickDirectory();
    if (dir) {
      handleConfigChange({
        ...config,
        outputMode: 'custom_dir',
        customOutputDir: dir,
      });
    }
  };

  const handlePickCustomOnnx = async () => {
    const file = await window.avXscaler.pickOnnxModel();
    if (file) {
      handleConfigChange({
        ...config,
        aiModelPreset: 'custom',
        customOnnxPath: file,
      });
    }
  };

  const handleDownloadModel = async (
    modelId: Exclude<AiModelPresetId, 'none' | 'custom'>,
  ) => {
    if (downloadingModels[modelId]) return;
    try {
      setDownloadingModels((prev) => ({
        ...prev,
        [modelId]: { modelId, receivedBytes: 0, totalBytes: 0, percent: 0 },
      }));
      await window.avXscaler.downloadAiModel(modelId);
      const updated = await window.avXscaler.listAiModels();
      setAiModels(updated);
    } catch (err) {
      setToastError(
        err instanceof Error ? err.message : t('app.downloadError'),
      );
      setTimeout(() => setToastError(null), 5000);
    } finally {
      setDownloadingModels((prev) => {
        const next = { ...prev };
        delete next[modelId];
        return next;
      });
    }
  };

  const handleSaveSettings = async (nextSettings: AppSettings, nextSuffix: string) => {
    const updatedConfig: ExportConfig = {
      ...config,
      hardwareAccel: nextSettings.hardwareAccel,
      gpuIndex: nextSettings.gpuIndex,
      useHardwareAccel: nextSettings.hardwareAccel !== 'none',
      fileSuffixTemplate: nextSuffix.trim() || '_{height}p_{codec}',
    };
    const saved = await window.avXscaler.saveSettings({
      ...nextSettings,
      lastExportConfig: updatedConfig,
    });
    setSettings(saved);
    setConfig(updatedConfig);
    const detected = await window.avXscaler.detectBinaries();
    setBinaries(detected);
  };

  const handleAcceptTerms = () => {
    setTermsAccepted(true);
    const updated: AppSettings = {
      ...settings,
      termsAccepted: true,
    };
    setSettings(updated);
    void window.avXscaler.saveSettings(updated);
  };

  const handleDeclineTerms = () => {
    void window.avXscaler.quitAppImmediately();
  };

  const handleOpenExternal = (url: string) => {
    void window.avXscaler.openExternalUrl(url);
  };

  const handleConfirmCleanup = async (
    selectedToTrash: MediaItem[],
    removeFromList: boolean,
    mode: CleanupDeleteMode,
  ): Promise<CleanupModalConfirmOutcome> => {
    const targets = selectedToTrash
      .filter((item) => Boolean(item.outputPath))
      .map((item) => ({
        mediaId: item.id,
        sourcePath: item.filePath,
        outputPath: item.outputPath!,
      }));
    if (targets.length === 0) {
      setCleanupModalItems(null);
      return { closed: true };
    }

    try {
      const response = await window.avXscaler.trashConvertedSources(targets, mode);
      const handledIds = new Set(
        response.results
          .filter(
            (r) =>
              r.status === 'trashed' ||
              r.status === 'deleted' ||
              r.status === 'already_missing',
          )
          .map((r) => r.mediaId),
      );

      if (handledIds.size > 0) {
        setItems((prev) =>
          removeFromList
            ? prev.filter((item) => !handledIds.has(item.id))
            : prev.map((item) =>
                handledIds.has(item.id)
                  ? { ...item, sourceTrashed: true, selected: false }
                  : item,
              ),
        );
      }

      if (mode === 'trash' && response.trashUnavailableCount > 0) {
        const unavailableIds = new Set(
          response.results
            .filter((r) => r.status === 'trash_unavailable')
            .map((r) => r.mediaId),
        );
        const fallbackItems = selectedToTrash.filter((item) =>
          unavailableIds.has(item.id),
        );
        const firstErr = response.results.find(
          (r) => r.status === 'trash_unavailable' && r.errorMessage,
        )?.errorMessage;

        if (response.trashedCount > 0) {
          setToastSuccess(
            t('cleanup.successToast', {
              count: response.trashedCount,
              size: formatBytes(response.freedBytes),
            }),
          );
          setTimeout(() => setToastSuccess(null), 6000);
        }

        if (fallbackItems.length > 0) {
          setCleanupModalItems(fallbackItems);
          return {
            closed: false,
            fallbackItems,
            errorDetail: firstErr,
          };
        }
      }

      setCleanupModalItems(null);

      const totalRemovedCount = response.trashedCount + response.deletedCount;
      if (totalRemovedCount > 0) {
        setShowCleanupBanner(false);
        setToastSuccess(
          response.deletedCount > 0 && response.trashedCount === 0
            ? t('cleanup.deletedSuccessToast', {
                count: response.deletedCount,
                size: formatBytes(response.freedBytes),
              })
            : t('cleanup.successToast', {
                count: totalRemovedCount,
                size: formatBytes(response.freedBytes),
              }),
        );
        setTimeout(() => setToastSuccess(null), 6000);
      }

      if (response.failedCount > 0) {
        const firstErr = response.results.find((r) => r.errorMessage)?.errorMessage;
        const baseMsg =
          totalRemovedCount > 0
            ? t('cleanup.partialErrorToast', { count: response.failedCount })
            : t('cleanup.noneTrashedError');
        setToastError(firstErr ? `${baseMsg} (${firstErr})` : baseMsg);
        setTimeout(() => setToastError(null), 7000);
      }

      return { closed: true };
    } catch (err) {
      setCleanupModalItems(null);
      setToastError(
        err instanceof Error ? err.message : t('cleanup.noneTrashedError'),
      );
      setTimeout(() => setToastError(null), 7000);
      return { closed: true };
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#111214] text-[#ECEEF2] select-none overflow-hidden">
      <TopBar
        mediaCount={items.length}
        cleanableCount={cleanableItems.length}
        isExporting={isExporting}
        searchQuery={filters.search}
        updateInfo={updateInfo}
        onSearchChange={(search) => setFilters((prev) => ({ ...prev, search }))}
        onImportClick={() => void handleImportClick()}
        onClearAll={() => {
          setItems([]);
          setShowCleanupBanner(false);
        }}
        onOpenCleanup={() => setCleanupModalItems(cleanableItems)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenUpdate={handleOpenExternal}
      />

      {toastSuccess && (
        <div className="bg-[#4D9A70]/15 border-b border-[#4D9A70]/40 px-4 py-2 text-[12px] text-[#ECEEF2] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-[#4D9A70] shrink-0" />
            <span className="select-text truncate">{toastSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastSuccess(null)}
            className="text-[#9BA1AE] hover:text-[#ECEEF2] cursor-pointer shrink-0"
            aria-label={t('app.closeNotification')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {toastError && (
        <div className="bg-[#C45C5C]/15 border-b border-[#C45C5C]/40 px-4 py-2 text-[12px] text-[#ECEEF2] flex items-center justify-between gap-3">
          <span className="select-text">{toastError}</span>
          <button
            type="button"
            onClick={() => setToastError(null)}
            className="text-[#9BA1AE] hover:text-[#ECEEF2] cursor-pointer"
            aria-label={t('app.closeNotification')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {activeErrorDetail && (
        <div className="bg-[#231719] border-b border-[#C45C5C]/45 px-4 py-2.5 flex items-start justify-between gap-4">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-[#C45C5C] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-[12px] font-medium text-[#ECEEF2]">
                {t('app.errorOnFile', { fileName: activeErrorDetail.fileName })}
              </div>
              <p className="text-[11px] font-mono-nums text-[#E5B8BC] break-words select-text mt-0.5">
                {activeErrorDetail.message}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(
                  `${activeErrorDetail.fileName}: ${activeErrorDetail.message}`,
                );
                setCopiedError(true);
                setTimeout(() => setCopiedError(false), 2000);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#181A1E] hover:bg-[#1F2228] border border-[#2C313A] text-[11px] text-[#ECEEF2] cursor-pointer"
              title={t('app.copyError')}
            >
              {copiedError ? (
                <>
                  <Check className="w-3 h-3 text-[#4D9A70]" />
                  {t('app.copied')}
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3 text-[#9BA1AE]" />
                  {t('app.copy')}
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveErrorDetail(null)}
              className="p-1 rounded hover:bg-[#2E1E21] text-[#9BA1AE] hover:text-[#ECEEF2] cursor-pointer"
              aria-label={t('app.closeErrorAria')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 flex">
        <main className="flex-1 min-w-0 flex flex-col">
          {showCleanupBanner && !isExporting && cleanableItems.length > 0 && (
            <div className="bg-[#231D14] border-b border-[#C49A45]/40 px-4 py-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Trash2 className="w-4 h-4 text-[#D7B267] shrink-0" />
                <span className="text-[12px] text-[#ECEEF2] truncate">
                  {t('cleanup.bannerText', {
                    count: cleanableItems.length,
                    size: formatBytes(cleanableTotalBytes),
                  })}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setCleanupModalItems(cleanableItems)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#C49A45] hover:bg-[#D1A854] text-[#111214] font-semibold text-[11.5px] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t('cleanup.bannerBtn', { count: cleanableItems.length })}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCleanupBanner(false)}
                  className="p-1 rounded hover:bg-[#31281B] text-[#9BA1AE] hover:text-[#ECEEF2] cursor-pointer"
                  aria-label={t('cleanup.bannerDismissAria')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <FilterBar
            filters={filters}
            onChange={setFilters}
            availableVideoCodecs={availableVideoCodecs}
            availableAudioCodecs={availableAudioCodecs}
            totalCount={items.length}
            filteredCount={filteredItems.length}
            selectedCount={selectedItems.length}
            statusSummary={statusSummary}
            isExporting={isExporting}
            onSelectUnprocessed={handleSelectUnprocessed}
          />
          <MediaTable
            items={filteredItems}
            totalItemsCount={items.length}
            scaleFactor={config.scaleFactor}
            sort={sort}
            isExporting={isExporting}
            onSortChange={handleSortChange}
            onToggleSelect={handleToggleSelect}
            onToggleSelectAll={handleToggleSelectAll}
            onRemoveItem={(id) =>
              setItems((prev) => prev.filter((item) => item.id !== id))
            }
            onDropFiles={(paths) => void handleImportPaths(paths)}
            onImportClick={() => void handleImportClick()}
            onRevealOutput={(outputPath) =>
              void window.avXscaler.showItemInFolder(outputPath)
            }
            onCleanupSingleItem={(item) => setCleanupModalItems([item])}
            onPreviewItem={(item) => setPreviewItemId(item.id)}
            onInspectError={(item) => {
              setActiveErrorDetail({
                fileName: item.fileName,
                message:
                  item.errorMessage || t('app.noErrorDetails'),
              });
              setCopiedError(false);
            }}
          />
        </main>

        <ExportPanel
          config={config}
          selectedItems={selectedItems}
          binaries={binaries}
          aiModels={aiModels}
          downloadingModels={downloadingModels}
          isExporting={isExporting}
          onChange={handleConfigChange}
          onPickDirectory={() => void handlePickDirectory()}
          onPickCustomOnnx={() => void handlePickCustomOnnx()}
          onDownloadModel={(id) => void handleDownloadModel(id)}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      </div>

      <BottomBar
        config={config}
        selectedItems={selectedItems}
        isExporting={isExporting}
        canStart={canStart}
        activeStageLabel={activeStageLabel}
        activeFileName={batchProgress.activeItem?.fileName ?? null}
        batchCompletedCount={batchProgress.completedCount}
        batchTotalCount={batchProgress.totalCount}
        globalProgress={globalProgress}
        etaSeconds={etaSeconds}
        systemMetrics={systemMetrics}
        targetGpu={targetGpu}
        onStartExport={() => void handleStartExport()}
        onCancelExport={() => void handleCancelExport()}
      />
      <CreditsBar onOpenUrl={handleOpenExternal} />

      <SettingsModal
        key={settingsOpen ? 'open' : 'closed'}
        isOpen={settingsOpen}
        settings={settings}
        binaries={binaries}
        config={config}
        previewMedia={selectedItems[0]}
        suffixTemplate={config.fileSuffixTemplate}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
        onRefreshBinaries={async () => {
          const detected = await window.avXscaler.detectBinaries(true);
          setBinaries(detected);
        }}
      />
      <PreviewModal
        item={previewItem}
        onClose={() => setPreviewItemId(null)}
      />
      <CleanupModal
        isOpen={Boolean(cleanupModalItems && cleanupModalItems.length > 0)}
        items={cleanupModalItems ?? []}
        onClose={() => setCleanupModalItems(null)}
        onConfirm={handleConfirmCleanup}
      />
      <CloseConfirmModal
        isOpen={closeConfirmState.open}
        isExporting={closeConfirmState.isExporting || isExporting}
        activeStageLabel={activeStageLabel}
        globalProgress={globalProgress}
        donationQrUrl={donationQrUrl}
        onCancel={() => setCloseConfirmState({ open: false, isExporting: false })}
        onConfirmClose={() => void window.avXscaler.confirmAppClose()}
        onOpenDonation={() => handleOpenExternal(DONATION_URL)}
      />
      <TermsModal
        isOpen={settingsLoaded && !termsAccepted}
        updateInfo={updateInfo}
        onAccept={handleAcceptTerms}
        onDecline={handleDeclineTerms}
        onOpenUpdate={handleOpenExternal}
      />
    </div>
  );
}
