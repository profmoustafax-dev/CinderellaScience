import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

/**
 * Observed Connectivity (EWMA) + Relative-Scoped SW Registration + Unit Offline Manager
 */
class OfflineManager {
  private ewmaSuccess = 1.0;
  private swReg: ServiceWorkerRegistration | null = null;

  public async registerServiceWorker(): Promise<void> {
    if (!('serviceWorker' in navigator)) return;
    // Never hold a stale Service Worker over Vite's dev server modules (.vite/deps)
    if (import.meta.env.DEV) {
      try {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(
            keys.filter((k) => k.startsWith('cinderella-shell')).map((k) => caches.delete(k))
          );
        }
      } catch {}
      return;
    }
    try {
      this.swReg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    } catch {
      // Preview sandbox or blocked SW — app still operates normally
    }
  }

  public async requestPersistentStorage(): Promise<boolean> {
    try {
      if (navigator.storage && navigator.storage.persist) {
        return await navigator.storage.persist();
      }
    } catch {}
    return false;
  }

  public recordFetchOutcome(ok: boolean, rttMs: number): void {
    const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
    const effectiveOk = ok && rttMs < 1500 && !conn?.saveData;
    this.ewmaSuccess = 0.7 * this.ewmaSuccess + 0.3 * (effectiveOk ? 1 : 0);
  }

  public isEffectivelyOnline(): boolean {
    return navigator.onLine && this.ewmaSuccess >= 0.4;
  }

  public async checkUrlsCached(urls: string[]): Promise<boolean> {
    if (!('caches' in window) || urls.length === 0) return false;
    try {
      for (const u of urls) {
        const hit = await caches.match(u);
        if (!hit) return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  public async cacheUnitForOffline(urls: string[], audioUrls: string[] = []): Promise<boolean> {
    if ('caches' in window) {
      const packCache = await caches.open('cinderella-packs-v4');
      for (const u of urls) {
        try {
          const res = await fetch(u);
          if (res.ok) await packCache.put(u, res);
        } catch {}
      }
      if (audioUrls.length > 0) {
        const audioCache = await caches.open('cinderella-audio-v4');
        for (const au of audioUrls) {
          try {
            const res = await fetch(au);
            if (res.ok) await audioCache.put(au, res);
          } catch {}
        }
      }
    }
    const ctrl = navigator.serviceWorker?.controller ?? this.swReg?.active;
    if (ctrl) {
      return new Promise((resolve) => {
        const ch = new MessageChannel();
        const timer = window.setTimeout(() => resolve(true), 4000);
        ch.port1.onmessage = () => {
          window.clearTimeout(timer);
          resolve(true);
        };
        ctrl.postMessage({ type: 'CACHE_UNIT', urls: [...urls, ...audioUrls] }, [ch.port2]);
      });
    }
    return true;
  }

  public async purgeAudioOnly(): Promise<boolean> {
    if ('caches' in window) {
      await caches.delete('cinderella-audio-v4');
      await caches.delete('cinderella-tts-v3');
      await caches.delete('cinderella-tts-v2');
      await caches.delete('cinderella-tts-v1');
      await caches.delete('cinderella-audio-v3');
      await caches.delete('cinderella-audio-v2');
      await caches.delete('cinderella-audio-v1');
    }
    const ctrl = navigator.serviceWorker?.controller ?? this.swReg?.active;
    if (ctrl) {
      ctrl.postMessage({ type: 'PURGE_AUDIO_ONLY' });
    }
    return true;
  }
}

export const offlineManager = new OfflineManager();
