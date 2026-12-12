import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectInstallPlatform,
  getInstallGuide,
  isStandaloneDisplayMode,
} from './pwaInstall';

test('detectInstallPlatform identifies iOS, Android, and desktop user agents', () => {
  assert.equal(
    detectInstallPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15'
    ),
    'ios'
  );
  assert.equal(
    detectInstallPlatform(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile'
    ),
    'android'
  );
  assert.equal(
    detectInstallPlatform(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124.0.0.0'
    ),
    'desktop'
  );
});

test('isStandaloneDisplayMode detects installed standalone contexts', () => {
  assert.equal(isStandaloneDisplayMode(true, false), true);
  assert.equal(isStandaloneDisplayMode(false, true), true);
  assert.equal(isStandaloneDisplayMode(false, false), false);
  assert.equal(isStandaloneDisplayMode(false, undefined), false);
});

test('getInstallGuide returns Chrome Add to Home Screen steps for Android', () => {
  const manual = getInstallGuide('android', false);
  assert.equal(manual.platform, 'android');
  assert.equal(manual.steps.length, 3);
  assert.ok(manual.steps.some((step) => step.includes('Add to Home screen')));

  const promptReady = getInstallGuide('android', true);
  assert.ok(promptReady.subtitle.includes('Install Now'));
});

test('getInstallGuide returns Safari Add to Home Screen steps for iOS', () => {
  const iosGuide = getInstallGuide('ios', false);
  assert.equal(iosGuide.platform, 'ios');
  assert.ok(iosGuide.steps.some((step) => step.includes('Add to Home Screen')));
});
