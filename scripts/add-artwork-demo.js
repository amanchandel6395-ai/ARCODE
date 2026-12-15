const { PrismaClient } = require('@prisma/client');
const QRCode = require('qrcode');
const fs = require('fs');
const prisma = new PrismaClient();

async function run() {
  const user = await prisma.user.findFirst();
  const url = 'https://emotions-trail-dover-surgeons.trycloudflare.com/ar/artwork-demo';
  const qrDataUrl = await QRCode.toDataURL(url, {
    width: 512,
    margin: 2,
    color: { dark: '#e11d48', light: '#ffffff' },
    errorCorrectionLevel: 'H',
  });
  fs.writeFileSync('public/uploads/artwork-demo-qr.png', qrDataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');

  await prisma.aRCode.upsert({
    where: { id: 'artwork-demo' },
    update: {
      arExperienceUrl: url,
      qrCodeUrl: '/uploads/artwork-demo-qr.png',
    },
    create: {
      id: 'artwork-demo',
      referenceId: 'artw2026',
      title: 'Masterpiece Spatial Artwork AR',
      description: 'Scan with iPhone or Android to view this framed artwork in your room.',
      type: 'ar_photo',
      status: 'active',
      brandColor: '#e11d48',
      ctaText: 'Open Artwork Studio',
      ctaUrl: 'https://emotions-trail-dover-surgeons.trycloudflare.com/dashboard/tools/ar-photo',
      arExperienceUrl: url,
      qrCodeUrl: '/uploads/artwork-demo-qr.png',
      userId: user.id,
      settings: JSON.stringify({
        photoUrl: 'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?w=800&auto=format&fit=crop',
        frameStyle: 'gold-ornate',
        frameWidth: 24,
        depth: 15,
      }),
    },
  });
  console.log('Artwork AR ready:', url);
  await prisma.$disconnect();
}

run();
