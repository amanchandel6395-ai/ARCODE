const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding initial data...');

  const password = await bcrypt.hash('admin123', 10);

  const user = await prisma.user.upsert({
    where: { email: 'admin@arcode.pro' },
    update: {},
    create: {
      name: 'Studio Admin',
      email: 'admin@arcode.pro',
      password,
      plan: 'standard',
      apiKey: 'ak_live_79f32148bcf74291882ef94361c47a0b',
    },
  });

  const model1 = await prisma.model3D.create({
    data: {
      name: 'Modern Lounge Chair',
      description: 'Mid-century lounge chair with leather cushions and oak wood base.',
      fileUrl: 'https://modelviewer.dev/shared-assets/models/Astronaut.glb',
      fileType: 'model/gltf-binary',
      fileSize: 4800000,
      format: 'GLB',
      status: 'ready',
      userId: user.id,
    },
  });

  await prisma.aRCode.upsert({
    where: { id: 'demo-1' },
    update: {},
    create: {
      id: 'demo-1',
      title: 'Modern Lounge Chair 3D',
      description: 'View this modern furniture piece at real-world scale in your room.',
      type: '3d_model',
      status: 'active',
      brandColor: '#3b82f6',
      ctaText: 'Buy on Store',
      ctaUrl: 'https://example.com/furniture',
      scanCount: 642,
      userId: user.id,
      modelId: model1.id,
      arExperienceUrl: 'http://localhost:3000/ar/demo-1',
    },
  });

  console.log('Seeding complete! Default login: admin@arcode.pro / admin123');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
