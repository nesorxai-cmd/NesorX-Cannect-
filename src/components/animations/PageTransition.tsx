import { type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { getPageTransitionVariants, type PageTransitionMode } from '../../animations/pageTransitions';
import { useReducedMotionPreference } from '../../animations/accessibility';

interface PageTransitionProps {
  children: ReactNode;
  mode?: PageTransitionMode;
  className?: string;
}

export function PageTransition({ children, mode = 'fade', className = '' }: PageTransitionProps) {
  const reducedMotion = useReducedMotionPreference();
  const variants = getPageTransitionVariants(mode, reducedMotion);

  return (
    <motion.div
      variants={variants}
      initial="initial"
      animate="animate"
      exit="exit"
      className={className}
    >
      {children}
    </motion.div>
  );
}
