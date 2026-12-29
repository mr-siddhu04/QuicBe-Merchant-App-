import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

// Lightweight module-level pub/sub so API calls on Android/iOS can report
// transient offline/online transitions without native NetInfo crashes in Expo Snack.
const listeners = new Set();
let nativeOnlineState = true;

export function reportNetworkFailure() {
  if (nativeOnlineState) {
    nativeOnlineState = false;
    listeners.forEach((cb) => cb(false));
  }
}

export function reportNetworkSuccess() {
  if (!nativeOnlineState) {
    nativeOnlineState = true;
    listeners.forEach((cb) => cb(true));
  }
}

function getInitialOnline() {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine;
  }
  return nativeOnlineState;
}

export default function useNetworkStatus() {
  const [isOnline, setIsOnline] = useState(getInitialOnline);

  useEffect(() => {
    const handleNativeChange = (nextOnline) => {
      setIsOnline(nextOnline);
    };
    listeners.add(handleNativeChange);

    if (
      Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      typeof window.addEventListener === 'function'
    ) {
      const handleOnline = () => {
        nativeOnlineState = true;
        setIsOnline(true);
      };
      const handleOffline = () => {
        nativeOnlineState = false;
        setIsOnline(false);
      };
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);

      return () => {
        listeners.delete(handleNativeChange);
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      };
    }

    return () => {
      listeners.delete(handleNativeChange);
    };
  }, []);

  return { isOnline, reportNetworkFailure, reportNetworkSuccess };
}
