import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  RefreshCw,
  Sparkles,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import type {
  UpdateCheckResult,
  UpdateProgressEvent,
  UpdateStatus,
} from '../lib/updater';

interface UpdateModalProps {
  mode: 'notification' | 'settings';
  status: UpdateStatus;
  currentVersion: string;
  result: UpdateCheckResult | null;
  installing: boolean;
  progress: UpdateProgressEvent | null;
  installError: string | null;
  onRefresh: () => void;
  onUpdateNow: () => void;
  onCancel: () => void;
}

function formatCheckedTime(ts?: number): string {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const UpdateModal: React.FC<UpdateModalProps> = React.memo(({
  mode,
  status,
  currentVersion,
  result,
  installing,
  progress,
  installError,
  onRefresh,
  onUpdateNow,
  onCancel,
}) => {
  const latest = result?.latest;
  const hasUpdate = status === 'update-available' && Boolean(latest);
  const isChecking = status === 'checking';

  return (
    <div
      className="fixed inset-0 z-[90] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onMouseDown={() => {
        if (!installing) onCancel();
      }}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-[#141824] border border-slate-200 dark:border-[#2A3144] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[86vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-[#252B3B]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              {hasUpdate ? (
                <Sparkles className="w-4 h-4" />
              ) : status === 'up-to-date' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              ) : status === 'offline' ? (
                <WifiOff className="w-4 h-4 text-amber-500" />
              ) : (
                <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin' : ''}`} />
              )}
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white leading-tight">
                {hasUpdate
                  ? 'Update Available'
                  : mode === 'settings'
                    ? 'Software Updates'
                    : 'W Board Updates'}
              </h2>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                {hasUpdate && latest
                  ? `v${currentVersion} → v${latest.version}`
                  : `Current version: v${currentVersion}`}
              </p>
            </div>
          </div>

          {!installing && (
            <button
              type="button"
              onClick={onCancel}
              title="Close"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1F2536] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {isChecking && (
            <div className="py-6 flex flex-col items-center justify-center gap-3 text-center">
              <RefreshCw className="w-6 h-6 text-blue-500 animate-spin" />
              <div className="space-y-1">
                <p className="font-medium text-slate-800 dark:text-slate-100">
                  Checking for updates...
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Looking for new features and bug fixes for W Board.
                </p>
              </div>
            </div>
          )}

          {!isChecking && hasUpdate && latest && (
            <>
              {latest.summary && (
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {latest.summary}
                </p>
              )}

              {latest.features.length > 0 && (
                <div className="space-y-2 rounded-xl bg-emerald-500/[0.06] dark:bg-emerald-500/[0.08] border border-emerald-500/20 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>What&apos;s New</span>
                  </div>
                  <ul className="space-y-1.5 text-slate-700 dark:text-slate-200">
                    {latest.features.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2 leading-relaxed">
                        <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {latest.fixes.length > 0 && (
                <div className="space-y-2 rounded-xl bg-sky-500/[0.06] dark:bg-sky-500/[0.08] border border-sky-500/20 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                    <Wrench className="w-3.5 h-3.5" />
                    <span>Bug Fixes</span>
                  </div>
                  <ul className="space-y-1.5 text-slate-700 dark:text-slate-200">
                    {latest.fixes.map((fix, idx) => (
                      <li key={idx} className="flex items-start gap-2 leading-relaxed">
                        <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                        <span>{fix}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {installing && progress && (
                <div className="space-y-2 rounded-xl bg-slate-100 dark:bg-[#1B2130] border border-slate-200 dark:border-[#2B3448] p-3.5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-700 dark:text-slate-200">
                    <span>{progress.message}</span>
                    <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                      {progress.percent}%
                      {progress.totalBytes
                        ? ` (${formatBytes(progress.receivedBytes)} / ${formatBytes(progress.totalBytes)})`
                        : ''}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-[#2A3348] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all duration-200"
                      style={{ width: `${Math.max(4, Math.min(100, progress.percent))}%` }}
                    />
                  </div>
                </div>
              )}

              {installError && (
                <div className="flex items-start gap-2 rounded-xl bg-red-500/10 border border-red-500/25 p-3 text-red-600 dark:text-red-400">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{installError}</span>
                </div>
              )}

              {mode === 'notification' && !installing && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Lightweight over-the-air update—no installer download required. If you cancel now, you can update anytime from Settings.
                </p>
              )}
            </>
          )}

          {!isChecking && status === 'up-to-date' && (
            <div className="py-5 flex flex-col items-center justify-center gap-2.5 text-center">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  You&apos;re up to date
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  W Board v{currentVersion} is the latest version available.
                  {result?.checkedAt ? ` Last checked at ${formatCheckedTime(result.checkedAt)}.` : ''}
                </p>
              </div>
            </div>
          )}

          {!isChecking && status === 'offline' && (
            <div className="py-5 flex flex-col items-center justify-center gap-2.5 text-center">
              <div className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
                <WifiOff className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  You&apos;re offline
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Connect to the internet to check for new W Board features and fixes.
                </p>
              </div>
            </div>
          )}

          {!isChecking && status === 'not-configured' && (
            <div className="py-4 flex flex-col items-center justify-center gap-2.5 text-center">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Up to date (v{currentVersion})
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs">
                  Add your GitHub update manifest URL in <code className="font-mono">package.json</code> under{' '}
                  <code className="font-mono">wboard.updateManifestUrl</code> to receive over-the-air updates automatically.
                </p>
              </div>
            </div>
          )}

          {!isChecking && status === 'error' && (
            <div className="py-4 flex flex-col items-center justify-center gap-2.5 text-center">
              <div className="w-11 h-11 rounded-2xl bg-red-500/15 text-red-500 flex items-center justify-center">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Couldn&apos;t check for updates
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {result?.error || 'Please check your connection and try again.'}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-[#252B3B] flex items-center justify-end gap-2 bg-slate-50/70 dark:bg-[#111520]">
          {hasUpdate ? (
            <>
              <button
                type="button"
                disabled={installing}
                onClick={onCancel}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-200/70 dark:bg-[#1E2534] hover:bg-slate-200 dark:hover:bg-[#283144] disabled:opacity-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={installing}
                onClick={onUpdateNow}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 transition-colors shadow-sm"
              >
                <Download className="w-3.5 h-3.5" />
                {installing ? 'Updating...' : 'Update Now'}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={isChecking}
                onClick={onRefresh}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
                {isChecking ? 'Checking...' : 'Refresh for Updates'}
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-200/70 dark:bg-[#1E2534] hover:bg-slate-200 dark:hover:bg-[#283144] transition-colors"
              >
                Close
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
});
