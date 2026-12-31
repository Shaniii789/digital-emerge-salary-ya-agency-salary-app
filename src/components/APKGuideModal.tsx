/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  X,
  Smartphone,
  CheckCircle2,
  Copy,
  Terminal,
  Download,
  AlertCircle,
  FileCode,
} from 'lucide-react';

interface APKGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const APKGuideModal: React.FC<APKGuideModalProps> = ({ isOpen, onClose }) => {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  if (!isOpen) return null;

  const copyToClipboard = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const steps = [
    {
      title: 'Step 1: Install Capacitor Android Dependencies',
      desc: 'Add the Capacitor native runtime and Android platform tooling to the project:',
      code: 'npm install @capacitor/core\nnpm install -D @capacitor/cli @capacitor/android',
    },
    {
      title: 'Step 2: Build the Production Web Assets',
      desc: 'Compile the optimized Vite application bundle into the "dist" directory:',
      code: 'npm run build',
    },
    {
      title: 'Step 3: Add the Android Native Platform Project',
      desc: 'Initialize the Android Studio native project directory (created using capacitor.config.ts):',
      code: 'npx cap add android',
    },
    {
      title: 'Step 4: Sync Web Assets to Android Project',
      desc: 'Whenever you change code, run sync to update the Android wrapper:',
      code: 'npx cap sync android',
    },
    {
      title: 'Step 5: Open in Android Studio & Generate APK',
      desc: 'Open the project in Android Studio to build, test on phone, or create release APK:',
      code: 'npx cap open android',
    },
    {
      title: 'Step 6: Release APK Signing with Keytool & Android Studio',
      desc: 'In Android Studio menu:\n1. Click "Build" > "Generate Signed Bundle / APK..."\n2. Select "APK" and click Next.\n3. Create a new keystore (des-release-key.jks) or use existing.\n4. Select both "V1 (Jar Signature)" and "V2 (Full APK Signature)".\n5. Click "Finish". Android Studio outputs app-release.apk ready for direct Android installation.',
      code: '# Or sign manually with apksigner command:\napksigner sign --ks release-keystore.jks --out des-signed.apk app-release-unsigned.apk',
    },
  ];

  const [activeGuideTab, setActiveGuideTab] = useState<'pwabuilder' | 'capacitor'>('pwabuilder');

  const pwabuilderSteps = [
    {
      title: 'Step 1: Open PWABuilder',
      desc: 'Navigate to the official Microsoft PWA packaging platform:',
      code: 'https://www.pwabuilder.com',
    },
    {
      title: 'Step 2: Enter Published App URL',
      desc: 'Enter your live Digital Emerge Salary web address and click "Start". PWABuilder will automatically validate the manifest, service worker, and verified PNG icons:',
      code: typeof window !== 'undefined' ? window.location.origin : 'https://ais-pre-fjmknhcvd7jcf7hgvfrxt6-961745061928.asia-east1.run.app',
    },
    {
      title: 'Step 3: Verification Check (100% Ready)',
      desc: 'PWABuilder checks:\n✓ Manifest found at /manifest.webmanifest\n✓ Application ID: digital-emerge-salary\n✓ 192x192 PNG: /icons/icon-192.png\n✓ 512x512 PNG: /icons/icon-512.png\n✓ 512x512 Maskable PNG: /icons/icon-maskable-512.png\n✓ Service worker: Registered and caching offline assets',
      code: '# Verified Manifest:\n/manifest.webmanifest\n# Verified Icons:\n/icons/icon-192.png\n/icons/icon-512.png\n/icons/icon-maskable-512.png',
    },
    {
      title: 'Step 4: Package Android APK / TWA',
      desc: 'Click "Package for Stores" > "Android". Select "APK" for direct installation or "Signed AAB" for Google Play. Digital Asset Links is active for package "studio.ai.digital_emerge_salary.twa" to eliminate the browser address bar:',
      code: 'Package Name: studio.ai.digital_emerge_salary.twa\nAssetLinks: /.well-known/assetlinks.json\nSHA-256: 5F:F9:7D:FC:22:C4:90:E2:18:EB:A2:76:DE:AD:0B:A9:77:0D:80:A2:B7:94:A6:49:49:BD:8B:D4:83:FF:29:0C',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="relative w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-800 text-slate-100 p-6 shadow-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-950 border border-emerald-700/60 flex items-center justify-center text-emerald-400">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                Android Packaging & APK Build Guide
              </h2>
              <p className="text-xs text-slate-400">
                Packaging "Digital Emerge Salary" with PWABuilder or Capacitor
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selector */}
        <div className="flex gap-2 mt-4 p-1 bg-slate-950 rounded-xl border border-slate-800">
          <button
            onClick={() => setActiveGuideTab('pwabuilder')}
            className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
              activeGuideTab === 'pwabuilder'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Option A: PWABuilder (Fastest, 1-Click APK)
          </button>
          <button
            onClick={() => setActiveGuideTab('capacitor')}
            className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
              activeGuideTab === 'capacitor'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Option B: Capacitor & Android Studio
          </button>
        </div>

        {/* Status Callout */}
        <div className="mt-3 p-3 rounded-xl bg-emerald-950/40 border border-emerald-800/60 text-xs text-emerald-200 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <strong>PWABuilder & TWA Ready:</strong> Digital Asset Links is active at{' '}
            <code className="text-emerald-300 font-mono">/.well-known/assetlinks.json</code> with application package{' '}
            <code className="text-emerald-300 font-mono">studio.ai.digital_emerge_salary.twa</code>.
          </div>
        </div>

        {/* Steps List */}
        <div className="mt-4 space-y-4 overflow-y-auto pr-1 flex-1">
          {(activeGuideTab === 'pwabuilder' ? pwabuilderSteps : steps).map((step, idx) => (
            <div key={idx} className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/60">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-200">{step.title}</h4>
                <button
                  onClick={() => copyToClipboard(step.code, idx)}
                  className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-white px-2 py-0.5 rounded bg-slate-700/60 hover:bg-slate-700 transition-colors"
                >
                  {copiedIndex === idx ? (
                    <>
                      <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                      <span className="text-emerald-400">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 whitespace-pre-line">{step.desc}</p>
              <pre className="mt-2 p-2.5 rounded-lg bg-slate-950 text-emerald-400 font-mono text-[11px] overflow-x-auto border border-slate-900">
                {step.code}
              </pre>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="mt-4 pt-3 border-t border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors"
          >
            Got it, Close Guide
          </button>
        </div>
      </div>
    </div>
  );
};
