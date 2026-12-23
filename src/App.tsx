import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Lenis from 'lenis';
import { AnimatePresence } from 'framer-motion';
import { AppProvider, useApp } from './contexts/AppContext';
import { prefersReducedMotion } from './animations/accessibility';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { WebsiteAssistantFab } from './components/ui/WebsiteAssistantFab';
import { HomePage } from './pages/public/HomePage';
import { ServicesPage } from './pages/public/ServicesPage';
import { NfcProductsPage } from './pages/public/NfcProductsPage';
import { PricingPage } from './pages/public/PricingPage';
import { SamplesPage } from './pages/public/SamplesPage';
import { AboutPage } from './pages/public/AboutPage';
import { ContactPage } from './pages/public/ContactPage';
import { FaqPage } from './pages/public/FaqPage';
import { LegalPage, NotFoundPage } from './pages/public/LegalPage';
import { PublicCardPage } from './pages/public/PublicCardPage';
import {
  ForgotPasswordPage,
  LoginPage,
  SignupPage,
} from './pages/auth/AuthPages';
import { CustomerDashboard } from './pages/customer/CustomerDashboard';
import { AdminDashboard } from './pages/admin/AdminDashboard';

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, authLoading } = useApp();
  const location = useLocation();

  if (authLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#4F46E5] border-t-transparent" />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  }
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const { user, authLoading } = useApp();
  const location = useLocation();

  if (authLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#4F46E5] border-t-transparent" />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  if (user.role !== 'admin' && user.role !== 'super_admin') {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}

function AppShell() {
  const location = useLocation();
  const isStandaloneCard = location.pathname.startsWith('/card/');
  const isWorkspaceRoute =
    location.pathname.startsWith('/dashboard') || location.pathname.startsWith('/admin');

  // Smooth scrolling via Lenis (auto-disabled under prefers-reduced-motion)
  useEffect(() => {
    if (typeof window === 'undefined' || prefersReducedMotion()) return;
    const lenis = new Lenis({
      duration: 1.05,
      smoothWheel: true,
    });
    let rafId = 0;
    const raf = (time: number) => {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, []);

  // Scroll to top on route navigation
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-zinc-900 transition-colors dark:bg-[#09090B] dark:text-white flex flex-col">
      {!isStandaloneCard && <Navbar />}

      <main className="flex-1">
        <AnimatePresence mode="wait">
          <Routes location={location} key={location.pathname.split('/')[1] || 'home'}>
            <Route path="/" element={<HomePage />} />
            <Route path="/services" element={<ServicesPage />} />
            <Route path="/nfc-products" element={<NfcProductsPage />} />
            <Route path="/pricing" element={<PricingPage />} />
            <Route path="/samples" element={<SamplesPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/faq" element={<FaqPage />} />
            <Route path="/privacy" element={<LegalPage type="privacy" />} />
            <Route path="/terms" element={<LegalPage type="terms" />} />
            <Route path="/card/:slug" element={<PublicCardPage />} />

            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/admin/setup" element={<Navigate to="/login" replace />} />

            <Route
              path="/dashboard/*"
              element={
                <RequireAuth>
                  <CustomerDashboard />
                </RequireAuth>
              }
            />
            <Route
              path="/admin/*"
              element={
                <RequireAdmin>
                  <AdminDashboard />
                </RequireAdmin>
              }
            />

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </AnimatePresence>
      </main>

      {!isStandaloneCard && <Footer />}
      {!isStandaloneCard && !isWorkspaceRoute && <WebsiteAssistantFab />}
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </BrowserRouter>
  );
}
