// Tests which home-screen tip fits which browser (step U10).
import { describe, expect, it } from 'vitest';
import { installHintKind } from './install-hint.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Testphone) Chrome/130.0 Mobile';
const DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0';

describe('installHintKind', () => {
  it('shows the iOS tip for an iPhone in a Safari tab', () => {
    expect(
      installHintKind({ standalone: false, displayStandalone: false, userAgent: IPHONE }),
    ).toBe('ios');
  });

  it('shows nothing for an iPhone started from the home screen', () => {
    expect(
      installHintKind({ standalone: true, displayStandalone: true, userAgent: IPHONE }),
    ).toBeUndefined();
  });

  it('shows the Android tip for Android in a browser tab', () => {
    expect(
      installHintKind({ standalone: undefined, displayStandalone: false, userAgent: ANDROID }),
    ).toBe('android');
  });

  it('shows nothing for an installed app on Android', () => {
    expect(
      installHintKind({ standalone: undefined, displayStandalone: true, userAgent: ANDROID }),
    ).toBeUndefined();
  });

  it('shows nothing on a computer', () => {
    expect(
      installHintKind({ standalone: undefined, displayStandalone: false, userAgent: DESKTOP }),
    ).toBeUndefined();
  });
});
