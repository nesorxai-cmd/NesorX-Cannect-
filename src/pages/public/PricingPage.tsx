import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, Sparkles, X } from 'lucide-react';
import { SUBSCRIPTION_PLANS } from '../../constants/plans';
import { PageTransition } from '../../components/animations/PageTransition';
import { ContactUpgradeCard } from '../../components/ui/ContactUpgradeCard';
import { api } from '../../api/client';
import { useApp } from '../../contexts/AppContext';
import type { BillingCycle, PlanId, ProductItem } from '../../types';
import { calculatePlanPrice, formatInrFromMinor } from '../../utils/cardLogic';
import { PLAN_ENTITLEMENTS, isTrialPlanEligible } from '../../utils/planEntitlements';

export function PricingPage() {
  const { user, setUser, notify } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialPlanParam = searchParams.get('plan') as PlanId | null;
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [selectedPaidPlan, setSelectedPaidPlan] = useState<Exclude<PlanId, 'free'>>(
    initialPlanParam && ['pro', 'business', 'premium'].includes(initialPlanParam)
      ? (initialPlanParam as Exclude<PlanId, 'free'>)
      : 'pro',
  );
  const [startingTrial, setStartingTrial] = useState<PlanId | null>(null);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const contactSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    api
      .getProducts()
      .then((res) => setProducts(res.products))
      .catch(() => {});
  }, []);

  const handleSelectPaidPlan = (planId: Exclude<PlanId, 'free'>) => {
    setSelectedPaidPlan(planId);
    requestAnimationFrame(() => {
      contactSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const handleStartTrial = async (planId: Exclude<PlanId, 'free'>) => {
    if (!user) {
      navigate(`/signup?trial=${planId}`);
      return;
    }
    setStartingTrial(planId);
    try {
      const res = await api.startPlanTrial(planId);
      setUser(res.user);
      notify(`2-day ${planId.toUpperCase()} free trial activated! Enjoy all unlocked templates & AI Agent.`, 'success');
      navigate('/dashboard/subscription');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to start trial.', 'error');
    } finally {
      setStartingTrial(null);
    }
  };

  const activePlanObj =
    SUBSCRIPTION_PLANS.find((p) => p.id === selectedPaidPlan) || SUBSCRIPTION_PLANS[1];
  const activeAmount = calculatePlanPrice(selectedPaidPlan, cycle);

  const renderCell = (val: string | boolean) => {
    if (typeof val === 'boolean') {
      return val ? (
        <Check className="h-4 w-4 text-emerald-500" />
      ) : (
        <X className="h-4 w-4 text-zinc-400/60" />
      );
    }
    return <span>{val}</span>;
  };

  const comparisonRows: Array<{ label: string; values: [string | boolean, string | boolean, string | boolean, string | boolean] }> = [
    { label: 'Free Trial Duration', values: ['60 Days', '2 Days Free', '2 Days Free', '2 Days Free'] },
    { label: 'Digital Cards', values: ['1 Biz + 1 Personal', '3 Cards', '10 Cards', 'Unlimited'] },
    { label: 'Card Design Templates', values: ['6 Starter', '15 Templates', '24 Templates', 'All 30 Luxury'] },
    { label: 'Business Photos / Card', values: ['3 Photos', '10 Photos', '20 Photos', '24 Photos'] },
    { label: 'Business Services / Card', values: ['3 Services', '10 Services', '20 Services', '30 Services'] },
    { label: 'Card AI Agent Tier', values: ['Basic Q&A', 'AI Sales Agent', 'Advanced + Rules', 'VIP Autonomous'] },
    { label: 'In-Chat Lead Capture Form', values: [false, true, true, true] },
    { label: 'Custom Agent Instructions & Offers', values: [false, false, true, true] },
    { label: 'Custom Booking / Calendar Link', values: [false, true, true, true] },
    { label: 'Hide NESORX Footer Branding', values: [false, false, true, true] },
    { label: 'Verified VIP Card Badge', values: [false, false, false, true] },
    { label: 'Priority WhatsApp Support', values: [false, false, true, true] },
  ];

  return (
    <PageTransition>
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="font-mono-data text-xs font-semibold uppercase tracking-widest text-[#4F46E5] dark:text-[#818CF8]">
            60-Day Free · 2-Day Paid Trials · 30 Templates
          </p>
          <h1 className="mt-2 text-4xl font-bold tracking-[-0.03em] text-zinc-900 dark:text-white">
            Plans built to grow your business
          </h1>
          <p className="mt-3 text-base text-zinc-600 dark:text-zinc-400">
            Free comes with a full 60-day trial. Try <strong>Pro</strong>, <strong>Business</strong>, or <strong>Premium</strong> completely free for <strong>2 days</strong> — unlock more templates, business photos, services, and a smarter AI Sales Agent before paying.
          </p>

          <div className="mt-7 inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white p-1 dark:border-white/10 dark:bg-[#111524]">
            <button
              type="button"
              onClick={() => setCycle('monthly')}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                cycle === 'monthly'
                  ? 'bg-[#4F46E5] text-white'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setCycle('yearly')}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                cycle === 'yearly'
                  ? 'bg-[#4F46E5] text-white'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              Yearly (2 months free)
            </button>
          </div>
        </div>

        {/* Subscription Plans */}
        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {SUBSCRIPTION_PLANS.map((plan) => {
            const price = cycle === 'yearly' ? plan.yearlyPriceInr : plan.monthlyPriceInr;
            const isSelected = plan.id === selectedPaidPlan;
            const ent = PLAN_ENTITLEMENTS[plan.id];
            const trialEligible = plan.id !== 'free' && (!user || isTrialPlanEligible(plan.id, user.usedTrials || [], 'free'));

            return (
              <div
                key={plan.id}
                className={`flex h-full flex-col justify-between rounded-2xl border p-6 transition-colors ${
                  plan.highlighted || isSelected
                    ? 'border-[#4F46E5] bg-[#4F46E5]/[0.03]'
                    : 'border-zinc-200 bg-white dark:border-white/10 dark:bg-[#111524]'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-xl font-bold text-zinc-900 dark:text-white">{plan.name}</h2>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                        plan.id === 'free'
                          ? 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-300'
                          : plan.id === 'premium'
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            : 'bg-[#4F46E5]/15 text-[#4F46E5] dark:text-[#818CF8]'
                      }`}
                    >
                      {plan.badge || `${ent.trialDays}-Day Trial`}
                    </span>
                  </div>
                  <p className="mt-4 text-3xl font-bold tabular-nums text-zinc-900 dark:text-white">
                    {price === 0 ? '₹0' : `₹${price.toLocaleString('en-IN')}`}
                    <span className="text-xs font-normal text-zinc-500">
                      {price === 0 ? ' / 60 days' : cycle === 'yearly' ? ' / yr' : ' / mo'}
                    </span>
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {plan.tagline}
                  </p>

                  <div className="mt-4 flex items-center gap-1.5 rounded-lg bg-zinc-100 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-800 dark:bg-white/5 dark:text-zinc-200">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]" />
                    <span className="truncate">{ent.aiAgentLabel}</span>
                  </div>

                  <ul className="mt-5 space-y-2.5 text-xs text-zinc-700 dark:text-zinc-300">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4F46E5] dark:text-[#818CF8]" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {plan.id === 'free' ? (
                  <Link
                    to="/signup"
                    className="mt-8 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-zinc-300 px-4 py-2.5 text-xs font-semibold text-zinc-900 transition-colors hover:bg-zinc-100 dark:border-white/15 dark:text-white dark:hover:bg-white/5"
                  >
                    <span>Start 60-Day Free</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                ) : (
                  <div className="mt-8 space-y-2">
                    <button
                      type="button"
                      disabled={startingTrial === plan.id || (Boolean(user) && !trialEligible)}
                      onClick={() => handleStartTrial(plan.id as Exclude<PlanId, 'free'>)}
                      className={`inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-50 ${
                        plan.highlighted || isSelected
                          ? 'bg-[#4F46E5] text-white hover:bg-[#4338CA]'
                          : 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200'
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>
                        {startingTrial === plan.id
                          ? 'Activating...'
                          : user && !trialEligible
                            ? 'Trial Already Used'
                            : 'Try 2 Days Free'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectPaidPlan(plan.id as Exclude<PlanId, 'free'>)}
                      className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-900 transition-colors hover:bg-zinc-100 dark:border-white/15 dark:text-white dark:hover:bg-white/5"
                    >
                      <span>Upgrade on WhatsApp</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Direct Contact Upgrade Card */}
        <div ref={contactSectionRef} className="mt-12">
          <ContactUpgradeCard
            key={`${selectedPaidPlan}-${cycle}`}
            planId={selectedPaidPlan}
            planName={activePlanObj.name}
            cycle={cycle}
            amountInr={activeAmount}
            defaultName={user?.fullName || ''}
            defaultEmail={user?.email || ''}
            defaultPhone={user?.phone || ''}
            onSubmitted={() => notify('Upgrade request sent! Our team will contact you shortly.', 'success')}
          />
        </div>

        {/* Full Feature Comparison Table */}
        <div className="mt-14 overflow-x-auto rounded-2xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-[#111524]">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-white/10">
                <th className="p-4 font-semibold text-zinc-900 dark:text-white">Feature Comparison</th>
                <th className="p-4 font-semibold">Free</th>
                <th className="p-4 font-semibold text-[#4F46E5] dark:text-[#818CF8]">Pro (₹999/mo)</th>
                <th className="p-4 font-semibold">Business (₹1,999/mo)</th>
                <th className="p-4 font-semibold text-amber-500">Premium (₹2,999/mo)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 text-xs text-zinc-600 dark:divide-white/10 dark:text-zinc-300">
              {comparisonRows.map((row) => (
                <tr key={row.label} className="hover:bg-zinc-50 dark:hover:bg-white/[0.02]">
                  <td className="p-3.5 font-medium text-zinc-900 dark:text-white">{row.label}</td>
                  {row.values.map((val, i) => (
                    <td key={i} className="p-3.5">
                      {renderCell(val)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* One-Time Hardware Products */}
        {products.length > 0 && (
          <div className="mt-16">
            <h2 className="text-2xl font-bold tracking-[-0.02em] text-zinc-900 dark:text-white">
              One-time physical cards
            </h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Printed, NFC, and Metal editions purchased once — never recurring.
            </p>

            <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
              {products.map((prod) => (
                <div
                  key={prod.id}
                  className="flex flex-col justify-between overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-[#111524]"
                >
                  <img
                    src={prod.imageUrl}
                    alt={prod.name}
                    referrerPolicy="no-referrer"
                    className="aspect-[4/3] w-full object-cover"
                  />
                  <div className="p-6">
                    <h3 className="text-lg font-bold text-zinc-900 dark:text-white">{prod.name}</h3>
                    <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                      {prod.description}
                    </p>
                    <div className="mt-5 flex items-center justify-between">
                      <span className="text-lg font-bold tabular-nums text-zinc-900 dark:text-white">
                        {formatInrFromMinor(prod.priceMinor)}
                      </span>
                      <Link
                        to="/dashboard/orders"
                        className="rounded-lg bg-[#4F46E5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4338CA]"
                      >
                        Order Once
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </PageTransition>
  );
}
