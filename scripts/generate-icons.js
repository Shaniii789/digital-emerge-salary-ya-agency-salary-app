/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

async function generateIcons() {
  const publicDir = path.resolve(process.cwd(), 'public');
  const iconsDir = path.join(publicDir, 'icons');

  if (!fs.existsSync(iconsDir)) {
    fs.mkdirSync(iconsDir, { recursive: true });
  }

  const standardSvgPath = path.join(publicDir, 'icon.svg');
  if (!fs.existsSync(standardSvgPath)) {
    throw new Error('public/icon.svg not found!');
  }
  const standardSvg = fs.readFileSync(standardSvgPath);

  // 1. icon-512.png (512x512)
  await sharp(standardSvg)
    .resize(512, 512)
    .png()
    .toFile(path.join(iconsDir, 'icon-512.png'));
  console.log('✓ Generated public/icons/icon-512.png (512x512)');

  // 2. icon-192.png (192x192)
  await sharp(standardSvg)
    .resize(192, 192)
    .png()
    .toFile(path.join(iconsDir, 'icon-192.png'));
  console.log('✓ Generated public/icons/icon-192.png (192x192)');

  // 3. apple-touch-icon.png (180x180)
  await sharp(standardSvg)
    .resize(180, 180)
    .png()
    .toFile(path.join(publicDir, 'apple-touch-icon.png'));
  console.log('✓ Generated public/apple-touch-icon.png (180x180)');

  // 4. maskable SVG with full-bleed background and 76% safe-zone scaled icon
  const maskableSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="mBgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f172a" />
      <stop offset="50%" stop-color="#1e293b" />
      <stop offset="100%" stop-color="#090d16" />
    </linearGradient>
    <linearGradient id="mPrimaryGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#3b82f6" />
      <stop offset="100%" stop-color="#1d4ed8" />
    </linearGradient>
    <linearGradient id="mEmeraldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#10b981" />
      <stop offset="100%" stop-color="#059669" />
    </linearGradient>
    <linearGradient id="mAccentGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#38bdf8" />
      <stop offset="100%" stop-color="#0284c7" />
    </linearGradient>
    <filter id="mGlow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="8" stdDeviation="16" flood-color="#3b82f6" flood-opacity="0.35"/>
    </filter>
    <filter id="mCardShadow" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="12" stdDeviation="12" flood-color="#000000" flood-opacity="0.4"/>
    </filter>
  </defs>

  <!-- Full-bleed background with NO rounded corners (safe for Android mask shapes) -->
  <rect width="512" height="512" fill="url(#mBgGrad)" />

  <!-- Safe zone scaled inner group -->
  <g transform="translate(256, 256) scale(0.76) translate(-256, -256)">
    <!-- Back Wallet Flap / Base -->
    <rect x="96" y="148" width="320" height="224" rx="36" fill="url(#mPrimaryGrad)" filter="url(#mCardShadow)"/>
    
    <!-- Top Salary Currency Notes / Vouchers -->
    <path d="M140 148 V120 C140 106 152 94 166 94 H346 C360 94 372 106 372 120 V148 Z" fill="url(#mEmeraldGrad)" opacity="0.95"/>
    <line x1="170" y1="122" x2="342" y2="122" stroke="#ffffff" stroke-width="4" stroke-linecap="round" opacity="0.6"/>

    <!-- Front Wallet Body -->
    <rect x="96" y="176" width="320" height="216" rx="32" fill="#1e293b" stroke="#3b82f6" stroke-width="4"/>

    <!-- Wallet Fold Stitching Line -->
    <path d="M116 196 H396" stroke="#475569" stroke-width="3" stroke-dasharray="8 6"/>

    <!-- Emerge Dynamic Pulse Accent Badge -->
    <circle cx="210" cy="284" r="54" fill="#0f172a" stroke="#38bdf8" stroke-width="3"/>
    
    <!-- Emerge Growth / Energy Symbol -->
    <path d="M214 246 L194 284 H212 L206 322 L228 280 H210 Z" fill="#38bdf8"/>

    <!-- Secure Pocket Flap with Clasp -->
    <path d="M336 244 H416 V324 H336 C314 324 296 306 296 284 C296 262 314 244 336 244 Z" fill="url(#mPrimaryGrad)" filter="url(#mCardShadow)"/>
    <!-- Clasp Button -->
    <circle cx="342" cy="284" r="14" fill="#ffffff" />
    <circle cx="342" cy="284" r="6" fill="#1d4ed8" />

    <!-- Currency / Salary Badge -->
    <g transform="translate(140, 396)">
      <rect x="0" y="0" width="232" height="48" rx="24" fill="#0f172a" stroke="#10b981" stroke-width="2.5"/>
      <text x="116" y="31" font-family="system-ui, -apple-system, sans-serif" font-size="20" font-weight="800" fill="#10b981" text-anchor="middle" letter-spacing="1.5">PKR · SALARY</text>
    </g>
  </g>
</svg>
`;

  await sharp(Buffer.from(maskableSvg))
    .resize(512, 512)
    .png()
    .toFile(path.join(iconsDir, 'icon-maskable-512.png'));
  console.log('✓ Generated public/icons/icon-maskable-512.png (512x512)');
}

generateIcons().catch((err) => {
  console.error('Error generating icons:', err);
  process.exit(1);
});
