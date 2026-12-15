'use client';

import { useState } from 'react';
import { Scan, RotateCcw, ZoomIn, Sun, Move3d } from 'lucide-react';

export default function DemoSection() {
  const [activeTab, setActiveTab] = useState<'preview' | 'qr'>('preview');

  return (
    <section className="section-padding bg-dark-50">
      <div className="container-custom">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary-50 border border-primary-100 mb-4">
            <span className="text-sm font-medium text-primary-700">Live Demo</span>
          </div>
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-dark-900 mb-4">
            See It In Action
          </h2>
          <p className="text-lg text-dark-500">
            Experience our 3D model viewer and AR preview capabilities right here.
          </p>
        </div>

        <div className="max-w-5xl mx-auto">
          <div className="card-elevated overflow-hidden">
            <div className="flex border-b border-dark-100">
              <button
                onClick={() => setActiveTab('preview')}
                className={`flex-1 px-6 py-4 text-sm font-medium transition-colors ${
                  activeTab === 'preview'
                    ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50/50'
                    : 'text-dark-500 hover:text-dark-700'
                }`}
              >
                3D Preview
              </button>
              <button
                onClick={() => setActiveTab('qr')}
                className={`flex-1 px-6 py-4 text-sm font-medium transition-colors ${
                  activeTab === 'qr'
                    ? 'text-primary-600 border-b-2 border-primary-600 bg-primary-50/50'
                    : 'text-dark-500 hover:text-dark-700'
                }`}
              >
                QR Code
              </button>
            </div>

            <div className="p-6 lg:p-8">
              {activeTab === 'preview' ? (
                <div className="grid lg:grid-cols-3 gap-6">
                  <div className="lg:col-span-2">
                    <div className="aspect-[4/3] bg-gradient-to-br from-dark-100 to-dark-50 rounded-2xl flex items-center justify-center relative overflow-hidden">
                      <div className="absolute inset-0 grid-pattern opacity-50" />
                      <div className="relative text-center">
                        <div className="w-32 h-32 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-primary-100 to-purple-100 flex items-center justify-center animate-float">
                          <Move3d className="w-16 h-16 text-primary-500" />
                        </div>
                        <p className="text-dark-500 text-sm font-medium">
                          Interactive 3D Model Viewer
                        </p>
                        <p className="text-dark-400 text-xs mt-1">
                          Upload a GLB/USDZ file to preview
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <h4 className="font-semibold text-dark-900">Controls</h4>
                    {[
                      { icon: RotateCcw, label: 'Auto Rotate', desc: 'Spin model automatically' },
                      { icon: ZoomIn, label: 'Zoom', desc: 'Scroll to zoom in/out' },
                      { icon: Sun, label: 'Lighting', desc: 'Adjust exposure and shadows' },
                      { icon: Scan, label: 'AR View', desc: 'View in augmented reality' },
                    ].map((control, i) => (
                      <div key={i} className="flex items-center gap-3 p-3 rounded-xl bg-dark-50 hover:bg-dark-100 transition-colors cursor-pointer">
                        <div className="w-9 h-9 rounded-lg bg-white flex items-center justify-center shadow-sm">
                          <control.icon className="w-4 h-4 text-dark-600" />
                        </div>
                        <div>
                          <div className="text-sm font-medium text-dark-900">{control.label}</div>
                          <div className="text-xs text-dark-400">{control.desc}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-center py-8">
                  <div className="w-48 h-48 mx-auto mb-6 rounded-2xl bg-white shadow-lg border-2 border-dark-100 flex items-center justify-center">
                    <div className="grid grid-cols-7 grid-rows-7 gap-0.5 w-36 h-36">
                      {Array.from({ length: 49 }).map((_, i) => (
                        <div
                          key={i}
                          className={`rounded-[2px] ${
                            Math.random() > 0.4 ? 'bg-dark-900' : 'bg-white'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <h4 className="text-lg font-semibold text-dark-900 mb-2">
                    Your AR QR Code
                  </h4>
                  <p className="text-sm text-dark-500 mb-6">
                    Scan this code with your smartphone to launch the AR experience
                  </p>
                  <div className="flex justify-center gap-3">
                    <button className="btn-primary text-sm">Download PNG</button>
                    <button className="btn-secondary text-sm">Download SVG</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
