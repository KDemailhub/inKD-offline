/**
 * Lists marked `data-keep-place="name"` open where they were left, also after
 * switching to another module and back. The place is kept until the app closes.
 */
const places = new Map<string, number>();

export function installKeepPlace(): () => void {
  const scrollerOf = (el: Element) => (el.querySelector<HTMLElement>(':scope > [data-radix-scroll-area-viewport]') ?? (el as HTMLElement));
  const nameOf = (target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) return null;
    const own = target.hasAttribute('data-keep-place') ? target : target.hasAttribute('data-radix-scroll-area-viewport') ? target.parentElement : null;
    return own?.getAttribute('data-keep-place') || null;
  };
  const known = new Map<Element, string>();
  let returning: { el: HTMLElement; top: number; until: number }[] = [];
  let raf = 0;

  /** Content arrives in steps, so keep trying briefly until it is long enough. */
  const settle = () => {
    const now = performance.now();
    returning = returning.filter((r) => {
      if (!r.el.isConnected || now > r.until) return false;
      r.el.scrollTop = r.top;
      return Math.abs(r.el.scrollTop - r.top) > 1;
    });
    raf = returning.length ? requestAnimationFrame(settle) : 0;
  };
  const look = () => {
    document.querySelectorAll('[data-keep-place]').forEach((host) => {
      const name = host.getAttribute('data-keep-place') || '';
      if (known.get(host) === name) return;
      known.set(host, name);
      const el = scrollerOf(host);
      const top = places.get(name);
      if (top) { returning.push({ el, top, until: performance.now() + 2500 }); if (!raf) raf = requestAnimationFrame(settle); }
      else if (el.scrollTop) el.scrollTop = 0;
    });
    known.forEach((_, host) => { if (!host.isConnected) known.delete(host); });
  };
  const scrolled = (e: Event) => {
    const name = nameOf(e.target);
    if (name && !returning.some((r) => r.el === e.target)) places.set(name, (e.target as HTMLElement).scrollTop);
  };
  /** The person scrolls while a list is still returning to its place: they win. */
  const wheel = () => { returning = []; };
  const watch = new MutationObserver(look);
  watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-keep-place'] });
  document.addEventListener('scroll', scrolled, { passive: true, capture: true });
  document.addEventListener('wheel', wheel, { passive: true });
  look();
  return () => {
    watch.disconnect();
    cancelAnimationFrame(raf);
    document.removeEventListener('scroll', scrolled, { capture: true });
    document.removeEventListener('wheel', wheel);
  };
}
