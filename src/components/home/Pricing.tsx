'use client';

import { useState } from 'react';
import { Check, Sparkles, Zap, Building2 } from 'lucide-react';
import Link from 'next/link';

const plans = [
  {
    id: 'trial',
    name: 'Trial',
    icon: Zap,
    price: { monthly: 0, yearly: 0 },
    description: 'Perfect for testing and personal projects',
    features: [
      'Up to 10 AR Codes',
      '1,000 scans/month',
      'Basic AR Text & 3D models',
      '3D model downloads (GLB, USDZ)',
      'Basic analytics',
      'Community support',
    ],
    maxCodes: 10,
    maxScans: 1000,
    cta: 'Start Free',
    highlighted: false,
  },
  {
    id: 'standard',
    name: 'Standard',
    icon: Sparkles,
    price: { monthly: 89, yearly: 890 },
    description: 'For businesses and professionals',
    badge: 'Most Popular',
    features: [
      'Up to 1,000 AR Codes',
      '100,000 scans/month',
      'All AR content types',
      'Custom branding & landing pages',
      'Advanced analytics & tracking',
      'API access',
      'Commercial license',
      'Priority support',
      'Team collaboration (3 seats)',
    ],
    maxCodes: 1000,
    maxScans: 100000,
    cta: 'Get Started',
    highlighted: true,
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    icon: Building2,
    price: { monthly: 299, yearly: 2990 },
    description: 'For large organizations',
    features: [
      'Unlimited AR Codes',
      'Unlimited scans',
      'All AR content types',
      'White-label solution',
      'Advanced API & webhooks',
      'Custom integrations',
      'Dedicated support',
      'SLA guarantee',
      'Unlimited team seats',
      'Custom domain',
      'SSO / SAML',
    ],
    maxCodes: -1,
    maxScans: -1,
    cta: 'Contact Sales',
    highlighted: false,
  },
];

export default function Pricing() {
  const [annual, setAnnual] = useState(true);

  return (
    <section id="pricing" className="section-padding bg-white">
      <div className="container-custom">
        <div className="text-center max-w-3xl mx-auto mb-12">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-accent-50 border border-accent-100 mb-4">
            <span className="text-sm font-medium text-accent-700">Pricing Plans</span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-dark-900 mb-4">
            Simple, Transparent Pricing
          </h2>
          <p className="text-lg text-dark-500">
            Start free and scale as you grow. No hidden fees.
          </p>
        </div>

        <div className="flex justify-center mb-10">
          <div className="inline-flex items-center gap-3 p-1.5 rounded-xl bg-dark-100">
            <button
              onClick={() => setAnnual(false)}
              className={`px-5 py-2.5 rounded-lg text-sm font-medium transition-all ${
                !annual ? 'bg-white text-dark-900 shadow-sm' : 'text-dark-500'
              }`}
            >
              Monthly
            </button>
            <button
              onClick={() => setAnnual(true)}
              className={`px-5 py-2.5 rounded-lg text-sm font-medium transition-all ${
                annual ? 'bg-white text-dark-900 shadow-sm' : 'text-dark-500'
              }`}
            >
              Yearly
              <span className="ml-1.5 text-xs text-accent-600 font-semibold">Save 17%</span>
            </button>
          </div>
        </div>

        <div className="grid lg:grid-cols-3 gap-6 max-w-6xl mx-auto">
          {plans.map((plan) => (
            <div
              key={plan.id}
              className={`relative rounded-2xl p-8 ${
                plan.highlighted
                  ? 'bg-dark-900 text-white ring-2 ring-primary-500 shadow-2xl shadow-primary-500/20 scale-[1.02]'
                  : 'card'
              }`}
            >
              {plan.badge && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-4 py-1 rounded-full bg-gradient-to-r from-primary-500 to-primary-600 text-white text-xs font-semibold">
                  {plan.badge}
                </div>
              )}

              <div className={`w-12 h-12 rounded-xl flex items-center justify-center mb-4 ${
                plan.highlighted ? 'bg-white/10' : 'bg-dark-50'
              }`}>
                <plan.icon className={`w-6 h-6 ${plan.highlighted ? 'text-primary-400' : 'text-primary-600'}`} />
              </div>

              <h3 className={`text-xl font-bold mb-1 ${plan.highlighted ? '' : 'text-dark-900'}`}>
                {plan.name}
              </h3>
              <p className={`text-sm mb-6 ${plan.highlighted ? 'text-dark-300' : 'text-dark-500'}`}>
                {plan.description}
              </p>

              <div className="mb-6">
                <span className={`text-4xl font-bold ${plan.highlighted ? '' : 'text-dark-900'}`}>
                  ${annual ? Math.round(plan.price.yearly / 12) : plan.price.monthly}
                </span>
                <span className={`text-sm ${plan.highlighted ? 'text-dark-400' : 'text-dark-500'}`}>
                  /month
                </span>
                {annual && plan.price.yearly > 0 && (
                  <div className={`text-xs mt-1 ${plan.highlighted ? 'text-dark-400' : 'text-dark-500'}`}>
                    Billed ${plan.price.yearly}/year
                  </div>
                )}
              </div>

              <Link
                href="/auth/register"
                className={`w-full text-center block mb-8 ${
                  plan.highlighted
                    ? 'btn-primary bg-white text-dark-900 hover:bg-dark-100 from-white to-white shadow-none'
                    : plan.id === 'enterprise'
                    ? 'btn-secondary'
                    : 'btn-primary'
                }`}
              >
                {plan.cta}
              </Link>

              <ul className="space-y-3">
                {plan.features.map((feature, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <Check className={`w-4 h-4 mt-0.5 flex-shrink-0 ${
                      plan.highlighted ? 'text-accent-400' : 'text-accent-500'
                    }`} />
                    <span className={`text-sm ${plan.highlighted ? 'text-dark-300' : 'text-dark-600'}`}>
                      {feature}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
