import argparse
import json
import os
import subprocess
import time
import cv2
import numpy as np
from PIL import Image
from rembg import new_session, remove


def is_green_screen(rgb_img: np.ndarray) -> tuple[bool, str]:
    border = np.concatenate([rgb_img[0, :], rgb_img[-1, :], rgb_img[:, 0], rgb_img[:, -1]], axis=0)
    r_b = border[:, 0].astype(np.int16)
    g_b = border[:, 1].astype(np.int16)
    b_b = border[:, 2].astype(np.int16)
    green_ratio = float(np.mean((g_b > r_b + 12) & (g_b > b_b + 12)))
    if green_ratio > 0.45:
        kr = int(np.median(r_b))
        kg = int(np.median(g_b))
        kb = int(np.median(b_b))
        return True, f"#{kr:02x}{kg:02x}{kb:02x}"
    return False, "#00ff00"


def compute_green_fg_mask(rgb_img: np.ndarray) -> np.ndarray:
    r = rgb_img[:, :, 0].astype(np.float32)
    g = rgb_img[:, :, 1].astype(np.float32)
    b = rgb_img[:, :, 2].astype(np.float32)
    border = np.concatenate([rgb_img[0, :], rgb_img[-1, :], rgb_img[:, 0], rgb_img[:, -1]], axis=0)
    kr, kg, kb = float(np.median(border[:, 0])), float(np.median(border[:, 1])), float(np.median(border[:, 2]))
    dist = np.sqrt((r - kr) ** 2 + (g - kg) ** 2 + (b - kb) ** 2)
    is_green = g > np.maximum(r, b) + 10.0
    return ~(is_green & (dist < 130.0))


def process_video(input_path: str, output_dir: str):
    t0 = time.time()
    os.makedirs(output_dir, exist_ok=True)
    ts = int(time.time() * 1000)

    cap = cv2.VideoCapture(input_path)
    if not cap.isOpened():
        raise RuntimeError("Could not open input video.")

    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
    orig_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    orig_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

    ok, first_bgr = cap.read()
    if not ok or first_bgr is None:
        raise RuntimeError("Video has no readable frames.")

    first_rgb = cv2.cvtColor(first_bgr, cv2.COLOR_BGR2RGB)
    already_green, detected_hex = is_green_screen(first_rgb)

    out_name = f"ar_video_nobg_{ts}.mp4"
    out_path = os.path.join(output_dir, out_name)

    if already_green:
        # Auto-detect tight subject bounding box across sample frames so feet touch bottom & subject is full-size
        sample_indices = np.linspace(0, max(0, total_frames - 1), min(6, total_frames), dtype=int)
        min_x, max_x, min_y, max_y = orig_w, 0, orig_h, 0
        for s_idx in sample_indices:
            cap.set(cv2.CAP_PROP_POS_FRAMES, int(s_idx))
            s_ok, s_bgr = cap.read()
            if not s_ok or s_bgr is None:
                continue
            s_rgb = cv2.cvtColor(s_bgr, cv2.COLOR_BGR2RGB)
            fg = compute_green_fg_mask(s_rgb)
            ys, xs = np.where(fg)
            if len(ys) > 50:
                min_x = min(min_x, int(xs.min()))
                max_x = max(max_x, int(xs.max()))
                min_y = min(min_y, int(ys.min()))
                max_y = max(max_y, int(ys.max()))
        cap.release()

        if max_x > min_x and max_y > min_y:
            pad_x = int((max_x - min_x) * 0.12)
            pad_top = int((max_y - min_y) * 0.05)
            cx0 = max(0, min_x - pad_x)
            cx1 = min(orig_w, max_x + pad_x)
            cy0 = max(0, min_y - pad_top)
            cy1 = min(orig_h, max_y + 2)  # Keep feet right at bottom edge
            cw = ((cx1 - cx0) // 2) * 2
            ch = ((cy1 - cy0) // 2) * 2
            target_w = min(540, cw) // 2 * 2
            vf_filter = f"crop={cw}:{ch}:{cx0}:{cy0},scale={target_w}:-2"
        else:
            vf_filter = "scale=540:-2" if orig_w > 540 else "scale=trunc(iw/2)*2:trunc(ih/2)*2"

        subprocess.run(
            [
                "ffmpeg", "-y", "-i", input_path,
                "-vf", vf_filter,
                "-c:v", "libx264", "-preset", "fast", "-crf", "21",
                "-pix_fmt", "yuv420p",
                "-movflags", "+faststart",
                "-c:a", "aac", "-b:a", "96k",
                out_path,
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return {
            "ok": True,
            "mode": "greenscreen_autocrop",
            "videoUrl": f"/uploads/{out_name}",
            "keyColor": detected_hex,
            "frames": total_frames,
            "elapsedMs": int((time.time() - t0) * 1000),
        }

    # Normal 2D video: use high-precision AI segmentation (isnet-general-use -> fallback u2netp)
    try:
        session = new_session("isnet-general-use")
    except Exception:
        session = new_session("u2netp")

    # 1. Sample frames to find tight subject bounding box (feet anchored to bottom)
    sample_indices = np.linspace(0, max(0, total_frames - 1), min(5, total_frames), dtype=int)
    min_x, max_x, min_y, max_y = orig_w, 0, orig_h, 0
    for s_idx in sample_indices:
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(s_idx))
        s_ok, s_bgr = cap.read()
        if not s_ok or s_bgr is None:
            continue
        s_rgb = cv2.cvtColor(s_bgr, cv2.COLOR_BGR2RGB)
        s_rgba = np.array(remove(Image.fromarray(s_rgb), session=session))
        ys, xs = np.where(s_rgba[:, :, 3] > 128)
        if len(ys) > 50:
            min_x = min(min_x, int(xs.min()))
            max_x = max(max_x, int(xs.max()))
            min_y = min(min_y, int(ys.min()))
            max_y = max(max_y, int(ys.max()))

    if max_x > min_x and max_y > min_y:
        pad_x = int((max_x - min_x) * 0.12)
        pad_top = int((max_y - min_y) * 0.05)
        cx0 = max(0, min_x - pad_x)
        cx1 = min(orig_w, max_x + pad_x)
        cy0 = max(0, min_y - pad_top)
        cy1 = min(orig_h, max_y + 2)
    else:
        cx0, cy0, cx1, cy1 = 0, 0, orig_w, orig_h

    crop_w = max(2, cx1 - cx0)
    crop_h = max(2, cy1 - cy0)
    max_out_w = 540
    scale = max_out_w / float(crop_w) if crop_w > max_out_w else 1.0
    tw = max(2, int(round(crop_w * scale)) // 2 * 2)
    th = max(2, int(round(crop_h * scale)) // 2 * 2)

    target_fps = min(fps, 20.0)
    frame_step = max(1, int(round(fps / target_fps)))
    max_frames = 180  # up to ~9s smooth playback

    tmp_raw = os.path.join(output_dir, f"_tmp_raw_{ts}.mp4")
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(tmp_raw, fourcc, target_fps, (tw, th))

    cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
    processed = 0
    idx = 0
    green_bg = np.zeros((th, tw, 3), dtype=np.float32)
    green_bg[:, :, 1] = 255.0  # pure #00ff00

    while processed < max_frames:
        ok, bgr = cap.read()
        if not ok or bgr is None:
            break
        if idx % frame_step != 0:
            idx += 1
            continue
        idx += 1

        cropped = bgr[cy0:cy1, cx0:cx1]
        resized = cv2.resize(cropped, (tw, th), interpolation=cv2.INTER_AREA)
        rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB)

        rgba = np.array(remove(Image.fromarray(rgb), session=session))
        alpha_u8 = rgba[:, :, 3]
        # Preserve 100% original face/clothes pixels inside subject; feather only 1px edge
        alpha_clean = cv2.GaussianBlur(alpha_u8, (3, 3), 0)
        alpha = np.where(alpha_u8 > 220, 1.0, alpha_clean.astype(np.float32) / 255.0)[:, :, None]

        comp_rgb = rgb.astype(np.float32) * alpha + green_bg * (1.0 - alpha)
        comp_bgr = cv2.cvtColor(np.clip(comp_rgb, 0, 255).astype(np.uint8), cv2.COLOR_RGB2BGR)
        writer.write(comp_bgr)
        processed += 1

    cap.release()
    writer.release()

    subprocess.run(
        [
            "ffmpeg", "-y",
            "-i", tmp_raw,
            "-i", input_path,
            "-map", "0:v:0",
            "-map", "1:a:0?",
            "-c:v", "libx264", "-preset", "fast", "-crf", "20",
            "-pix_fmt", "yuv420p",
            "-movflags", "+faststart",
            "-c:a", "aac", "-b:a", "96k", "-shortest",
            out_path,
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    if os.path.exists(tmp_raw):
        os.remove(tmp_raw)

    return {
        "ok": True,
        "mode": "ai_bg_removed_autocrop",
        "videoUrl": f"/uploads/{out_name}",
        "keyColor": "#00ff00",
        "frames": processed,
        "width": tw,
        "height": th,
        "elapsedMs": int((time.time() - t0) * 1000),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output-dir", required=True)
    args = parser.parse_args()

    res = process_video(args.input, args.output_dir)
    print(json.dumps(res))
