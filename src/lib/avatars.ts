import avatarCharacter1 from '../assets/images/avatar_character_1_1797514795127.jpg';
import avatarCharacter2 from '../assets/images/avatar_character_2_1797514795028.jpg';
import avatarCharacter3 from '../assets/images/avatar_character_3_1797514798522.jpg';
import avatarCharacter4 from '../assets/images/avatar_character_4_1797514795701.jpg';
import avatarCharacter5 from '../assets/images/avatar_character_5_1797514793729.jpg';
import avatarCharacter6 from '../assets/images/avatar_character_6_1797514796488.jpg';

export interface IllustratedAvatarPreset {
  id: string;
  token: string;
  label: string;
  src: string;
  bgClass: string;
  needsSlightZoom?: boolean;
}

/**
 * Built-in illustrated character avatars.
 * Stored in Firestore `photoURL` as `/api/avatars/preset-1`..`/api/avatars/preset-6`
 * so they satisfy existing Firestore photoURL rules cleanly while rendering locally
 * from bundled Vite assets with zero network delay.
 */
export const ILLUSTRATED_AVATAR_PRESETS: IllustratedAvatarPreset[] = [
  {
    id: 'preset-1',
    token: '/api/avatars/preset-1',
    label: 'Tunde',
    src: avatarCharacter1,
    bgClass: 'bg-[#EDE9FE]',
  },
  {
    id: 'preset-2',
    token: '/api/avatars/preset-2',
    label: 'Amara',
    src: avatarCharacter2,
    bgClass: 'bg-[#D1FAE5]',
  },
  {
    id: 'preset-3',
    token: '/api/avatars/preset-3',
    label: 'Kofi',
    src: avatarCharacter3,
    bgClass: 'bg-[#FFEDD5]',
  },
  {
    id: 'preset-4',
    token: '/api/avatars/preset-4',
    label: 'Zainab',
    src: avatarCharacter4,
    bgClass: 'bg-[#E0F2FE]',
    needsSlightZoom: true,
  },
  {
    id: 'preset-5',
    token: '/api/avatars/preset-5',
    label: 'Chidi',
    src: avatarCharacter5,
    bgClass: 'bg-[#FEF3C7]',
  },
  {
    id: 'preset-6',
    token: '/api/avatars/preset-6',
    label: 'Nia',
    src: avatarCharacter6,
    bgClass: 'bg-[#CCFBF1]',
    needsSlightZoom: true,
  },
];

const PRESET_BY_TOKEN = new Map<string, IllustratedAvatarPreset>(
  ILLUSTRATED_AVATAR_PRESETS.map((p) => [p.token, p])
);

export function findIllustratedAvatarPreset(photoURL?: string | null): IllustratedAvatarPreset | null {
  if (!photoURL) return null;
  const clean = photoURL.trim().split('?')[0];
  return PRESET_BY_TOKEN.get(clean) || null;
}

export function isPresetAvatarUrl(photoURL?: string | null): boolean {
  return Boolean(findIllustratedAvatarPreset(photoURL));
}

export function getDefaultAvatarForSeed(seed?: string | null): IllustratedAvatarPreset {
  const clean = (seed || 'twele-user').trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  return ILLUSTRATED_AVATAR_PRESETS[hash % ILLUSTRATED_AVATAR_PRESETS.length];
}
