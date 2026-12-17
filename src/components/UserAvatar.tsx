import { useEffect, useState } from 'react';
import {
  findIllustratedAvatarPreset,
  getDefaultAvatarForSeed,
} from '../lib/avatars';

interface UserAvatarProps {
  photoURL?: string | null;
  seed?: string | null;
  displayName?: string | null;
  className?: string;
  imgClassName?: string;
}

export function UserAvatar({
  photoURL,
  seed,
  displayName,
  className = 'w-9 h-9 rounded-full',
  imgClassName = '',
}: UserAvatarProps) {
  const [customFailed, setCustomFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  useEffect(() => {
    setCustomFailed(false);
  }, [photoURL]);

  const preset = findIllustratedAvatarPreset(photoURL);
  const defaultPreset = getDefaultAvatarForSeed(seed || displayName || 'twele-user');
  const hasCustomUrl = Boolean(photoURL && !preset && !customFailed);

  const activePreset = preset || defaultPreset;
  const resolvedSrc = hasCustomUrl ? (photoURL as string) : activePreset.src;
  const altText = displayName ? `${displayName} avatar` : 'User avatar';
  const zoomClass = !hasCustomUrl && activePreset.needsSlightZoom ? 'scale-[1.06]' : '';

  const initials = (displayName || seed || 'T')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('')
    .slice(0, 2) || 'T';

  return (
    <div
      className={`relative overflow-hidden shrink-0 flex items-center justify-center ${activePreset.bgClass} ${className}`}
    >
      {!fallbackFailed ? (
        <img
          src={resolvedSrc}
          alt={altText}
          referrerPolicy="no-referrer"
          onError={() => {
            if (hasCustomUrl) {
              setCustomFailed(true);
            } else {
              setFallbackFailed(true);
            }
          }}
          className={`w-full h-full object-cover ${zoomClass} ${imgClassName}`}
        />
      ) : (
        <span className="text-xs font-bold text-[#6D28D9] select-none">{initials}</span>
      )}
    </div>
  );
}
