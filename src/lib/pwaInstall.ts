export type InstallPlatform = 'android' | 'ios' | 'desktop';

export interface InstallGuide {
  platform: InstallPlatform;
  title: string;
  subtitle: string;
  steps: string[];
}

export function detectInstallPlatform(userAgent: string): InstallPlatform {
  const ua = (userAgent || '').toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) {
    return 'ios';
  }
  if (/android/.test(ua)) {
    return 'android';
  }
  return 'desktop';
}

export function isStandaloneDisplayMode(
  matchMediaStandalone: boolean,
  navigatorStandalone?: boolean
): boolean {
  return Boolean(matchMediaStandalone || navigatorStandalone === true);
}

export function getInstallGuide(
  platform: InstallPlatform,
  hasNativePrompt: boolean
): InstallGuide {
  if (platform === 'ios') {
    return {
      platform: 'ios',
      title: 'Save TweleSMS on iPhone / iPad',
      subtitle: 'Add TweleSMS to your Home Screen in Safari for an app-like experience.',
      steps: [
        'Open this page in Safari if you are inside another app.',
        'Tap the Share button at the bottom (or top) of Safari.',
        'Scroll down and tap "Add to Home Screen", then tap Add.',
      ],
    };
  }

  if (platform === 'android') {
    return {
      platform: 'android',
      title: 'Add TweleSMS to Home Screen',
      subtitle: hasNativePrompt
        ? 'Tap Install Now below, or save directly from Chrome.'
        : 'Install TweleSMS straight from Google Chrome in 3 quick taps.',
      steps: [
        'Tap the three-dot menu (⋮) in the top-right corner of Chrome.',
        'Tap "Add to Home screen" or "Install app".',
        'Confirm by tapping "Install" or "Add" to place TweleSMS on your Home Screen.',
      ],
    };
  }

  return {
    platform: 'desktop',
    title: 'Install TweleSMS App',
    subtitle: hasNativePrompt
      ? 'Click Install Now below to save TweleSMS as a desktop app.'
      : 'Save TweleSMS to your desktop or launcher from Chrome or Edge.',
    steps: [
      'Look for the Install icon in the right side of the browser address bar.',
      'Or open the browser menu (⋮) → Cast, save, and share → Install page as app.',
      'Click "Install" to launch TweleSMS in its own window.',
    ],
  };
}
