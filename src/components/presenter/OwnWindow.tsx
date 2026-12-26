/**
 * A second window that belongs to this page. What it shows is drawn from here,
 * so it always agrees with the show, and the app does not run twice.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { shouldIgnoreShortcut } from '@/lib/keyboard';

interface Props {
  address: string;
  name: string;
  features: string;
  onClosed: () => void;
  /** The window could not be opened. */
  onRefused?: () => void;
  onKey?: (e: KeyboardEvent) => void;
  children: ReactNode;
}

export function OwnWindow({ address, name, features, onClosed, onRefused, onKey, children }: Props) {
  const [place, setPlace] = useState<HTMLElement | null>(null);
  const told = useRef({ onClosed, onRefused, onKey });
  told.current = { onClosed, onRefused, onKey };

  useEffect(() => {
    const w = window.open(address, name, features);
    if (!w) { told.current.onRefused?.(); told.current.onClosed(); return; }
    let ready = false;
    const copies = new Map<Node, Node>();
    const dress = (doc: Document) => {
      const root = document.documentElement;
      // The app's colours hang on these: light or dark, and the chosen theme.
      for (const [from, to] of [[root, doc.documentElement], [document.body, doc.body]]) {
        for (const a of from.attributes) if (/^(class|style|lang|dir|data-)/.test(a.name) && to.getAttribute(a.name) !== a.value) to.setAttribute(a.name, a.value);
      }
      for (const n of document.head.querySelectorAll('style, link[rel="stylesheet"]')) {
        if (copies.has(n)) continue;
        const copy = doc.importNode(n, true);
        copies.set(n, copy);
        doc.head.appendChild(copy);
      }
    };
    // Parts of the app bring their styles only when they are first used.
    const styles = new MutationObserver(() => { if (ready && !w.closed) dress(w.document); });
    const look = window.setInterval(() => {
      if (w.closed) { window.clearInterval(look); setPlace(null); told.current.onClosed(); return; }
      if (ready) return;
      try {
        const spot = w.location.pathname === address && w.document.readyState !== 'loading' ? w.document.getElementById('screen') : null;
        if (!spot) return;
        ready = true;
        dress(w.document);
        styles.observe(document.head, { childList: true });
        styles.observe(document.documentElement, { attributes: true });
        w.addEventListener('keydown', (e) => { if (!shouldIgnoreShortcut(e, w.document)) told.current.onKey?.(e); });
        w.focus();
        setPlace(spot);
      } catch { /* still on its way */ }
    }, 120);
    const leave = () => w.close();
    window.addEventListener('pagehide', leave);
    return () => { window.clearInterval(look); styles.disconnect(); window.removeEventListener('pagehide', leave); w.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return place ? createPortal(children, place) : null;
}
