import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { css, luma, mix, toHsl, fromHsl, type RGB } from '@/lib/space/glass';
import type { Tone } from '@/lib/space/walls';

/** Letters and the shade under them, in the colours of what is behind. */
function dressFor(tone: Tone | null) {
  const bright = !!tone && (tone.low + tone.high) / 2 > 0.32;
  if (!tone || luma(tone.mean) < 0.03) return { bright, ink: undefined, shade: [3, 6, 16] as RGB };
  const [h, s] = toHsl(tone.mean);
  return bright ? { bright, ink: css(fromHsl([h, Math.min(s, 0.5), 0.12])), shade: mix(tone.mean, [255, 255, 255], 0.72) } : { bright, ink: undefined, shade: fromHsl([h, Math.min(s, 0.6), 0.055]) };
}

export interface SpaceTitleText { key: string; kind: string; title: string; detail: string }

/** Names a course or topic planet as the camera settles on it, like a film title. */
export function SpaceTitle({ text, tone = null }: { text: SpaceTitleText | null; tone?: Tone | null }) {
  const { bright, ink, shade } = dressFor(tone);
  const reduce = useReducedMotion();
  const ease = [0.16, 1, 0.3, 1] as [number, number, number, number];
  const line = (delay: number) => reduce ? {} : {
    initial: { opacity: 0, y: 26, filter: 'blur(14px)' },
    animate: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.8, delay, ease } },
  };
  return (
    <AnimatePresence>
      {text && (
        <motion.div
          key={text.key}
          data-space-title="1"
          className="pointer-events-none absolute bottom-0 left-0 z-20 pb-[13vh] pl-[5vw] pr-[20vw] pt-[24vh] text-white"
          style={{ color: ink, background: `radial-gradient(120% 110% at 0% 100%, ${css(shade, bright ? 0.86 : 0.9)} 0%, ${css(shade, bright ? 0.7 : 0.72)} 34%, ${css(shade, 0.26)} 56%, ${css(shade, 0)} 76%)` }}
          exit={{ opacity: 0, transition: { duration: 0.22 } }}
        >
          <div className="max-w-[min(46vw,900px)]">
          <motion.p {...line(0)} className="mb-3 text-[clamp(14px,1.2vw,20px)] font-medium opacity-80">{text.kind}</motion.p>
          <motion.h2 {...line(0.08)} className="text-[clamp(32px,4.6vw,84px)] font-bold leading-[1.02] tracking-[-0.03em]">{text.title}</motion.h2>
          {text.detail && <motion.p {...line(0.18)} className="mt-4 text-[clamp(15px,1.35vw,24px)] opacity-75">{text.detail}</motion.p>}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
