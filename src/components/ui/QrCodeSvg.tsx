import { useMemo } from 'react';
import { buildQrSvgData } from '../../lib/qrCode';
import { cn } from '../../lib/cn';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  fgColor?: string;
  bgColor?: string;
  className?: string;
  label?: string;
}

export function QrCodeSvg({
  value,
  size = 188,
  fgColor = '#09090B',
  bgColor = '#FFFFFF',
  className,
  label = 'Classroom join QR code',
}: QrCodeSvgProps) {
  const qr = useMemo(() => buildQrSvgData(value, 2), [value]);

  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${qr.viewBoxSize} ${qr.viewBoxSize}`}
      shapeRendering="crispEdges"
      className={cn('block select-none', className)}
    >
      <rect
        x={0}
        y={0}
        width={qr.viewBoxSize}
        height={qr.viewBoxSize}
        fill={bgColor}
        rx={1}
      />
      <path d={qr.pathData} fill={fgColor} />
    </svg>
  );
}
