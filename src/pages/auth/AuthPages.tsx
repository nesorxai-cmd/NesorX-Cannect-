import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Lock, ArrowRight, Loader2 } from 'lucide-react';
import { api } from '../../api/client';
import { useApp } from '../../contexts/AppContext';
import { PageTransition } from '../../components/animations/PageTransition';

function GoogleLogo({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function GoogleSignInButton({
  label,
  loading,
  disabled,
  onClick,
}: {
  label: string;
  loading: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      className="inline-flex min-h-[46px] w-full items-center justify-center gap-3 rounded-xl border border-black/15 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-900 shadow-xs transition hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]/60 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-white dark:hover:bg-white/10"
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin text-[#4F46E5] dark:text-[#818CF8]" /> : <GoogleLogo />}
      <span>{loading ? 'Connecting to Google…' : label}</span>
    </button>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setAuthSession, signInWithGoogle, googleAuthEnabled, notify } = useApp();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');

  const from = (location.state as { from?: string } | null)?.from;

  const redirectAfterAuth = (role: string, userEmail?: string) => {
    const isAdmin =
      role === 'admin' ||
      role === 'super_admin' ||
      (userEmail || '').trim().toLowerCase() === 'nesorx.ai@gmail.com';
    if (isAdmin) {
      if (from && from.startsWith('/admin')) navigate(from, { replace: true });
      else navigate('/admin', { replace: true });
      return;
    }
    if (from) navigate(from, { replace: true });
    else navigate('/dashboard', { replace: true });
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      const signedInUser = await signInWithGoogle();
      notify(`Welcome, ${signedInUser.fullName}`, 'success');
      redirectAfterAuth(signedInUser.role, signedInUser.email);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.login({ email: email.trim(), password });
      setAuthSession(res.user, res.token ?? null);
      notify(`Welcome back, ${res.user.fullName}`, 'success');
      redirectAfterAuth(res.user.role, res.user.email);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-2xl border border-black/10 bg-white p-7 shadow-sm dark:border-white/10 dark:bg-[#111524]">
          <div className="flex items-center gap-2 text-[#4F46E5] dark:text-[#818CF8]">
            <Lock className="h-4 w-4" />
            <span className="font-mono-data text-xs font-semibold uppercase tracking-wider">Sign In</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold text-zinc-900 dark:text-white">
            Access Your NesorX Account
          </h1>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Continue instantly with Google or use your email and password.
          </p>

          {error && (
            <div role="alert" className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-500">
              {error}
            </div>
          )}

          {googleAuthEnabled && (
            <div className="mt-5">
              <GoogleSignInButton
                label="Continue with Google"
                loading={googleLoading}
                disabled={loading}
                onClick={handleGoogleSignIn}
              />
              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-black/10 dark:bg-white/10" />
                <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  or continue with email
                </span>
                <div className="h-px flex-1 bg-black/10 dark:bg-white/10" />
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className={googleAuthEnabled ? 'space-y-4' : 'mt-6 space-y-4'}>
            <div>
              <label htmlFor="login-email" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Email Address
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-black/15 bg-transparent px-3.5 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="login-password" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Password
                </label>
                <Link to="/forgot-password" className="text-xs text-[#4F46E5] dark:text-[#818CF8] hover:underline">
                  Forgot password?
                </Link>
              </div>
              <div className="relative mt-1.5">
                <input
                  id="login-password"
                  type={showPw ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 w-full rounded-xl border border-black/15 bg-transparent pl-3.5 pr-10 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
                <button
                  type="button"
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-white"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#4F46E5] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60"
            >
              <span>{loading ? 'Signing in…' : 'Sign In with Email'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-zinc-500">
            New to NESORX?{' '}
            <Link to="/signup" state={from ? { from } : undefined} className="font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline">
              Create a free account
            </Link>
          </p>
        </div>
      </div>
    </PageTransition>
  );
}

export function SignupPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setAuthSession, signInWithGoogle, googleAuthEnabled, notify } = useApp();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');

  const [searchParams] = useSearchParams();
  const from = (location.state as { from?: string } | null)?.from;
  const trialParam = searchParams.get('trial');
  const postSignupDest =
    trialParam && ['pro', 'business', 'premium'].includes(trialParam)
      ? `/dashboard/subscription?plan=${trialParam}`
      : from || '/dashboard';

  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      const signedInUser = await signInWithGoogle();
      notify(`Welcome, ${signedInUser.fullName}`, 'success');
      const isAdmin =
        signedInUser.role === 'admin' ||
        signedInUser.role === 'super_admin' ||
        signedInUser.email.trim().toLowerCase() === 'nesorx.ai@gmail.com';
      if (isAdmin) {
        navigate('/admin', { replace: true });
      } else {
        navigate(postSignupDest, { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign up with Google.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!acceptTerms) {
      setError('Please accept the Terms & Conditions and Privacy Policy.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.signup({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        phone: phone.trim(),
        businessName: businessName.trim(),
        acceptTerms: true,
      });
      setAuthSession(res.user, res.token ?? null);
      notify(
        trialParam && ['pro', 'business', 'premium'].includes(trialParam)
          ? `Account created! Activate your 2-day ${trialParam.toUpperCase()} free trial below.`
          : 'Account created with 60-day Free trial.',
        'success',
      );
      navigate(postSignupDest, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <PageTransition>
      <div className="mx-auto max-w-lg px-4 py-14">
        <div className="rounded-2xl border border-black/10 bg-white p-7 shadow-sm dark:border-white/10 dark:bg-[#111524]">
          <p className="font-mono-data text-xs font-semibold uppercase tracking-wider text-[#4F46E5] dark:text-[#818CF8]">
            Create Account
          </p>
          <h1 className="mt-2 text-2xl font-bold text-zinc-900 dark:text-white">
            Start Your 60-Day Free Card Trial
          </h1>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            One-click signup with Google or create an account with email.
          </p>

          {error && (
            <div role="alert" className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-500">
              {error}
            </div>
          )}

          {googleAuthEnabled && (
            <div className="mt-5">
              <GoogleSignInButton
                label="Continue with Google"
                loading={googleLoading}
                disabled={loading}
                onClick={handleGoogleSignIn}
              />
              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-black/10 dark:bg-white/10" />
                <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  or sign up with email
                </span>
                <div className="h-px flex-1 bg-black/10 dark:bg-white/10" />
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className={googleAuthEnabled ? 'space-y-4' : 'mt-6 space-y-4'}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="su-name" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Full Name *
                </label>
                <input
                  id="su-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-black/15 bg-transparent px-3.5 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
              </div>
              <div>
                <label htmlFor="su-biz" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Business Name
                </label>
                <input
                  id="su-biz"
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-black/15 bg-transparent px-3.5 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="su-email" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Email Address *
                </label>
                <input
                  id="su-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-black/15 bg-transparent px-3.5 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
              </div>
              <div>
                <label htmlFor="su-phone" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  WhatsApp / Phone
                </label>
                <input
                  id="su-phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-black/15 bg-transparent px-3.5 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="su-pw" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Password (8+ chars) *
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="su-pw"
                    type={showPw ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-11 w-full rounded-xl border border-black/15 bg-transparent pl-3.5 pr-10 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                  />
                  <button
                    type="button"
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-white"
                  >
                    {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="su-pw2" className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Confirm Password *
                </label>
                <input
                  id="su-pw2"
                  type={showPw ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-black/15 bg-transparent px-3.5 text-sm outline-none focus:border-[#4F46E5] dark:border-white/15"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-zinc-600 dark:text-zinc-400">
              <input
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#4F46E5]"
              />
              <span>
                I agree to the{' '}
                <Link to="/terms" className="text-[#4F46E5] dark:text-[#818CF8] underline">Terms & Conditions</Link> and{' '}
                <Link to="/privacy" className="text-[#4F46E5] dark:text-[#818CF8] underline">Privacy Policy</Link>.
              </span>
            </label>

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#4F46E5] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#4338CA] disabled:opacity-60"
            >
              {loading ? 'Creating Account…' : 'Create Account'}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-zinc-500">
            Already registered?{' '}
            <Link to="/login" state={from ? { from } : undefined} className="font-semibold text-[#4F46E5] dark:text-[#818CF8] hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </PageTransition>
  );
}

export function ForgotPasswordPage() {
  return (
    <PageTransition>
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-2xl border border-black/10 bg-white p-7 dark:border-white/10 dark:bg-[#111524]">
          <h1 className="text-xl font-bold text-zinc-900 dark:text-white">Password Recovery</h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            Automated password-reset email delivery requires an external SMTP / Supabase Auth provider to be configured. Signed-in users can rotate their password anytime from Account Security.
          </p>
          <p className="mt-3 text-xs text-zinc-500">
            Need urgent account assistance? Contact <span className="font-semibold">nesorx@zohomail.in</span>.
          </p>
          <Link
            to="/login"
            className="mt-6 inline-flex min-h-[42px] items-center rounded-xl bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white"
          >
            Back to Sign In
          </Link>
        </div>
      </div>
    </PageTransition>
  );
}

