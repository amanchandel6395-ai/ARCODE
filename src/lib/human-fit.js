// Optional client-side fitting. Only the runtime and model weights are fetched.
const runtime = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const base = 'https://storage.googleapis.com/mediapipe-models/';
export async function openFitter() {
  const url = runtime + '/vision_bundle.mjs';
  const { FilesetResolver, PoseLandmarker, FaceLandmarker } = await import(/* webpackIgnore: true */ url);
  const wasm = await FilesetResolver.forVisionTasks(runtime + '/wasm');
  const pose = await PoseLandmarker.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: base + 'pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task' },
    runningMode: 'IMAGE', numPoses: 2, outputSegmentationMasks: true
  });
  let face;
  try {
    face = await FaceLandmarker.createFromOptions(wasm, {
      baseOptions: { modelAssetPath: base + 'face_landmarker/face_landmarker/float16/1/face_landmarker.task' },
      runningMode: 'IMAGE', numFaces: 1
    });
  } catch (error) { pose.close(); throw error; }
  let firstProfile = 0;
  return {
    close() { pose.close(); face.close(); },
    fit(image, name) {
      const width = image.naturalWidth, height = image.naturalHeight;
      // Validate sharpness & exposure before running pose/face fitting
      if (width > 0 && height > 0) {
        const qCanvas = document.createElement('canvas');
        qCanvas.width = 160;
        qCanvas.height = Math.max(80, Math.round((160 * height) / width));
        const qCtx = qCanvas.getContext('2d', { willReadFrequently: true });
        qCtx.drawImage(image, 0, 0, qCanvas.width, qCanvas.height);
        const qData = qCtx.getImageData(0, 0, qCanvas.width, qCanvas.height).data;
        const qw = qCanvas.width, qh = qCanvas.height;
        let lumSum = 0, lapSum = 0, lapSq = 0, count = 0;
        const lumaAt = (px, py) => {
          const idx = (py * qw + px) * 4;
          return 0.299 * qData[idx] + 0.587 * qData[idx + 1] + 0.114 * qData[idx + 2];
        };
        for (let py = 1; py < qh - 1; py++) {
          for (let px = 1; px < qw - 1; px++) {
            const c = lumaAt(px, py);
            const lap = lumaAt(px - 1, py) + lumaAt(px + 1, py) + lumaAt(px, py - 1) + lumaAt(px, py + 1) - 4 * c;
            lumSum += c;
            lapSum += lap;
            lapSq += lap * lap;
            count++;
          }
        }
        const meanLuma = lumSum / Math.max(1, count);
        const lapMean = lapSum / Math.max(1, count);
        const sharpnessVar = lapSq / Math.max(1, count) - lapMean * lapMean;
        if (meanLuma < 32) {
          throw Error(`${name}: photo is too dark. Retake in brighter, even lighting.`);
        }
        if (meanLuma > 240) {
          throw Error(`${name}: photo is overexposed/washed out. Reduce glare or backlight.`);
        }
        if (sharpnessVar < 18) {
          throw Error(`${name}: photo is too blurry. Use a sharper, steady full-body photo.`);
        }
      }
      let result = pose.detect(image);
      // Profile views can hide one shoulder. Retry only missed detections,
      // never collapse a multi-person result into a single subject.
      let flipped = false;
      let padX = 0, padY = 0;
      if (name === 'Left' || name === 'Right') {
        for (const [mirror, margin] of [[true,0],[false,.1],[true,.1]]) {
          if (result.landmarks.length) break;
          const retry = document.createElement('canvas');
          padX = Math.round(width*margin);
          padY = Math.round(height*margin);
          retry.width = width+2*padX;
          retry.height = height+2*padY;
          const g = retry.getContext('2d');
          g.fillStyle = '#f8f8f8';
          g.fillRect(0,0,retry.width,retry.height);
          flipped = mirror;
          if (flipped) { g.translate(retry.width,0); g.scale(-1,1); }
          g.drawImage(image,padX,padY);
          result.segmentationMasks?.forEach(m=>m.close());
          result = pose.detect(retry);
        }
      }
      try {
        if (result.landmarks.length !== 1 || !result.segmentationMasks?.length)
          throw Error(name + ': use one full-length person in good light.');
        const body = result.landmarks[0].map(p=>({...p,
          x: ((flipped ? 1-p.x : p.x)*(width+2*padX)-padX)/width,
          y: (p.y*(height+2*padY)-padY)/height
        }));
        if ([0,11,12,23,24,27,28].some(i => !inside(body[i])) ||
            ![29,30,31,32].some(i=>inside(body[i]) && body[i].visibility>.5))
          throw Error(name + ': include the head, hips and shoes.');
        if (name === 'Left' || name === 'Right') {
          // Compare nose-to-ear direction after undoing any retry mirroring.
          const nose = body[0], ear = body[7].visibility > body[8].visibility ? body[7] : body[8];
          const offset = (nose.x-ear.x)*width/height;
          const facing = nose.visibility>.5 && ear.visibility>.45 && Math.abs(offset)>.035
            ? Math.sign(offset) : 0;
          if (name === 'Right') firstProfile = facing;
          if (name === 'Left' && facing && facing === firstProfile) {
            throw Error('Both side photos face the same way. Use opposite profiles, one facing left and one facing right.');
          }
        }
        const mask = result.segmentationMasks[0];
        const values = mask.getAsFloat32Array();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const ctx = canvas.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(image,0,0);
        const {width:w,height:h} = canvas;
        const pixels = ctx.getImageData(0,0,w,h);
        for(let y=0;y<h;y++){
          const row = Math.floor((y+padY+.5)*mask.height/(h+2*padY))*mask.width;
          for(let x=0;x<w;x++){
            const col = Math.floor((x+padX+.5)*mask.width/(w+2*padX));
            const score = values[row+(flipped ? mask.width-1-col : col)];
            if(score < .5){
              const i = 4*(y*w+x);
              pixels.data.fill(0,i,i+4);
            }
          }
        }
        ctx.putImageData(pixels,0,0);
        if(name !== 'Front') return {canvas,points:[]};
        const crop = document.createElement('canvas');
        crop.width=crop.height=512;
        const size=Math.min(w,h*.32);
        const x0=Math.max(0,Math.min(w-size,body[0].x*w-size/2));
        const y0=Math.max(0,Math.min(h-size,body[0].y*h-size/2));
        crop.getContext('2d').drawImage(image,x0,y0,size,size,0,0,512,512);
        const landmarks = face.detect(crop).faceLandmarks[0];
        if(!landmarks?.length) throw Error('Front: use a sharper, straight-on face with both eyes visible.');
        const points = landmarks.slice(0,468).map(p=>({
          x:(x0+p.x*size)/w, y:(y0+p.y*size)/h, z:p.z*size/h
        }));
        return {canvas,points};
      } finally { result.segmentationMasks?.forEach(m=>m.close()); }
    }
  };
}

function inside(p) {return p && p.x>0 && p.x<1 && p.y>0 && p.y<1;}

// Convert relative depth to a bounded, smooth residual in metres.
// Fade at face edges to preserve the silhouette shared with the profile photos.
export function faceRelief(points,height) {
  if(!points.length) return ()=>0;
  const radius=Math.abs(points[263].x-points[33].x)*.22;
  if(!(radius>0)) throw Error('Unable to fit face. Check front photo.');
  const baseline=(points[33].z+points[263].z)/2;
  const minY=Math.min(...points.map(p=>p.y))-radius;
  const maxY=Math.max(...points.map(p=>p.y))+radius;
  return (x,y)=>{
    if(y<minY || y>maxY) return 0;
    let sum=0,total=0;
    for(const p of points){
      const d=((x-p.x)**2+(y-p.y)**2)/(radius*radius);
      if(d>=1) continue;
      const weight=(1-d)**2;
      sum+=weight*(baseline-p.z);
      total+=weight;
    }
    return Math.max(-.012,Math.min(.025,height*sum/(total+1)));
  };
}
