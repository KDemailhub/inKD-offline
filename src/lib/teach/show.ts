import { create } from 'zustand';

/** How far each page has been opened up in the show that is running now. */
interface Show {
  on: boolean;
  done: Record<string, number>;
  start: () => void;
  stop: () => void;
  set: (pageId: string, n: number) => void;
}
export const useShow = create<Show>((set) => ({
  on: false,
  done: {},
  start: () => set({ on: true, done: {} }),
  stop: () => set({ on: false, done: {} }),
  set: (id, n) => set((s) => (s.done[id] === n ? s : { done: { ...s.done, [id]: n } })),
}));
