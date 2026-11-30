export interface UpdateManifest {
  version: string;
  releasedAt?: string;
  title: string;
  summary: string;
  features: string[];
  fixes: string[];
  bundleUrl: string;
  sha256?: string;
}

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'update-available'
  | 'up-to-date'
  | 'offline'
  | 'not-configured'
  | 'error';

export interface UpdateCheckResult {
  status: Exclude<UpdateStatus, 'idle' | 'checking'>;
  currentVersion: string;
  latest?: UpdateManifest;
  checkedAt: number;
  error?: string;
}

export interface UpdateProgressEvent {
  stage: 'downloading' | 'verifying' | 'extracting' | 'restarting' | 'error';
  percent: number;
  receivedBytes?: number;
  totalBytes?: number;
  message: string;
}

interface DesktopUpdaterBridge {
  getAppVersion?: () => Promise<{
    currentVersion: string;
    baseVersion: string;
    isOta: boolean;
    updateManifestUrl: string;
  }>;
  checkForUpdates?: (manifestUrlOverride?: string) => Promise<UpdateCheckResult>;
  installUpdate?: (manifest: UpdateManifest) => Promise<{ ok: boolean; error?: string; restarting?: boolean }>;
  onUpdateProgress?: (cb: (progress: UpdateProgressEvent) => void) => () => void;
}

function getDesktopBridge(): DesktopUpdaterBridge | undefined {
  return (window as Window & { noteflowDesktop?: DesktopUpdaterBridge }).noteflowDesktop;
}

export function isDesktopUpdaterAvailable(): boolean {
  const bridge = getDesktopBridge();
  return Boolean(bridge?.checkForUpdates && bridge?.installUpdate);
}

export async function getCurrentAppVersion(): Promise<string> {
  const bridge = getDesktopBridge();
  if (bridge?.getAppVersion) {
    try {
      const info = await bridge.getAppVersion();
      if (info?.currentVersion) return info.currentVersion;
    } catch {
      // fall through to HTTP endpoint
    }
  }

  try {
    const res = await fetch('/api/app/version', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { currentVersion?: string };
      if (data.currentVersion) return data.currentVersion;
    }
  } catch {
    // ignore
  }
  return '1.0.0';
}

export async function checkForAppUpdates(): Promise<UpdateCheckResult> {
  const currentVersion = await getCurrentAppVersion();

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      status: 'offline',
      currentVersion,
      checkedAt: Date.now(),
      error: 'No internet connection.',
    };
  }

  const bridge = getDesktopBridge();
  if (bridge?.checkForUpdates) {
    try {
      return await bridge.checkForUpdates();
    } catch (err) {
      return {
        status: 'error',
        currentVersion,
        checkedAt: Date.now(),
        error: err instanceof Error ? err.message : 'Failed to check for updates.',
      };
    }
  }

  try {
    const res = await fetch('/api/app/check-update', { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`Update check failed (HTTP ${res.status})`);
    }
    return (await res.json()) as UpdateCheckResult;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Could not check for updates.';
    const offline = /failed to fetch|network/i.test(msg);
    return {
      status: offline ? 'offline' : 'error',
      currentVersion,
      checkedAt: Date.now(),
      error: offline ? 'No internet connection.' : msg,
    };
  }
}

export async function installAppUpdate(
  manifest: UpdateManifest,
  onProgress?: (progress: UpdateProgressEvent) => void
): Promise<{ ok: boolean; error?: string; restarting?: boolean }> {
  const bridge = getDesktopBridge();
  if (bridge?.installUpdate) {
    const unsub = bridge.onUpdateProgress && onProgress ? bridge.onUpdateProgress(onProgress) : undefined;
    try {
      return await bridge.installUpdate(manifest);
    } finally {
      unsub?.();
    }
  }

  // Web/Browser fallback: reload fresh build from server
  onProgress?.({ stage: 'restarting', percent: 100, message: 'Reloading W Board...' });
  setTimeout(() => {
    window.location.reload();
  }, 450);
  return { ok: true, restarting: true };
}
