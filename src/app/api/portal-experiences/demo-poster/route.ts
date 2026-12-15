import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Generates a high-contrast, feature-rich printable SVG test poster for MindAR image tracking
 * and real-world physical wall poster testing (Bolta Poster 3D).
 */
export async function GET() {
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="840" height="1188" viewBox="0 0 840 1188">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="50%" stop-color="#1e1b4b"/>
      <stop offset="100%" stop-color="#312e81"/>
    </linearGradient>
    <linearGradient id="portalRing" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="50%" stop-color="#818cf8"/>
      <stop offset="100%" stop-color="#f472b6"/>
    </linearGradient>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>
    </pattern>
  </defs>

  <rect width="840" height="1188" fill="url(#bg)"/>
  <rect width="840" height="1188" fill="url(#grid)"/>

  <!-- High-contrast asymmetric corner fiducials for reliable feature tracking -->
  <g stroke="#38bdf8" stroke-width="8" fill="none">
    <path d="M 48 120 L 48 48 L 120 48"/>
    <path d="M 720 48 L 792 48 L 792 120"/>
    <path d="M 48 1068 L 48 1140 L 120 1140"/>
    <path d="M 720 1140 L 792 1140 L 792 1068"/>
  </g>
  <polygon points="72,72 118,72 72,118" fill="#f472b6"/>
  <circle cx="768" cy="76" r="18" fill="#34d399"/>
  <rect x="64" y="1096" width="32" height="32" transform="rotate(22 80 1112)" fill="#fbbf24"/>
  <polygon points="768,1088 796,1136 740,1136" fill="#38bdf8"/>

  <!-- Header -->
  <text x="420" y="150" text-anchor="middle" fill="#a5b4fc" font-family="system-ui, sans-serif" font-size="26" font-weight="700" letter-spacing="6">ZUIT AR STUDIO • PRINTABLE TARGET</text>
  <text x="420" y="218" text-anchor="middle" fill="#ffffff" font-family="system-ui, sans-serif" font-size="60" font-weight="900">BOLTA POSTER 3D</text>
  <text x="420" y="264" text-anchor="middle" fill="#cbd5e1" font-family="system-ui, sans-serif" font-size="24">Point camera at this poster to watch the 3D character step out</text>

  <!-- Rich geometric portal emblem (high natural feature density for MindAR/CV) -->
  <g transform="translate(420, 620)">
    <circle r="265" fill="none" stroke="url(#portalRing)" stroke-width="14" stroke-dasharray="28 14"/>
    <circle r="225" fill="#020617" stroke="#6366f1" stroke-width="4"/>
    <polygon points="0,-200 173,100 -173,100" fill="none" stroke="#38bdf8" stroke-width="5" opacity="0.8"/>
    <polygon points="0,200 173,-100 -173,-100" fill="none" stroke="#f472b6" stroke-width="5" opacity="0.8"/>
    <circle cx="-110" cy="-85" r="24" fill="#fbbf24"/>
    <circle cx="115" cy="-70" r="18" fill="#34d399"/>
    <rect x="-125" y="75" width="44" height="44" rx="8" fill="#a78bfa"/>
    <polygon points="105,65 145,120 70,120" fill="#fb7185"/>
    <!-- Silhouette portal doorway -->
    <rect x="-68" y="-120" width="136" height="240" rx="68" fill="#1e293b" stroke="#e2e8f0" stroke-width="5"/>
    <circle cx="0" cy="-42" r="28" fill="#e2e8f0"/>
    <path d="M -42 95 C -42 20, 42 20, 42 95 Z" fill="#e2e8f0"/>
  </g>

  <!-- Footer -->
  <rect x="110" y="960" width="620" height="120" rx="20" fill="rgba(15,23,42,0.85)" stroke="#475569" stroke-width="2"/>
  <text x="420" y="1010" text-anchor="middle" fill="#38bdf8" font-family="system-ui, sans-serif" font-size="24" font-weight="700">AR CHARACTER PORTAL PROTOTYPE</text>
  <text x="420" y="1048" text-anchor="middle" fill="#94a3b8" font-family="system-ui, sans-serif" font-size="20">Scale: 42 cm × 59.4 cm (A2) • Hybrid WebXR + MindAR Target</text>
</svg>`;

  return new NextResponse(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
