import { useReducedMotionPreference } from '../../animations/accessibility';

interface FloatingElementsProps {
  className?: string;
}

export function FloatingElements({ className = '' }: FloatingElementsProps) {
  const reducedMotion = useReducedMotionPreference();

  return (
    <div aria-hidden="true" className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}>
      <div
        className={`absolute -top-32 right-[-10%] h-[420px] w-[420px] rounded-full opacity-25 blur-3xl ${
          reducedMotion ? '' : 'animate-nx-aurora'
        }`}
        style={{
          background: 'radial-gradient(circle, rgba(79, 70, 229,0.34) 0%, rgba(79, 70, 229,0) 68%)',
        }}
      />
      <div
        className="absolute -bottom-40 left-[-12%] h-[360px] w-[360px] rounded-full opacity-15 blur-3xl"
        style={{
          background: 'radial-gradient(circle, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0) 70%)',
        }}
      />
      <div className="nx-grid-bg absolute inset-0 opacity-60" />
    </div>
  );
}
