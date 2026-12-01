import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, Copy, X } from 'lucide-react';
import { DONATION_URL } from '../shared/appInfo';
import { evaluateCompatibility } from '../shared/exportLogic';
import {
  DEFAULT_EXPORT_CONFIG,
  type AiModelInfo,
  type AiModelPresetId,
  type AppLanguage,
  type AppSettings,
  type BinaryStatus,
  type ExportConfig,
  type MediaItem,
  type ModelDownloadProgressEvent,
} from '../shared/types';
import { BottomBar } from './components/BottomBar';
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
  const [activeErrorDetail, setActiveErrorDetail] = useState<{
    fileName: string;
    message: string;
  } | null>(null);
  const [copiedError, setCopiedError] = useState(false);

  useEffect(() => {
    let mounted = true;
    const init = async () => {
      const [loadedSettings, detected, models, qrDataUrl] = await Promise.all([
        window.avXscaler.getSettings(),
        window.avXscaler.detectBinaries(),
        window.avXscaler.listAiModels(),
        window.avXscaler.getDonationQr(),
      ]);
      if (!mounted) return;
      setAiModels(models);
      setSettings(loadedSettings);
      setTermsAccepted(Boolean(loadedSettings.termsAccepted));
      setDonationQrUrl(qrDataUrl);
      setSettingsLoaded(true);
      if (loadedSettings.language) {
        setLanguage(loadedSettings.language);
      }
      if (loadedSettings.lastExportConfig) {
        // Toujours démarrer sur « Aucun » à l'ouverture : aucune amélioration IA sans demande explicite.
        setConfig({
          ...loadedSettings.lastExportConfig,
          aiModelPreset: 'none',
          aiSharpness: 0,
          aiNoiseReduction: 0,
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
                outputPath: event.outputPath,
                errorMessage: event.errorMessage,
              }
            : item,
        );
      });
      void window.avXscaler.listAiModels().then(setAiModels);
    });

    const offFinished = window.avXscaler.onQueueFinished(() => {
      setIsExporting(false);
      setActiveStageLabel('');
      setEtaSeconds(null);
      setCloseConfirmState((prev) => ({ ...prev, isExporting: false }));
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

    return () => {
      mounted = false;
      offProgress();
      offDone();
      offFinished();
      offModelDl();
      offCloseReq();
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

  const previewItem = useMemo(
    () => (previewItemId ? items.find((i) => i.id === previewItemId) ?? null : null),
    [items, previewItemId],
  );

  const notices = useMemo(
    () => evaluateCompatibility(config, selectedItems),
    [config, selectedItems],
  );

  const hasBlockingError = notices.some((n) => n.level === 'error');
  const ffmpegReady = Boolean(binaries?.ffmpeg.found && binaries?.ffprobe.found);
  const canStart = selectedItems.length > 0 && !hasBlockingError && ffmpegReady && !isExporting;

  const globalProgress = useMemo(() => {
    const activeBatch = items.filter(
      (i) =>
        i.selected &&
        (i.status === 'queued' ||
          i.status === 'upscaling' ||
          i.status === 'encoding' ||
          i.status === 'done'),
    );
    if (activeBatch.length === 0) return 0;
    const sum = activeBatch.reduce((acc, i) => acc + i.progress, 0);
    return Math.round(sum / activeBatch.length);
  }, [items]);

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
    const selectedIds = new Set(selectedItems.map((i) => i.id));
    setItems((prev) =>
      prev.map((item) =>
        selectedIds.has(item.id)
          ? { ...item, status: 'queued', progress: 0, errorMessage: undefined }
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

  return (
    <div className="h-screen w-screen flex flex-col bg-[#111214] text-[#ECEEF2] select-none overflow-hidden">
      <TopBar
        mediaCount={items.length}
        isExporting={isExporting}
        searchQuery={filters.search}
        onSearchChange={(search) => setFilters((prev) => ({ ...prev, search }))}
        onImportClick={() => void handleImportClick()}
        onClearAll={() => setItems([])}
        onOpenSettings={() => setSettingsOpen(true)}
      />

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
          <FilterBar
            filters={filters}
            onChange={setFilters}
            availableVideoCodecs={availableVideoCodecs}
            availableAudioCodecs={availableAudioCodecs}
            totalCount={items.length}
            filteredCount={filteredItems.length}
            selectedCount={selectedItems.length}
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
        globalProgress={globalProgress}
        etaSeconds={etaSeconds}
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
          const detected = await window.avXscaler.detectBinaries();
          setBinaries(detected);
        }}
      />
      <PreviewModal
        item={previewItem}
        onClose={() => setPreviewItemId(null)}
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
        onAccept={handleAcceptTerms}
        onDecline={handleDeclineTerms}
      />
    </div>
  );
}
