import React, { useState } from 'react';
import { Check, Download, Laptop, Package, X } from 'lucide-react';
import { AppLang, TRANSLATIONS } from '../utils/i18n';
import { downloadWindowsElectronZip } from '../utils/windowsPackager';

interface WindowsExportModalProps {
  isOpen: boolean;
  isInstallable: boolean;
  isInstalled: boolean;
  lang: AppLang;
  onInstallPWA: () => Promise<boolean>;
  onClose: () => void;
}

export const WindowsExportModal: React.FC<WindowsExportModalProps> = ({
  isOpen,
  isInstallable,
  isInstalled,
  lang,
  onInstallPWA,
  onClose,
}) => {
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [zipDone, setZipDone] = useState(false);

  if (!isOpen) return null;

  const t = TRANSLATIONS[lang];

  const handleDownloadExePack = async () => {
    setDownloadingZip(true);
    try {
      await downloadWindowsElectronZip(window.location.origin);
      setZipDone(true);
      setTimeout(() => setZipDone(false), 3500);
    } finally {
      setDownloadingZip(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Windows .EXE"
    >
      <div className="w-full max-w-xl rounded-2xl border border-light/15 bg-card p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[20px] font-black text-foreground">
            {t.winModalTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="rounded-lg p-1.5 text-foreground/60 hover:bg-secondary hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div className="rounded-xl border border-light/10 bg-background p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="max-w-sm">
                <p className="flex items-center gap-2 text-[15px] font-black text-foreground">
                  <Laptop className="h-4 w-4 text-primary-bright" />
                  {t.winOpt1Title}
                </p>
                <p className="mt-1 text-[13px] text-foreground/65">
                  {t.winOpt1Desc}
                </p>
              </div>

              {isInstalled ? (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-harmony/40 bg-harmony/15 px-3 py-2 text-[13px] font-bold text-harmony-soft">
                  <Check className="h-4 w-4" />
                  {t.installedBadge}
                </span>
              ) : isInstallable ? (
                <button
                  type="button"
                  onClick={() => void onInstallPWA()}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[13px] font-black text-foreground hover:bg-primary-bright"
                >
                  <Download className="h-4 w-4" />
                  {t.winInstallBtn}
                </button>
              ) : (
                <span className="rounded-xl border border-light/10 bg-secondary px-3 py-2 text-[12px] font-semibold text-foreground/75">
                  {t.winInstallHint}
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-light/10 bg-background p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="max-w-sm">
                <p className="flex items-center gap-2 text-[15px] font-black text-foreground">
                  <Package className="h-4 w-4 text-harmony" />
                  {t.winOpt2Title}
                </p>
                <p className="mt-1 text-[13px] text-foreground/65">
                  {t.winOpt2Desc}
                </p>
              </div>

              <button
                type="button"
                disabled={downloadingZip}
                onClick={handleDownloadExePack}
                className="inline-flex items-center gap-2 rounded-xl bg-harmony px-4 py-2.5 text-[13px] font-black text-foreground hover:bg-harmony-dark disabled:opacity-50"
              >
                {zipDone ? <Check className="h-4 w-4" /> : <Download className="h-4 w-4" />}
                {downloadingZip ? t.packingBtn : zipDone ? t.downloadedZipBtn : t.winDownloadBtn}
              </button>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full rounded-xl bg-secondary py-3 text-[14px] font-black text-foreground hover:bg-accent"
        >
          {t.back}
        </button>
      </div>
    </div>
  );
};
