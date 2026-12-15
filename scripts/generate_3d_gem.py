import struct
import json
import math

def create_diamond_gem_glb(output_path):
    # Create an icosahedron-based brilliant diamond / gemstone
    t = (1.0 + math.sqrt(5.0)) / 2.0

    raw_vertices = [
        (-1,  t,  0), ( 1,  t,  0), (-1, -t,  0), ( 1, -t,  0),
        ( 0, -1,  t), ( 0,  1,  t), ( 0, -1, -t), ( 0,  1, -t),
        ( t,  0, -1), ( t,  0,  1), (-t,  0, -1), (-t,  0,  1),
    ]

    # Normalize to radius 1.0
    vertices = []
    for x, y, z in raw_vertices:
        length = math.sqrt(x*x + y*y + z*z)
        vertices.append((x / length, y / length, z / length))

    # 20 triangular faces of icosahedron
    faces = [
        (0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11),
        (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
        (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9),
        (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)
    ]

    # Subdivide faces to create a faceted brilliant gemstone
    subdivided_faces = []
    vertex_list = list(vertices)

    midpoint_cache = {}
    def get_midpoint(i1, i2):
        key = tuple(sorted((i1, i2)))
        if key in midpoint_cache:
            return midpoint_cache[key]
        p1 = vertex_list[i1]
        p2 = vertex_list[i2]
        mx, my, mz = (p1[0]+p2[0])/2.0, (p1[1]+p2[1])/2.0, (p1[2]+p2[2])/2.0
        length = math.sqrt(mx*mx + my*my + mz*mz)
        new_pt = (mx / length, my / length, mz / length)
        new_idx = len(vertex_list)
        vertex_list.append(new_pt)
        midpoint_cache[key] = new_idx
        return new_idx

    for v1, v2, v3 in faces:
        a = get_midpoint(v1, v2)
        b = get_midpoint(v2, v3)
        c = get_midpoint(v3, v1)
        subdivided_faces.append((v1, a, c))
        subdivided_faces.append((v2, b, a))
        subdivided_faces.append((v3, c, b))
        subdivided_faces.append((a, b, c))

    # Calculate flat face normals for gemstone sparkle effect
    unrolled_positions = []
    unrolled_normals = []
    indices = []

    for idx, (v1, v2, v3) in enumerate(subdivided_faces):
        p1 = vertex_list[v1]
        p2 = vertex_list[v2]
        p3 = vertex_list[v3]

        # Normal vector: cross product (p2 - p1) x (p3 - p1)
        ux, uy, uz = p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]
        vx, vy, vz = p3[0] - p1[0], p3[1] - p1[1], p3[2] - p1[2]
        nx = uy * vz - uz * vy
        ny = uz * vx - ux * vz
        nz = ux * vy - uy * vx
        nl = math.sqrt(nx*nx + ny*ny + nz*nz) or 1.0
        norm = (nx/nl, ny/nl, nz/nl)

        base_i = len(unrolled_positions)
        unrolled_positions.extend([p1, p2, p3])
        unrolled_normals.extend([norm, norm, norm])
        indices.extend([base_i, base_i + 1, base_i + 2])

    # Convert to binary buffers
    # 1. Position buffer (float32 * 3)
    pos_bytes = bytearray()
    min_pos = [float('inf'), float('inf'), float('inf')]
    max_pos = [float('-inf'), float('-inf'), float('-inf')]
    for x, y, z in unrolled_positions:
        pos_bytes.extend(struct.pack('<fff', x, y, z))
        min_pos[0] = min(min_pos[0], x)
        min_pos[1] = min(min_pos[1], y)
        min_pos[2] = min(min_pos[2], z)
        max_pos[0] = max(max_pos[0], x)
        max_pos[1] = max(max_pos[1], y)
        max_pos[2] = max(max_pos[2], z)

    # 2. Normal buffer (float32 * 3)
    norm_bytes = bytearray()
    for x, y, z in unrolled_normals:
        norm_bytes.extend(struct.pack('<fff', x, y, z))

    # 3. Index buffer (uint16)
    idx_bytes = bytearray()
    for i in indices:
        idx_bytes.extend(struct.pack('<H', i))

    # Pad index bytes to 4-byte alignment
    while len(idx_bytes) % 4 != 0:
        idx_bytes.append(0)

    # Assemble binary payload
    pos_offset = 0
    pos_len = len(pos_bytes)
    norm_offset = pos_len
    norm_len = len(norm_bytes)
    idx_offset = norm_offset + norm_len
    idx_len = len(idx_bytes)

    bin_data = pos_bytes + norm_bytes + idx_bytes

    # Build GLTF JSON
    gltf = {
        "asset": {"version": "2.0", "generator": "AR Code Pro 3D Synthesizer"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "CosmicGoldGem"}],
        "materials": [
            {
                "name": "CosmicGoldPBR",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [1.0, 0.84, 0.22, 1.0],  # Rich Gold
                    "metallicFactor": 0.95,
                    "roughnessFactor": 0.12
                },
                "doubleSided": True
            }
        ],
        "meshes": [
            {
                "name": "GemMesh",
                "primitives": [
                    {
                        "attributes": {
                            "POSITION": 0,
                            "NORMAL": 1
                        },
                        "indices": 2,
                        "material": 0,
                        "mode": 4  # TRIANGLES
                    }
                ]
            }
        ],
        "accessors": [
            {
                "bufferView": 0,
                "byteOffset": 0,
                "componentType": 5126,  # FLOAT
                "count": len(unrolled_positions),
                "type": "VEC3",
                "min": min_pos,
                "max": max_pos
            },
            {
                "bufferView": 1,
                "byteOffset": 0,
                "componentType": 5126,  # FLOAT
                "count": len(unrolled_normals),
                "type": "VEC3"
            },
            {
                "bufferView": 2,
                "byteOffset": 0,
                "componentType": 5123,  # UNSIGNED_SHORT
                "count": len(indices),
                "type": "SCALAR"
            }
        ],
        "bufferViews": [
            {
                "buffer": 0,
                "byteOffset": pos_offset,
                "byteLength": pos_len,
                "target": 34962  # ARRAY_BUFFER
            },
            {
                "buffer": 0,
                "byteOffset": norm_offset,
                "byteLength": norm_len,
                "target": 34962  # ARRAY_BUFFER
            },
            {
                "buffer": 0,
                "byteOffset": idx_offset,
                "byteLength": idx_len,
                "target": 34963  # ELEMENT_ARRAY_BUFFER
            }
        ],
        "buffers": [
            {
                "byteLength": len(bin_data)
            }
        ]
    }

    json_str = json.dumps(gltf, separators=(',', ':'))
    json_bytes = json_str.encode('utf-8')
    while len(json_bytes) % 4 != 0:
        json_bytes += b' '

    # GLB Header
    magic = 0x46546C67  # 'glTF'
    version = 2
    json_chunk_type = 0x4E4F534A  # 'JSON'
    bin_chunk_type = 0x004E4942   # 'BIN\0'

    json_chunk_len = len(json_bytes)
    bin_chunk_len = len(bin_data)
    total_len = 12 + (8 + json_chunk_len) + (8 + bin_chunk_len)

    with open(output_path, 'wb') as f:
        # Header (12 bytes)
        f.write(struct.pack('<III', magic, version, total_len))
        # JSON Chunk
        f.write(struct.pack('<II', json_chunk_len, json_chunk_type))
        f.write(json_bytes)
        # BIN Chunk
        f.write(struct.pack('<II', bin_chunk_len, bin_chunk_type))
        f.write(bin_data)

    print(f"GLB generated successfully at {output_path} ({total_len} bytes)")

if __name__ == "__main__":
    create_diamond_gem_glb("c:/Users/Aman Pal/OneDrive/Desktop/ar-code-platform/public/uploads/gold-gem.glb")
