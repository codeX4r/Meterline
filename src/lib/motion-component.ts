import { motion } from 'motion/react';
import type { ElementType } from 'react';

const customMotionComponents = new WeakMap<Exclude<ElementType, string>, typeof motion.div>();

export function getMotionComponent(component: ElementType): typeof motion.div {
  if (typeof component === 'string') {
    return motion[component as keyof typeof motion] as typeof motion.div;
  }

  const existing = customMotionComponents.get(component);
  if (existing) return existing;

  const animated = motion.create(component) as typeof motion.div;
  customMotionComponents.set(component, animated);
  return animated;
}
