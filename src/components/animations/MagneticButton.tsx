import { useRef, useState, type ReactNode, type MouseEvent } from 'react';
import { motion } from 'framer-motion';
import { computeMagneticOffset } from '../../animations/hoverAnimations';
import { isTouchViewport, useReducedMotionPreference } from '../../animations/accessibility';
import { ANIMATION_CONFIG } from '../../animations/animationConfig';

interface MagneticButtonProps {
  children: ReactNode;
  className?: string;
  onClick?: (e: MouseEvent<HTMLElement>) => void;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  ariaLabel?: string;
  as?: 'button' | 'span';
}

export function MagneticButton({
  children,
  className = '',
  onClick,
  type = 'button',
  disabled = false,
  ariaLabel,
  as = 'button',
}: MagneticButtonProps) {
  const ref = useRef<HTMLButtonElement & HTMLSpanElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const reducedMotion = useReducedMotionPreference();

  const handleMouseMove = (e: MouseEvent<HTMLElement>) => {
    if (reducedMotion || disabled || isTouchViewport() || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    setOffset(computeMagneticOffset(e.clientX, e.clientY, rect, 0.22, 8));
  };

  const handleMouseLeave = () => {
    setOffset({ x: 0, y: 0 });
  };

  if (as === 'span') {
    return (
      <motion.span
        ref={ref}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        animate={{ x: offset.x, y: offset.y }}
        whileTap={disabled ? undefined : { scale: 0.97 }}
        transition={ANIMATION_CONFIG.easings.springControlled}
        className={className}
      >
        {children}
      </motion.span>
    );
  }

  return (
    <motion.button
      ref={ref}
      type={type}
      disabled={disabled}
      aria-label={ariaLabel}
      onClick={onClick}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      animate={{ x: offset.x, y: offset.y }}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={ANIMATION_CONFIG.easings.springControlled}
      className={className}
    >
      {children}
    </motion.button>
  );
}
