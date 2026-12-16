// Run after next build with playwright-core and @sparticuz/chromium on NODE_PATH.
const chromium = require('@sparticuz/chromium');
const {chromium: engine} = require('playwright-core');
const {spawn} = require('node:child_process');
const assert = require('node:assert/strict');
const app = spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','3281'],{stdio:'inherit'});
const root='http://127.0.0.1:3281';
async function tracking(){
 const THREE=require('three'),fs=require('node:fs');
 const sourceCode=fs.readFileSync('src/components/ar/ChromaVideoAR.tsx','utf8');
 const start=sourceCode.indexOf('const wall = paramsRef.current.orientationMode');
 assert(start>0);
 const logic=sourceCode.slice(start,sourceCode.indexOf('      } catch (e)',start));
 for(const mode of ['vertical','wall-billboard']){
  const wallMode=mode==='wall-billboard',events={},space={addEventListener:(k,f)=>events[k]=f};
  const session={...space,visibilityState:'visible'};
  const origin3=new THREE.Vector3(0,0,-2);
  const viewer=new THREE.Vector3(.35,1.55,0);
  const obj=()=>new THREE.Group();
  let tick,pose,anchored=true;
  const charAnchor=obj(),shadowCatcher=obj(),ring=obj();
  ring.visible=false;
  const mocks={THREE,session,space,source:{},paramsRef:{current:{orientationMode:mode,scale:1}},hud:{},
   renderer:{setAnimationLoop:f=>tick=f,render(){}},charAnchor,shadowCatcher,ring,scene:{},camera:{},
   disposed:false,closed:false,updateMedia(){},XRRigidTransform:class{constructor(p,q){this.position=p.clone();this.orientation=q.clone()}}};
  new Function(...Object.keys(mocks),'let anchor;'+logic)(...Object.values(mocks));
  const frame=(wall=wallMode,move=0,loss=false)=>tick(0,{
   getViewerPose:()=>loss?null:{transform:{position:viewer}},
   getHitTestResults:()=>[{getPose:()=>({transform:{position:origin3.clone().addScalar(move),orientation:new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),wall?Math.PI/2:0)}})}],
   createAnchor:async p=>{pose=p;return {anchorSpace:{}}},
   getPose:()=>anchored?{transform:pose}:null});
  for(let i=0;i<12;i++)frame(!wallMode);
  assert(!ring.visible);
  for(let i=0;i<12;i++)frame(wallMode,i%2?.12:0);
  assert(!ring.visible);
  frame(wallMode,0,true);
  for(let i=0;i<7;i++)frame();
  assert(!ring.visible);frame();assert(ring.visible && !charAnchor.visible);
  events.select();frame();await Promise.resolve();
  assert(pose);const original=charAnchor.quaternion.clone();
  for(let i=0;i<60;i++){
   viewer.x=Math.sin(i);viewer.z=Math.cos(i);
   frame(wallMode,.3);
   assert(charAnchor.visible && charAnchor.position.distanceTo(origin3)<1e-6);
   assert(original.angleTo(charAnchor.quaternion)<1e-5);
   assert.equal(shadowCatcher.visible,!wallMode);
   if(!wallMode)assert.equal(shadowCatcher.position.y,0);
  }
  anchored=false;frame();assert(!charAnchor.visible);
  anchored=true;frame();assert(charAnchor.visible);
  frame(wallMode,0,true);assert(!charAnchor.visible);
  frame();assert(charAnchor.visible);
  console.log('AR_TEST simulated anchor, movement, loss, recovery '+mode+' PASS');
 }
}
async function benchmark(page){
 // Public Three.js example character rendered locally in the test, never uploaded.
 const inputs=await page.evaluate(async()=>{
   const mv=document.createElement('model-viewer');
   mv.style.cssText='position:fixed;top:0;left:0;width:400px;height:720px;z-index:9999;background:white';
   mv.setAttribute('loading','eager');mv.setAttribute('reveal','auto');
   mv.setAttribute('field-of-view','20deg');mv.setAttribute('camera-orbit','0deg 90deg 110%');
   document.body.append(mv);
   await Promise.race([new Promise((ok,fail)=>{
    mv.addEventListener('load',ok,{once:true});mv.addEventListener('error',()=>fail(Error('reference model unavailable')),{once:true});
    mv.src='https://threejs.org/examples/models/gltf/Michelle.glb'
   }),new Promise((_,no)=>setTimeout(()=>no(Error('reference timeout')),20000))]);
   const data=[];
   for(const angle of [0,180,90,270]){
    mv.cameraOrbit=angle+'deg 90deg 110%';mv.jumpCameraToGoal();
    await new Promise(r=>setTimeout(r,850));
    const img=new Image();img.src=mv.toDataURL('image/png');await img.decode();
    const c=document.createElement('canvas');c.width=400;c.height=720;
    const g=c.getContext('2d');g.fillStyle='#f8f8f8';g.fillRect(0,0,400,720);g.drawImage(img,0,0,400,720);
    data.push(c.toDataURL().split(',')[1]);
   }
   mv.remove();return data;
 });
 for(const [i,slot] of ['front','back','right','left'].entries()){
   await page.getByTestId('mv-input-'+slot).setInputFiles({name:slot+'.png',mimeType:'image/png',buffer:Buffer.from(inputs[i],'base64')});
 }
 const ai=page.getByRole('checkbox').first();await ai.check();
 const button=page.getByTestId('build-multiview-glb-btn');
 const secondProfile=await page.evaluate(async input=>{
   const img=new Image();img.src='data:image/png;base64,'+input;await img.decode();
   const c=document.createElement('canvas');c.width=400;c.height=720;
   const g=c.getContext('2d');g.filter='brightness(94%)';g.drawImage(img,0,0);
   return c.toDataURL().split(',')[1];
 },inputs[2]);
 const setLeft=bytes=>page.getByTestId('mv-input-left').setInputFiles({name:'left.png',mimeType:'image/png',buffer:Buffer.from(bytes,'base64')});
 await setLeft(secondProfile);await button.click();
 await page.getByText(/Both side photos face the same way/).first().waitFor({timeout:60000});
 console.log('AR_TEST same direction with different exposure PASS');
 await setLeft(inputs[3]);
 await page.getByText(/Both side photos face the same way/).first().waitFor({state:'hidden'});
 await button.click();
 const result=await page.waitForFunction(()=>{
   if(document.querySelector('a[download="preview.glb"]'))return 'generated';
   const error=document.querySelector('[role="status"],[role="alert"]');
   return error?.textContent||false;
 },null,{timeout:45000});
 const outcome=await result.jsonValue();
 console.log('AR_TEST 4-angle AI result',outcome.slice(0,130));
 if(outcome!=='generated')throw Error(outcome);
 await page.waitForFunction(()=>document.querySelector('model-viewer')?.loaded);
 const metrics=await page.evaluate(async input=>{
   const mv=document.querySelector('model-viewer');
   mv.setAttribute('field-of-view','20deg');mv.autoRotate=false;mv.shadowIntensity=0;mv.resetTurntableRotation(0);
   const compare=async(src)=>{
    const im=new Image();im.src=src;await im.decode();
    const c=document.createElement('canvas');c.width=200;c.height=360;
    const g=c.getContext('2d');g.fillStyle='#f8f8f8';g.fillRect(0,0,200,360);g.drawImage(im,0,0,200,360);
    const d=g.getImageData(0,0,200,360).data;
    const mask=new Uint8Array(72000);let x0=200,y0=360,x1=0,y1=0;
    for(let i=0;i<mask.length;i++)if(Math.min(d[i*4],d[i*4+1],d[i*4+2])<215){
      const x=i%200,y=Math.floor(i/200);mask[i]=1;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
    }
    if(y1-y0<60)throw Error('Insufficient silhouette');
    return (x,y)=>{
      const a=Math.round((x0+x1)/2+x*(y1-y0)/300),b=Math.round(y0+y*(y1-y0)/300);
      return a<0||a>=200?0:mask[a+200*b];
    }
   };
   const scores=[],headScores=[];
   for(const [i,angle] of [0,180,90,270].entries()){
    mv.style.cssText='position:fixed;top:0;left:0;width:400px;height:720px;z-index:9999';
    mv.cameraOrbit=angle+'deg 90deg 110%';mv.jumpCameraToGoal();
    await new Promise(r=>setTimeout(r,850));
    const a=await compare('data:image/png;base64,'+input[i]),b=await compare(mv.toDataURL('image/png'));
    let inter=0,union=0,headInter=0,headUnion=0;
    for(let x=-150;x<150;x++)for(let y=0;y<300;y++){inter+=a(x,y)&b(x,y);union+=a(x,y)|b(x,y);if(y<40){headInter+=a(x,y)&b(x,y);headUnion+=a(x,y)|b(x,y)}}
    headScores.push(Number((headInter/headUnion).toFixed(3))); scores.push(Number((inter/union).toFixed(3)));
   }
   return {scores,headScores};
 },inputs);
 console.log('AR_TEST approximate silhouette IoU front back right left',JSON.stringify(metrics));
}
async function run(){
 await tracking();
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
 await page.waitForTimeout(5000);
 await benchmark(page);
 assert.equal(writes,0);
 await page.goto(root+'/dashboard/tools/ar-video',{waitUntil:'domcontentloaded'});
 await page.locator('[data-testid="chroma-video-25d"] canvas').first().waitFor();
 console.log('AR_TEST billboard canvas PASS');
 }finally{await browser.close()}
}
run().catch(e=>{console.error('AR_TEST FAIL',e.message.slice(0,450));process.exitCode=1}).finally(()=>app.kill());
