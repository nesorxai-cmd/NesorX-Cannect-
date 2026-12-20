import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { SUBSCRIPTION_PLANS } from '../../constants/plans';
import { PageTransition } from '../../components/animations/PageTransition';
import { ContactUpgradeCard } from '../../components/ui/ContactUpgradeCard';
import { api } from '../../api/client';
import { useApp } from '../../contexts/AppContext';
import type { BillingCycle, PlanId, ProductItem } from '../../types';
import { calculatePlanPrice, formatInrFromMinor } from '../../utils/cardLogic';

export function PricingPage() {
  const { user, notify } = useApp();
  const [searchParams] = useSearchParams();
  const initialPlanParam = searchParams.get('plan') as PlanId | null;
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [selectedPaidPlan, setSelectedPaidPlan] = useState<Exclude<PlanId, 'free'>>(
    initialPlanParam && ['pro', 'business', 'premium'].includes(initialPlanParam)
      ? (initialPlanParam as Exclude<PlanId, 'free'>)
      : 'pro',
  );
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

  const activePlanObj =
    SUBSCRIPTION_PLANS.find((p) => p.id === selectedPaidPlan) || SUBSCRIPTION_PLANS[1];
  const activeAmount = calculatePlanPrice(selectedPaidPlan, cycle);

  return (
    <PageTransition>
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h1 className="text-4xl font-bold tracking-[-0.03em] text-zinc-900 dark:text-white">
            Plans & hardware
          </h1>
          <p className="mt-3 text-base text-zinc-600 dark:text-zinc-400">
            Start free for 60 days. To upgrade to Pro, Business, or Premium, call or WhatsApp our team directly for instant activation.
          </p>

          <div className="mt-7 inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white p-1 dark:border-white/10 dark:bg-[#111113]">
            <button
              type="button"
              onClick={() => setCycle('monthly')}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                cycle === 'monthly'
                  ? 'bg-[#FF4D00] text-white'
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
                  ? 'bg-[#FF4D00] text-white'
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
            return (
              <div
                key={plan.id}
                className={`flex h-full flex-col justify-between rounded-2xl border p-6 transition-colors ${
                  plan.highlighted || isSelected
                    ? 'border-[#FF4D00] bg-[#FF4D00]/[0.03]'
                    : 'border-zinc-200 bg-white dark:border-white/10 dark:bg-[#111113]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xl font-bold text-zinc-900 dark:text-white">{plan.name}</h2>
                    {plan.highlighted && (
                      <span className="text-xs font-semibold text-[#FF4D00]">Popular</span>
                    )}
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

                  <ul className="mt-6 space-y-2.5 text-xs text-zinc-700 dark:text-zinc-300">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF4D00]" />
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
                    <span>Start Free Trial</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSelectPaidPlan(plan.id as Exclude<PlanId, 'free'>)}
                    className={`mt-8 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors ${
                      plan.highlighted || isSelected
                        ? 'bg-[#FF4D00] text-white hover:bg-[#E04400]'
                        : 'border border-zinc-300 text-zinc-900 hover:bg-zinc-100 dark:border-white/15 dark:text-white dark:hover:bg-white/5'
                    }`}
                  >
                    <span>Contact for {plan.name}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Direct Contact Upgrade Card (replaces manual UPI checkout) */}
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

        {/* Comparison Table */}
        <div className="mt-14 overflow-x-auto rounded-2xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-[#111113]">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-white/10">
                <th className="p-4 font-semibold text-zinc-900 dark:text-white">Capability</th>
                <th className="p-4 font-semibold">Free</th>
                <th className="p-4 font-semibold text-[#FF4D00]">Pro (₹999/mo)</th>
                <th className="p-4 font-semibold">Business (₹1,999/mo)</th>
                <th className="p-4 font-semibold">Premium (₹2,999/mo)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 text-xs text-zinc-600 dark:divide-white/10 dark:text-zinc-300">
              <tr>
                <td className="p-4 font-medium text-zinc-900 dark:text-white">Public Card URL & Dashboard QR/NFC</td>
                <td className="p-4">60-day trial</td>
                <td className="p-4">Included</td>
                <td className="p-4">Included</td>
                <td className="p-4">Included</td>
              </tr>
              <tr>
                <td className="p-4 font-medium text-zinc-900 dark:text-white">QR Scan, Save & Share Analytics</td>
                <td className="p-4">Included</td>
                <td className="p-4">Included</td>
                <td className="p-4">Included</td>
                <td className="p-4">Included</td>
              </tr>
              <tr>
                <td className="p-4 font-medium text-zinc-900 dark:text-white">Dedicated AI Assistants</td>
                <td className="p-4">Card & Dashboard</td>
                <td className="p-4">Included</td>
                <td className="p-4">Included</td>
                <td className="p-4">Included</td>
              </tr>
              <tr>
                <td className="p-4 font-medium text-zinc-900 dark:text-white">Bilingual (English / Hindi)</td>
                <td className="p-4">Included</td>
                <td className="p-4">Included</td>
                <td className="p-4">Included</td>
                <td className="p-4">Included</td>
              </tr>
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
                  className="flex flex-col justify-between overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-[#111113]"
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
                        className="rounded-lg bg-[#FF4D00] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E04400]"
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
