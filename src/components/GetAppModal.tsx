import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, X } from 'lucide-react';
import { getInstallGuide, type InstallPlatform } from '../lib/pwaInstall';

interface GetAppModalProps {
  isOpen: boolean;
  isInstallable: boolean;
  isInstalled: boolean;
  detectedPlatform: InstallPlatform;
  onInstallPrompt: () => Promise<boolean>;
  onClose: () => void;
}

const PLATFORM_TABS: Array<{ id: InstallPlatform; label: string }> = [
  { id: 'android', label: 'Android Chrome' },
  { id: 'ios', label: 'iPhone / iPad' },
  { id: 'desktop', label: 'Desktop' },
];

export function GetAppModal({
  isOpen,
  isInstallable,
  isInstalled,
  detectedPlatform,
  onInstallPrompt,
  onClose,
}: GetAppModalProps) {
  const [selectedPlatform, setSelectedPlatform] = useState<InstallPlatform>(detectedPlatform);
  const [isPrompting, setIsPrompting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSelectedPlatform(detectedPlatform);
    }
  }, [isOpen, detectedPlatform]);

  if (!isOpen) return null;

  const guide = getInstallGuide(selectedPlatform, isInstallable);

  const handleInstallClick = async () => {
    setIsPrompting(true);
    try {
      const accepted = await onInstallPrompt();
      if (accepted) {
        onClose();
      }
    } finally {
      setIsPrompting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="get-app-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md bg-white border border-purple-100 rounded-3xl shadow-2xl overflow-hidden">
        <div className="bg-gradient-to-br from-[#7C3AED] via-[#6D28D9] to-[#4C1D95] px-5 py-4 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl overflow-hidden bg-[#5B21B6] border border-white/20 shrink-0 shadow-md">
              <img
                src="/assets/aistudio/IMG_6170_bc7a24d5.jpeg"
                alt="TweleSMS app icon"
                className="w-full h-full object-cover object-[50%_46%] scale-[1.08]"
              />
            </div>
            <div className="min-w-0">
              <h2
                id="get-app-modal-title"
                className="text-base font-bold font-display truncate"
              >
                Get TweleSMS App
              </h2>
              <p className="text-[11px] text-purple-100 truncate">
                Save to your Home Screen for quick access
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close install guide"
            className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {isInstalled ? (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-sm font-bold text-emerald-950">
                  TweleSMS App is Installed
                </div>
                <p className="text-xs text-emerald-800 leading-relaxed">
                  You are already using the installed app version from your Home Screen.
                </p>
              </div>
            </div>
          ) : (
            <>
              {isInstallable && (
                <button
                  type="button"
                  disabled={isPrompting}
                  onClick={() => void handleInstallClick()}
                  className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-[#7C3AED] to-[#E11D74] hover:opacity-95 text-white text-sm font-bold shadow-md shadow-purple-500/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-opacity"
                >
                  <Download className="w-4 h-4" />
                  <span>{isPrompting ? 'Opening Install Prompt...' : 'Install App Now'}</span>
                </button>
              )}

              {/* Platform Switcher */}
              <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-2xl">
                {PLATFORM_TABS.map((tab) => {
                  const active = selectedPlatform === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSelectedPlatform(tab.id)}
                      className={`py-2 px-2 rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-[#7C3AED] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  {selectedPlatform === 'ios' ? (
                    <Share className="w-4 h-4 text-[#E11D74] shrink-0" />
                  ) : (
                    <Smartphone className="w-4 h-4 text-[#7C3AED] shrink-0" />
                  )}
                  <h3 className="text-sm font-bold text-slate-900">{guide.title}</h3>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{guide.subtitle}</p>

                <ol className="space-y-2 pt-1">
                  {guide.steps.map((step, index) => (
                    <li
                      key={step}
                      className="flex items-start gap-2.5 bg-slate-50 border border-slate-100 rounded-2xl px-3.5 py-2.5"
                    >
                      <span className="w-5 h-5 rounded-full bg-[#F5F3FF] text-[#7C3AED] text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {index + 1}
                      </span>
                      <span className="text-xs text-slate-700 leading-relaxed">{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
