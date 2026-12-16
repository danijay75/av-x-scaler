import {
  ChevronLeft,
  ChevronRight,
  FastForward,
  Loader2,
  Pause,
  Play,
  Repeat,
  Rewind,
  SkipBack,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { MediaItem } from '../../shared/types';
import { useI18n } from '../i18n/I18nContext';
import { formatDuration } from '../utils/formatters';

interface PreviewModalProps {
  item: MediaItem | null;
  onClose: () => void;
}

const SPEED_OPTIONS = [0.5, 1, 1.5, 2] as const;

export function PreviewModal({ item, onClose }: PreviewModalProps) {
  const { t } = useI18n();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const autoStartedUrlRef = useRef<string | null>(null);
  const [sourceChoice, setSourceChoice] = useState<'source' | 'output'>('source');
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mode, setMode] = useState<'direct' | 'proxy'>('direct');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retriedWithProxy, setRetriedWithProxy] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoop, setIsLoop] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  const hasOutput = Boolean(item?.outputPath);
  const activeFilePath =
    sourceChoice === 'output' && item?.outputPath
      ? item.outputPath
      : item?.filePath ?? '';

  useEffect(() => {
    setSourceChoice(item?.sourceTrashed && item?.outputPath ? 'output' : 'source');
    setRetriedWithProxy(false);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(item?.durationSec ?? 0);
  }, [item?.id, item?.durationSec, item?.sourceTrashed, item?.outputPath]);

  useEffect(() => {
    if (!item || !activeFilePath) return;
    let cancelled = false;
    autoStartedUrlRef.current = null;
    setLoading(true);
    setErrorMsg(null);
    setMediaUrl(null);
    setIsPlaying(false);
    setCurrentTime(0);

    const meta =
      sourceChoice === 'source'
        ? {
            extension: item.extension,
            videoCodecRaw: item.videoCodecRaw,
            bitDepth: item.bitDepth,
            hasAudio: item.hasAudio,
            audioCodecRaw: item.audioCodecRaw,
          }
        : undefined;

    window.avXscaler
      .preparePreview(activeFilePath, retriedWithProxy, meta)
      .then((res) => {
        if (cancelled) return;
        setMediaUrl(res.url);
        setMode(res.mode);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoading(false);
        setErrorMsg(
          err instanceof Error
            ? err.message
            : t('preview.loadError'),
        );
      });

    return () => {
      cancelled = true;
    };
  }, [item, activeFilePath, sourceChoice, retriedWithProxy, t]);

  const togglePlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play();
    } else {
      vid.pause();
    }
  }, []);

  const seekTo = useCallback(
    (nextTime: number) => {
      const vid = videoRef.current;
      if (!vid) return;
      const maxDur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : duration;
      const clamped = Math.max(0, Math.min(maxDur || 0, nextTime));
      vid.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [duration],
  );

  const stepFrame = useCallback(
    (deltaFrames: number) => {
      const vid = videoRef.current;
      if (!vid) return;
      if (!vid.paused) vid.pause();
      const fps = item?.fps && item.fps > 0 ? item.fps : 25;
      seekTo(vid.currentTime + deltaFrames / fps);
    },
    [item?.fps, seekTo],
  );

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === ' ') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepFrame(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepFrame(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose, togglePlay, stepFrame]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.playbackRate = playbackRate;
  }, [playbackRate, mediaUrl]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.volume = volume;
    vid.muted = isMuted;
  }, [volume, isMuted, mediaUrl]);

  if (!item) return null;

  const effectiveDuration = duration > 0 ? duration : item.durationSec;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl rounded-xl bg-[#181A1E] border border-[#2C313A] shadow-2xl overflow-hidden flex flex-col">
        {/* En-tête */}
        <div className="px-4 py-3 border-b border-[#262930] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-[14px] font-semibold text-[#ECEEF2] truncate">
                {item.fileName}
              </h2>
              <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-[#111214] border border-[#262930] text-[#9BA1AE] shrink-0">
                {mode === 'proxy' ? t('preview.modeProxy') : t('preview.modeDirect')}
              </span>
            </div>
            <p className="text-[11px] font-mono-nums text-[#9BA1AE] mt-0.5">
              {item.width}×{item.height} · {item.fps > 0 ? `${item.fps} fps` : '—'} ·{' '}
              {item.videoCodec}
              {item.hasAudio ? ` · ${item.audioCodec}` : ` · ${t('preview.noAudio')}`}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasOutput && (
              <div className="inline-flex rounded-md bg-[#111214] border border-[#262930] p-0.5">
                {!item.sourceTrashed && (
                  <button
                    type="button"
                    onClick={() => {
                      setRetriedWithProxy(false);
                      setSourceChoice('source');
                    }}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                      sourceChoice === 'source'
                        ? 'bg-[#4F7CAC] text-[#ECEEF2]'
                        : 'text-[#9BA1AE] hover:text-[#ECEEF2]'
                    }`}
                  >
                    {t('preview.sourceTab')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setRetriedWithProxy(false);
                    setSourceChoice('output');
                  }}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                    sourceChoice === 'output'
                      ? 'bg-[#4F7CAC] text-[#ECEEF2]'
                      : 'text-[#9BA1AE] hover:text-[#ECEEF2]'
                  }`}
                >
                  {t('preview.outputTab')}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label={t('preview.closeAria')}
              className="p-1.5 rounded-md text-[#9BA1AE] hover:text-[#ECEEF2] hover:bg-[#1F2228] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Zone vidéo */}
        <div className="relative bg-[#0B0C0E] aspect-video max-h-[60vh] flex items-center justify-center overflow-hidden">
          {loading && (
            <div className="flex flex-col items-center gap-2 text-[#9BA1AE]">
              <Loader2 className="w-6 h-6 animate-spin text-[#4F7CAC]" />
              <span className="text-[12px]">{t('preview.preparing')}</span>
            </div>
          )}

          {!loading && errorMsg && (
            <div className="px-6 text-center space-y-2">
              <p className="text-[13px] text-[#C45C5C]">{errorMsg}</p>
            </div>
          )}

          {!loading && !errorMsg && mediaUrl && (
            <video
              ref={videoRef}
              src={mediaUrl}
              autoPlay
              loop={isLoop}
              playsInline
              onClick={togglePlay}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (Number.isFinite(v.duration) && v.duration > 0) {
                  setDuration(v.duration);
                }
                v.playbackRate = playbackRate;
                v.volume = volume;
                v.muted = isMuted;
              }}
              onLoadedData={(e) => {
                if (autoStartedUrlRef.current !== mediaUrl) {
                  autoStartedUrlRef.current = mediaUrl;
                  void e.currentTarget.play().catch(() => {});
                }
              }}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => {
                if (!isLoop) setIsPlaying(false);
              }}
              onError={() => {
                if (!retriedWithProxy) {
                  setRetriedWithProxy(true);
                } else {
                  setErrorMsg(t('preview.decodeError'));
                }
              }}
              className="w-full h-full object-contain cursor-pointer"
            />
          )}
        </div>

        {/* Barre de transport + contrôles */}
        <div className="px-4 py-3 bg-[#181A1E] border-t border-[#262930] space-y-2.5">
          {/* Timeline */}
          <div className="flex items-center gap-3">
            <span className="font-mono-nums text-[11px] text-[#ECEEF2] w-14 text-right shrink-0">
              {formatDuration(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={effectiveDuration > 0 ? effectiveDuration : 1}
              step={0.01}
              value={Math.min(currentTime, effectiveDuration || 1)}
              disabled={!mediaUrl || loading}
              onChange={(e) => seekTo(Number(e.target.value))}
              aria-label={t('preview.seekAria')}
              className="flex-1 accent-[#4F7CAC] cursor-pointer"
            />
            <span className="font-mono-nums text-[11px] text-[#9BA1AE] w-14 shrink-0">
              {formatDuration(effectiveDuration)}
            </span>
          </div>

          {/* Boutons de transport */}
          <div className="flex items-center justify-between gap-3">
            {/* Gauche : vitesse */}
            <div className="flex items-center gap-1">
              {SPEED_OPTIONS.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setPlaybackRate(rate)}
                  className={`px-2 py-1 rounded font-mono-nums text-[11px] cursor-pointer transition-colors ${
                    playbackRate === rate
                      ? 'bg-[#262930] text-[#ECEEF2]'
                      : 'text-[#636A78] hover:text-[#ECEEF2]'
                  }`}
                >
                  {rate}×
                </button>
              ))}
            </div>

            {/* Centre : retour début, -5s, -1f, Play/Pause, +1f, +5s, Boucle */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => seekTo(0)}
                disabled={!mediaUrl}
                title={t('preview.backToStart')}
                aria-label={t('preview.backToStart')}
                className="p-2 rounded-md bg-[#111214] hover:bg-[#1F2228] border border-[#262930] text-[#9BA1AE] hover:text-[#ECEEF2] disabled:opacity-40 cursor-pointer transition-colors"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => seekTo(currentTime - 5)}
                disabled={!mediaUrl}
                title={t('preview.rewind5')}
                aria-label={t('preview.rewind5')}
                className="p-2 rounded-md bg-[#111214] hover:bg-[#1F2228] border border-[#262930] text-[#9BA1AE] hover:text-[#ECEEF2] disabled:opacity-40 cursor-pointer transition-colors"
              >
                <Rewind className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => stepFrame(-1)}
                disabled={!mediaUrl}
                title={t('preview.prevFrame')}
                aria-label={t('preview.prevFrameAria')}
                className="p-2 rounded-md bg-[#111214] hover:bg-[#1F2228] border border-[#262930] text-[#9BA1AE] hover:text-[#ECEEF2] disabled:opacity-40 cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={togglePlay}
                disabled={!mediaUrl}
                title={t('preview.playPause')}
                aria-label={isPlaying ? t('preview.pauseAria') : t('preview.playAria')}
                className="px-4 py-2 rounded-md bg-[#4F7CAC] hover:bg-[#5D8BBA] disabled:opacity-40 text-[#ECEEF2] cursor-pointer transition-colors"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
              </button>

              <button
                type="button"
                onClick={() => stepFrame(1)}
                disabled={!mediaUrl}
                title={t('preview.nextFrame')}
                aria-label={t('preview.nextFrameAria')}
                className="p-2 rounded-md bg-[#111214] hover:bg-[#1F2228] border border-[#262930] text-[#9BA1AE] hover:text-[#ECEEF2] disabled:opacity-40 cursor-pointer transition-colors"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => seekTo(currentTime + 5)}
                disabled={!mediaUrl}
                title={t('preview.forward5')}
                aria-label={t('preview.forward5')}
                className="p-2 rounded-md bg-[#111214] hover:bg-[#1F2228] border border-[#262930] text-[#9BA1AE] hover:text-[#ECEEF2] disabled:opacity-40 cursor-pointer transition-colors"
              >
                <FastForward className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setIsLoop((prev) => !prev)}
                title={t('preview.loop')}
                aria-label={t('preview.loop')}
                className={`p-2 rounded-md border cursor-pointer transition-colors ${
                  isLoop
                    ? 'bg-[#4F7CAC]/20 border-[#4F7CAC] text-[#8CB4DC]'
                    : 'bg-[#111214] border-[#262930] text-[#9BA1AE] hover:text-[#ECEEF2]'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Droite : volume */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!item.hasAudio}
                onClick={() => setIsMuted((m) => !m)}
                aria-label={isMuted ? t('preview.unmute') : t('preview.mute')}
                className="p-1.5 rounded text-[#9BA1AE] hover:text-[#ECEEF2] disabled:opacity-35 cursor-pointer"
              >
                {isMuted || volume === 0 || !item.hasAudio ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                disabled={!item.hasAudio}
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setVolume(next);
                  if (next > 0 && isMuted) setIsMuted(false);
                }}
                aria-label={t('preview.volumeAria')}
                className="w-20 accent-[#4F7CAC] cursor-pointer disabled:opacity-35"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
