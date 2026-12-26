import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { shell, type ScreenInfo } from '@/lib/presenter/shell';

const AUTO = 'inkd.presenter.screen.auto';
const autoOn = () => { try { return localStorage.getItem(AUTO) !== '0'; } catch { return true; } };

export interface ScreenControl {
  open: boolean;
  toggle: () => void;
  close: () => void;
  /** Screens of this laptop; null in a plain browser. */
  info: ScreenInfo | null;
  swap: () => void;
  auto: boolean;
  setAuto: (on: boolean) => void;
  /** Time since the talk began; it goes on while the window is closed. */
  clock: { read: () => number; running: boolean; toggle: () => void; restart: () => void };
}

/**
 * The presenter's own window: whether it is open, and how long the talk has
 * been going. It opens by itself when a second screen is connected.
 */
export function usePresenterScreen(enabled: boolean): ScreenControl {
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<ScreenInfo | null>(null);
  const [auto, setAutoState] = useState(autoOn);
  const [running, setRunning] = useState(true);
  const time = useRef({ kept: 0, since: Date.now() });

  useEffect(() => {
    const s = shell();
    if (!enabled || !s) return;
    let gone = false;
    s.presenting(true);
    void s.screens().then((i) => {
      if (gone) return;
      setInfo(i);
      if (i.count > 1 && autoOn()) setOpen(true);
    }).catch(() => {});
    const off = s.onScreens((i) => setInfo(i));
    return () => { gone = true; off(); s.presenting(false); };
  }, [enabled]);

  const toggle = useCallback(() => setOpen((v) => !v), []);
  const close = useCallback(() => setOpen(false), []);
  const swap = useCallback(() => { void shell()?.swapScreens().then(setInfo).catch(() => {}); }, []);
  const setAuto = useCallback((on: boolean) => {
    setAutoState(on);
    try { localStorage.setItem(AUTO, on ? '1' : '0'); } catch { /* lasts for this session only */ }
  }, []);
  const clock = useMemo(() => ({
    running,
    read: () => time.current.kept + (running ? Date.now() - time.current.since : 0),
    toggle: () => {
      if (running) time.current.kept += Date.now() - time.current.since;
      time.current.since = Date.now();
      setRunning(!running);
    },
    restart: () => { time.current = { kept: 0, since: Date.now() }; setRunning(true); },
  }), [running]);

  return useMemo(() => ({ open: enabled && open, toggle, close, info, swap, auto, setAuto, clock }), [enabled, open, toggle, close, info, swap, auto, setAuto, clock]);
}
