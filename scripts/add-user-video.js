const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function run() {
  const user = await prisma.user.findFirst();
  if (!user) {
    console.log('No user found');
    return;
  }

  const code = await prisma.aRCode.upsert({
    where: { id: 'user-ar-video' },
    update: {
      title: 'Cinematic AI Spatial Showcase',
      description: 'High-definition 2560x1440 spatial video billboard in Augmented Reality.',
      type: 'ar_video',
      status: 'active',
      brandColor: '#10b981',
      ctaText: 'Explore More',
      ctaUrl: 'http://localhost:3000',
      arExperienceUrl: 'http://localhost:3000/ar/user-ar-video',
      settings: JSON.stringify({
        videoUrl: '/uploads/user-video-portrait.mp4',
        thumbnailUrl: '/uploads/thumbnail.jpg',
        autoPlay: true,
        loop: true,
        resolution: '480x906 Portrait AR',
        duration: '15.08s'
      })
    },
    create: {
      id: 'user-ar-video',
      title: 'Cinematic AI Spatial Showcase',
      description: 'Full-scale 3D transparent portrait AR experience.',
      type: 'ar_video',
      status: 'active',
      brandColor: '#10b981',
      ctaText: 'Explore More',
      ctaUrl: 'http://localhost:3000',
      arExperienceUrl: 'http://localhost:3000/ar/user-ar-video',
      userId: user.id,
      settings: JSON.stringify({
        videoUrl: '/uploads/user-video-portrait.mp4',
        thumbnailUrl: '/uploads/thumbnail.jpg',
        autoPlay: true,
        loop: true,
        resolution: '480x906 Portrait AR',
        duration: '15.08s'
      })
    }
  });

  console.log('Successfully created AR Code for uploaded video:', code.id);
  await prisma.$disconnect();
}

run();
