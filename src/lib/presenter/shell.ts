/** What the desktop window offers to the page (electron/preload.cjs). Absent in a plain browser. */
export interface ScreenInfo { count: number; spread: boolean }
interface Shell {
  screens(): Promise<ScreenInfo>;
  swapScreens(): Promise<ScreenInfo>;
  presenting(on: boolean): void;
  onScreens(cb: (s: ScreenInfo) => void): () => void;
}
export const shell = (): Shell | null => (window as unknown as { inkdShell?: Shell }).inkdShell ?? null;
