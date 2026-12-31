import React, { useEffect, useState } from 'react';
import { Cloud, CloudDownload, CloudUpload, LogIn, LogOut, Trophy, X } from 'lucide-react';
import { User } from 'firebase/auth';
import { t } from '../data/i18n';
import { fetchLeaderboard } from '../firebase/storage';
import { Language, LeaderboardEntry } from '../types/game';

interface CloudModalProps {
  language: Language;
  user: User | null;
  statusMsg: string;
  onSignIn: () => void;
  onSignOut: () => void;
  onSaveCloud: () => void;
  onLoadCloud: () => void;
  onClose: () => void;
}

export const CloudModal: React.FC<CloudModalProps> = ({
  language,
  user,
  statusMsg,
  onSignIn,
  onSignOut,
  onSaveCloud,
  onLoadCloud,
  onClose,
}) => {
  const [board, setBoard] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchLeaderboard()
      .then((rows) => {
        if (active) setBoard(rows);
      })
      .catch(() => {
        if (active) setErr('Leaderboard unavailable offline.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, statusMsg]);

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#040914]/92 p-2.5 sm:p-5">
      <div className="sim-panel flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-sky-400/25 bg-gradient-to-r from-[#0e2246] via-[#133267] to-[#0e2246] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5">
            <Cloud className="h-5 w-5 text-sky-400" />
            <h2 className="font-display text-lg font-extrabold tracking-wide text-white">{t(language, 'saveCloud')}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg bg-[#0b1b36] p-2 text-slate-300 hover:bg-slate-700 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="modal-scroll min-h-0 flex-1 space-y-4 p-4 sm:p-5">
          {/* Account & Cloud Save Controls */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            {user ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-white">{user.displayName || 'Driver'}</div>
                  <div className="text-xs text-slate-400">{user.email}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={onSaveCloud}
                    className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                  >
                    <CloudUpload className="h-3.5 w-3.5" />
                    {t(language, 'saveNow')}
                  </button>
                  <button
                    onClick={onLoadCloud}
                    className="flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-500"
                  >
                    <CloudDownload className="h-3.5 w-3.5" />
                    {t(language, 'loadSave')}
                  </button>
                  <button
                    onClick={onSignOut}
                    className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    {t(language, 'signOut')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-300">
                  Sign in with Google to sync your progress across devices and appear on the leaderboard.
                  Local saves always work offline.
                </p>
                <button
                  onClick={onSignIn}
                  className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                >
                  <LogIn className="h-4 w-4" />
                  {t(language, 'signInGoogle')}
                </button>
              </div>
            )}
            {statusMsg && (
              <div className="mt-2.5 rounded-lg bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-emerald-300">
                {statusMsg}
              </div>
            )}
          </div>

          {/* Public Leaderboard */}
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-extrabold text-amber-400">
              <Trophy className="h-4 w-4" />
              {t(language, 'leaderboard')}
            </div>
            {loading ? (
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 text-center text-xs text-slate-400">
                Loading leaderboard...
              </div>
            ) : err ? (
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 text-center text-xs text-amber-300">
                {err}
              </div>
            ) : board.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 text-center text-xs text-slate-400">
                Complete a delivery and save to cloud to become #1 on the Manikganj leaderboard!
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Driver</th>
                      <th className="px-3 py-2 text-right">Deliveries</th>
                      <th className="px-3 py-2 text-right">km</th>
                      <th className="px-3 py-2 text-right">৳ Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 bg-slate-900/70">
                    {board.map((row, idx) => (
                      <tr key={row.id} className="text-slate-200">
                        <td className="px-3 py-2 font-bold text-amber-400">{idx + 1}</td>
                        <td className="px-3 py-2 font-semibold">{row.displayName}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{row.deliveries}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{row.distanceKm.toFixed(1)}</td>
                        <td className="px-3 py-2 text-right font-semibold text-emerald-400 tabular-nums">
                          ৳{row.moneyBdt.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
