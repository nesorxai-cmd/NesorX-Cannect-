import { Link } from 'react-router-dom';
import { Sun, Moon, Languages, Instagram, Youtube, Mail, MapPin, Phone } from 'lucide-react';
import { BRAND_CONTACT } from '../../constants/plans';
import { LogoMark } from '../ui/LogoMark';
import { useApp } from '../../contexts/AppContext';

export function Footer() {
  const { theme, toggleTheme, uiLang, setUiLang } = useApp();

  return (
    <footer className="border-t border-zinc-200 bg-white text-zinc-600 dark:border-white/10 dark:bg-[#09090B] dark:text-zinc-400">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <div className="flex items-center gap-2.5 text-zinc-900 dark:text-white">
              <LogoMark className="h-7 w-7" />
              <span className="text-base font-bold tracking-tight">NESORX CONNECT CARD</span>
            </div>
            <p className="mt-3 max-w-md text-sm leading-relaxed">
              {BRAND_CONTACT.tagline} Built by {BRAND_CONTACT.companyName} ({BRAND_CONTACT.founders}).
            </p>
            <div className="mt-4 space-y-2 text-xs">
              <p className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 text-[#FF4D00]" />
                <span>{BRAND_CONTACT.location}</span>
              </p>
              <p className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 text-[#FF4D00]" />
                <a href={`mailto:${BRAND_CONTACT.email}`} className="hover:underline">
                  {BRAND_CONTACT.email}
                </a>
              </p>
              <p className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 text-[#FF4D00]" />
                <a href={`https://wa.me/91${BRAND_CONTACT.whatsappRaw}`} target="_blank" rel="noopener noreferrer" className="hover:underline tabular-nums">
                  {BRAND_CONTACT.whatsappFormatted} (WhatsApp)
                </a>
              </p>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 dark:text-white">
              Platform
            </h3>
            <ul className="mt-3 space-y-2 text-sm">
              <li><Link to="/services" className="hover:text-[#FF4D00]">Services</Link></li>
              <li><Link to="/pricing" className="hover:text-[#FF4D00]">Pricing</Link></li>
              <li><Link to="/samples" className="hover:text-[#FF4D00]">Card Samples</Link></li>
              <li><Link to="/card/nesorx-ai" className="hover:text-[#FF4D00]">NesorX Official Card</Link></li>
              <li><Link to="/faq" className="hover:text-[#FF4D00]">FAQ</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 dark:text-white">
              Account & Legal
            </h3>
            <ul className="mt-3 space-y-2 text-sm">
              <li><Link to="/login" className="hover:text-[#FF4D00]">Customer Login</Link></li>
              <li><Link to="/signup" className="hover:text-[#FF4D00]">Create Account</Link></li>
              <li><Link to="/admin" className="hover:text-[#FF4D00]">Admin Console</Link></li>
              <li><Link to="/privacy" className="hover:text-[#FF4D00]">Privacy Policy</Link></li>
              <li><Link to="/terms" className="hover:text-[#FF4D00]">Terms & Conditions</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-black/10 pt-6 dark:border-white/10">
          <p className="text-xs">
            © {new Date().getFullYear()} {BRAND_CONTACT.companyName}. All rights reserved.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href={BRAND_CONTACT.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="NesorX Instagram"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-black/10 px-2.5 text-xs hover:border-[#FF4D00] dark:border-white/15"
            >
              <Instagram className="h-3.5 w-3.5 text-[#FF4D00]" />
              <span>@{BRAND_CONTACT.instagramHandle}</span>
            </a>
            <a
              href={BRAND_CONTACT.youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="NesorX YouTube"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-black/10 px-2.5 text-xs hover:border-[#FF4D00] dark:border-white/15"
            >
              <Youtube className="h-3.5 w-3.5 text-[#FF4D00]" />
              <span>@{BRAND_CONTACT.youtubeHandle}</span>
            </a>
            <button
              type="button"
              onClick={() => setUiLang(uiLang === 'en' ? 'hi' : 'en')}
              aria-label="Toggle UI language"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-black/10 px-2.5 text-xs font-medium hover:border-[#FF4D00] dark:border-white/15"
            >
              <Languages className="h-3.5 w-3.5" />
              <span>{uiLang === 'en' ? 'EN / हिं' : 'हिं / EN'}</span>
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-black/10 px-2.5 text-xs font-medium hover:border-[#FF4D00] dark:border-white/15"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
