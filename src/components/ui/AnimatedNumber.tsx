import { useEffect, useState } from 'react';
import { animate, useReducedMotion } from 'framer-motion';
import { MOTION_EASE } from '../../lib/motion';

interface AnimatedNumberProps {
  value: string | number;
}

export function AnimatedNumber({ value }: AnimatedNumberProps) {
  const prefersReducedMotion = useReducedMotion();
  const stringValue = String(value);
  const isPureInteger = /^\d+$/.test(stringValue.trim());
  const target = isPureInteger ? Number.parseInt(stringValue.trim(), 10) : null;

  const [displayValue, setDisplayValue] = useState<number>(target ?? 0);

  useEffect(() => {
    if (target === null) {
      return;
    }
    if (prefersReducedMotion) {
      setDisplayValue(target);
      return;
    }

    const controls = animate(0, target, {
      duration: 0.55,
      ease: MOTION_EASE,
      onUpdate: (latest) => {
        setDisplayValue(Math.round(latest));
      },
    });

    return () => controls.stop();
  }, [target, prefersReducedMotion]);

  if (target === null) {
    return <>{value}</>;
  }

  return <span className="tabular-nums">{displayValue}</span>;
}
