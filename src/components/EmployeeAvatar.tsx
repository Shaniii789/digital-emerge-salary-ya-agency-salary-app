/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';

interface EmployeeAvatarProps {
  name: string;
  photoUrl?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  color?: string;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<EmployeeAvatarProps['size']>, string> = {
  sm: 'w-10 h-10 text-xs',
  md: 'w-14 h-14 text-base',
  lg: 'w-20 h-20 text-xl',
  xl: 'w-24 h-24 sm:w-28 sm:h-28 text-2xl sm:text-3xl',
};

function getInitials(name: string): string {
  const parts = (name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'EM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const EmployeeAvatar: React.FC<EmployeeAvatarProps> = ({
  name,
  photoUrl,
  size = 'md',
  color,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photoUrl]);

  const cleanUrl = (photoUrl || '').trim();
  const showImage = Boolean(cleanUrl) && !imgFailed;
  const fallbackBg = color && /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#1e293b';

  return (
    <div
      className={`relative shrink-0 rounded-2xl overflow-hidden flex items-center justify-center font-semibold text-white select-none border border-slate-200 dark:border-slate-700 ${SIZE_CLASSES[size]} ${className}`}
      style={!showImage ? { backgroundColor: fallbackBg } : undefined}
      aria-label={name}
    >
      {showImage ? (
        <img
          src={cleanUrl}
          alt={name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <span>{getInitials(name)}</span>
      )}
    </div>
  );
};

export const ACCEPTED_IMAGE_TYPES = 'image/jpeg,image/png,image/webp';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_EXTENSION_REGEX = /\.(jpe?g|png|webp)$/i;

/**
 * Checks whether a picked file is a supported JPG, JPEG, PNG, or WebP image.
 * Includes a filename extension fallback because some Android gallery pickers omit `file.type`.
 */
export function isSupportedProfileImage(file: File | null | undefined): boolean {
  if (!file) return false;
  const mime = (file.type || '').trim().toLowerCase();
  if (mime) {
    return ALLOWED_MIME_TYPES.has(mime);
  }
  return ALLOWED_EXTENSION_REGEX.test(file.name || '');
}

/**
 * Converts a base64 data URL (from compressProfilePhoto) into a Blob for Firebase Storage uploads.
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const header = parts[0] || '';
  const base64 = parts[1] || '';
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

/**
 * Compresses an uploaded image file (JPG, JPEG, PNG, or WebP) to a compact square JPEG data URL (~15–65 KB)
 * suitable for uploading to Firebase Storage and safe as a Firestore fallback if Storage rules are not enabled.
 */
export async function compressProfilePhoto(file: File, maxSize = 280): Promise<string> {
  if (!isSupportedProfileImage(file)) {
    throw new Error('Please choose a JPG, JPEG, PNG, or WebP image.');
  }
  if (file.size === 0) {
    throw new Error('The selected image file is empty. Please try another photo.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Image is too large. Please pick an image smaller than 15 MB.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image on this device.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      if (!result) {
        reject(new Error('Could not read image data. Please select another photo.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode this image. Please try a JPG or PNG photo.'));
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = maxSize;
          canvas.height = maxSize;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Image processing is unavailable in this browser.'));
            return;
          }
          // Fill white background so transparent PNG/WebP images look clean as JPEG
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, maxSize, maxSize);

          // Center-crop square
          const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
          const sx = ((img.naturalWidth || img.width) - side) / 2;
          const sy = ((img.naturalHeight || img.height) - side) / 2;
          ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSize, maxSize);

          let dataUrl = canvas.toDataURL('image/jpeg', 0.8);
          if (dataUrl.length > 95000) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.65);
          }
          if (dataUrl.length > 140000) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.5);
          }
          resolve(dataUrl);
        } catch {
          reject(new Error('Failed to process the selected image. Please try another photo.'));
        }
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}
