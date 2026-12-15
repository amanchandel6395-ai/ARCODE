import argparse
import json
import os
import struct
import time
import zlib
import numpy as np
import trimesh
from PIL import Image


def build_aligned_usdz(usdz_path: str, usda_bytes: bytes, tex_bytes: bytes, tex_name: str = "texture.png"):
    """Write a spec-compliant uncompressed, 64-byte aligned USDZ archive for Apple iOS Quick Look."""
    entries = [
        ("scene.usda", usda_bytes),
        (tex_name, tex_bytes),
    ]

    local_headers = []
    central_headers = []
    offset = 0

    for idx, (name, data) in enumerate(entries):
        name_bytes = name.encode("utf-8")
        crc = zlib.crc32(data) & 0xFFFFFFFF
        size = len(data)

        # Calculate 64-byte alignment padding for data start
        # Local file header fixed size = 30 + len(name_bytes) + len(extra)
        base_len = 30 + len(name_bytes)
        rem = (offset + base_len) % 64
        pad_len = (64 - rem) % 64
        # Extra field must be at least 4 bytes if non-zero (header id 0x1986 + size)
        if pad_len != 0 and pad_len < 4:
            pad_len += 64

        if pad_len > 0:
            extra = struct.pack("<HH", 0x1986, pad_len - 4) + (b"\x00" * (pad_len - 4))
        else:
            extra = b""

        local_hdr = struct.pack(
            "<IHHHHHIIIHH",
            0x04034B50,  # Local file header signature
            20,          # Version needed (2.0)
            0,           # Flags
            0,           # Compression: 0 = STORED (required by USDZ)
            0, 0,        # Mod time/date
            crc,
            size,
            size,
            len(name_bytes),
            len(extra),
        ) + name_bytes + extra

        local_headers.append(local_hdr + data)

        central_hdr = struct.pack(
            "<IHHHHHHIIIHHHHHII",
            0x02014B50,  # Central directory signature
            20,          # Version made by
            20,          # Version needed
            0,           # Flags
            0,           # Compression: STORED
            0, 0,        # Mod time/date
            crc,
            size,
            size,
            len(name_bytes),
            0,           # Extra len in central dir
            0,           # Comment len
            0,           # Disk number
            0,           # Internal attrs
            0,           # External attrs
            offset,      # Relative offset of local header
        ) + name_bytes

        central_headers.append(central_hdr)
        offset += len(local_hdr) + size

    cd_offset = offset
    cd_data = b"".join(central_headers)
    eocd = struct.pack(
        "<IHHHHIIH",
        0x06054B50,
        0, 0,
        len(entries),
        len(entries),
        len(cd_data),
        cd_offset,
        0,
    )

    with open(usdz_path, "wb") as f:
        for chunk in local_headers:
            f.write(chunk)
        f.write(cd_data)
        f.write(eocd)


def create_wall_art_assets(image_path: str, output_dir: str, borderless: bool = True, frame_color: str = "#111827"):
    os.makedirs(output_dir, exist_ok=True)
    img = Image.open(image_path).convert("RGBA")

    max_dim = 1024
    w, h = img.size
    if max(w, h) > max_dim:
        scale = max_dim / float(max(w, h))
        img = img.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.Resampling.LANCZOS)
        w, h = img.size

    aspect = w / float(h)
    phys_h = 0.75
    phys_w = phys_h * aspect
    hw = phys_w / 2.0
    hh = phys_h / 2.0

    # 1. Export GLB
    vertices = np.array([
        [-hw, -hh, 0.0],
        [ hw, -hh, 0.0],
        [ hw,  hh, 0.0],
        [-hw,  hh, 0.0],
    ], dtype=np.float32)

    faces = np.array([
        [0, 1, 2],
        [0, 2, 3],
    ], dtype=np.int32)

    uv = np.array([
        [0.0, 0.0],
        [1.0, 0.0],
        [1.0, 1.0],
        [0.0, 1.0],
    ], dtype=np.float32)

    material = trimesh.visual.material.PBRMaterial(
        name="WallArtMaterial",
        baseColorTexture=img,
        metallicFactor=0.0,
        roughnessFactor=0.65,
        alphaMode="BLEND" if borderless else "OPAQUE",
        doubleSided=True,
    )

    front_mesh = trimesh.Trimesh(
        vertices=vertices,
        faces=faces,
        visual=trimesh.visual.TextureVisuals(uv=uv, material=material),
        process=False,
    )

    scene = trimesh.Scene()
    scene.add_geometry(front_mesh, node_name="ArtworkSurface")

    if not borderless:
        hex_c = frame_color.lstrip("#")
        if len(hex_c) == 6:
            rgb = [int(hex_c[i:i+2], 16) for i in (0, 2, 4)] + [255]
        else:
            rgb = [17, 24, 39, 255]
        border_pad = 0.035
        depth = 0.022
        box = trimesh.creation.box(extents=[phys_w + border_pad * 2, phys_h + border_pad * 2, depth])
        box.apply_translation([0.0, 0.0, -depth / 2.0 - 0.002])
        box.visual.face_colors = np.tile(np.array(rgb, dtype=np.uint8), (len(box.faces), 1))
        scene.add_geometry(box, node_name="GalleryFrame")

    ts = int(time.time() * 1000)
    glb_name = f"wall_art_{ts}.glb"
    glb_path = os.path.join(output_dir, glb_name)
    scene.export(glb_path)

    # 2. Export Apple Quick Look USDZ
    tex_tmp_path = os.path.join(output_dir, f"_tmp_tex_{ts}.png")
    img.save(tex_tmp_path, format="PNG")
    with open(tex_tmp_path, "rb") as tf:
        tex_bytes = tf.read()
    os.remove(tex_tmp_path)

    opacity_line = (
        "                float inputs:opacity.connect = </Root/Material/Tex.outputs:a>\n"
        "                float inputs:opacityThreshold = 0.1"
        if borderless
        else "                float inputs:opacity = 1.0"
    )

    usda = f"""#usda 1.0
(
    defaultPrim = "Root"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "Root"
{{
    def Mesh "Artwork" (
        prepend apiSchemas = ["MaterialBindingAPI"]
    )
    {{
        uniform bool doubleSided = 1
        int[] faceVertexCounts = [4]
        int[] faceVertexIndices = [0, 1, 2, 3]
        point3f[] points = [({-hw:.5f}, {-hh:.5f}, 0), ({hw:.5f}, {-hh:.5f}, 0), ({hw:.5f}, {hh:.5f}, 0), ({-hw:.5f}, {hh:.5f}, 0)]
        normal3f[] normals = [(0, 0, 1), (0, 0, 1), (0, 0, 1), (0, 0, 1)] (
            interpolation = "vertex"
        )
        texCoord2f[] primvars:st = [(0, 0), (1, 0), (1, 1), (0, 1)] (
            interpolation = "vertex"
        )
        rel material:binding = </Root/Material>
    }}

    def Material "Material"
    {{
        token outputs:surface.connect = </Root/Material/PBRShader.outputs:surface>

        def Shader "PBRShader"
        {{
            uniform token info:id = "UsdPreviewSurface"
            color3f inputs:diffuseColor.connect = </Root/Material/Tex.outputs:rgb>
            float inputs:metallic = 0.0
            float inputs:roughness = 0.65
{opacity_line}
            token outputs:surface
        }}

        def Shader "STReader"
        {{
            uniform token info:id = "UsdPrimvarReader_float2"
            token inputs:varname = "st"
            float2 outputs:result
        }}

        def Shader "Tex"
        {{
            uniform token info:id = "UsdUVTexture"
            asset inputs:file = @texture.png@
            float2 inputs:st.connect = </Root/Material/STReader.outputs:result>
            token inputs:wrapS = "clamp"
            token inputs:wrapT = "clamp"
            float3 outputs:rgb
            float outputs:a
        }}
    }}
}}
"""
    usdz_name = f"wall_art_{ts}.usdz"
    usdz_path = os.path.join(output_dir, usdz_name)
    build_aligned_usdz(usdz_path, usda.encode("utf-8"), tex_bytes, "texture.png")

    return {
        "ok": True,
        "glbUrl": f"/uploads/{glb_name}",
        "usdzUrl": f"/api/assets/{usdz_name}",
        "glbSize": os.path.getsize(glb_path),
        "usdzSize": os.path.getsize(usdz_path),
        "width": w,
        "height": h,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output-dir", required=True)
    parser.add_argument("--borderless", default="true")
    parser.add_argument("--frame-color", default="#111827")
    args = parser.parse_args()

    out = create_wall_art_assets(
        args.input,
        args.output_dir,
        borderless=(args.borderless.lower() == "true"),
        frame_color=args.frame_color,
    )
    print(json.dumps(out))
