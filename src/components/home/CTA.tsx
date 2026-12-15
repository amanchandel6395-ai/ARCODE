import Link from 'next/link';
import { ArrowRight, QrCode, Sparkles } from 'lucide-react';

export default function CTA() {
  return (
    <section className="section-padding bg-dark-950 relative overflow-hidden">
      <div className="absolute inset-0">
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary-500/10 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-purple-500/10 rounded-full blur-3xl" />
      </div>

      <div className="container-custom relative z-10">
        <div className="text-center max-w-3xl mx-auto">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 border border-white/10 mb-6">
            <Sparkles className="w-4 h-4 text-primary-400" />
            <span className="text-sm font-medium text-dark-300">Start for Free</span>
          </div>

          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white mb-6">
            Ready to Create Your First{' '}
            <span className="bg-gradient-to-r from-primary-400 to-accent-400 bg-clip-text text-transparent">
              AR Experience?
            </span>
          </h2>

          <p className="text-lg text-dark-400 mb-10 max-w-xl mx-auto">
            Join thousands of businesses using Zuit Ar Studio to create immersive
            augmented reality experiences. Start free, upgrade anytime.
          </p>

          <div className="flex flex-col sm:flex-row justify-center gap-4">
            <Link href="/auth/register" className="btn-primary text-base px-8 py-4 gap-2">
              Get Started Free
              <ArrowRight className="w-5 h-5" />
            </Link>
            <Link href="#pricing" className="btn-secondary text-base px-8 py-4 gap-2 bg-white/5 border-white/10 text-white hover:bg-white/10">
              View Pricing
            </Link>
          </div>

          <div className="mt-10 flex justify-center items-center gap-6 text-sm text-dark-500">
            <span>✓ No credit card required</span>
            <span>✓ 10 free AR codes</span>
            <span>✓ Cancel anytime</span>
          </div>
        </div>
      </div>
    </section>
  );
}
