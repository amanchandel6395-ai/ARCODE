export interface Cloud3DResult {
  glbBuffer: Buffer;
  engine: string;
  glbSize: number;
}

function getHfHeaders(): Record<string, string> {
  const token = process.env.HF_TOKEN || process.env.HUGGINGFACE_HUB_TOKEN;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

interface PendingJob {
  resolve: (data: unknown[]) => void;
  reject: (err: Error) => void;
}

class GradioSessionClient {
  private host: string;
  private prefix = '/gradio_api';
  private sessionHash: string;
  private fnMap = new Map<string, number>();
  private stateComps = new Set<number>();
  private deps = new Map<number, { inputs: number[] }>();
  private pending = new Map<string, PendingJob>();
  private streamReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private streamController: AbortController | null = null;
  private streamStarted = false;
  private deadlineAt: number;

  constructor(host: string, deadlineAt: number) {
    this.host = host.replace(/\/+$/, '');
    this.sessionHash = 'zuit' + Math.random().toString(36).slice(2, 12);
    this.deadlineAt = deadlineAt;
  }

  private remainingMs(cap = 25000): number {
    return Math.max(1000, Math.min(cap, this.deadlineAt - Date.now()));
  }

  async init() {
    const cfgRes = await fetch(`${this.host}/config`, {
      headers: getHfHeaders(),
      signal: AbortSignal.timeout(this.remainingMs(8000)),
    });
    if (!cfgRes.ok) throw new Error(`Failed to fetch Gradio config from ${this.host} (${cfgRes.status})`);
    const cfg = (await cfgRes.json()) as {
      api_prefix?: string;
      components?: Array<{ id: number; type?: string }>;
      dependencies?: Array<{ id?: number; api_name?: string; inputs?: number[] }>;
    };
    if (cfg.api_prefix) this.prefix = cfg.api_prefix;
    for (const c of cfg.components || []) {
      if (c.type === 'state') this.stateComps.add(c.id);
    }
    (cfg.dependencies || []).forEach((dep, idx) => {
      const id = dep.id ?? idx;
      this.deps.set(id, { inputs: dep.inputs || [] });
      if (dep.api_name) {
        this.fnMap.set(dep.api_name.replace(/^\/+/, ''), id);
      }
    });
  }

  async uploadImage(imgBuf: Buffer, mimeType = 'image/png') {
    const fd = new FormData();
    const ext = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
    fd.append('files', new Blob([new Uint8Array(imgBuf)], { type: mimeType }), `input.${ext}`);

    const res = await fetch(`${this.host}${this.prefix}/upload`, {
      method: 'POST',
      headers: getHfHeaders(),
      body: fd,
      signal: AbortSignal.timeout(this.remainingMs(10000)),
    });
    if (!res.ok) throw new Error(`Gradio upload failed (${res.status}) on ${this.host}`);
    const paths = (await res.json()) as string[];
    if (!Array.isArray(paths) || !paths[0]) throw new Error(`Invalid upload response from ${this.host}`);
    return {
      path: paths[0],
      url: `${this.host}${this.prefix}/file=${paths[0]}`,
      orig_name: `input.${ext}`,
      meta: { _type: 'gradio.FileData' },
    };
  }

  private rejectAllPending(err: Error) {
    for (const [, job] of Array.from(this.pending.entries())) {
      job.reject(err);
    }
    this.pending.clear();
  }

  private ensureStreamOpen() {
    if (this.streamStarted) return;
    this.streamStarted = true;
    const ctrl = new AbortController();
    this.streamController = ctrl;

    fetch(
      `${this.host}${this.prefix}/queue/data?session_hash=${encodeURIComponent(this.sessionHash)}`,
      { headers: getHfHeaders(), signal: ctrl.signal }
    )
      .then(async (sseRes) => {
        if (!sseRes.ok || !sseRes.body) {
          throw new Error(`Queue SSE stream failed (${sseRes.status})`);
        }
        const reader = sseRes.body.getReader();
        this.streamReader = reader;
        const decoder = new TextDecoder();
        let buf = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split('\n');
          buf = lines.pop() || '';
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (!payload) continue;
            try {
              const msg = JSON.parse(payload) as {
                msg?: string;
                event_id?: string;
                success?: boolean;
                output?: { data?: unknown[]; error?: string | null };
              };
              const job = msg.event_id ? this.pending.get(msg.event_id) : undefined;
              if (!job) continue;
              if (msg.msg === 'process_completed') {
                this.pending.delete(msg.event_id!);
                if (!msg.success) {
                  job.reject(new Error(msg.output?.error || 'ZeroGPU / Gradio execution failed'));
                } else {
                  job.resolve(msg.output?.data || []);
                }
              } else if (msg.msg === 'unexpected_error') {
                this.pending.delete(msg.event_id!);
                job.reject(new Error(msg.output?.error || 'Gradio unexpected error'));
              }
            } catch {
              // ignore malformed SSE line
            }
          }
        }
      })
      .catch((err) => {
        this.rejectAllPending(err instanceof Error ? err : new Error(String(err)));
      })
      .finally(() => {
        this.streamStarted = false;
        this.streamReader = null;
        this.streamController = null;
        if (this.pending.size > 0) {
          this.rejectAllPending(new Error(`SSE stream closed before completion on ${this.host}`));
        }
      });
  }

  async predict(apiName: string, args: unknown[], stepTimeoutMs = 28000): Promise<unknown[]> {
    const clean = apiName.replace(/^\/+/, '');
    const fnIndex = this.fnMap.get(clean);
    if (fnIndex === undefined) {
      throw new Error(`Endpoint /${clean} not found in ${this.host} config`);
    }

    const dep = this.deps.get(fnIndex);
    let dataPayload = [...args];
    if (dep && dep.inputs.length > args.length) {
      let argCursor = 0;
      dataPayload = dep.inputs.map((compId) =>
        this.stateComps.has(compId) ? null : args[argCursor++]
      );
    }

    const joinRes = await fetch(`${this.host}${this.prefix}/queue/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getHfHeaders() },
      body: JSON.stringify({
        data: dataPayload,
        event_data: null,
        fn_index: fnIndex,
        session_hash: this.sessionHash,
      }),
      signal: AbortSignal.timeout(this.remainingMs(8000)),
    });
    if (!joinRes.ok) {
      const txt = await joinRes.text().catch(() => '');
      throw new Error(`Queue join /${clean} failed (${joinRes.status}): ${txt.slice(0, 180)}`);
    }
    const { event_id } = (await joinRes.json()) as { event_id?: string };
    if (!event_id) throw new Error(`Missing event_id from ${this.host}/${clean}`);

    const timeoutMs = this.remainingMs(stepTimeoutMs);
    return new Promise<unknown[]>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(event_id);
        reject(new Error(`Timeout after ${timeoutMs}ms waiting for /${clean} on ${this.host}`));
      }, timeoutMs);

      this.pending.set(event_id, {
        resolve: (d) => {
          clearTimeout(timer);
          resolve(d);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      this.ensureStreamOpen();
    });
  }

  disconnect() {
    this.streamController?.abort();
    this.streamReader?.cancel().catch(() => {});
    this.streamStarted = false;
    this.pending.clear();
  }
}

function extractFileUrl(host: string, val: unknown): string | null {
  if (!val) return null;
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (typeof obj.url === 'string' && obj.url.startsWith('http')) return obj.url;
    if (typeof obj.path === 'string') return `${host}/gradio_api/file=${obj.path}`;
  }
  if (typeof val === 'string') {
    if (val.startsWith('http')) return val;
    return `${host}/gradio_api/file=${val}`;
  }
  return null;
}

async function downloadBuffer(url: string, deadlineAt: number): Promise<Buffer> {
  const res = await fetch(url, {
    headers: getHfHeaders(),
    signal: AbortSignal.timeout(Math.max(2000, deadlineAt - Date.now())),
  });
  if (!res.ok) throw new Error(`Failed to download 3D model (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

export async function reconstructViaTripo3DV3(
  views: Array<{ buffer: Buffer; mimeType: string }>,
  totalBudgetMs = 55000
): Promise<Cloud3DResult> {
  const apiKey = process.env.TRIPO_API_KEY;
  if (!apiKey) {
    throw new Error('TRIPO_API_KEY is not configured');
  }
  const deadlineAt = Date.now() + totalBudgetMs;
  const headers = { Authorization: `Bearer ${apiKey}` };

  const tokens: string[] = [];
  for (let i = 0; i < views.length; i++) {
    const v = views[i];
    const ext = v.mimeType.includes('jpeg') || v.mimeType.includes('jpg') ? 'jpg' : 'png';
    const fd = new FormData();
    fd.append('file', new Blob([new Uint8Array(v.buffer)], { type: v.mimeType }), `view_${i}.${ext}`);
    const upRes = await fetch('https://openapi.tripo3d.ai/v3/upload', {
      method: 'POST',
      headers,
      body: fd,
      signal: AbortSignal.timeout(Math.max(4000, deadlineAt - Date.now())),
    });
    if (!upRes.ok) {
      throw new Error(`Tripo3D upload failed (${upRes.status})`);
    }
    const upJson = (await upRes.json()) as { data?: { image_token?: string; file_token?: string } };
    const token = upJson.data?.file_token || upJson.data?.image_token;
    if (!token) throw new Error('Tripo3D upload did not return a file_token');
    tokens.push(token);
  }

  const isMulti = tokens.length >= 2;
  const endpoint = isMulti
    ? 'https://openapi.tripo3d.ai/v3/generation/multiview-to-model'
    : 'https://openapi.tripo3d.ai/v3/generation/image-to-model';
  const payload = isMulti
    ? {
        files: tokens.map((file_token) => ({ type: 'image', file_token })),
        model: 'v3.5-20261108',
      }
    : {
        input: tokens[0],
        model: 'v3.5-20261108',
      };

  const genRes = await fetch(endpoint, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(Math.max(4000, deadlineAt - Date.now())),
  });
  if (!genRes.ok) {
    const txt = await genRes.text().catch(() => '');
    throw new Error(`Tripo3D v3 generation failed (${genRes.status}): ${txt.slice(0, 160)}`);
  }
  const genJson = (await genRes.json()) as { data?: { task_id?: string } };
  const taskId = genJson.data?.task_id;
  if (!taskId) throw new Error('Tripo3D v3 did not return task_id');

  while (Date.now() < deadlineAt - 2000) {
    await new Promise((r) => setTimeout(r, 2000));
    const pollRes = await fetch(`https://openapi.tripo3d.ai/v3/tasks/${encodeURIComponent(taskId)}`, {
      headers,
      signal: AbortSignal.timeout(Math.max(3000, deadlineAt - Date.now())),
    });
    if (!pollRes.ok) continue;
    const pollJson = (await pollRes.json()) as {
      data?: { status?: string; output?: { pbr_model?: string; model?: string } };
    };
    const status = pollJson.data?.status;
    if (status === 'success') {
      const glbUrl = pollJson.data?.output?.pbr_model || pollJson.data?.output?.model;
      if (!glbUrl) throw new Error('Tripo3D v3 succeeded without GLB URL');
      const glbBuffer = await downloadBuffer(glbUrl, deadlineAt);
      return {
        glbBuffer,
        engine: isMulti ? 'tripo3d-v3-multiview' : 'tripo3d-v3-hd',
        glbSize: glbBuffer.length,
      };
    }
    if (status === 'failed' || status === 'cancelled') {
      throw new Error(`Tripo3D v3 task ${status}`);
    }
  }
  throw new Error('Tripo3D v3 generation timed out within serverless window');
}

export async function reconstructViaCloudNode(
  imageBuffer: Buffer,
  mimeType = 'image/png',
  totalBudgetMs = 48000
): Promise<Cloud3DResult> {
  const deadlineAt = Date.now() + totalBudgetMs;
  const errors: string[] = [];

  // 0. Official Tripo3D v3 API (HD PBR mesh when TRIPO_API_KEY is configured)
  if (process.env.TRIPO_API_KEY) {
    try {
      return await reconstructViaTripo3DV3([{ buffer: imageBuffer, mimeType }], totalBudgetMs - 1000);
    } catch (err: unknown) {
      errors.push(`Tripo3D-v3: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 1. TencentARC/InstantMesh
  if (Date.now() < deadlineAt - 5000) {
    const instClient = new GradioSessionClient('https://tencentarc-instantmesh.hf.space', deadlineAt);
    try {
      await instClient.init();
      const imgRef = await instClient.uploadImage(imageBuffer, mimeType);
      const prepOut = await instClient.predict('preprocess', [imgRef, true], 10000);
      const prepRef = prepOut[0] || imgRef;
      const mvOut = await instClient.predict('generate_mvs', [prepRef, 35, 42], 24000);
      const makeOut = await instClient.predict('make3d', mvOut[0] ? [mvOut[0]] : [], 20000);
      const glbUrl = extractFileUrl('https://tencentarc-instantmesh.hf.space', makeOut[1] || makeOut[0]);
      if (!glbUrl) throw new Error('InstantMesh did not return a GLB URL');
      const glbBuffer = await downloadBuffer(glbUrl, deadlineAt);
      return { glbBuffer, engine: 'instantmesh-cloud', glbSize: glbBuffer.length };
    } catch (err: unknown) {
      errors.push(`InstantMesh: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      instClient.disconnect();
    }
  }

  // 2. trellis-community/TRELLIS
  if (Date.now() < deadlineAt - 5000) {
    const trClient = new GradioSessionClient('https://trellis-community-trellis.hf.space', deadlineAt);
    try {
      await trClient.init();
      const imgRef = await trClient.uploadImage(imageBuffer, mimeType);
      await trClient.predict('start_session', [], 5000);
      const out = await trClient.predict('generate_and_extract_glb', [
        imgRef, [], 0, 7.5, 12, 3.0, 12, 'stochastic', 0.95, 1024,
      ], 25000);
      const glbUrl = extractFileUrl('https://trellis-community-trellis.hf.space', out[2] || out[1] || out[0]);
      if (!glbUrl) throw new Error('TRELLIS did not return a GLB URL');
      const glbBuffer = await downloadBuffer(glbUrl, deadlineAt);
      return { glbBuffer, engine: 'trellis-cloud', glbSize: glbBuffer.length };
    } catch (err: unknown) {
      errors.push(`TRELLIS: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      trClient.disconnect();
    }
  }

  // 3. VAST-AI/TripoSG
  if (Date.now() < deadlineAt - 5000) {
    const tsClient = new GradioSessionClient('https://vast-ai-triposg.hf.space', deadlineAt);
    try {
      await tsClient.init();
      const imgRef = await tsClient.uploadImage(imageBuffer, mimeType);
      await tsClient.predict('start_session', [], 5000);
      const segOut = await tsClient.predict('run_segmentation', [imgRef], 10000);
      const segRef = segOut[0] || imgRef;
      const meshOut = await tsClient.predict('image_to_3d', [segRef, 0, 30, 7.0, true, 60000], 20000);
      const glbUrl = extractFileUrl('https://vast-ai-triposg.hf.space', meshOut[0]);
      if (!glbUrl) throw new Error('TripoSG did not return a GLB URL');
      const glbBuffer = await downloadBuffer(glbUrl, deadlineAt);
      return { glbBuffer, engine: 'triposg-cloud', glbSize: glbBuffer.length };
    } catch (err: unknown) {
      errors.push(`TripoSG: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      tsClient.disconnect();
    }
  }

  throw new Error(
    `Cloud 3D AI unavailable (${errors.join(' | ')}). Add HF_TOKEN in Vercel Environment Variables for dedicated ZeroGPU quota, or use Local Studio (http://localhost:3000) with GTX 1650 CUDA.`
  );
}
