'use client';
import { cn } from '@/lib/utils';
import { SpringOptions, useSpring, useTransform } from 'motion/react';
import { useEffect } from 'react';
import { getMotionComponent } from '@/lib/motion-component';

export type AnimatedNumberProps = {
  value: number;
  className?: string;
  springOptions?: SpringOptions;
  as?: React.ElementType;
};

export function AnimatedNumber({
  value,
  className,
  springOptions,
  as = 'span',
}: AnimatedNumberProps) {
  const MotionComponent = getMotionComponent(as);

  const spring = useSpring(value, springOptions);
  const display = useTransform(spring, (current) =>
    Math.round(current).toLocaleString()
  );

  useEffect(() => {
    spring.set(value);
  }, [spring, value]);

  return (
    // eslint-disable-next-line react-hooks/static-components -- The lookup returns a stable wrapper for each element type.
    <MotionComponent className={cn('tabular-nums', className)}>
      {display}
    </MotionComponent>
  );
}
