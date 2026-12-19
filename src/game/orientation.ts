import { useEffect, useRef, useState } from 'react';

export type DeviceClass = 'mobile' | 'tablet' | 'desktop';
export type TargetOrientation = 'portrait' | 'landscape';

interface OrientationState {
  deviceClass: DeviceClass;
  targetOrientation: TargetOrientation;
  isPortraitViewport: boolean;
  lockSupported: boolean;
  lockActive: boolean;
  /** True when a mobile phone is turned sideways and must be rotated back to portrait. */
  mustRotateToPortrait: boolean;
  /** True when a tablet is held in portrait while defaulting to landscape. */
  shouldSuggestLandscape: boolean;
}

interface NavigatorWithUAData extends Navigator {
  userAgentData?: {
    mobile?: boolean;
  };
}

interface ScreenOrientationWithLock {
  lock?: (orientation: 'portrait' | 'portrait-primary' | 'landscape' | 'landscape-primary') => Promise<void>;
  type?: string;
  addEventListener?: (type: string, listener: EventListener) => void;
  removeEventListener?: (type: string, listener: EventListener) => void;
}

function detectDeviceClass(): DeviceClass {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'desktop';
  }

  const ua = navigator.userAgent || '';
  const nav = navigator as NavigatorWithUAData;
  const maxTouchPoints = navigator.maxTouchPoints ?? 0;

  // Explicit tablets first so Android tablets / iPads are not misclassified as phones.
  const isIPad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1);
  const isAndroidTablet = /Android/i.test(ua) && !/Mobile/i.test(ua);
  const isOtherTablet = /Tablet|PlayBook|Silk|Kindle/i.test(ua);
  if (isIPad || isAndroidTablet || isOtherTablet) {
    return 'tablet';
  }

  // Explicit mobile phones (stable across portrait and landscape rotation).
  const isPhoneUA = /iPhone|iPod|Android.*Mobile|Windows Phone|BlackBerry|Opera Mini|IEMobile/i.test(ua);
  if (isPhoneUA || nav.userAgentData?.mobile === true) {
    return 'mobile';
  }

  // Hardware pointer + screen short-edge fallback (handles DevTools emulation too).
  const hasCoarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const shortScreenEdge = Math.min(
    window.screen?.width || window.innerWidth,
    window.screen?.height || window.innerHeight
  );

  if (hasCoarsePointer && shortScreenEdge <= 560) {
    return 'mobile';
  }
  if (hasCoarsePointer && shortScreenEdge > 560) {
    return 'tablet';
  }

  return 'desktop';
}

function readIsPortraitViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerHeight >= window.innerWidth;
}

function getScreenOrientationApi(): ScreenOrientationWithLock | null {
  if (typeof window === 'undefined' || !window.screen || !window.screen.orientation) {
    return null;
  }
  return window.screen.orientation as unknown as ScreenOrientationWithLock;
}

export function useDeviceOrientation(): OrientationState {
  const [deviceClass, setDeviceClass] = useState<DeviceClass>(() => detectDeviceClass());
  const [isPortraitViewport, setIsPortraitViewport] = useState<boolean>(() => readIsPortraitViewport());
  const [lockActive, setLockActive] = useState(false);
  const attemptedGestureLockRef = useRef(false);

  const targetOrientation: TargetOrientation = deviceClass === 'mobile' ? 'portrait' : 'landscape';
  const lockSupported = typeof getScreenOrientationApi()?.lock === 'function';

  useEffect(() => {
    const syncViewport = () => {
      setDeviceClass(detectDeviceClass());
      setIsPortraitViewport(readIsPortraitViewport());
    };

    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    const orientationApi = getScreenOrientationApi();
    orientationApi?.addEventListener?.('change', syncViewport);

    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      orientationApi?.removeEventListener?.('change', syncViewport);
    };
  }, []);

  useEffect(() => {
    let active = true;

    const tryLock = async () => {
      const orientationApi = getScreenOrientationApi();
      if (!orientationApi?.lock) {
        if (active) setLockActive(false);
        return;
      }

      const candidates: Array<'portrait' | 'portrait-primary' | 'landscape' | 'landscape-primary'> =
        targetOrientation === 'portrait'
          ? ['portrait-primary', 'portrait']
          : ['landscape-primary', 'landscape'];

      for (const mode of candidates) {
        try {
          await orientationApi.lock(mode);
          if (active) setLockActive(true);
          return;
        } catch {
          // Browsers reject lock() outside fullscreen / installed PWA or on desktop OSes.
        }
      }
      if (active) setLockActive(false);
    };

    void tryLock();

    // Retry once on the first user gesture for mobile browsers that gate lock() behind interaction.
    const onFirstGesture = () => {
      if (attemptedGestureLockRef.current) return;
      attemptedGestureLockRef.current = true;
      void tryLock();
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });

    return () => {
      active = false;
      window.removeEventListener('pointerdown', onFirstGesture);
    };
  }, [targetOrientation]);

  const mustRotateToPortrait = deviceClass === 'mobile' && !isPortraitViewport;
  const shouldSuggestLandscape = deviceClass === 'tablet' && isPortraitViewport;

  return {
    deviceClass,
    targetOrientation,
    isPortraitViewport,
    lockSupported,
    lockActive,
    mustRotateToPortrait,
    shouldSuggestLandscape,
  };
}
