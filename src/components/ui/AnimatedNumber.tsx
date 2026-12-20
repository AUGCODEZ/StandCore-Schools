import { useEffect, useState } from 'react';
import { animate, useReducedMotion } from 'framer-motion';
import { MOTION_EASE } from '../../lib/motion';

const animatedValueCache = new Map<string, number>();

interface AnimatedNumberProps {
  value: string | number;
  animationKey?: string;
}

export function AnimatedNumber({ value, animationKey }: AnimatedNumberProps) {
  const prefersReducedMotion = useReducedMotion();
  const stringValue = String(value);
  const isPureInteger = /^\d+$/.test(stringValue.trim());
  const target = isPureInteger ? Number.parseInt(stringValue.trim(), 10) : null;

  const [displayValue, setDisplayValue] = useState<number>(() => {
    if (target === null) return 0;
    if (animationKey && animatedValueCache.has(animationKey)) {
      return animatedValueCache.get(animationKey) ?? target;
    }
    return target;
  });

  useEffect(() => {
    if (target === null) {
      return;
    }

    const previous = animationKey ? animatedValueCache.get(animationKey) : undefined;

    if (prefersReducedMotion || previous === target) {
      setDisplayValue(target);
      if (animationKey) {
        animatedValueCache.set(animationKey, target);
      }
      return;
    }

    const startValue = previous !== undefined ? previous : 0;
    if (animationKey) {
      animatedValueCache.set(animationKey, target);
    }

    const controls = animate(startValue, target, {
      duration: 0.4,
      ease: MOTION_EASE,
      onUpdate: (latest) => {
        setDisplayValue(Math.round(latest));
      },
      onComplete: () => {
        setDisplayValue(target);
      },
    });

    return () => controls.stop();
  }, [animationKey, target, prefersReducedMotion]);

  if (target === null) {
    return <span className="tabular-nums">{value}</span>;
  }

  return <span className="tabular-nums">{displayValue}</span>;
}
