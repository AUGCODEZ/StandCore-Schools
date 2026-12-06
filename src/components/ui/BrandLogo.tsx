import { cn } from '../../lib/cn';

type BrandLogoSize = 'xs' | 'sm' | 'md' | 'lg';

interface BrandLogoProps {
  size?: BrandLogoSize;
  className?: string;
}

const SIZE_CLASSES: Record<BrandLogoSize, string> = {
  xs: 'h-6 w-6',
  sm: 'h-7 w-7',
  md: 'h-9 w-9',
  lg: 'h-11 w-11',
};

/**
 * Official StandCore Schools logo rendered from the original squircle asset
 * with strict aspect-ratio preservation and theme-adaptive edge contrast.
 */
export function BrandLogo({ size = 'sm', className }: BrandLogoProps) {
  return (
    <img
      src="/standcore-logo.png"
      alt="StandCore Schools logo"
      decoding="async"
      draggable={false}
      className={cn(
        'aspect-square shrink-0 select-none object-contain drop-shadow-[0_1px_2px_rgba(9,9,11,0.16)] dark:drop-shadow-[0_0_1px_rgba(255,255,255,0.28)]',
        SIZE_CLASSES[size],
        className,
      )}
    />
  );
}
