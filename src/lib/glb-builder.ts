export interface GlbStats {
  valid: boolean;
  vertices: number;
  triangles: number;
  byteLength: number;
}

export function parseGlbStats(buf: Buffer): GlbStats {
  if (!buf || buf.length < 20) {
    return { valid: false, vertices: 0, triangles: 0, byteLength: buf?.length || 0 };
  }
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  if (magic !== 0x46546c67 || version !== 2) {
    return { valid: false, vertices: 0, triangles: 0, byteLength: buf.length };
  }
  const chunk0Len = buf.readUInt32LE(12);
  const chunk0Type = buf.readUInt32LE(16);
  if (chunk0Type !== 0x4e4f534a || 20 + chunk0Len > buf.length) {
    return { valid: false, vertices: 0, triangles: 0, byteLength: buf.length };
  }

  try {
    const gltf = JSON.parse(buf.subarray(20, 20 + chunk0Len).toString('utf8')) as {
      accessors?: Array<{ count?: number }>;
      meshes?: Array<{
        primitives?: Array<{
          attributes?: Record<string, number>;
          indices?: number;
          mode?: number;
        }>;
      }>;
    };

    const accessors = gltf.accessors || [];
    let vertices = 0;
    let triangles = 0;

    for (const mesh of gltf.meshes || []) {
      for (const prim of mesh.primitives || []) {
        const posIdx = prim.attributes?.POSITION;
        const vCount = posIdx !== undefined ? Number(accessors[posIdx]?.count || 0) : 0;
        vertices += vCount;
        const mode = prim.mode ?? 4; // 4 = TRIANGLES
        if (mode === 4) {
          if (prim.indices !== undefined) {
            triangles += Math.floor(Number(accessors[prim.indices]?.count || 0) / 3);
          } else {
            triangles += Math.floor(vCount / 3);
          }
        }
      }
    }

    return { valid: vertices > 0, vertices, triangles, byteLength: buf.length };
  } catch {
    return { valid: false, vertices: 0, triangles: 0, byteLength: buf.length };
  }
}

function detectImageDimensions(buf: Buffer, mimeType: string): { width: number; height: number } {
  try {
    // PNG IHDR
    if (
      (mimeType.includes('png') || (buf[0] === 0x89 && buf[1] === 0x50)) &&
      buf.length >= 24
    ) {
      return {
        width: buf.readUInt32BE(16) || 1024,
        height: buf.readUInt32BE(20) || 1024,
      };
    }

    // JPEG SOF markers
    if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let offset = 2;
      while (offset + 9 < buf.length) {
        if (buf[offset] !== 0xff) {
          offset++;
          continue;
        }
        const marker = buf[offset + 1];
        if (
          marker === 0xc0 ||
          marker === 0xc1 ||
          marker === 0xc2 ||
          marker === 0xc3
        ) {
          const height = buf.readUInt16BE(offset + 5);
          const width = buf.readUInt16BE(offset + 7);
          if (width > 0 && height > 0) return { width, height };
          break;
        }
        if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
          offset += 2;
        } else {
          const len = buf.readUInt16BE(offset + 2);
          if (len < 2) break;
          offset += 2 + len;
        }
      }
    }
  } catch {
    // fallback below
  }
  return { width: 1024, height: 1024 };
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length !== 6) return [0.08, 0.1, 0.14];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [
    Number.isFinite(r) ? r : 0.08,
    Number.isFinite(g) ? g : 0.1,
    Number.isFinite(b) ? b : 0.14,
  ];
}

function pad4(buf: Buffer, fillByte: number): Buffer {
  const rem = buf.length % 4;
  if (rem === 0) return buf;
  return Buffer.concat([buf, Buffer.alloc(4 - rem, fillByte)]);
}

/**
 * Generates a valid binary glTF 2.0 (.glb) 3D artwork / product card mesh
 * with real UV coordinates, double-sided PBR material, embedded texture,
 * and optional 3D bezel backing box directly in pure Node.js.
 */
export function buildWallArtGlb(
  imageBuffer: Buffer,
  mimeType = 'image/png',
  options: { borderless?: boolean; frameColor?: string; heightM?: number } = {}
): Buffer {
  const { width, height } = detectImageDimensions(imageBuffer, mimeType);
  const aspect = Math.max(0.25, Math.min(4.0, width / Math.max(1, height)));
  const physH = options.heightM || 0.75;
  const physW = physH * aspect;
  const hw = physW / 2;
  const hh = physH / 2;
  const isBorderless = options.borderless !== false;
  const framePad = isBorderless ? 0 : Math.min(physW, physH) * 0.055;
  const frameDepth = isBorderless ? 0.008 : 0.028;

  // Front textured artwork quad (slightly in front of backing frame)
  const zFront = isBorderless ? 0.001 : frameDepth / 2 + 0.002;
  const artPositions = new Float32Array([
    -hw, -hh, zFront,
     hw, -hh, zFront,
     hw,  hh, zFront,
    -hw,  hh, zFront,
  ]);
  const artNormals = new Float32Array([
    0, 0, 1,
    0, 0, 1,
    0, 0, 1,
    0, 0, 1,
  ]);
  const artUvs = new Float32Array([
    0, 1,
    1, 1,
    1, 0,
    0, 0,
  ]);
  const artIndices = new Uint16Array([0, 1, 2, 0, 2, 3]);

  // 3D frame backing box (24 verts, 12 tris) so model has real 3D physical thickness from side angles
  const fw = hw + framePad;
  const fh = hh + framePad;
  const fz = frameDepth / 2;
  const bz = -frameDepth / 2;
  const boxPositions = new Float32Array([
    // Back face (-Z)
    fw, -fh, bz,  -fw, -fh, bz,  -fw, fh, bz,   fw, fh, bz,
    // Front inner rim (+Z, slightly recessed behind artwork)
    -fw, -fh, fz,  fw, -fh, fz,   fw, fh, fz,  -fw, fh, fz,
    // Left (-X)
    -fw, -fh, bz, -fw, -fh, fz,  -fw, fh, fz,  -fw, fh, bz,
    // Right (+X)
     fw, -fh, fz,  fw, -fh, bz,   fw, fh, bz,   fw, fh, fz,
    // Top (+Y)
    -fw, fh, fz,   fw, fh, fz,    fw, fh, bz,  -fw, fh, bz,
    // Bottom (-Y)
    -fw, -fh, bz,  fw, -fh, bz,   fw, -fh, fz, -fw, -fh, fz,
  ]);
  const boxNormals = new Float32Array([
    0, 0, -1,  0, 0, -1,  0, 0, -1,  0, 0, -1,
    0, 0,  1,  0, 0,  1,  0, 0,  1,  0, 0,  1,
   -1, 0,  0, -1, 0,  0, -1, 0,  0, -1, 0,  0,
    1, 0,  0,  1, 0,  0,  1, 0,  0,  1, 0,  0,
    0, 1,  0,  0, 1,  0,  0, 1,  0,  0, 1,  0,
    0,-1,  0,  0,-1,  0,  0,-1,  0,  0,-1,  0,
  ]);
  const boxIndices = new Uint16Array([
    0, 1, 2, 0, 2, 3,
    4, 5, 6, 4, 6, 7,
    8, 9, 10, 8, 10, 11,
    12, 13, 14, 12, 14, 15,
    16, 17, 18, 16, 18, 19,
    20, 21, 22, 20, 22, 23,
  ]);

  const chunks: Buffer[] = [];
  const bufferViews: Array<{ buffer: number; byteOffset: number; byteLength: number; target?: number }> = [];

  const appendView = (raw: Buffer, target?: number): number => {
    const padOffset = chunks.reduce((acc, b) => acc + b.length, 0);
    const rem = padOffset % 4;
    if (rem !== 0) chunks.push(Buffer.alloc(4 - rem, 0));
    const alignedOffset = chunks.reduce((acc, b) => acc + b.length, 0);
    chunks.push(raw);
    const viewIdx = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset: alignedOffset,
      byteLength: raw.length,
      ...(target !== undefined ? { target } : {}),
    });
    return viewIdx;
  };

  const bvArtPos = appendView(Buffer.from(artPositions.buffer), 34962);
  const bvArtNorm = appendView(Buffer.from(artNormals.buffer), 34962);
  const bvArtUv = appendView(Buffer.from(artUvs.buffer), 34962);
  const bvArtIdx = appendView(Buffer.from(artIndices.buffer), 34963);
  const bvBoxPos = appendView(Buffer.from(boxPositions.buffer), 34962);
  const bvBoxNorm = appendView(Buffer.from(boxNormals.buffer), 34962);
  const bvBoxIdx = appendView(Buffer.from(boxIndices.buffer), 34963);
  const bvImg = appendView(imageBuffer);

  const binChunk = pad4(Buffer.concat(chunks), 0x00);
  const [fr, fg, fb] = parseHexRgb(options.frameColor || '#111827');
  const safeMime = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'image/jpeg' : 'image/png';

  const gltfJson = {
    asset: { version: '2.0', generator: 'ZuitAR PureNode GLB Builder' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'WallArtworkAR' }],
    meshes: [
      {
        name: 'WallArtworkMesh',
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 },
            indices: 3,
            material: 0,
            mode: 4,
          },
          {
            attributes: { POSITION: 4, NORMAL: 5 },
            indices: 6,
            material: 1,
            mode: 4,
          },
        ],
      },
    ],
    materials: [
      {
        name: 'ArtworkFace',
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          metallicFactor: 0.0,
          roughnessFactor: 0.85,
        },
        doubleSided: true,
      },
      {
        name: 'FrameBacking',
        pbrMetallicRoughness: {
          baseColorFactor: [fr, fg, fb, 1.0],
          metallicFactor: isBorderless ? 0.1 : 0.25,
          roughnessFactor: isBorderless ? 0.85 : 0.45,
        },
      },
    ],
    textures: [{ sampler: 0, source: 0 }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    images: [{ bufferView: bvImg, mimeType: safeMime }],
    accessors: [
      { bufferView: bvArtPos, componentType: 5126, count: 4, type: 'VEC3', min: [-hw, -hh, zFront], max: [hw, hh, zFront] },
      { bufferView: bvArtNorm, componentType: 5126, count: 4, type: 'VEC3' },
      { bufferView: bvArtUv, componentType: 5126, count: 4, type: 'VEC2' },
      { bufferView: bvArtIdx, componentType: 5123, count: 6, type: 'SCALAR' },
      { bufferView: bvBoxPos, componentType: 5126, count: 24, type: 'VEC3', min: [-fw, -fh, bz], max: [fw, fh, fz] },
      { bufferView: bvBoxNorm, componentType: 5126, count: 24, type: 'VEC3' },
      { bufferView: bvBoxIdx, componentType: 5123, count: 36, type: 'SCALAR' },
    ],
    bufferViews,
    buffers: [{ byteLength: binChunk.length }],
  };

  const jsonChunk = pad4(Buffer.from(JSON.stringify(gltfJson), 'utf8'), 0x20);
  const totalLen = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const out = Buffer.alloc(totalLen);

  // Header
  out.writeUInt32LE(0x46546c67, 0); // 'glTF'
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLen, 8);
  // JSON chunk
  out.writeUInt32LE(jsonChunk.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16); // 'JSON'
  jsonChunk.copy(out, 20);
  // BIN chunk
  const binHdrOffset = 20 + jsonChunk.length;
  out.writeUInt32LE(binChunk.length, binHdrOffset);
  out.writeUInt32LE(0x004e4942, binHdrOffset + 4); // 'BIN\0'
  binChunk.copy(out, binHdrOffset + 8);

  return out;
}
