import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  RefreshCw,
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
  const [logoSrc, setLogoSrc] = useState('/logo.png');
  const latest = result?.latest;
  const hasUpdate = status === 'update-available' && Boolean(latest);
  const isChecking = status === 'checking';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-[90] bg-black/65 backdrop-blur-[3px] flex items-center justify-center p-4"
      onMouseDown={() => {
        if (!installing) onCancel();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-[420px] bg-th-surface text-th-fg border border-th-border rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.45)] th-card overflow-hidden flex flex-col max-h-[86vh]"
      >
        {/* Subtle accent hairline when an update is ready */}
        {hasUpdate && (
          <div className="h-[2px] w-full bg-th-accent" />
        )}

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-th-header text-th-header-fg border-b border-th-header-border">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-th-surface border border-th-border flex items-center justify-center shrink-0 overflow-hidden">
              {status === 'offline' ? (
                <WifiOff className="w-4 h-4 text-th-accent" />
              ) : status === 'error' ? (
                <AlertCircle className="w-4 h-4 text-red-500" />
              ) : isChecking ? (
                <RefreshCw className="w-4 h-4 text-th-accent animate-spin" />
              ) : (
                <img
                  src={logoSrc}
                  alt="W Board"
                  onError={() => {
                    if (logoSrc !== '/logo.svg') setLogoSrc('/logo.svg');
                  }}
                  className="w-6 h-6 rounded-md object-contain"
                />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[15px] font-semibold text-th-header-fg leading-tight">
                {hasUpdate
                  ? 'Update Available'
                  : mode === 'settings'
                    ? 'Updates'
                    : 'W Board Updates'}
              </h2>
              <div className="flex items-center gap-1.5 text-[11px] font-sans tabular-nums text-th-header-muted mt-0.5">
                {hasUpdate && latest ? (
                  <>
                    <span>v{currentVersion}</span>
                    <ArrowRight className="w-3 h-3" />
                    <span className="font-semibold text-th-header-fg">
                      v{latest.version}
                    </span>
                  </>
                ) : (
                  <span>v{currentVersion}</span>
                )}
              </div>
            </div>
          </div>

          {!installing && (
            <button
              type="button"
              onClick={onCancel}
              aria-label="Close update dialog"
              className="p-1.5 rounded-lg text-th-header-muted hover:text-th-header-fg hover:bg-th-header-hover transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="px-5 py-4 overflow-y-auto space-y-4 text-xs">
          {isChecking && (
            <div className="py-7 flex flex-col items-center justify-center gap-2.5 text-center">
              <RefreshCw className="w-5 h-5 text-th-accent animate-spin" />
              <p className="text-[13px] font-medium text-th-fg">
                Checking for updates...
              </p>
            </div>
          )}

          {!isChecking && hasUpdate && latest && (
            <>
              {latest.summary && (
                <p className="text-[13px] text-th-fg-2 leading-relaxed">
                  {latest.summary}
                </p>
              )}

              {latest.features.length > 0 && (
                <div className="space-y-2 pt-3 border-t border-th-border">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-th-muted">
                    What&apos;s New
                  </div>
                  <ul className="space-y-2 text-[12.5px] text-th-fg">
                    {latest.features.map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                        <Check className="w-3.5 h-3.5 text-th-accent shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {latest.fixes.length > 0 && (
                <div className="space-y-2 pt-3 border-t border-th-border">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-th-muted">
                    Fixes
                  </div>
                  <ul className="space-y-2 text-[12.5px] text-th-fg-2">
                    {latest.fixes.map((fix, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                        <Wrench className="w-3 h-3 text-th-accent-2 shrink-0 mt-1" />
                        <span>{fix}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {installing && progress && (
                <div className="space-y-2 rounded-xl bg-th-surface-2 border border-th-border p-3.5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-th-fg">
                    <span className="truncate pr-2">{progress.message}</span>
                    <span className="font-sans tabular-nums font-semibold text-th-fg shrink-0">
                      {progress.percent}%
                      {progress.totalBytes
                        ? ` · ${formatBytes(progress.receivedBytes)} / ${formatBytes(progress.totalBytes)}`
                        : ''}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-th-border overflow-hidden">
                    <div
                      className="h-full rounded-full bg-th-accent transition-all duration-200"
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
            </>
          )}

          {!isChecking && status === 'up-to-date' && (
            <div className="py-6 flex flex-col items-center justify-center gap-2.5 text-center">
              <div className="w-10 h-10 rounded-xl bg-th-active text-th-accent flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="space-y-0.5">
                <p className="text-[14px] font-semibold text-th-fg">
                  Up to date
                </p>
                <p className="text-[11px] font-sans tabular-nums text-th-muted">
                  v{currentVersion}
                  {result?.checkedAt ? ` · Checked ${formatCheckedTime(result.checkedAt)}` : ''}
                </p>
              </div>
            </div>
          )}

          {!isChecking && status === 'offline' && (
            <div className="py-6 flex flex-col items-center justify-center gap-2.5 text-center">
              <div className="w-10 h-10 rounded-xl bg-th-active text-th-accent flex items-center justify-center">
                <WifiOff className="w-5 h-5" />
              </div>
              <div className="space-y-0.5">
                <p className="text-[14px] font-semibold text-th-fg">
                  Offline
                </p>
                <p className="text-[11px] text-th-muted">
                  Connect to the internet to check for updates.
                </p>
              </div>
            </div>
          )}

          {!isChecking && status === 'not-configured' && (
            <div className="py-5 flex flex-col items-center justify-center gap-2.5 text-center">
              <div className="w-10 h-10 rounded-xl bg-th-active text-th-accent flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="space-y-0.5">
                <p className="text-[14px] font-semibold text-th-fg">
                  Up to date
                </p>
                <p className="text-[11px] font-sans tabular-nums text-th-muted">
                  v{currentVersion}
                </p>
              </div>
            </div>
          )}

          {!isChecking && status === 'error' && (
            <div className="py-5 flex flex-col items-center justify-center gap-2.5 text-center">
              <div className="w-10 h-10 rounded-xl bg-red-500/12 text-red-500 flex items-center justify-center">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="space-y-0.5">
                <p className="text-[14px] font-semibold text-th-fg">
                  Update check failed
                </p>
                <p className="text-[11px] text-th-muted">
                  {result?.error || 'Check your connection and try again.'}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-th-border flex items-center justify-end gap-2 bg-th-bg/70">
          {hasUpdate ? (
            <>
              <button
                type="button"
                disabled={installing}
                onClick={onCancel}
                className="px-3.5 py-2 rounded-lg text-xs text-th-fg-2 bg-th-surface-2 hover:bg-th-hover border border-th-border/60 disabled:opacity-50 whitespace-nowrap transition-colors"
              >
                Later
              </button>
              <button
                type="button"
                disabled={installing}
                onClick={onUpdateNow}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs text-th-accent-fg bg-th-accent hover:bg-th-accent-hover disabled:opacity-60 whitespace-nowrap transition-colors shadow-sm th-btn-pop"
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
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs text-th-accent-fg bg-th-accent hover:bg-th-accent-hover disabled:opacity-60 whitespace-nowrap transition-colors th-btn-pop"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
                {isChecking ? 'Checking...' : 'Check Again'}
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="px-3.5 py-2 rounded-lg text-xs text-th-fg-2 bg-th-surface-2 hover:bg-th-hover border border-th-border/60 whitespace-nowrap transition-colors"
              >
                Close
              </button>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
});
