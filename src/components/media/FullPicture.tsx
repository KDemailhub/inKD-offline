import { useState } from 'react';
import { ResilientMediaImage } from './ResilientMediaImage';

/** Small pictures grow too, but not until they turn to mush. */
export const MOST_GROWTH = 3;

/** How wide a picture may stand so that it fills the screen without being cut or stretched. */
export function fullWidth(width: number, height: number, wide = 94, tall = 88): string {
  return `min(${wide}vw, calc(${tall}dvh * ${(width / height).toFixed(4)}), ${Math.round(width * MOST_GROWTH)}px)`;
}

type Props = Parameters<typeof ResilientMediaImage>[0] & { wide?: number; tall?: number };

/** An enlarged picture that uses the whole screen, however small the file is. */
export function FullPicture({ wide = 94, tall = 88, style, onLoad, className = '', ...props }: Props) {
  const [size, setSize] = useState<[number, number] | null>(null);
  return (
    <ResilientMediaImage
      {...props}
      className={`object-contain ${className}`}
      onLoad={(e) => { const i = e.currentTarget; if (i.naturalWidth) setSize([i.naturalWidth, i.naturalHeight]); onLoad?.(e); }}
      style={{ maxWidth: `${wide}vw`, maxHeight: `${tall}dvh`, ...(size && { width: fullWidth(size[0], size[1], wide, tall), height: 'auto' }), ...style }}
    />
  );
}
