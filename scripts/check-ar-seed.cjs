// Patch only the disposable build seed. Do not use the configured database URL.
if (!process.env.VERCEL || !process.env.VERCEL_ENV) process.exit(0);
const path=require('node:path'),fs=require('node:fs');
const {PrismaClient}=require('@prisma/client');
const file=['prisma/dev.db','dev.db'].find(f=>fs.existsSync(f));
if(!file) throw Error('Missing AR seed');
const db=new PrismaClient({datasources:{db:{url:'file:'+path.resolve(file)}}});
async function upgrade(){
 await db.$transaction(async tx=>{
  const fields=await tx.$queryRawUnsafe('PRAGMA table_info("ARCode")');
  if(!fields.length) throw Error('Missing ARCode table');
  if(!fields.some(f=>f.name==='referenceId')) await tx.$executeRawUnsafe('ALTER TABLE "ARCode" ADD COLUMN "referenceId" TEXT');
  if(!fields.some(f=>f.name==='editPassword')) await tx.$executeRawUnsafe('ALTER TABLE "ARCode" ADD COLUMN "editPassword" TEXT');
  for(const key of ['metaPixelId','gaMeasurementId','brandLogo','ctaText','ctaUrl','customPage','settings']){
   if(!fields.some(f=>f.name===key)) await tx.$executeRawUnsafe('ALTER TABLE "ARCode" ADD COLUMN "' + key + '" TEXT');
  }
  await tx.$executeRawUnsafe('CREATE UNIQUE INDEX IF NOT EXISTS "ARCode_referenceId_key" ON "ARCode"("referenceId")');
 });
 await db.aRCode.findFirst({include:{model:true}});
 console.log('AR seed schema verified');
}
upgrade().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.$disconnect());
