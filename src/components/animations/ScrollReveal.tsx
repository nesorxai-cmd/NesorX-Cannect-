import { type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { createRevealVariants, type RevealDirection } from '../../animations/animationPresets';
import { useReducedMotionPreference } from '../../animations/accessibility';

interface ScrollRevealProps {
  children: ReactNode;
  direction?: RevealDirection;
  delay?: number;
  durationMs?: number;
  once?: boolean;
  className?: string;
}

export function ScrollReveal({
  children,
  direction = 'up',
  delay = 0,
  durationMs = 600,
  once = true,
  className = '',
}: ScrollRevealProps) {
  const reducedMotion = useReducedMotionPreference();
  const variants = createRevealVariants(direction, reducedMotion, durationMs);

  return (
    <motion.div
      variants={variants}
      initial="hidden"
      whileInView="visible"
      viewport={{ once, amount: 0.12 }}
      transition={{ delay: reducedMotion ? 0 : delay }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
