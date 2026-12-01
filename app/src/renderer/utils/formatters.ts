export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 o';
  const units = ['o', 'Ko', 'Mo', 'Go', 'To'];
  const exp = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** exp;
  return `${value >= 100 || exp === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exp]}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '00:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function formatBitrate(kbps: number | null): string {
  if (kbps === null || !Number.isFinite(kbps) || kbps <= 0) return '—';
  if (kbps >= 1000) {
    return `${(kbps / 1000).toFixed(2).replace(/\.00$/, '')} Mbps`;
  }
  return `${kbps} kbps`;
}

export function formatSampleRate(hz: number | null): string {
  if (!hz || !Number.isFinite(hz)) return '';
  return `${(hz / 1000).toFixed(1).replace(/\.0$/, '')} kHz`;
}

export function formatChannelLabel(channels: number | null): string {
  if (!channels) return '';
  if (channels === 1) return 'Mono';
  if (channels === 2) return 'Stéréo';
  if (channels === 6) return '5.1';
  if (channels === 8) return '7.1';
  return `${channels} ch`;
}

export function getResolutionTag(width: number, height: number): string {
  const maxDim = Math.max(width, height);
  if (maxDim >= 3800) return '4K';
  if (maxDim >= 2500) return 'QHD';
  if (maxDim >= 1900) return 'FHD';
  if (maxDim >= 1260) return 'HD';
  return 'SD';
}
