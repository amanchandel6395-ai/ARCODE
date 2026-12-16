import { openFitter, faceRelief } from './human-fit';
/** Four-view silhouette approximation with per-view texture projection. */
export interface MultiViewInputs {
  aiFit?: boolean;
  frontUrl: string;
  backUrl: string;
  leftUrl?: string;
  rightUrl?: string;
  targetHeightM?: number;
}

export interface MultiViewGlbResult {
  glbBlob: Blob;
  vertices: number;
  triangles: number;
  heightM: number;
}

const MASK_W = 192;
const MASK_H = 288;
const PANEL_W = 512;
const PANEL_H = 1536;

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src.slice(0, 64)}`));
    img.src = src;
  });
}

function analyzeBackdrop(px: Uint8ClampedArray, w: number, h: number) {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  let greenVotes = 0;
  let samples = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (y > 3 && y < h - 4 && x > 3 && x < w - 4) continue;
      const o = (y * w + x) * 4;
      const r = px[o], g = px[o + 1], b = px[o + 2];
      rs.push(r); gs.push(g); bs.push(b);
      samples++;
      if (g > Math.max(r, b) + 18) greenVotes++;
    }
  }
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const mid = Math.floor(samples * 0.5);
  return {
    kr: rs[mid] ?? 0,
    kg: gs[mid] ?? 255,
    kb: bs[mid] ?? 0,
    isGreenScreen: greenVotes / Math.max(1, samples) > 0.35,
  };
}

interface ProcessedView {
  mask: Uint8Array;
  bbox: { minX: number; maxX: number; minY: number; maxY: number };
  canvas: HTMLCanvasElement;
  aspectWOverH: number;
}

function processView(img: HTMLImageElement | HTMLCanvasElement, flipX = false, segmented = false): ProcessedView {
  const c = document.createElement('canvas');
  c.width = MASK_W;
  c.height = MASK_H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  if (flipX) {
    ctx.translate(MASK_W, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(img, 0, 0, MASK_W, MASK_H);
  const px = ctx.getImageData(0, 0, MASK_W, MASK_H).data;
  const bg = analyzeBackdrop(px, MASK_W, MASK_H);

  const mask = new Uint8Array(MASK_W * MASK_H);
  const rowCount = new Int16Array(MASK_H);
  let minX = MASK_W - 1, maxX = 0, minY = MASK_H - 1, maxY = 0;

  for (let y = 0; y < MASK_H; y++) {
    for (let x = 0; x < MASK_W; x++) {
      const o = (y * MASK_W + x) * 4;
      const r = px[o], g = px[o + 1], b = px[o + 2], a = px[o + 3];
      let isBg = a < 25;
      if (!isBg && !segmented) {
        if (bg.isGreenScreen) {
          const ex = g - Math.max(r, b);
          const pur = ex / Math.max(g, 15);
          isBg = ex > 22 && pur > 0.14;
        } else {
          isBg = Math.hypot(r - bg.kr, g - bg.kg, b - bg.kb) < 28;
        }
      }
      const fg = isBg ? 0 : 1;
      mask[y * MASK_W + x] = fg;
      if (fg) {
        rowCount[y]++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
      }
    }
  }

  for (let y = MASK_H - 1; y >= minY; y--) {
    if (rowCount[y] >= 4) {
      maxY = y;
      break;
    }
  }
  if (maxY <= minY) maxY = MASK_H - 1;

  // Render cropped view to PANEL_W x PANEL_H and dilate foreground colors outward into background
  // so opaque 3D seam triangles NEVER sample green/transparent pixels!
  const texCanvas = document.createElement('canvas');
  texCanvas.width = PANEL_W;
  texCanvas.height = PANEL_H;
  const tCtx = texCanvas.getContext('2d', { willReadFrequently: true })!;
  if (flipX) {
    tCtx.translate(PANEL_W, 0);
    tCtx.scale(-1, 1);
  }
  const srcMinY = Math.max(0, minY / MASK_H) * img.height;
  const srcH = Math.max(1, ((maxY - minY + 1) / MASK_H) * img.height);
  const srcMinX = Math.max(0, minX / MASK_W) * img.width;
  const srcW = Math.max(1, ((maxX - minX + 1) / MASK_W) * img.width);
  tCtx.drawImage(img, srcMinX, srcMinY, srcW, srcH, 0, 0, PANEL_W, PANEL_H);

  const tImg = tCtx.getImageData(0, 0, PANEL_W, PANEL_H);
  const d = tImg.data;
  const isFg = new Uint8Array(PANEL_W * PANEL_H);

  for (let i = 0; i < PANEL_W * PANEL_H; i++) {
    const o = i * 4;
    const r = d[o], g = d[o + 1], b = d[o + 2], a = d[o + 3];
    let bgPix = a < 40;
    if (!bgPix && !segmented) {
      if (bg.isGreenScreen) {
        const maxRB = Math.max(r, b);
        const ex = g - maxRB;
        const pur = ex / Math.max(g, 15);
        bgPix = ex > 20 && pur > 0.13;
        if (!bgPix && ex > 6) d[o + 1] = Math.min(g, maxRB + 4);
      } else {
        bgPix = Math.hypot(r - bg.kr, g - bg.kg, b - bg.kb) < 24;
      }
    }
    isFg[i] = bgPix ? 0 : 1;
    d[o + 3] = 255;
  }

  // Horizontal nearest-foreground color fill per row so UV edges always stay crisp & green-free
  for (let y = 0; y < PANEL_H; y++) {
    const rowOff = y * PANEL_W;
    let firstFg = -1;
    let lastFg = -1;
    for (let x = 0; x < PANEL_W; x++) {
      if (isFg[rowOff + x]) {
        if (firstFg === -1) firstFg = x;
        lastFg = x;
      }
    }
    if (firstFg === -1) continue;
    // Fill left of firstFg
    const lo = (rowOff + firstFg) * 4;
    for (let x = 0; x < firstFg; x++) {
      const o = (rowOff + x) * 4;
      d[o] = d[lo]; d[o + 1] = d[lo + 1]; d[o + 2] = d[lo + 2];
    }
    // Fill right of lastFg
    const ro = (rowOff + lastFg) * 4;
    for (let x = lastFg + 1; x < PANEL_W; x++) {
      const o = (rowOff + x) * 4;
      d[o] = d[ro]; d[o + 1] = d[ro + 1]; d[o + 2] = d[ro + 2];
    }
    // Fill interior gaps (e.g. between legs) by nearest neighbor
    let curFg = firstFg;
    for (let x = firstFg + 1; x < lastFg; x++) {
      if (isFg[rowOff + x]) {
        curFg = x;
      } else {
        const co = (rowOff + curFg) * 4;
        const o = (rowOff + x) * 4;
        d[o] = d[co]; d[o + 1] = d[co + 1]; d[o + 2] = d[co + 2];
      }
    }
  }
  tCtx.putImageData(tImg, 0, 0);

  const aspectWOverH = srcW / srcH;
  return { mask, bbox: { minX, maxX, minY, maxY }, canvas: texCanvas, aspectWOverH };
}

function measureSliceBounds(
  view: ProcessedView,
  t: number,
  xFracMin = 0,
  xFracMax = 1
): { uMin: number; uMax: number; found: boolean } {
  const { minX, maxX, minY, maxY } = view.bbox;
  const spanX = Math.max(1, maxX - minX);
  const gy = Math.min(maxY, Math.max(minY, Math.round(maxY - t * (maxY - minY))));
  const gxStart = Math.max(minX, Math.round(minX + xFracMin * spanX));
  const gxEnd = Math.min(maxX, Math.round(minX + xFracMax * spanX));

  let s0 = MASK_W - 1, s1 = 0;
  for (let x = gxStart; x <= gxEnd; x++) {
    if (view.mask[gy * MASK_W + x]) {
      if (x < s0) s0 = x;
      if (x > s1) s1 = x;
    }
  }
  if (s1 < s0) return { uMin: 0.45, uMax: 0.55, found: false };
  return {
    uMin: (s0 - minX) / spanX,
    uMax: (s1 - minX) / spanX,
    found: true,
  };
}

function packGlbBinary(
  positions: Float32Array,
  normals: Float32Array,
  uvs: Float32Array,
  indices: Uint32Array,
  pngBytes: Uint8Array,
  alphaMode: 'OPAQUE' | 'MASK' = 'OPAQUE',
  doubleSided = true
): Blob {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }

  const posBytes = new Uint8Array(positions.buffer, positions.byteOffset, positions.byteLength);
  const normBytes = new Uint8Array(normals.buffer, normals.byteOffset, normals.byteLength);
  const uvBytes = new Uint8Array(uvs.buffer, uvs.byteOffset, uvs.byteLength);
  const idxBytes = new Uint8Array(indices.buffer, indices.byteOffset, indices.byteLength);

  const align4 = (n: number) => (n + 3) & ~3;
  const offPos = 0;
  const offNorm = align4(offPos + posBytes.length);
  const offUv = align4(offNorm + normBytes.length);
  const offIdx = align4(offUv + uvBytes.length);
  const offImg = align4(offIdx + idxBytes.length);
  const binLen = align4(offImg + pngBytes.length);

  const bin = new Uint8Array(binLen);
  bin.set(posBytes, offPos);
  bin.set(normBytes, offNorm);
  bin.set(uvBytes, offUv);
  bin.set(idxBytes, offIdx);
  bin.set(pngBytes, offImg);

  const vCount = positions.length / 3;
  const gltf = {
    asset: { version: '2.0', generator: 'Zuit Ar Studio 360 Watertight MultiView Sculptor' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'Character360' }],
    meshes: [
      {
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 },
            indices: 3,
            material: 0,
          },
        ],
      },
    ],
    materials: [
      {
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          metallicFactor: 0.0,
          roughnessFactor: 0.9,
        },
        alphaMode,
        ...(alphaMode === 'MASK' ? { alphaCutoff: 0.42 } : {}),
        doubleSided,
      },
    ],
    textures: [{ sampler: 0, source: 0 }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    images: [{ bufferView: 4, mimeType: 'image/png' }],
    bufferViews: [
      { buffer: 0, byteOffset: offPos, byteLength: posBytes.length, target: 34962 },
      { buffer: 0, byteOffset: offNorm, byteLength: normBytes.length, target: 34962 },
      { buffer: 0, byteOffset: offUv, byteLength: uvBytes.length, target: 34962 },
      { buffer: 0, byteOffset: offIdx, byteLength: idxBytes.length, target: 34963 },
      { buffer: 0, byteOffset: offImg, byteLength: pngBytes.length },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: vCount,
        type: 'VEC3',
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
      },
      { bufferView: 1, componentType: 5126, count: vCount, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: vCount, type: 'VEC2' },
      { bufferView: 3, componentType: 5125, count: indices.length, type: 'SCALAR' },
    ],
    buffers: [{ byteLength: binLen }],
  };

  const jsonRaw = new TextEncoder().encode(JSON.stringify(gltf));
  const jsonLen = align4(jsonRaw.length);
  const jsonBuf = new Uint8Array(jsonLen);
  jsonBuf.fill(0x20);
  jsonBuf.set(jsonRaw, 0);

  const totalLen = 12 + 8 + jsonLen + 8 + binLen;
  const out = new ArrayBuffer(totalLen);
  const dv = new DataView(out);
  const u8 = new Uint8Array(out);

  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, totalLen, true);
  dv.setUint32(12, jsonLen, true);
  dv.setUint32(16, 0x4e4f534a, true);
  u8.set(jsonBuf, 20);

  const binHdrOff = 20 + jsonLen;
  dv.setUint32(binHdrOff, binLen, true);
  dv.setUint32(binHdrOff + 4, 0x004e4942, true);
  u8.set(bin, binHdrOff + 8);

  return new Blob([out], { type: 'model/gltf-binary' });
}

export async function buildMultiViewCharacterGlb(
  input: MultiViewInputs
): Promise<MultiViewGlbResult> {
  const heightM = input.targetHeightM ?? 1.7;
  if (!Number.isFinite(heightM) || heightM <= 0) throw Error('Invalid height');
  const names = ['Front','Back','Right','Left'];
  const signatures: number[][] = [];
  const views: ReturnType<typeof processView>[] = [];
  let relief: (x:number,y:number)=>number = ()=>0;
  const fitter = input.aiFit ? await openFitter() : null;
  try {
  for (const url of [input.frontUrl,input.backUrl,input.rightUrl,input.leftUrl]) {
    const name = names[views.length];
    if (!url) throw Error(name + ' photo missing');
    const img = await loadImg(url);
    if (img.height < 480 || img.width < 160) throw Error(name + ': use a higher resolution photo');
    const sample = document.createElement('canvas');
    sample.width = 64;
    sample.height = 128;
    const ctx = sample.getContext('2d')!;
    ctx.drawImage(img,0,0,64,128);
    const rgba = ctx.getImageData(0,0,64,128).data;
    const signature: number[] = [];
    let edges = 0;
    for (let i=0;i<rgba.length;i+=4) {
      for (let channel=0;channel<3;channel++) {
        const value = rgba[i+channel]*rgba[i+3]/255;
        const j = signature.length;
        if (j>=192) edges += Math.abs(value-signature[j-192]);
        if (j%192>=3) edges += Math.abs(value-signature[j-3]);
        signature.push(value);
      }
    }
    if (edges/signature.length < .45) throw Error(name + ': low detail, check focus and lighting');
    if (name === 'Left') {
      // Compare side images at matched exposure before invoking the second pose detector.
      const other = signatures[2];
      const light = signature.reduce((n,x)=>n+x,0);
      const gain = other.reduce((n,x)=>n+x,0)/Math.max(light,1);
      const residual = signature.reduce((n,x,i)=>n+Math.abs(x*gain-other[i]),0)/signature.length;
      if (gain>.5 && gain<2 && residual<1.3)
        throw Error('Both side photos face the same way or repeat. Upload opposite profiles.');
    }
    const match = signatures.findIndex(sig =>
      sig.reduce((sum,x,i)=>sum+Math.abs(x-signature[i]),0)/sig.length < 1.2);
    if (match>=0) throw Error(name + ' appears to repeat ' + names[match] + '. Upload a different angle.');
    signatures.push(signature);
    const fit = fitter?.fit(img,name);
    const view = processView(fit?.canvas ?? img,false,!!fit);
    if (fit && name === 'Front') {
      const {minY,maxY} = view.bbox;
      relief = faceRelief(fit.points, heightM*MASK_H/Math.max(1,maxY-minY));
    }
    const {minY,maxY,minX,maxX} = view.bbox;
    if (maxY-minY < MASK_H*.4 || maxX-minX < 6 ||
        (minX===0 && maxX===MASK_W-1 && minY===0 && maxY===MASK_H-1))
      throw Error(name + ': cannot isolate subject. Use a plain background and include head and shoes.');
    views.push(view);
  }
  } finally { fitter?.close(); }
  const [front,back,right,left] = views;
  const faceZ = (x:number,t:number,nz:number) => {
    if (!fitter || nz<=.55 || t<.62) return 0;
    const {minX,maxX,minY,maxY} = front.bbox;
    const u=(minX+(x/(heightM*front.aspectWOverH)+.5)*(maxX-minX))/MASK_W;
    const v=(maxY-t*(maxY-minY))/MASK_H;
    return relief(u,v)*Math.min(1,(nz-.55)/.25);
  };

  // 2048 x 1536 Atlas: [Front | Right | Back | Left]
  const atlas = document.createElement('canvas');
  atlas.width = PANEL_W * 4;
  atlas.height = PANEL_H;
  const aCtx = atlas.getContext('2d')!;
  aCtx.drawImage(front.canvas, 0, 0);
  aCtx.drawImage(right.canvas, PANEL_W, 0);
  aCtx.drawImage(back.canvas, PANEL_W * 2, 0);
  aCtx.drawImage(left.canvas, PANEL_W * 3, 0);

  const pngBlob = await new Promise<Blob>((resolve, reject) =>
    atlas.toBlob((b) => (b ? resolve(b) : reject(new Error('Atlas PNG encode failed'))), 'image/png')
  );
  const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());

  const widthM = heightM * front.aspectWOverH;
  const depthM = heightM * right.aspectWOverH;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  /**
   * Builds a watertight 4-quadrant 360° elliptical loft between normalized heights [tStart, tEnd]
   * within horizontal front-view window [xFracMin, xFracMax] (e.g. full body or left/right leg).
   */
  const buildWatertightLoft = (
    tStart: number,
    tEnd: number,
    rows: number,
    xFracMin: number,
    xFracMax: number
  ) => {
    const Q_STEPS = fitter && tEnd===1 ? 64 : 12; // 12 steps per 90° quadrant -> 48 seamless segments around 360°!
    // Quadrant definitions: [atlasPanelIdx, startDeg, endDeg]
    // 0: Front (+Z, -65°..+65°), 1: Right (+X, +65°..+115°), 2: Back (-Z, +115°..+245°), 3: Left (-X, +245°..+295°)
    const frontHalfRad = (65 * Math.PI) / 180;
    const quadrants: Array<{ panel: number; a0: number; a1: number }> = [
      { panel: 0, a0: -frontHalfRad, a1: frontHalfRad },
      { panel: 1, a0: frontHalfRad, a1: Math.PI - frontHalfRad },
      { panel: 2, a0: Math.PI - frontHalfRad, a1: Math.PI + frontHalfRad },
      { panel: 3, a0: Math.PI + frontHalfRad, a1: Math.PI * 2 - frontHalfRad },
    ];

    const ringData: Array<{
      y: number;
      t: number;
      xC: number;
      halfW: number;
      zC: number;
      halfD: number;
      backSlice: ReturnType<typeof measureSliceBounds>;
      leftSlice: ReturnType<typeof measureSliceBounds>;
      fbU0: number;
      fbU1: number;
      sU0: number;
      sU1: number;
    }> = [];

    for (let r = 0; r <= rows; r++) {
      const t = tStart + (r / rows) * (tEnd - tStart);
      const y = t * heightM;
      const fb = measureSliceBounds(front, t, xFracMin, xFracMax);
      const sd = measureSliceBounds(right, t, 0, 1);

      // Opposite views are mirrored in horizontal projection.
      const backSlice = measureSliceBounds(back,t,1-xFracMax,1-xFracMin);
      const leftSlice = measureSliceBounds(left,t);
      const combine = (a: number,b: number,validA: boolean,validB: boolean) =>
        validA && validB ? (a+b)/2 : validB ? b : a;
      const x0 = combine((fb.uMin-.5)*widthM,(.5-backSlice.uMax)*heightM*back.aspectWOverH,fb.found,backSlice.found);
      const x1 = combine((fb.uMax-.5)*widthM,(.5-backSlice.uMin)*heightM*back.aspectWOverH,fb.found,backSlice.found);
      const z0 = combine((.5-sd.uMax)*depthM,(leftSlice.uMin-.5)*heightM*left.aspectWOverH,sd.found,leftSlice.found);
      const z1 = combine((.5-sd.uMin)*depthM,(leftSlice.uMax-.5)*heightM*left.aspectWOverH,sd.found,leftSlice.found);
      const xC = (x0+x1)/2, zC = (z0+z1)/2;
      const halfW = Math.max(.012,(x1-x0)/2), halfD = Math.max(.012,(z1-z0)/2);
      ringData.push({
        backSlice,leftSlice,
        y,
        t,
        xC,
        halfW,
        zC,
        halfD,
        fbU0: fb.uMin,
        fbU1: fb.uMax,
        sU0: sd.uMin,
        sU1: sd.uMax,
      });
    }

    const raw = ringData.map(r=>({...r}));
    for(let i=1;i<rows;i++) {
      for(const key of ['xC','zC','halfW','halfD'] as const)
        ringData[i][key] = (raw[i-1][key]+2*raw[i][key]+raw[i+1][key])/4;
    }
    // Build each quadrant strip sharing exact boundary coordinates at a0/a1!
    for (const q of quadrants) {
      const baseIdx = positions.length / 3;
      for (let r = 0; r <= rows; r++) {
        const rd = ringData[r];
        const vCoord = 0.002 + (1 - rd.t) * 0.996;
        for (let s = 0; s <= Q_STEPS; s++) {
          const frac = s / Q_STEPS;
          const theta = q.a0 + frac * (q.a1 - q.a0);
          const nx = Math.sin(theta);
          const nz = Math.cos(theta);
          const x = rd.xC + rd.halfW * nx;
          const z = rd.zC + rd.halfD * nz + faceZ(x,rd.t,nz);

          positions.push(x, rd.y, z);
          const prev = ringData[Math.max(0,r-1)], next = ringData[Math.min(rows,r+1)];
          let ax = nx/rd.halfW; const az = nz/rd.halfD;
          const dx = next.xC-prev.xC+nx*(next.halfW-prev.halfW);
          const dz = next.zC-prev.zC+nz*(next.halfD-prev.halfD);
          let ay = -(ax*dx+az*dz)/(next.y-prev.y);
          if (fitter && nz>.55 && rd.t>.62) {
            const delta = .002;
            ax -= az*(faceZ(x+delta,rd.t,nz)-faceZ(x-delta,rd.t,nz))/(2*delta);
            ay -= az*(faceZ(x,rd.t+delta/heightM,nz)-faceZ(x,rd.t-delta/heightM,nz))/(2*delta);
          }
          const len = Math.hypot(ax,ay,az);
          normals.push(ax/len,ay/len,az/len);

          // Orthographic projection avoids squeezing a whole profile into a narrow seam.
          const projection = [nx,-nz,-nx,nz][q.panel];
          const lo = [rd.fbU0,rd.sU0,rd.backSlice.uMin,rd.leftSlice.uMin][q.panel];
          const hi = [rd.fbU1,rd.sU1,rd.backSlice.uMax,rd.leftSlice.uMax][q.panel];
          const localU = lo+(projection+1)*.5*(hi-lo);
          const clampedLocalU = Math.max(0.01, Math.min(0.99, localU));
          const atlasU = q.panel * 0.25 + 0.002 + clampedLocalU * 0.246;
          uvs.push(atlasU, vCoord);
        }
      }

      const stride = Q_STEPS + 1;
      for (let r = 0; r < rows; r++) {
        for (let s = 0; s < Q_STEPS; s++) {
          const a = baseIdx + r * stride + s;
          const b = a + 1;
          const d = a + stride;
          const e = d + 1;
          indices.push(a, b, e, a, e, d);
        }
      }
    }
  };

  // Detect split height where kurta ends and two separate legs begin (around t = 0.26..0.34)
  let legSplitT = 0;
  for(let i=1;i<=48;i++){
    const t=i/100;
    const l=measureSliceBounds(front,t,0,.5), r=measureSliceBounds(front,t,.5,1);
    if (l.found && r.found && r.uMin-l.uMax>.045) legSplitT=t;
    else if (legSplitT>0 && t-legSplitT>.04) break;
  }
  if (legSplitT > 0) {
  buildWatertightLoft(0.0, legSplitT, 32, 0.0, 0.49); // Left Leg + Shoe
  buildWatertightLoft(0.0, legSplitT, 32, 0.51, 1.0); // Right Leg + Shoe
  }
  buildWatertightLoft(legSplitT, 1.0, fitter ? 240 : 72, 0.0, 1.0); // Kurta, Waistcoat, Arms, Face, Cap

  const posArr = new Float32Array(positions);
  const normArr = new Float32Array(normals);
  const uvArr = new Float32Array(uvs);
  const idxArr = new Uint32Array(indices);
  const glbBlob = packGlbBinary(posArr, normArr, uvArr, idxArr, pngBytes);

  return {
    glbBlob,
    vertices: posArr.length / 3,
    triangles: idxArr.length / 3,
    heightM,
  };
}

/**
 * Single-Image 2.5D Sculpted Floor Standee GLB Generator.
 * Preserves full HD clarity (including bicycle spokes, text banners & dark-green ribbon stripes),
 * adds subtle 2.5D convex relief + 3D backing thickness, and grounds shoes/tires at exact Y = 0.
 */
export async function buildSingleImageStandeeGlb(
  imageUrl: string,
  targetHeightM = 1.7,
  backImageUrl?: string
): Promise<MultiViewGlbResult> {
  const heightM = targetHeightM;
  const [img, backImg] = await Promise.all([
    loadImg(imageUrl),
    backImageUrl ? loadImg(backImageUrl) : Promise.resolve(null),
  ]);

  // 1. Analyze foreground silhouette on MASK_W x MASK_H
  const c = document.createElement('canvas');
  c.width = MASK_W;
  c.height = MASK_H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, MASK_W, MASK_H);
  const px = ctx.getImageData(0, 0, MASK_W, MASK_H).data;
  const bg = analyzeBackdrop(px, MASK_W, MASK_H);

  const isBrightStudioGreen = (r: number, g: number, b: number) => {
    const maxRB = Math.max(r, b);
    const ex = g - maxRB;
    const pur = ex / Math.max(g, 15);
    // Strict bright green screen check so darker green stripes inside banners stay intact!
    return g > 125 && ex > 28 && pur > 0.19;
  };

  const mask = new Uint8Array(MASK_W * MASK_H);
  const edt = new Float32Array(MASK_W * MASK_H);
  const rowCount = new Int16Array(MASK_H);
  let minX = MASK_W - 1, maxX = 0, minY = MASK_H - 1, maxY = 0;

  for (let y = 0; y < MASK_H; y++) {
    for (let x = 0; x < MASK_W; x++) {
      const o = (y * MASK_W + x) * 4;
      const r = px[o], g = px[o + 1], b = px[o + 2], a = px[o + 3];
      let isBg = a < 25;
      if (!isBg) {
        isBg = bg.isGreenScreen
          ? isBrightStudioGreen(r, g, b)
          : Math.hypot(r - bg.kr, g - bg.kg, b - bg.kb) < 28;
      }
      const fg = isBg ? 0 : 1;
      const idx = y * MASK_W + x;
      mask[idx] = fg;
      edt[idx] = fg ? 999 : 0;
      if (fg) {
        rowCount[y]++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
      }
    }
  }
  for (let y = MASK_H - 1; y >= minY; y--) {
    if (rowCount[y] >= 12) {
      maxY = Math.max(minY + 12, y - 2);
      break;
    }
  }
  if (maxY <= minY) maxY = MASK_H - 1;

  // 2-pass Distance Transform for subtle 2.5D convex relief
  for (let y = 0; y < MASK_H; y++) {
    for (let x = 0; x < MASK_W; x++) {
      const i = y * MASK_W + x;
      if (!mask[i]) continue;
      let d = edt[i];
      if (x > 0) d = Math.min(d, edt[i - 1] + 1);
      if (y > 0) d = Math.min(d, edt[i - MASK_W] + 1);
      if (x > 0 && y > 0) d = Math.min(d, edt[i - MASK_W - 1] + 1.414);
      if (x < MASK_W - 1 && y > 0) d = Math.min(d, edt[i - MASK_W + 1] + 1.414);
      edt[i] = d;
    }
  }
  let maxD = 1;
  for (let y = MASK_H - 1; y >= 0; y--) {
    for (let x = MASK_W - 1; x >= 0; x--) {
      const i = y * MASK_W + x;
      if (!mask[i]) continue;
      let d = edt[i];
      if (x < MASK_W - 1) d = Math.min(d, edt[i + 1] + 1);
      if (y < MASK_H - 1) d = Math.min(d, edt[i + MASK_W] + 1);
      if (x < MASK_W - 1 && y < MASK_H - 1) d = Math.min(d, edt[i + MASK_W + 1] + 1.414);
      if (x > 0 && y < MASK_H - 1) d = Math.min(d, edt[i + MASK_W - 1] + 1.414);
      edt[i] = d;
      if (d > maxD) maxD = d;
    }
  }
  const normRef = Math.max(5, maxD * 0.55);
  for (let i = 0; i < edt.length; i++) {
    edt[i] = mask[i] ? Math.sqrt(Math.min(1, edt[i] / normRef)) : 0;
  }

  // 2. Render full-HD cropped RGBA PNG texture (1024 x 1792, or 2048 x 1792 when Back photo is provided)
  const TEX_W = 1024;
  const TEX_H = 1792;
  const hasBack = Boolean(backImg);
  const atlasCanvas = document.createElement('canvas');
  atlasCanvas.width = hasBack ? TEX_W * 2 : TEX_W;
  atlasCanvas.height = TEX_H;
  const tCtx = atlasCanvas.getContext('2d', { willReadFrequently: true })!;
  const srcMinY = Math.max(0, minY / MASK_H) * img.height;
  const srcH = Math.max(1, ((maxY - minY + 1) / MASK_H) * img.height);
  const srcMinX = Math.max(0, minX / MASK_W) * img.width;
  const srcW = Math.max(1, ((maxX - minX + 1) / MASK_W) * img.width);
  tCtx.drawImage(img, srcMinX, srcMinY, srcW, srcH, 0, 0, TEX_W, TEX_H);

  if (backImg) {
    // Draw Back photo onto right panel [TEX_W .. 2*TEX_W] cropped to its own tight silhouette
    const bSamp = processView(backImg, false);
    const bMinY = Math.max(0, bSamp.bbox.minY / MASK_H) * backImg.height;
    const bH = Math.max(1, ((bSamp.bbox.maxY - bSamp.bbox.minY + 1) / MASK_H) * backImg.height);
    const bMinX = Math.max(0, bSamp.bbox.minX / MASK_W) * backImg.width;
    const bW = Math.max(1, ((bSamp.bbox.maxX - bSamp.bbox.minX + 1) / MASK_W) * backImg.width);
    tCtx.drawImage(backImg, bMinX, bMinY, bW, bH, TEX_W, 0, TEX_W, TEX_H);
  }

  const tImg = tCtx.getImageData(0, 0, atlasCanvas.width, TEX_H);
  const d = tImg.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    if (bg.isGreenScreen) {
      const maxRB = Math.max(r, b);
      const ex = g - maxRB;
      const pur = ex / Math.max(g, 15);
      if (g > 125 && ex > 26 && pur > 0.18) {
        d[i + 3] = 0;
      } else if (g > 110 && ex > 16 && pur > 0.12) {
        d[i + 3] = Math.max(0, Math.min(255, Math.round((1 - (pur - 0.12) / 0.06) * 255)));
        d[i + 1] = Math.min(g, maxRB + 6);
      } else if (ex > 12 && g > 135) {
        d[i + 1] = Math.min(g, maxRB + 8);
      }
    } else {
      if (Math.hypot(r - bg.kr, g - bg.kg, b - bg.kb) < 24) d[i + 3] = 0;
    }
  }
  tCtx.putImageData(tImg, 0, 0);

  const pngBlob = await new Promise<Blob>((resolve, reject) =>
    atlasCanvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png')
  );
  const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());

  // 3. Build 2.5D sculpted front & back relief grounded at exact Y = 0
  const widthM = heightM * (srcW / srcH);
  const ROWS = 120;
  const COLS = 88;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const sampleEdt = (u: number, t: number): number => {
    const gx = Math.round(minX + u * (maxX - minX));
    const gy = Math.round(maxY - t * (maxY - minY));
    return edt[Math.min(MASK_H - 1, Math.max(0, gy)) * MASK_W + Math.min(MASK_W - 1, Math.max(0, gx))];
  };

  const addPlane = (zBase: number, depthAmp: number, isBackPanel: boolean) => {
    const baseIdx = positions.length / 3;
    for (let r = 0; r <= ROWS; r++) {
      const t = r / ROWS;
      const y = t * heightM;
      for (let c = 0; c <= COLS; c++) {
        const u = c / COLS;
        const x = (u - 0.5) * widthM;
        const relief = sampleEdt(u, t);
        const z = zBase + relief * depthAmp;
        positions.push(x, y, z);
        normals.push(0, 0, isBackPanel ? -1 : 1);
        const rawU = isBackPanel ? 1 - u : u;
        const atlasU = hasBack
          ? (isBackPanel ? 0.502 : 0.002) + rawU * 0.496
          : 0.001 + u * 0.998;
        uvs.push(atlasU, 0.001 + (1 - t) * 0.998);
      }
    }
    const stride = COLS + 1;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const a = baseIdx + r * stride + c;
        const b = a + 1;
        const dIdx = a + stride;
        const e = dIdx + 1;
        if (!isBackPanel) {
          indices.push(a, b, e, a, e, dIdx);
        } else {
          indices.push(a, e, b, a, dIdx, e);
        }
      }
    }
  };

  addPlane(0.008, 0.075, false); // Front 2.5D sculpted surface
  addPlane(-0.012, hasBack ? -0.075 : -0.025, true); // Back 2.5D sculpted surface (with real back photo when given!)

  const posArr = new Float32Array(positions);
  const normArr = new Float32Array(normals);
  const uvArr = new Float32Array(uvs);
  const idxArr = new Uint32Array(indices);
  const glbBlob = packGlbBinary(posArr, normArr, uvArr, idxArr, pngBytes, 'MASK', !hasBack);

  return {
    glbBlob,
    vertices: posArr.length / 3,
    triangles: idxArr.length / 3,
    heightM,
  };
}
