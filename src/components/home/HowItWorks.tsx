import { Upload, QrCode, Scan, Eye } from 'lucide-react';

const steps = [
  {
    step: '01',
    icon: Upload,
    title: 'Upload Your Content',
    description: 'Upload a 3D model (GLB/USDZ), video, image, or text. Our platform processes and optimizes it for AR viewing.',
    color: 'from-primary-500 to-primary-600',
  },
  {
    step: '02',
    icon: QrCode,
    title: 'Generate AR QR Code',
    description: 'Customize your AR experience with branding, settings, and CTA. We generate a unique QR code linked to your content.',
    color: 'from-purple-500 to-purple-600',
  },
  {
    step: '03',
    icon: Scan,
    title: 'Scan & Experience',
    description: 'Users scan the QR code with any smartphone camera. The AR experience launches instantly in their browser — no app needed.',
    color: 'from-accent-500 to-accent-600',
  },
  {
    step: '04',
    icon: Eye,
    title: 'Track & Optimize',
    description: 'Monitor real-time analytics including scan counts, geographic data, device stats, and engagement metrics.',
    color: 'from-orange-500 to-orange-600',
  },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="section-padding bg-dark-50">
      <div className="container-custom">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-accent-50 border border-accent-100 mb-4">
            <span className="text-sm font-medium text-accent-700">Simple Process</span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-dark-900 mb-4">
            How It Works
          </h2>
          <p className="text-lg text-dark-500">
            Create your first AR experience in minutes. It&apos;s as simple as upload, generate, and share.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8">
          {steps.map((step, i) => (
            <div key={i} className="relative">
              {i < steps.length - 1 && (
                <div className="hidden lg:block absolute top-16 left-full w-full h-0.5 bg-gradient-to-r from-dark-200 to-transparent z-0" />
              )}
              <div className="relative z-10 text-center">
                <div className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${step.color} flex items-center justify-center mx-auto mb-6 shadow-lg`}>
                  <step.icon className="w-7 h-7 text-white" />
                </div>
                <div className="text-xs font-bold text-dark-300 uppercase tracking-wider mb-2">
                  Step {step.step}
                </div>
                <h3 className="text-lg font-semibold text-dark-900 mb-2">
                  {step.title}
                </h3>
                <p className="text-sm text-dark-500 leading-relaxed">
                  {step.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
