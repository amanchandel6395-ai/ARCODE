'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Play, Scan, Smartphone, Globe, Zap } from 'lucide-react';

export default function Hero() {
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      setMousePos({
        x: (e.clientX / window.innerWidth - 0.5) * 20,
        y: (e.clientY / window.innerHeight - 0.5) * 20,
      });
    };
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  return (
    <section className="relative min-h-screen flex items-center overflow-hidden bg-mesh">
      <div className="absolute inset-0 grid-pattern" />

      {/* Floating orbs */}
      <div
        className="absolute top-20 left-10 w-72 h-72 bg-primary-400/20 rounded-full blur-3xl"
        style={{ transform: `translate(${mousePos.x}px, ${mousePos.y}px)` }}
      />
      <div
        className="absolute bottom-20 right-10 w-96 h-96 bg-purple-400/15 rounded-full blur-3xl"
        style={{ transform: `translate(${-mousePos.x}px, ${-mousePos.y}px)` }}
      />
      <div
        className="absolute top-1/2 left-1/2 w-64 h-64 bg-accent-400/10 rounded-full blur-3xl"
        style={{ transform: `translate(${mousePos.x * 0.5}px, ${mousePos.y * 0.5}px)` }}
      />

      <div className="container-custom relative z-10 pt-24 pb-16 lg:pt-32 lg:pb-24">
        <div className="grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary-50 border border-primary-100 mb-6 animate-fade-in">
              <Zap className="w-4 h-4 text-primary-600" />
              <span className="text-sm font-medium text-primary-700">
                WebAR — No App Required
              </span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl xl:text-7xl font-bold tracking-tight leading-[1.1] mb-6 animate-slide-up">
              Create{' '}
              <span className="gradient-text">Augmented Reality</span>{' '}
              Experiences with{' '}
              <span className="relative">
                QR Codes
                <svg
                  className="absolute -bottom-2 left-0 w-full"
                  viewBox="0 0 200 12"
                  fill="none"
                >
                  <path
                    d="M2 8C50 2 150 2 198 8"
                    stroke="url(#underline)"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                  <defs>
                    <linearGradient id="underline" x1="0" y1="0" x2="200" y2="0">
                      <stop stopColor="#3b82f6" />
                      <stop offset="1" stopColor="#22c55e" />
                    </linearGradient>
                  </defs>
                </svg>
              </span>
            </h1>

            <p className="text-lg text-dark-500 leading-relaxed mb-8 max-w-lg animate-slide-up" style={{ animationDelay: '0.1s' }}>
              Transform any 3D model, video, or image into an immersive AR experience.
              Generate a QR code, scan it with any smartphone, and watch your content come alive
              — right in the real world.
            </p>

            <div className="flex flex-col sm:flex-row gap-4 mb-12 animate-slide-up" style={{ animationDelay: '0.2s' }}>
              <Link href="/auth/register" className="btn-primary text-base px-8 py-4 gap-2">
                Start Creating Free
                <ArrowRight className="w-5 h-5" />
              </Link>
              <button className="btn-secondary text-base px-8 py-4 gap-2">
                <Play className="w-5 h-5 text-primary-600" />
                Watch Demo
              </button>
            </div>

            <div className="flex items-center gap-8 animate-fade-in" style={{ animationDelay: '0.3s' }}>
              {[
                { icon: Scan, label: '50K+', sublabel: 'AR Codes Created' },
                { icon: Smartphone, label: '2M+', sublabel: 'Scans Monthly' },
                { icon: Globe, label: '120+', sublabel: 'Countries' },
              ].map((stat, i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-dark-50 flex items-center justify-center">
                    <stat.icon className="w-5 h-5 text-dark-400" />
                  </div>
                  <div>
                    <div className="text-lg font-bold text-dark-900">{stat.label}</div>
                    <div className="text-xs text-dark-400">{stat.sublabel}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="relative lg:pl-8">
            <div
              className="relative animate-float"
              style={{ transform: `translate(${mousePos.x * 0.3}px, ${mousePos.y * 0.3}px)` }}
            >
              {/* Phone mockup with AR experience */}
              <div className="relative mx-auto w-72 sm:w-80">
                <div className="relative bg-dark-900 rounded-[2.5rem] p-3 shadow-2xl shadow-dark-900/30">
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-32 h-6 bg-dark-900 rounded-b-2xl z-10" />
                  <div className="relative bg-gradient-to-br from-primary-100 via-white to-accent-50 rounded-[2rem] overflow-hidden aspect-[9/19]">
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="text-center p-6">
                        <div className="w-32 h-32 mx-auto mb-4 rounded-2xl bg-white shadow-lg flex items-center justify-center border-4 border-dark-100">
                          <div className="grid grid-cols-5 grid-rows-5 gap-0.5 w-24 h-24">
                            {Array.from({ length: 25 }).map((_, i) => (
                              <div
                                key={i}
                                className={`rounded-sm ${
                                  [0,1,2,4,5,6,8,10,12,14,16,18,20,22,23,24].includes(i)
                                    ? 'bg-dark-900'
                                    : 'bg-white'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                        <p className="text-sm font-medium text-dark-700 mb-2">
                          Scan to View in AR
                        </p>
                        <div className="flex justify-center gap-1">
                          {[...Array(3)].map((_, i) => (
                            <div
                              key={i}
                              className="w-2 h-2 rounded-full bg-primary-500 animate-pulse"
                              style={{ animationDelay: `${i * 0.3}s` }}
                            />
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Floating 3D elements */}
                    <div className="absolute top-8 right-4 w-16 h-16 bg-primary-500/20 rounded-xl rotate-12 animate-float" />
                    <div className="absolute bottom-16 left-4 w-12 h-12 bg-accent-500/20 rounded-lg -rotate-12 animate-float" style={{ animationDelay: '1s' }} />
                    <div className="absolute top-1/3 left-6 w-8 h-8 bg-purple-500/20 rounded-full animate-float" style={{ animationDelay: '2s' }} />
                  </div>
                </div>

                {/* Floating badges */}
                <div className="absolute -top-4 -right-4 bg-white rounded-xl shadow-lg shadow-dark-900/10 p-3 animate-float" style={{ animationDelay: '0.5s' }}>
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-accent-100 flex items-center justify-center">
                      <Scan className="w-4 h-4 text-accent-600" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-dark-900">AR Ready</div>
                      <div className="text-[10px] text-dark-400">iOS & Android</div>
                    </div>
                  </div>
                </div>

                <div className="absolute -bottom-2 -left-8 bg-white rounded-xl shadow-lg shadow-dark-900/10 p-3 animate-float" style={{ animationDelay: '1.5s' }}>
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center">
                      <Globe className="w-4 h-4 text-primary-600" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-dark-900">WebAR</div>
                      <div className="text-[10px] text-dark-400">No app needed</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
