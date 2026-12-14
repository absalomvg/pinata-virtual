/**
 * Keeps the mobile screen awake while the player is holding the virtual stick,
 * using the standard Screen Wake Lock API (supported on iOS Safari 16.4+ & Android Chrome over HTTPS)
 * with automatic re-acquisition when the tab returns to foreground.
 */
export class ScreenWakeLockManager {
  private sentinel: WakeLockSentinel | null = null;
  private wanted = false;
  private onStateChange?: (active: boolean) => void;

  constructor(onStateChange?: (active: boolean) => void) {
    this.onStateChange = onStateChange;
  }

  async enable(): Promise<boolean> {
    this.wanted = true;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibility);
    }
    return this.acquire();
  }

  async disable(): Promise<void> {
    this.wanted = false;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibility);
    }
    if (this.sentinel && !this.sentinel.released) {
      try {
        await this.sentinel.release();
      } catch {
        // ignore
      }
    }
    this.sentinel = null;
    this.onStateChange?.(false);
  }

  private handleVisibility = (): void => {
    if (this.wanted && document.visibilityState === 'visible') {
      void this.acquire();
    }
  };

  private async acquire(): Promise<boolean> {
    if (!this.wanted || typeof navigator === 'undefined') return false;
    if (this.sentinel && !this.sentinel.released) {
      this.onStateChange?.(true);
      return true;
    }

    if (!('wakeLock' in navigator) || !navigator.wakeLock?.request) {
      this.onStateChange?.(false);
      return false;
    }

    try {
      const sentinel = await navigator.wakeLock.request('screen');
      this.sentinel = sentinel;
      this.onStateChange?.(true);
      sentinel.addEventListener('release', () => {
        if (this.sentinel === sentinel) {
          this.sentinel = null;
          this.onStateChange?.(false);
        }
      });
      return true;
    } catch {
      this.onStateChange?.(false);
      return false;
    }
  }
}
