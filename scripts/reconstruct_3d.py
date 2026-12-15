import argparse
import json
import math
import os
import shutil
import struct
import sys
import tempfile
import time
import zipfile
from pathlib import Path

import cv2
import numpy as np
import torch
import trimesh
from PIL import Image

try:
    from gradio_client import Client, handle_file
    HAS_GRADIO_CLIENT = True
except Exception:
    HAS_GRADIO_CLIENT = False

try:
    from rembg import remove as rembg_remove
    HAS_REMBG = True
except Exception:
    HAS_REMBG = False

_MIDAS_MODEL = None
_MIDAS_TRANSFORM = None
_DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")


def get_midas():
    global _MIDAS_MODEL, _MIDAS_TRANSFORM
    if _MIDAS_MODEL is not None:
        return _MIDAS_MODEL, _MIDAS_TRANSFORM
    for model_name, transform_attr in [("DPT_Hybrid", "dpt_transform"), ("MiDaS_small", "small_transform")]:
        try:
            model = torch.hub.load("intel-isl/MiDaS", model_name, trust_repo=True)
            model.to(_DEVICE).eval()
            transforms = torch.hub.load("intel-isl/MiDaS", "transforms", trust_repo=True)
            transform = getattr(transforms, transform_attr)
            _MIDAS_MODEL = model
            _MIDAS_TRANSFORM = transform
            return model, transform
        except Exception:
            continue
    return None, None


def estimate_depth(rgb_img: np.ndarray) -> np.ndarray:
    """Estimate normalized depth map [0, 1] (1 = closest to camera) using MiDaS on GPU."""
    h, w = rgb_img.shape[:2]
    model, transform = get_midas()
    if model is not None and transform is not None:
        with torch.no_grad():
            input_batch = transform(rgb_img).to(_DEVICE)
            prediction = model(input_batch)
            prediction = torch.nn.functional.interpolate(
                prediction.unsqueeze(1),
                size=(h, w),
                mode="bicubic",
                align_corners=False,
            ).squeeze()
            depth = prediction.cpu().numpy()
        d_min, d_max = float(depth.min()), float(depth.max())
        if d_max - d_min > 1e-6:
            depth = (depth - d_min) / (d_max - d_min)
        else:
            depth = np.ones((h, w), dtype=np.float32) * 0.5
        return depth.astype(np.float32)

    # Fallback: luminance + smooth distance shading if offline
    gray = cv2.cvtColor(rgb_img, cv2.COLOR_RGB2GRAY).astype(np.float32) / 255.0
    return cv2.GaussianBlur(gray, (15, 15), 0)


def segment_foreground(rgb_img: np.ndarray) -> np.ndarray:
    """Return alpha mask [0..255] uint8. Auto-detects green screen or uses rembg AI."""
    h, w = rgb_img.shape[:2]
    # Check border pixels for green screen
    border = np.concatenate([rgb_img[0, :], rgb_img[-1, :], rgb_img[:, 0], rgb_img[:, -1]], axis=0)
    r_b = border[:, 0].astype(np.int16)
    g_b = border[:, 1].astype(np.int16)
    b_b = border[:, 2].astype(np.int16)
    green_ratio = np.mean((g_b > r_b + 12) & (g_b > b_b + 12))

    if green_ratio > 0.45:
        r = rgb_img[:, :, 0].astype(np.float32)
        g = rgb_img[:, :, 1].astype(np.float32)
        b = rgb_img[:, :, 2].astype(np.float32)
        kr, kg, kb = float(np.median(r_b)), float(np.median(g_b)), float(np.median(b_b))
        dist = np.sqrt((r - kr) ** 2 + (g - kg) ** 2 + (b - kb) ** 2)
        is_green = g > np.maximum(r, b) + 6.0
        alpha = np.where(is_green & (dist < 135.0), 0, 255).astype(np.uint8)
        # Clean small noise
        kernel = np.ones((3, 3), np.uint8)
        alpha = cv2.morphologyEx(alpha, cv2.MORPH_OPEN, kernel)
        return alpha

    if HAS_REMBG:
        pil_in = Image.fromarray(rgb_img)
        pil_out = rembg_remove(pil_in)
        rgba = np.array(pil_out)
        if rgba.shape[2] == 4:
            return rgba[:, :, 3]

    # Fallback: full frame
    return np.full((h, w), 255, dtype=np.uint8)


def extract_frames(input_path: str, max_frames: int = 8):
    """Extract RGB frames from video, image, or zip of images."""
    ext = Path(input_path).suffix.lower()
    frames = []

    if ext in [".jpg", ".jpeg", ".png", ".webp", ".bmp"]:
        bgr = cv2.imread(input_path)
        if bgr is not None:
            frames.append(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
        return frames

    if ext == ".zip":
        with zipfile.ZipFile(input_path, "r") as zf:
            names = sorted(
                [n for n in zf.namelist() if Path(n).suffix.lower() in [".jpg", ".jpeg", ".png", ".webp"]]
            )
            step = max(1, len(names) // max_frames)
            for name in names[::step][:max_frames]:
                data = np.frombuffer(zf.read(name), np.uint8)
                bgr = cv2.imdecode(data, cv2.IMREAD_COLOR)
                if bgr is not None:
                    frames.append(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
        return frames

    # Video file
    cap = cv2.VideoCapture(input_path)
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
    indices = np.linspace(0, max(0, total - 1), min(max_frames, total), dtype=int)
    for idx in indices:
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
        ok, bgr = cap.read()
        if ok and bgr is not None:
            frames.append(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
    cap.release()
    return frames


def build_volumetric_mesh(rgb_img: np.ndarray, alpha: np.ndarray, depth: np.ndarray, grid_res: int = 180) -> trimesh.Trimesh:
    """Build a closed 3D volumetric mesh (front + mirrored sculpted back + edge stitching) with vertex colors."""
    h, w = rgb_img.shape[:2]
    aspect = w / float(h)
    gh = grid_res
    gw = max(32, int(round(grid_res * aspect)))

    rgb_s = cv2.resize(rgb_img, (gw, gh), interpolation=cv2.INTER_AREA)
    alpha_s = cv2.resize(alpha, (gw, gh), interpolation=cv2.INTER_NEAREST)
    depth_s = cv2.resize(depth, (gw, gh), interpolation=cv2.INTER_AREA)

    mask = alpha_s > 127
    if mask.sum() < 20:
        mask = np.ones((gh, gw), dtype=bool)

    # Combine neural depth with smooth silhouette distance transform for natural 3D thickness
    dist_tf = cv2.distanceTransform(mask.astype(np.uint8), cv2.DIST_L2, 5)
    if dist_tf.max() > 0:
        dist_norm = np.sqrt(dist_tf / dist_tf.max())
    else:
        dist_norm = np.ones((gh, gw), dtype=np.float32) * 0.5

    # Normalize depth inside foreground
    fg_depths = depth_s[mask]
    d_lo, d_hi = float(np.percentile(fg_depths, 5)), float(np.percentile(fg_depths, 95))
    if d_hi - d_lo > 1e-5:
        d_norm = np.clip((depth_s - d_lo) / (d_hi - d_lo), 0.0, 1.0)
    else:
        d_norm = np.full((gh, gw), 0.5, dtype=np.float32)

    # Smooth depth inside foreground while preserving sharp edges
    d_norm = cv2.bilateralFilter(d_norm.astype(np.float32), 7, 0.12, 7.0)

    # Physical scale ~ 1.6m tall standing object, proportional 3D thickness
    phys_h = 1.6
    phys_w = phys_h * aspect
    ys_fg, xs_fg = np.where(mask)
    fg_w_ratio = (xs_fg.max() - xs_fg.min() + 1) / float(gw) if len(xs_fg) > 0 else 0.5
    depth_scale = max(0.28, min(0.55, phys_w * fg_w_ratio * 0.45))

    z_front = (0.04 + depth_scale * d_norm) * (0.28 + 0.72 * dist_norm)
    z_back = -(0.04 + depth_scale * 0.65 * dist_norm)

    ys, xs = np.mgrid[0:gh, 0:gw]
    x_coords = (xs / float(gw - 1) - 0.5) * phys_w
    y_coords = (1.0 - ys / float(gh - 1)) * phys_h  # feet at y = 0.0

    front_idx = np.full((gh, gw), -1, dtype=np.int32)
    back_idx = np.full((gh, gw), -1, dtype=np.int32)

    vertices = []
    colors = []

    # Despill green slightly on foreground colors
    rgb_clean = rgb_s.copy().astype(np.int16)
    max_rb = np.maximum(rgb_clean[:, :, 0], rgb_clean[:, :, 2])
    spill = rgb_clean[:, :, 1] > max_rb + 10
    rgb_clean[spill, 1] = ((rgb_clean[spill, 1] + max_rb[spill]) // 2)
    rgb_clean = np.clip(rgb_clean, 0, 255).astype(np.uint8)

    for r in range(gh):
        for c in range(gw):
            if mask[r, c]:
                front_idx[r, c] = len(vertices)
                vertices.append([float(x_coords[r, c]), float(y_coords[r, c]), float(z_front[r, c])])
                col = rgb_clean[r, c]
                colors.append([int(col[0]), int(col[1]), int(col[2]), 255])

    for r in range(gh):
        for c in range(gw):
            if mask[r, c]:
                back_idx[r, c] = len(vertices)
                vertices.append([float(x_coords[r, c]), float(y_coords[r, c]), float(z_back[r, c])])
                col = (rgb_clean[r, c] * 0.72).astype(np.uint8)
                colors.append([int(col[0]), int(col[1]), int(col[2]), 255])

    faces = []
    for r in range(gh - 1):
        for c in range(gw - 1):
            f00 = front_idx[r, c]
            f01 = front_idx[r, c + 1]
            f10 = front_idx[r + 1, c]
            f11 = front_idx[r + 1, c + 1]
            if f00 >= 0 and f01 >= 0 and f10 >= 0 and f11 >= 0:
                faces.append([f00, f10, f01])
                faces.append([f01, f10, f11])

            b00 = back_idx[r, c]
            b01 = back_idx[r, c + 1]
            b10 = back_idx[r + 1, c]
            b11 = back_idx[r + 1, c + 1]
            if b00 >= 0 and b01 >= 0 and b10 >= 0 and b11 >= 0:
                faces.append([b00, b01, b10])
                faces.append([b01, b11, b10])

    # Stitch boundary edges between front and back
    for r in range(gh - 1):
        for c in range(gw - 1):
            if mask[r, c] and not mask[r, c + 1] and mask[r + 1, c]:
                faces.append([front_idx[r, c], back_idx[r, c], front_idx[r + 1, c]])
                faces.append([back_idx[r, c], back_idx[r + 1, c], front_idx[r + 1, c]])
            if not mask[r, c] and mask[r, c + 1] and mask[r + 1, c + 1]:
                faces.append([front_idx[r, c + 1], front_idx[r + 1, c + 1], back_idx[r, c + 1]])
                faces.append([back_idx[r, c + 1], front_idx[r + 1, c + 1], back_idx[r + 1, c + 1]])
            if mask[r, c] and mask[r, c + 1] and not mask[r + 1, c]:
                faces.append([front_idx[r, c], front_idx[r, c + 1], back_idx[r, c]])
                faces.append([back_idx[r, c], front_idx[r, c + 1], back_idx[r, c + 1]])

    mesh = trimesh.Trimesh(
        vertices=np.array(vertices, dtype=np.float32),
        faces=np.array(faces, dtype=np.int32),
        vertex_colors=np.array(colors, dtype=np.uint8),
        process=True,
    )
    try:
        trimesh.smoothing.filter_taubin(mesh, lamb=0.45, nu=-0.47, iterations=6)
    except Exception:
        pass
    mesh.fix_normals()
    return mesh


def write_ply_and_splat(points: np.ndarray, colors: np.ndarray, ply_path: str, splat_path: str):
    """Write standard ASCII/binary PLY and 32-byte Gaussian .splat format."""
    n = len(points)
    # Write PLY
    with open(ply_path, "wb") as f:
        header = (
            "ply\n"
            "format binary_little_endian 1.0\n"
            f"element vertex {n}\n"
            "property float x\n"
            "property float y\n"
            "property float z\n"
            "property uchar red\n"
            "property uchar green\n"
            "property uchar blue\n"
            "end_header\n"
        ).encode("ascii")
        f.write(header)
        for i in range(n):
            f.write(
                struct.pack(
                    "<fffBBB",
                    float(points[i, 0]),
                    float(points[i, 1]),
                    float(points[i, 2]),
                    int(colors[i, 0]),
                    int(colors[i, 1]),
                    int(colors[i, 2]),
                )
            )

    # Write standard .splat (32 bytes per splat: pos 12B, scale 12B, rgba 4B, rot 4B)
    with open(splat_path, "wb") as f:
        s = 0.012
        for i in range(n):
            f.write(
                struct.pack(
                    "<ffffffBBBBBBBB",
                    float(points[i, 0]),
                    float(points[i, 1]),
                    float(points[i, 2]),
                    s,
                    s,
                    s,
                    int(colors[i, 0]),
                    int(colors[i, 1]),
                    int(colors[i, 2]),
                    255,
                    255,
                    128,
                    128,
                    128,
                )
            )


def _extract_gradio_path(val) -> str | None:
    if isinstance(val, str) and os.path.exists(val):
        return val
    if isinstance(val, dict) and val.get("path") and os.path.exists(val["path"]):
        return val["path"]
    return None


def _count_mesh_stats(glb_path: str) -> tuple[int, int]:
    loaded = trimesh.load(glb_path)
    if isinstance(loaded, trimesh.Scene):
        verts = sum(len(g.vertices) for g in loaded.geometry.values() if hasattr(g, "vertices"))
        faces = sum(len(g.faces) for g in loaded.geometry.values() if hasattr(g, "faces"))
        return int(verts), int(faces)
    return int(len(loaded.vertices)), int(len(loaded.faces))


def _sample_points_from_glb(glb_path: str, n_points: int = 45000) -> tuple[np.ndarray, np.ndarray]:
    loaded = trimesh.load(glb_path)
    if isinstance(loaded, trimesh.Scene):
        meshes = [g for g in loaded.geometry.values() if isinstance(g, trimesh.Trimesh) and len(g.faces) > 0]
        if not meshes:
            return np.zeros((0, 3), dtype=np.float32), np.zeros((0, 3), dtype=np.uint8)
        mesh = trimesh.util.concatenate(meshes)
    else:
        mesh = loaded

    pts, face_idx = trimesh.sample.sample_surface(mesh, n_points)
    cols = None
    try:
        visual = mesh.visual
        if hasattr(visual, "to_color"):
            vc = visual.to_color()
            if hasattr(vc, "vertex_colors") and len(vc.vertex_colors) == len(mesh.vertices):
                v_idx = mesh.faces[face_idx, 0]
                cols = vc.vertex_colors[v_idx, :3]
    except Exception:
        cols = None

    if cols is None:
        cols = np.full((len(pts), 3), 200, dtype=np.uint8)
    return np.asarray(pts, dtype=np.float32), np.asarray(cols, dtype=np.uint8)


def reconstruct_via_cloud(primary_rgb: np.ndarray, glb_path: str) -> str | None:
    """Try real 360° Cloud 3D AI Spaces (InstantMesh -> TRELLIS -> TripoSG). Returns engine name or None."""
    if not HAS_GRADIO_CLIENT:
        return None

    hf_token = os.environ.get("HF_TOKEN") or os.environ.get("HUGGINGFACE_HUB_TOKEN") or None
    client_kwargs = {"token": hf_token} if hf_token else {}

    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
        tmp_img = tmp.name
    try:
        # Downscale huge inputs to max 1024px for faster upload & clean segmentation
        h, w = primary_rgb.shape[:2]
        if max(h, w) > 1024:
            scale = 1024.0 / max(h, w)
            resized = cv2.resize(primary_rgb, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
        else:
            resized = primary_rgb
        Image.fromarray(resized).save(tmp_img, format="PNG")

        # 1. TencentARC/InstantMesh (fast multi-view 360° diffusion + FlexiCubes textured GLB)
        try:
            c = Client("TencentARC/InstantMesh", **client_kwargs)
            prep = c.predict(input_image=handle_file(tmp_img), do_remove_background=True, api_name="/preprocess")
            prep_path = _extract_gradio_path(prep) or tmp_img
            c.predict(input_image=handle_file(prep_path), sample_steps=50, sample_seed=42, api_name="/generate_mvs")
            _, out_glb = c.predict(api_name="/make3d")
            src_glb = _extract_gradio_path(out_glb)
            if src_glb:
                shutil.copyfile(src_glb, glb_path)
                return "instantmesh-cloud"
        except Exception:
            pass

        # 2. trellis-community/TRELLIS (3D structured latent diffusion)
        try:
            c = Client("trellis-community/TRELLIS", **client_kwargs)
            c.predict(api_name="/start_session")
            res = c.predict(
                image=handle_file(tmp_img),
                multiimages=[],
                seed=0,
                ss_guidance_strength=7.5,
                ss_sampling_steps=12,
                slat_guidance_strength=3.0,
                slat_sampling_steps=12,
                multiimage_algo="stochastic",
                mesh_simplify=0.95,
                texture_size=1024,
                api_name="/generate_and_extract_glb",
            )
            src_glb = _extract_gradio_path(res[2] if isinstance(res, (list, tuple)) and len(res) >= 3 else res)
            if src_glb:
                shutil.copyfile(src_glb, glb_path)
                return "trellis-cloud"
        except Exception:
            pass

        # 3. VAST-AI/TripoSG
        try:
            c = Client("VAST-AI/TripoSG", **client_kwargs)
            c.predict(api_name="/start_session")
            seg = c.predict(image=handle_file(tmp_img), api_name="/run_segmentation")
            seg_path = _extract_gradio_path(seg) or tmp_img
            raw_glb = c.predict(
                image=handle_file(seg_path),
                seed=0,
                num_inference_steps=30,
                guidance_scale=7.0,
                simplify=True,
                target_face_num=60000,
                api_name="/image_to_3d",
            )
            src_glb = _extract_gradio_path(raw_glb)
            if src_glb:
                try:
                    tex_glb = c.predict(
                        image=handle_file(seg_path),
                        mesh_path=handle_file(src_glb),
                        seed=0,
                        api_name="/run_texture",
                    )
                    src_glb = _extract_gradio_path(tex_glb) or src_glb
                except Exception:
                    pass
                shutil.copyfile(src_glb, glb_path)
                return "triposg-cloud"
        except Exception:
            pass
    finally:
        if os.path.exists(tmp_img):
            try:
                os.remove(tmp_img)
            except Exception:
                pass

    return None


def run_reconstruction(input_path: str, output_dir: str, mode: str):
    t0 = time.time()
    os.makedirs(output_dir, exist_ok=True)
    ts = int(time.time() * 1000)

    frames = extract_frames(input_path, max_frames=8 if mode == "splat" else 1)
    if not frames:
        raise RuntimeError("Could not extract any frames from input file.")

    primary = frames[0]
    glb_name = f"recon_{mode}_{ts}.glb"
    glb_path = os.path.join(output_dir, glb_name)

    # Primary: Real 360° Cloud 3D AI reconstruction
    cloud_engine = reconstruct_via_cloud(primary, glb_path)

    if cloud_engine and os.path.exists(glb_path) and os.path.getsize(glb_path) > 1024:
        verts, tris = _count_mesh_stats(glb_path)
        result = {
            "ok": True,
            "mode": mode,
            "engine": cloud_engine,
            "device": f"{cloud_engine} (fallback: {_DEVICE})",
            "glbUrl": f"/uploads/{glb_name}",
            "glbSize": os.path.getsize(glb_path),
            "vertices": verts,
            "triangles": tris,
        }

        if mode == "splat":
            pts_cat, cols_cat = _sample_points_from_glb(glb_path, n_points=45000)
            if len(pts_cat) > 0:
                ply_name = f"splat_{ts}.ply"
                splat_name = f"splat_{ts}.splat"
                ply_path = os.path.join(output_dir, ply_name)
                splat_path = os.path.join(output_dir, splat_name)
                write_ply_and_splat(pts_cat, cols_cat, ply_path, splat_path)
                result["plyUrl"] = f"/uploads/{ply_name}"
                result["splatUrl"] = f"/uploads/{splat_name}"
                result["points"] = int(len(pts_cat))

        result["elapsedMs"] = int((time.time() - t0) * 1000)
        return result

    # Fallback: Local CUDA/CPU MiDaS depth reconstruction
    alpha = segment_foreground(primary)
    depth = estimate_depth(primary)

    mesh = build_volumetric_mesh(primary, alpha, depth, grid_res=160)
    mesh.export(glb_path)

    result = {
        "ok": True,
        "mode": mode,
        "engine": f"local-midas-{_DEVICE}",
        "device": str(_DEVICE),
        "glbUrl": f"/uploads/{glb_name}",
        "glbSize": os.path.getsize(glb_path),
        "vertices": int(len(mesh.vertices)),
        "triangles": int(len(mesh.faces)),
    }

    if mode == "splat":
        # Fuse multi-frame depth points into 3D Gaussian Splat cloud
        all_pts = []
        all_cols = []
        for idx, frm in enumerate(frames):
            a_f = alpha if idx == 0 else segment_foreground(frm)
            d_f = depth if idx == 0 else estimate_depth(frm)
            h_f, w_f = frm.shape[:2]
            step = max(2, min(h_f, w_f) // 110)
            sub_rgb = frm[::step, ::step]
            sub_a = a_f[::step, ::step]
            sub_d = d_f[::step, ::step]
            ys, xs = np.where(sub_a > 127)
            if len(ys) == 0:
                continue
            angle = (idx - len(frames) / 2.0) * 0.08
            ca, sa = math.cos(angle), math.sin(angle)
            px = (xs / float(sub_a.shape[1]) - 0.5) * 1.2
            py = (1.0 - ys / float(sub_a.shape[0])) * 1.6
            pz = (sub_d[ys, xs] - 0.5) * 0.35
            rx = px * ca - pz * sa
            rz = px * sa + pz * ca
            pts = np.stack([rx, py, rz], axis=1)
            cols = sub_rgb[ys, xs]
            all_pts.append(pts)
            all_cols.append(cols)

        pts_cat = np.concatenate(all_pts, axis=0) if all_pts else mesh.vertices
        cols_cat = np.concatenate(all_cols, axis=0) if all_cols else mesh.visual.vertex_colors[:, :3]

        ply_name = f"splat_{ts}.ply"
        splat_name = f"splat_{ts}.splat"
        ply_path = os.path.join(output_dir, ply_name)
        splat_path = os.path.join(output_dir, splat_name)
        write_ply_and_splat(pts_cat, cols_cat, ply_path, splat_path)

        result["plyUrl"] = f"/uploads/{ply_name}"
        result["splatUrl"] = f"/uploads/{splat_name}"
        result["points"] = int(len(pts_cat))

    result["elapsedMs"] = int((time.time() - t0) * 1000)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--mode", choices=["mesh", "splat"], default="mesh")
    args = parser.parse_args()

    out = run_reconstruction(args.input, args.output_dir, args.mode)
    print(json.dumps(out))
