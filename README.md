# AR Code Pro 🚀
### Enterprise Augmented Reality (AR) QR Code SaaS Platform

Inspired by [ar-code.com](https://ar-code.com), **AR Code Pro** is a modern, end-to-end WebAR SaaS platform designed to create, host, brand, and track Augmented Reality QR Codes.

---

## 🌟 Key Features

### 1. Zero-App WebAR Experience
* **iOS Quick Look**: Instant native USDZ AR placement on iPhones, iPads, and Apple Vision Pro (visionOS).
* **Google Scene Viewer**: Instant native GLB placement powered by ARCore on Android devices.
* **Desktop WebGL Fallback**: Interactive 3D turntable viewer with lighting controls, auto-rotate, and cross-device QR scan card.

### 2. Multi-Format AR Content Types
* **AR 3D Model**: Upload GLB, USDZ, GLTF, OBJ assets for instant 3D room placement.
* **AR Video**: Project interactive video billboards in 3D physical environments.
* **AR 3D Text**: Glowing floating text displays for messages and signage.
* **AR Spatial Photo**: Floating framed photographs and artwork.
* **AR Portal**: Walk-through virtual portals leading into 360° panoramas.
* **AR Face Filters**: Front-camera tracking for branded social filters.
* **AR Live Data**: Stream real-time status counters and IoT sensor readings to active QR codes.

### 3. Studio Management Dashboard
* **Dynamic QR Code Generation**: Customizable brand colors, embedded logos, and PNG/SVG downloads.
* **Real-time Analytics**: Scan counts, device breakdown (iOS vs Android vs Headsets), geo-tracking, and CSV export.
* **3D Asset Library**: Manage 3D model files with format conversion indicators and poly counts.
* **Developer REST API**: Programmatic AR code generation and webhook integration.

---

## 🛠 Tech Stack

* **Framework**: Next.js 14 (App Router) + TypeScript
* **Styling**: Tailwind CSS + Custom Mesh Gradients
* **3D Engine**: Google `<model-viewer>` + Three.js WebGL
* **QR Engine**: `qrcode` + Canvas vector export
* **Database & ORM**: SQLite + Prisma ORM
* **Authentication**: JWT-based session security with bcrypt password hashing

---

## 🚀 Quick Start

### 1. Install Dependencies
\`\`\`bash
npm install
\`\`\`

### 2. Initialize Database & Seed
\`\`\`bash
npx prisma db push
npx prisma db seed
\`\`\`

### 3. Start Development Server
\`\`\`bash
npm run dev
\`\`\`

Visit:
* **Landing Page**: [http://localhost:3000](http://localhost:3000)
* **Studio Dashboard**: [http://localhost:3000/dashboard](http://localhost:3000/dashboard)
* **Create Studio**: [http://localhost:3000/dashboard/create](http://localhost:3000/dashboard/create)
* **Live WebAR Experience**: [http://localhost:3000/ar/demo-1](http://localhost:3000/ar/demo-1)

---

## 🔑 Default Credentials

* **Email**: \`admin@arcode.pro\`
* **Password**: \`admin123\`
* **API Key**: \`ak_live_79f32148bcf74291882ef94361c47a0b\`
