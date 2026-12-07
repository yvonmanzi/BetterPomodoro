import { useCallback, useEffect, useState } from 'react';
import {
  loadAppData,
  sendBackgroundMessage,
  subscribeAppData,
} from './storage';
import { getRemainingMs, isTimerExpired } from './timerLogic';
import type { AppData } from './types';

export function useAppData() {
  const [data, setData] = useState<AppData | null>(null);
  const [now, setNow] = useState<number>(() => Date.now());

  const refresh = useCallback(async () => {
    const loaded = await loadAppData();
    setData(loaded);
  }, []);

  useEffect(() => {
    let active = true;

    const init = async () => {
      await sendBackgroundMessage({ type: 'TIMER_SYNC' });
      const loaded = await loadAppData();
      if (active) setData(loaded);
    };

    void init();

    const unsubscribe = subscribeAppData(() => {
      void refresh();
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [refresh]);

  // Smooth visual clock while a timer is running; never authoritative (background worker owns completion)
  const isRunning = data?.timerState.status === 'running';
  const endsAt = data?.timerState.endsAt ?? null;

  useEffect(() => {
    if (!isRunning) return;
    setNow(Date.now());
    const id = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (endsAt !== null && current >= endsAt) {
        void sendBackgroundMessage({ type: 'TIMER_SYNC' }).then(() => refresh());
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [isRunning, endsAt, refresh]);

  const remainingMs = data ? getRemainingMs(data.timerState, now) : 0;

  useEffect(() => {
    if (data && isTimerExpired(data.timerState, now)) {
      void sendBackgroundMessage({ type: 'TIMER_SYNC' }).then(() => refresh());
    }
  }, [data, now, refresh]);

  return { data, remainingMs, refresh };
}
