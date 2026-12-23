import { Link } from 'react-router-dom';
import { BRAND_CONTACT } from '../../constants/plans';
import { PageTransition } from '../../components/animations/PageTransition';

export function LegalPage({ type }: { type: 'privacy' | 'terms' }) {
  return (
    <PageTransition>
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
        <p className="font-mono-data text-xs font-semibold uppercase tracking-widest text-[#4F46E5] dark:text-[#818CF8]">
          Legal & Governance
        </p>
        <h1 className="mt-2 text-3xl font-extrabold text-zinc-900 dark:text-white">
          {type === 'privacy' ? 'Privacy Policy' : 'Terms & Conditions'}
        </h1>
        <div className="mt-6 space-y-4 rounded-2xl border border-black/10 bg-white p-6 text-sm leading-relaxed text-zinc-600 dark:border-white/10 dark:bg-[#111524] dark:text-zinc-400">
          {type === 'privacy' ? (
            <>
              <p>
                {BRAND_CONTACT.companyName} ({BRAND_CONTACT.location}) collects only the business card profile fields, contact channels, and order details you explicitly provide to operate NESORX Connect Card.
              </p>
              <p>
                Public visitors can view only cards explicitly marked as Published and Public. Private account credentials, session tokens, and payment references are never exposed in public responses.
              </p>
              <p>
                Customers can export their account data in JSON format from Account Settings or submit a deletion request in accordance with applicable Indian data protection requirements and financial record retention rules.
              </p>
            </>
          ) : (
            <>
              <p>
                Subscriptions (Free 60-day trial, Pro ₹999/month, Business ₹1,999/month, Premium ₹2,999/month) govern digital platform features. Physical Printed, Smart NFC, and Metal cards are separate one-time purchases.
              </p>
              <p>
                Paid subscriptions activate strictly after authorized server-side verification of your manual UPI payment reference. Submitting a reference does not automatically activate paid entitlements.
              </p>
              <p>
                For billing or legal inquiries, contact {BRAND_CONTACT.email}.
              </p>
            </>
          )}
        </div>
      </div>
    </PageTransition>
  );
}

export function NotFoundPage() {
  return (
    <PageTransition>
      <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-24 text-center">
        <span className="font-mono-data text-sm font-bold text-[#4F46E5] dark:text-[#818CF8]">404</span>
        <h1 className="mt-2 text-3xl font-extrabold text-zinc-900 dark:text-white">Page Not Found</h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          The route you requested does not exist or has moved.
        </p>
        <Link
          to="/"
          className="mt-6 rounded-xl bg-[#4F46E5] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#4338CA]"
        >
          Back to Home
        </Link>
      </div>
    </PageTransition>
  );
}
