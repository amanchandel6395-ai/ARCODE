const { PrismaClient } = require('@prisma/client');
const QRCode = require('qrcode');
const fs = require('fs');
const path = require('path');

const prisma = new PrismaClient();

async function run() {
  const user = await prisma.user.findFirst();
  if (!user) {
    console.log('No user found');
    return;
  }

  // 1. Create 3D Model entry
  const model = await prisma.model3D.create({
    data: {
      name: 'Cosmic Brilliant Gold Gem',
      description: 'Faceted procedural brilliant diamond crystal rendered in metallic PBR gold.',
      fileUrl: '/uploads/gold-gem.glb',
      fileType: 'model/gltf-binary',
      fileSize: 7236,
      format: 'GLB',
      status: 'ready',
      userId: user.id,
      metadata: JSON.stringify({
        triangles: 240,
        vertices: 240,
        material: 'PBR Metallic Gold (Roughness 0.12, Metallic 0.95)',
        generator: 'AR Code Pro Procedural Engine'
      })
    }
  });

  const experienceUrl = 'http://localhost:3000/ar/gold-gem-3d';

  // 2. Generate high-res QR code PNG
  const qrDataUrl = await QRCode.toDataURL(experienceUrl, {
    width: 600,
    margin: 2,
    color: {
      dark: '#d97706',
      light: '#ffffff'
    },
    errorCorrectionLevel: 'H'
  });

  // Save QR code image to public/uploads/gold-gem-qr.png
  const base64Data = qrDataUrl.replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync(
    path.join(__dirname, '../public/uploads/gold-gem-qr.png'),
    base64Data,
    'base64'
  );

  // 3. Create ARCode entry
  const arCode = await prisma.aRCode.upsert({
    where: { id: 'gold-gem-3d' },
    update: {
      title: 'Cosmic Brilliant Gold Gem 3D',
      description: 'Faceted procedural gemstone floating in Augmented Reality with dynamic lighting.',
      type: '3d_model',
      status: 'active',
      brandColor: '#d97706',
      ctaText: 'Claim 3D Artifact',
      ctaUrl: 'http://localhost:3000/dashboard/models',
      qrCodeUrl: '/uploads/gold-gem-qr.png',
      arExperienceUrl: experienceUrl,
      modelId: model.id,
      settings: JSON.stringify({
        autoRotate: true,
        shadowIntensity: 1.5,
        exposure: 1.2
      })
    },
    create: {
      id: 'gold-gem-3d',
      title: 'Cosmic Brilliant Gold Gem 3D',
      description: 'Faceted procedural gemstone floating in Augmented Reality with dynamic lighting.',
      type: '3d_model',
      status: 'active',
      brandColor: '#d97706',
      ctaText: 'Claim 3D Artifact',
      ctaUrl: 'http://localhost:3000/dashboard/models',
      qrCodeUrl: '/uploads/gold-gem-qr.png',
      arExperienceUrl: experienceUrl,
      userId: user.id,
      modelId: model.id,
      settings: JSON.stringify({
        autoRotate: true,
        shadowIntensity: 1.5,
        exposure: 1.2
      })
    }
  });

  console.log('Successfully registered and created Gold Gem AR Code:', arCode.id);
  await prisma.$disconnect();
}

run();
