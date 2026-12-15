// Run after next build with playwright-core and @sparticuz/chromium on NODE_PATH.
const chromium = require('@sparticuz/chromium');
const {chromium: engine} = require('playwright-core');
const {spawn} = require('node:child_process');
const assert = require('node:assert/strict');
const app = spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','3281'],{stdio:'inherit'});
const root='http://127.0.0.1:3281';
async function run(){
 const browser=await engine.launch({executablePath:await chromium.executablePath(),args:chromium.args,headless:true});
 try{
 const page=await browser.newPage({viewport:{width:412,height:880}});
 page.setDefaultTimeout(20000);
 page.on('pageerror',e=>console.log('AR_TEST browser error',e.message.slice(0,120)));
 let writes=0;
 await page.route('**/*',route=>{
  if(!['GET','HEAD'].includes(route.request().method())){writes++;return route.abort()}
  return route.continue()
 });
 await page.goto(root+'/dashboard/tools/object-capture',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>Object.keys(document.querySelector('[data-testid="mv-input-front"]')||{}).some(k=>k.startsWith('__reactProps')));
 const photos=await page.evaluate(()=>[180,200,120,130].map((w,i)=>{
 const c=document.createElement('canvas');c.width=400;c.height=720;
 const g=c.getContext('2d');g.fillStyle='#00ff00';g.fillRect(0,0,400,720);
 g.fillStyle=['#2244aa','#cc3344','#4444cc','#aaaaaa'][i];g.fillRect(200-w/2,122,w,360);
 g.fillRect(155,20,90,112);g.fillRect(140,470,45,210);g.fillRect(215,470,45,210);
 return c.toDataURL().split(',')[1]
 }));
 const upload=(slot,index)=>page.getByTestId('mv-input-'+slot).setInputFiles({name:slot+'.png',mimeType:'image/png',buffer:Buffer.from(photos[index],'base64')});
 const build=page.getByTestId('build-multiview-glb-btn');
 await upload('front',0);await upload('back',1);await upload('right',2);
 assert(await build.isDisabled());console.log('AR_TEST missing view PASS');
 await upload('left',0);await build.click();
 await page.getByText(/appears to repeat/).first().waitFor();
 console.log('AR_TEST duplicate PASS');
 await upload('left',3);await build.click();
 const download=page.locator('a[download="preview.glb"]');
 await download.waitFor();
 const stats=await download.evaluate(async a=>{
 const data=await (await fetch(a.href)).arrayBuffer(),v=new DataView(data);
 const json=JSON.parse(new TextDecoder().decode(data.slice(20,20+v.getUint32(12,true))));
 return [v.getUint32(0,true),v.getUint32(8,true)===data.byteLength,json.accessors[0].min[1],json.accessors[0].max[1]]
 });
 assert(stats[0]===0x46546c67 && stats[1] && stats[2]===0 && Math.abs(stats[3]-1.7)<.001);
 console.log('AR_TEST GLB height and header PASS');
 await page.waitForFunction(()=>document.querySelector('model-viewer')?.loaded);
 console.log('AR_TEST viewer PASS');
 await page.getByText('Discard preview').click();await build.waitFor();
 assert.equal(writes,0);console.log('AR_TEST local discard PASS');
 await page.getByRole('checkbox').first().check();
 await build.click();
 await page.getByText(/Front: use one full-length person/).first().waitFor({timeout:45000});
 console.log('AR_TEST AI models loaded and nonhuman rejected PASS');
 for(const endpoint of ['/api/ar-codes?limit=60','/api/models']){
   const res=await page.request.get(root+endpoint);
   assert.equal(res.status(),200,endpoint+' status '+res.status());
   console.log('AR_TEST '+endpoint+' PASS');
 }
 await page.goto(root+'/dashboard/tools/ar-video',{waitUntil:'domcontentloaded'});
 await page.locator('[data-testid="chroma-video-25d"] canvas').first().waitFor();
 console.log('AR_TEST billboard canvas PASS');
 }finally{await browser.close()}
}
run().catch(e=>{console.error('AR_TEST FAIL',e.message.slice(0,450));process.exitCode=1}).finally(()=>app.kill());
