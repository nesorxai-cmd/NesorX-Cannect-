import { motion } from 'framer-motion';
import { splitWords, getTextRevealDelay } from '../../animations/textAnimations';
import { useReducedMotionPreference } from '../../animations/accessibility';
import { ANIMATION_CONFIG } from '../../animations/animationConfig';

interface TextRevealProps {
  text: string;
  mode?: 'word' | 'line';
  className?: string;
  as?: 'h1' | 'h2' | 'h3' | 'p' | 'span';
}

export function TextReveal({
  text,
  mode = 'word',
  className = '',
  as: Tag = 'h2',
}: TextRevealProps) {
  const reducedMotion = useReducedMotionPreference();

  if (reducedMotion || mode === 'line') {
    return (
      <Tag className={className} style={{ textWrap: 'balance' }}>
        {text}
      </Tag>
    );
  }

  const words = splitWords(text);

  return (
    <Tag className={className} aria-label={text} style={{ textWrap: 'balance' }}>
      {words.map((word, idx) => (
        <span key={`${word}-${idx}`} className="inline-block overflow-hidden align-bottom mr-[0.26em]">
          <motion.span
            className="inline-block"
            initial={{ y: '105%', opacity: 0 }}
            whileInView={{ y: '0%', opacity: 1 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{
              duration: ANIMATION_CONFIG.timings.textReveal / 1000,
              delay: getTextRevealDelay(idx, 'word'),
              ease: ANIMATION_CONFIG.easings.easeOutExpo,
            }}
          >
            {word}
          </motion.span>
        </span>
      ))}
    </Tag>
  );
}
