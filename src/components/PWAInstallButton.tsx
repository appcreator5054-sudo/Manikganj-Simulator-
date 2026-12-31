import React, { useState } from 'react';
import { Download, Smartphone, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

const isNativeAndroidApk = () =>
  typeof window !== 'undefined' && window.location.hostname === 'appassets.androidplatform.net';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isNativeAndroidApk()) return null;

  const apkLink = (
    <a
      href="./downloads/ManikganjSimulator.apk"
      download="ManikganjSimulator.apk"
      className={`flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/20 font-bold text-amber-200 transition hover:bg-amber-500/30 ${
        compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-sm'
      }`}
    >
      <Smartphone className="h-4 w-4 shrink-0" />
      Download APK
    </a>
  );

  if (isInstalled) {
    return apkLink;
  }

  if (isInstallable) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => void install()}
          className={`flex items-center justify-center gap-2 rounded-xl bg-emerald-600 font-bold text-white transition hover:bg-emerald-500 ${
            compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-sm'
          }`}
        >
          <Download className="h-4 w-4" />
          Install App
        </button>
        {apkLink}
      </div>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-2 rounded-xl border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700"
        >
          <Download className="h-3.5 w-3.5" />
          Install on iOS
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-5 text-white shadow-2xl">
              <h3 className="text-lg font-bold text-amber-400">Add to Home Screen</h3>
              <p className="mt-2 text-sm text-slate-300">
                1. Tap the <strong>Share</strong> button in Safari.<br />
                2. Select <strong>Add to Home Screen</strong> to play offline fullscreen.
              </p>
              <button
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-xl bg-amber-500 py-2 text-sm font-bold text-slate-950"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return apkLink;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div className="fixed top-3 left-1/2 z-50 -translate-x-1/2 flex items-center gap-2 rounded-full bg-amber-600 px-3 py-1 text-xs font-bold text-white shadow-lg">
      <WifiOff className="h-3.5 w-3.5" />
      Offline Mode — Built-in Manikganj Map Active
    </div>
  );
};
