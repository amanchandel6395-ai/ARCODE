'use client';

import { useState } from 'react';
import { ChevronDown, MessageCircleQuestion } from 'lucide-react';
import { cn } from '@/lib/utils';

const faqs = [
  {
    q: 'What is an AR QR Code?',
    a: 'An AR QR Code is a special QR code that, when scanned with a smartphone camera, launches an augmented reality experience directly in the browser. Users can view 3D models, videos, text, and other interactive content overlaid on the real world — no app download required.',
  },
  {
    q: 'Do users need to download an app to view AR content?',
    a: 'No! Our WebAR technology works directly in mobile browsers. Users simply scan the QR code with their phone camera (iOS or Android) and the AR experience launches instantly in Safari or Chrome.',
  },
  {
    q: 'What 3D file formats are supported?',
    a: 'We support GLB (GL Transmission Format Binary), USDZ (Apple\'s AR format), GLTF, OBJ, FBX, and STL. Files are automatically optimized for AR viewing. We recommend GLB for the best cross-platform compatibility.',
  },
  {
    q: 'Can I customize the AR experience with my brand?',
    a: 'Absolutely! Standard and Enterprise plans include full branding options — custom landing pages, brand colors, logos, call-to-action buttons, and custom domains. Make every AR experience uniquely yours.',
  },
  {
    q: 'How does the analytics tracking work?',
    a: 'Every scan of your AR QR code is tracked with detailed analytics including scan count, geographic location, device type, operating system, browser, referrer, and engagement duration. Access real-time dashboards and export data via API.',
  },
  {
    q: 'Is there an API for developers?',
    a: 'Yes! Our REST API lets you programmatically create AR codes, upload 3D models, manage experiences, and retrieve analytics data. We also support webhooks for real-time event notifications. Full API documentation is included with Standard and Enterprise plans.',
  },
  {
    q: 'What devices and headsets are compatible?',
    a: 'Zuit Ar Studio works on iOS (Safari with ARKit) and Android (Chrome with ARCore) smartphones and tablets. We also support spatial computing devices including Apple Vision Pro (visionOS) and Meta Quest headsets.',
  },
  {
    q: 'Can I update the AR content after creating a code?',
    a: 'Yes! AR codes are dynamic — you can update the linked 3D model, video, text, or settings at any time without changing the QR code itself. The same printed code will show the updated content.',
  },
];

export default function FAQ() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section id="faq" className="section-padding bg-white">
      <div className="container-custom">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-cyan-50 border border-cyan-100 mb-4">
            <MessageCircleQuestion className="w-4 h-4 text-cyan-600" />
            <span className="text-sm font-medium text-cyan-700">FAQ</span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-dark-900 mb-4">
            Frequently Asked Questions
          </h2>
        </div>

        <div className="max-w-3xl mx-auto space-y-3">
          {faqs.map((faq, i) => (
            <div
              key={i}
              className={cn(
                'rounded-xl border transition-all duration-200',
                openIndex === i
                  ? 'border-primary-200 bg-primary-50/50 shadow-sm'
                  : 'border-dark-100 hover:border-dark-200'
              )}
            >
              <button
                onClick={() => setOpenIndex(openIndex === i ? null : i)}
                className="w-full flex items-center justify-between p-5 text-left"
              >
                <span className={cn(
                  'text-sm font-semibold pr-4',
                  openIndex === i ? 'text-primary-700' : 'text-dark-900'
                )}>
                  {faq.q}
                </span>
                <ChevronDown
                  className={cn(
                    'w-5 h-5 flex-shrink-0 transition-transform duration-200',
                    openIndex === i ? 'rotate-180 text-primary-600' : 'text-dark-400'
                  )}
                />
              </button>
              {openIndex === i && (
                <div className="px-5 pb-5 animate-slide-up">
                  <p className="text-sm text-dark-600 leading-relaxed">
                    {faq.a}
                  </p>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
