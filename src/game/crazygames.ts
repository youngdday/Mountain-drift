interface CrazyGamesSDK {
  init: () => Promise<void>;
  game?: {
    gameplayStart?: () => void;
    gameplayStop?: () => void;
    happytime?: () => void;
  };
  ad?: {
    requestAd?: (
      type: 'midgame' | 'rewarded',
      callbacks?: {
        adStarted?: () => void;
        adFinished?: () => void;
        adError?: (error?: unknown) => void;
      },
    ) => void;
  };
  data?: {
    getItem?: (key: string) => string | null;
    setItem?: (key: string, value: string) => void;
  };
}

declare global {
  interface Window {
    CrazyGames?: {
      SDK?: CrazyGamesSDK;
    };
  }
}

let sdkRef: CrazyGamesSDK | null = null;
let initPromise: Promise<boolean> | null = null;
let activeOnCrazyGames = false;

function isCrazyGamesHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return (
    host.includes('crazygames.') ||
    host.includes('1001juegos.') ||
    document.referrer.includes('crazygames.') ||
    Boolean(window.CrazyGames?.SDK)
  );
}

export function initCrazyGamesSDK(): Promise<boolean> {
  if (initPromise) return initPromise;
  initPromise = new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve(false);
      return;
    }

    const finalize = async () => {
      try {
        const sdk = window.CrazyGames?.SDK;
        if (!sdk || typeof sdk.init !== 'function') {
          resolve(false);
          return;
        }
        await sdk.init();
        sdkRef = sdk;
        activeOnCrazyGames = true;
        resolve(true);
      } catch {
        resolve(false);
      }
    };

    if (window.CrazyGames?.SDK) {
      void finalize();
      return;
    }

    // Only inject external SDK script when hosted inside CrazyGames (avoids unnecessary requests elsewhere)
    if (!isCrazyGamesHost()) {
      resolve(false);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
    script.async = true;
    script.onload = () => void finalize();
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
  return initPromise;
}

export function isCrazyGamesAvailable(): boolean {
  return activeOnCrazyGames && sdkRef !== null;
}

export function cgGameplayStart(): void {
  try {
    sdkRef?.game?.gameplayStart?.();
  } catch {
    // noop
  }
}

export function cgGameplayStop(): void {
  try {
    sdkRef?.game?.gameplayStop?.();
  } catch {
    // noop
  }
}

export function cgHappyTime(): void {
  try {
    sdkRef?.game?.happytime?.();
  } catch {
    // noop
  }
}

export function cgRequestRewardedAd(callbacks: {
  onStart?: () => void;
  onReward: () => void;
  onError?: () => void;
  onFinish?: () => void;
}): void {
  if (!sdkRef?.ad?.requestAd) {
    callbacks.onError?.();
    return;
  }
  try {
    sdkRef.ad.requestAd('rewarded', {
      adStarted: () => {
        callbacks.onStart?.();
      },
      adFinished: () => {
        callbacks.onReward();
        callbacks.onFinish?.();
      },
      adError: () => {
        callbacks.onError?.();
        callbacks.onFinish?.();
      },
    });
  } catch {
    callbacks.onError?.();
    callbacks.onFinish?.();
  }
}

export function cgDataGet(key: string): string | null {
  try {
    return sdkRef?.data?.getItem?.(key) ?? null;
  } catch {
    return null;
  }
}

export function cgDataSet(key: string, value: string): void {
  try {
    sdkRef?.data?.setItem?.(key, value);
  } catch {
    // noop
  }
}
