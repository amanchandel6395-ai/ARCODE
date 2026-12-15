import {
  QrCode, Cuboid as Cube3d, Video, Type, Image, DoorOpen,
  Smile, Database, BarChart3, Palette, Smartphone, Eye
} from 'lucide-react';

const features = [
  {
    icon: QrCode,
    title: 'AR QR Code Generation',
    description: 'Generate custom QR codes that instantly launch AR experiences when scanned with any smartphone camera.',
    color: 'from-primary-500 to-primary-700',
    bgColor: 'bg-primary-50',
    iconColor: 'text-primary-600',
  },
  {
    icon: Cube3d,
    title: '3D Model Upload & View',
    description: 'Upload GLB, USDZ, and GLTF files. Preview models in 3D with auto-rotation, zoom, and lighting controls.',
    color: 'from-purple-500 to-purple-700',
    bgColor: 'bg-purple-50',
    iconColor: 'text-purple-600',
  },
  {
    icon: Smartphone,
    title: 'App-Free WebAR',
    description: 'No downloads required. Users scan QR codes and experience AR directly in their mobile browser.',
    color: 'from-accent-500 to-accent-700',
    bgColor: 'bg-accent-50',
    iconColor: 'text-accent-600',
  },
  {
    icon: Palette,
    title: 'Custom Branding',
    description: 'Create branded landing pages with your logo, colors, and CTAs for a professional AR experience.',
    color: 'from-orange-500 to-orange-700',
    bgColor: 'bg-orange-50',
    iconColor: 'text-orange-600',
  },
  {
    icon: BarChart3,
    title: 'Analytics & Tracking',
    description: 'Monitor scans, track engagement, geographic data, device breakdown, and campaign performance in real-time.',
    color: 'from-cyan-500 to-cyan-700',
    bgColor: 'bg-cyan-50',
    iconColor: 'text-cyan-600',
  },
  {
    icon: Eye,
    title: 'Spatial Computing Ready',
    description: 'Compatible with Apple Vision Pro, Meta Quest, and other spatial computing headsets for immersive experiences.',
    color: 'from-rose-500 to-rose-700',
    bgColor: 'bg-rose-50',
    iconColor: 'text-rose-600',
  },
  {
    icon: Video,
    title: 'AR Video',
    description: 'Project playing videos into real-world environments. Perfect for product demos and interactive marketing.',
    color: 'from-indigo-500 to-indigo-700',
    bgColor: 'bg-indigo-50',
    iconColor: 'text-indigo-600',
  },
  {
    icon: Database,
    title: 'AR Data API',
    description: 'Push live text, status info, and dynamic content to AR codes via webhooks and API endpoints.',
    color: 'from-teal-500 to-teal-700',
    bgColor: 'bg-teal-50',
    iconColor: 'text-teal-600',
  },
  {
    icon: Smile,
    title: 'AI-Powered 3D Generation',
    description: 'Generate optimized 3D models from photos using AI. Turn product images into AR-ready assets instantly.',
    color: 'from-amber-500 to-amber-700',
    bgColor: 'bg-amber-50',
    iconColor: 'text-amber-600',
  },
];

export default function Features() {
  return (
    <section id="features" className="section-padding bg-white">
      <div className="container-custom">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary-50 border border-primary-100 mb-4">
            <span className="text-sm font-medium text-primary-700">Powerful Features</span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-dark-900 mb-4">
            Everything You Need for{' '}
            <span className="gradient-text">AR Experiences</span>
          </h2>
          <p className="text-lg text-dark-500">
            From 3D model management to analytics, our platform gives you all the tools
            to create, deploy, and track augmented reality content.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {features.map((feature, i) => (
            <div
              key={i}
              className="card p-6 group cursor-pointer"
            >
              <div className={`w-12 h-12 rounded-xl ${feature.bgColor} flex items-center justify-center mb-4 group-hover:scale-110 transition-transform duration-300`}>
                <feature.icon className={`w-6 h-6 ${feature.iconColor}`} />
              </div>
              <h3 className="text-lg font-semibold text-dark-900 mb-2">
                {feature.title}
              </h3>
              <p className="text-sm text-dark-500 leading-relaxed">
                {feature.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
