import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Network } from '@capacitor/network';
import { StatusBar, Style } from '@capacitor/status-bar';

export async function triggerHapticTap(): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    if ('vibrate' in navigator) {
      navigator.vibrate(15);
    }
    return;
  }
  try {
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    // No-op if device disables haptics
  }
}

export async function syncNativeStatusBar(darkTheme: boolean): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setStyle({ style: darkTheme ? Style.Dark : Style.Light });
    await StatusBar.setBackgroundColor({ color: darkTheme ? '#050B18' : '#F8FAFC' });
  } catch {
    // Ignore on platforms where status bar styling is unsupported
  }
}

export async function checkDeviceOnline(): Promise<boolean> {
  try {
    const status = await Network.getStatus();
    return status.connected;
  } catch {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  }
}

export function subscribeNetworkChanges(
  onChange: (connected: boolean) => void
): () => void {
  let active = true;
  let removeNativeListener: (() => void) | undefined;

  void Network.addListener('networkStatusChange', (status) => {
    if (active) onChange(status.connected);
  })
    .then((handle) => {
      removeNativeListener = () => {
        void handle.remove();
      };
    })
    .catch(() => {
      // Web fallback handled below
    });

  const handleOnline = () => {
    if (active) onChange(true);
  };
  const handleOffline = () => {
    if (active) onChange(false);
  };

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  return () => {
    active = false;
    removeNativeListener?.();
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
  };
}
