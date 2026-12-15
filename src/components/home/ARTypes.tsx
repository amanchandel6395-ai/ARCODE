'use client';

import { useState } from 'react';
import { Cuboid as Cube3d, Video, Type, Image, DoorOpen, Smile, Scan, Database } from 'lucide-react';

const arTypes = [
  {
    id: '3d_model',
    icon: Cube3d,
    title: 'AR 3D Model',
    description: 'Upload and display interactive 3D models in augmented reality. Support for GLB, USDZ, and GLTF formats with auto-rotation, zoom, and lighting.',
    preview: 'View products, furniture, art, and objects in real-world scale right from your space.',
    color: 'bg-primary-500',
    lightColor: 'bg-primary-50',
    textColor: 'text-primary-600',
  },
  {
    id: 'ar_video',
    icon: Video,
    title: 'AR Video',
    description: 'Project playing videos into augmented reality environments. Perfect for product demos, tutorials, and interactive marketing campaigns.',
    preview: 'Stream immersive video content overlaid on physical surfaces and spaces.',
    color: 'bg-indigo-500',
    lightColor: 'bg-indigo-50',
    textColor: 'text-indigo-600',
  },
  {
    id: 'ar_text',
    icon: Type,
    title: 'AR Text',
    description: 'Display 3D floating text in augmented reality. Create eye-catching headlines, announcements, and information displays.',
    preview: 'Generate dynamic 3D text that hovers in real-world environments.',
    color: 'bg-purple-500',
    lightColor: 'bg-purple-50',
    textColor: 'text-purple-600',
  },
  {
    id: 'ar_photo',
    icon: Image,
    title: 'AR Photo',
    description: 'Showcase images, logos, and visual stories in 3D space. Transform flat images into spatial visual experiences.',
    preview: 'Display photos and images floating in AR with depth and presence.',
    color: 'bg-rose-500',
    lightColor: 'bg-rose-50',
    textColor: 'text-rose-600',
  },
  {
    id: 'ar_portal',
    icon: DoorOpen,
    title: 'AR Portal',
    description: 'Design immersive 3D gateway environments. Create virtual doorways that transport users into fully immersive 360° worlds.',
    preview: 'Build walk-through portals into virtual rooms, galleries, and environments.',
    color: 'bg-accent-500',
    lightColor: 'bg-accent-50',
    textColor: 'text-accent-600',
  },
  {
    id: 'ar_face_filter',
    icon: Smile,
    title: 'AR Face Filters',
    description: 'Create face-tracking AR filters for social media integration. Build custom filters for Instagram, Snapchat, and TikTok campaigns.',
    preview: 'Design branded face filters with real-time face tracking and effects.',
    color: 'bg-orange-500',
    lightColor: 'bg-orange-50',
    textColor: 'text-orange-600',
  },
  {
    id: 'ar_splat',
    icon: Scan,
    title: 'AR Splat (Gaussian)',
    description: 'Use Gaussian Splatting technology to generate hyper-realistic 3D renderings from video captures. Create photorealistic AR experiences.',
    preview: 'Transform video scans into stunning photorealistic 3D AR content.',
    color: 'bg-cyan-500',
    lightColor: 'bg-cyan-50',
    textColor: 'text-cyan-600',
  },
  {
    id: 'ar_data',
    icon: Database,
    title: 'AR Data',
    description: 'Broadcast real-time dynamic text and status information viewable through AR codes. Perfect for logistics, IoT, and smart packaging.',
    preview: 'Push live data, package updates, and status feeds to AR codes via API.',
    color: 'bg-teal-500',
    lightColor: 'bg-teal-50',
    textColor: 'text-teal-600',
  },
];

export default function ARTypes() {
  const [activeType, setActiveType] = useState(arTypes[0]);

  return (
    <section id="ar-types" className="section-padding bg-white">
      <div className="container-custom">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-purple-50 border border-purple-100 mb-4">
            <span className="text-sm font-medium text-purple-700">AR Content Types</span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-dark-900 mb-4">
            Multiple AR{' '}
            <span className="gradient-text">Experience Types</span>
          </h2>
          <p className="text-lg text-dark-500">
            Create diverse AR content types from 3D models to face filters, videos to data feeds.
          </p>
        </div>

        <div className="grid lg:grid-cols-5 gap-8">
          <div className="lg:col-span-2 space-y-2">
            {arTypes.map((type) => (
              <button
                key={type.id}
                onClick={() => setActiveType(type)}
                className={`w-full flex items-center gap-3 p-4 rounded-xl text-left transition-all duration-200 ${
                  activeType.id === type.id
                    ? 'bg-dark-900 text-white shadow-lg'
                    : 'hover:bg-dark-50 text-dark-700'
                }`}
              >
                <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                  activeType.id === type.id ? 'bg-white/20' : type.lightColor
                }`}>
                  <type.icon className={`w-5 h-5 ${
                    activeType.id === type.id ? 'text-white' : type.textColor
                  }`} />
                </div>
                <span className="text-sm font-medium">{type.title}</span>
              </button>
            ))}
          </div>

          <div className="lg:col-span-3">
            <div className="card-elevated p-8 lg:p-10 h-full">
              <div className={`w-16 h-16 rounded-2xl ${activeType.lightColor} flex items-center justify-center mb-6`}>
                <activeType.icon className={`w-8 h-8 ${activeType.textColor}`} />
              </div>
              <h3 className="text-2xl font-bold text-dark-900 mb-3">
                {activeType.title}
              </h3>
              <p className="text-dark-500 leading-relaxed mb-6">
                {activeType.description}
              </p>
              <div className="bg-dark-50 rounded-xl p-6 mb-6">
                <p className="text-sm text-dark-600 italic">
                  &ldquo;{activeType.preview}&rdquo;
                </p>
              </div>
              <div className="flex gap-3">
                <button className="btn-primary text-sm px-5 py-2.5">
                  Try {activeType.title}
                </button>
                <button className="btn-secondary text-sm px-5 py-2.5">
                  View Examples
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
