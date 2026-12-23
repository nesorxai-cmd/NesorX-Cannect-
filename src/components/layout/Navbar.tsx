import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Menu, X } from 'lucide-react';
import { LogoMark } from '../ui/LogoMark';
import { useApp } from '../../contexts/AppContext';
import { bindScrollProgressBar } from '../../animations/scrollAnimations';

const NAV_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/services', label: 'Services' },
  { to: '/nfc-products', label: 'NFC Shop' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/samples', label: 'Samples' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
];

export function Navbar() {
  const { user } = useApp();
  const location = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const progressRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!progressRef.current) return;
    return bindScrollProgressBar(progressRef.current);
  }, [location.pathname]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const primaryCtaTarget = user
    ? user.role === 'admin' || user.role === 'super_admin'
      ? '/admin'
      : '/dashboard'
    : '/login';
  const primaryCtaLabel = user
    ? user.role === 'admin' || user.role === 'super_admin'
      ? 'Admin Console'
      : 'Dashboard'
    : 'Sign In';

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-colors duration-200 ${
        scrolled
          ? 'border-zinc-200 bg-white/95 backdrop-blur-md dark:border-white/10 dark:bg-[#090B12]/95'
          : 'border-zinc-200/70 bg-[#FAFAFA]/85 backdrop-blur-sm dark:border-white/[0.06] dark:bg-[#090B12]/85'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <Link
          to="/"
          className="flex items-center gap-2.5 text-base font-bold tracking-tight text-zinc-900 dark:text-white whitespace-nowrap shrink-0"
        >
          <LogoMark className="h-7 w-7 shrink-0" />
          <span>NESORX</span>
        </Link>

        {/* Zone 2: concise single-line text links */}
        <nav aria-label="Main navigation" className="hidden md:flex items-center gap-6">
          {NAV_LINKS.map((link) => {
            const active = location.pathname === link.to;
            return (
              <Link
                key={link.to}
                to={link.to}
                className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-zinc-900 dark:text-white'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                {link.label}
                {active && (
                  <motion.span
                    layoutId="nav-active-underline"
                    className="absolute inset-x-0 -bottom-0.5 h-0.5 bg-[#4F46E5]"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Zone 3: 1 Primary CTA */}
        <div className="flex items-center gap-3 shrink-0">
          <Link
            to={primaryCtaTarget}
            className="hidden md:inline-flex min-h-[40px] items-center justify-center rounded-lg bg-[#4F46E5] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#4338CA] whitespace-nowrap shrink-0"
          >
            {primaryCtaLabel}
          </Link>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((o) => !o)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-black/10 text-zinc-900 md:hidden dark:border-white/15 dark:text-white"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Scroll Progress Hairline */}
      <div
        ref={progressRef}
        aria-hidden="true"
        className="h-[2px] w-full origin-left scale-x-0 bg-[#4F46E5]"
      />

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden border-t border-black/10 bg-white px-4 py-4 md:hidden dark:border-white/10 dark:bg-[#090B12]"
          >
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className="flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-zinc-800 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-white/5"
                >
                  {link.label}
                </Link>
              ))}
              <Link
                to="/card/nesorx-ai"
                className="flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-zinc-800 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-white/5"
              >
                NesorX Flagship Card
              </Link>
              <Link
                to={primaryCtaTarget}
                className="mt-2 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#4F46E5] px-4 py-2.5 text-sm font-semibold text-white"
              >
                {primaryCtaLabel}
              </Link>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
