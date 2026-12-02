import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader, type KTX2LoaderWorkerConfig } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { AMFLoader } from 'three/examples/jsm/loaders/AMFLoader.js';
import { VRMLLoader } from 'three/examples/jsm/loaders/VRMLLoader.js';
import { TDSLoader } from 'three/examples/jsm/loaders/TDSLoader.js';
import { LWOLoader } from 'three/examples/jsm/loaders/LWOLoader.js';
import { USDLoader } from 'three/examples/jsm/loaders/USDLoader.js';
import { VOXLoader, buildMesh } from 'three/examples/jsm/loaders/VOXLoader.js';
import { VTKLoader } from 'three/examples/jsm/loaders/VTKLoader.js';
import { XYZLoader } from 'three/examples/jsm/loaders/XYZLoader.js';
import { PCDLoader } from 'three/examples/jsm/loaders/PCDLoader.js';
import type { FaceSourceBreakdown, UnitType } from '../types/inspection';

export interface Loaded3DResult {
  object: THREE.Object3D;
  fileName: string;
  extension: string;
  fileSizeBytes: number;
  animations: THREE.AnimationClip[];
  isPointCloud: boolean;
  defaultUnit: UnitType;
  sourceBreakdown: Omit<FaceSourceBreakdown, 'totalRenderTriangles'>;
}

export const SUPPORTED_EXTENSIONS = [
  '.glb',
  '.gltf',
  '.obj',
  '.fbx',
  '.stl',
  '.ply',
  '.3mf',
  '.dae',
  '.amf',
  '.wrl',
  '.vrml',
  '.3ds',
  '.lwo',
  '.usd',
  '.usda',
  '.usdc',
  '.usdz',
  '.vox',
  '.vtk',
  '.off',
  '.xyz',
  '.pcd',
];

const COMPANION_EXTENSIONS = new Set(['mtl', 'bin', 'png', 'jpg', 'jpeg', 'webp', 'tga', 'bmp', 'gif', 'ktx2']);

const PROPRIETARY_FORMAT_HINTS: Record<string, string> = {
  blend: 'ไฟล์โปรเจกต์ Blender (.blend) เป็นไฟล์ภายในโปรแกรม ไม่สามารถเปิดบนเว็บโดยตรง — กรุณาเปิดใน Blender แล้วเลือก File > Export > glTF 2.0 (.glb) หรือ Wavefront (.obj)',
  max: 'ไฟล์โปรเจกต์ 3ds Max (.max) — กรุณา Export เป็น .fbx หรือ .obj จากใน 3ds Max ก่อนอัปโหลด',
  c4d: 'ไฟล์โปรเจกต์ Cinema 4D (.c4d) — กรุณา Export เป็น .glb หรือ .fbx ก่อนอัปโหลด',
  mb: 'ไฟล์โปรเจกต์ Autodesk Maya (.mb) — กรุณา Export เป็น .fbx หรือ .obj ก่อนอัปโหลด',
  ma: 'ไฟล์โปรเจกต์ Autodesk Maya (.ma) — กรุณา Export เป็น .fbx หรือ .obj ก่อนอัปโหลด',
  skp: 'ไฟล์ SketchUp (.skp) — กรุณา Export เป็น .dae (Collada) หรือ .obj หรือ .stl จาก SketchUp ก่อนอัปโหลด',
  step: 'ไฟล์ CAD วิศวกรรม (.step / .stp) — กรุณาแปลงเป็น .stl หรือ .3mf หรือ .glb ในโปรแกรม CAD (เช่น Fusion 360 / FreeCAD) ก่อนนำมาตรวจ',
  stp: 'ไฟล์ CAD วิศวกรรม (.step / .stp) — กรุณาแปลงเป็น .stl หรือ .3mf หรือ .glb ในโปรแกรม CAD ก่อนนำมาตรวจ',
  iges: 'ไฟล์ CAD (.iges / .igs) — กรุณาแปลงเป็น .stl หรือ .obj ก่อนอัปโหลด',
  igs: 'ไฟล์ CAD (.iges / .igs) — กรุณาแปลงเป็น .stl หรือ .obj ก่อนอัปโหลด',
  rbxl: 'ไฟล์ฉาก Roblox (.rbxl) ไม่ใช่ไฟล์โมเดล Mesh — หากต้องการตรวจโมเดล ให้คลิกขวาที่ MeshPart ใน Roblox Studio แล้วเลือก Export Selection (.obj)',
  rbxm: 'ไฟล์โมเดล Roblox (.rbxm) เป็นฟอร์แมตเฉพาะของ Roblox — กรุณา Export Selection เป็น .obj จาก Roblox Studio เพื่อตรวจสอบโพลิกอน',
};

let cachedKtx2Config: KTX2LoaderWorkerConfig | null = null;

function getKtx2WorkerConfig(): KTX2LoaderWorkerConfig {
  if (cachedKtx2Config) return cachedKtx2Config;
  const fallback: KTX2LoaderWorkerConfig = {
    astcSupported: false,
    astcHDRSupported: false,
    etc1Supported: false,
    etc2Supported: false,
    dxtSupported: false,
    bptcSupported: false,
    pvrtcSupported: false,
  };
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      cachedKtx2Config = fallback;
      return fallback;
    }
    const astcExt = gl.getExtension('WEBGL_compressed_texture_astc');
    const astcProfiles = astcExt && typeof astcExt.getSupportedProfiles === 'function'
      ? astcExt.getSupportedProfiles()
      : [];
    cachedKtx2Config = {
      astcSupported: Boolean(astcExt),
      astcHDRSupported: Boolean(astcExt && astcProfiles?.includes('hdr')),
      etc1Supported: Boolean(gl.getExtension('WEBGL_compressed_texture_etc1')),
      etc2Supported: Boolean(gl.getExtension('WEBGL_compressed_texture_etc')),
      dxtSupported: Boolean(gl.getExtension('WEBGL_compressed_texture_s3tc')),
      bptcSupported: Boolean(gl.getExtension('EXT_texture_compression_bptc')),
      pvrtcSupported: Boolean(
        gl.getExtension('WEBGL_compressed_texture_pvrtc') ||
          gl.getExtension('WEBKIT_WEBGL_compressed_texture_pvrtc'),
      ),
    };
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return cachedKtx2Config;
  } catch {
    cachedKtx2Config = fallback;
    return fallback;
  }
}

function getExt(name: string): string {
  const parts = name.toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() || '' : '';
}

function getDefaultUnitForExt(ext: string): UnitType {
  switch (ext) {
    case 'stl':
    case '3mf':
    case 'amf':
      return 'mm';
    case 'fbx':
    case 'obj':
      return 'cm';
    default:
      return 'm';
  }
}

function formatReadableError(err: unknown, ext: string): Error {
  const rawMsg =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : err && typeof err === 'object' && 'type' in err
          ? `ไม่สามารถโหลดทรัพยากรประกอบภายในไฟล์ (${String((err as { type?: unknown }).type)})`
          : String(err || 'Unknown error');

  if (/Unsupported glTF-Binary header/i.test(rawMsg)) {
    return new Error(
      'ไฟล์นี้มีนามสกุล .glb แต่ข้อมูลภายในไม่ใช่โครงสร้าง glTF Binary 2.0 (อาจเป็นไฟล์นามสกุลอื่นที่ถูกเปลี่ยนชื่อ หรือไฟล์เสียหาย)',
    );
  }
  if (/Legacy binary file detected/i.test(rawMsg)) {
    return new Error(
      'ไฟล์นี้เป็น glTF เวอร์ชันเก่า (1.0) ซึ่งเลิกใช้งานแล้ว กรุณาเปิดใน Blender แล้ว Export เป็น glTF 2.0 (.glb) ใหม่',
    );
  }
  if (/setMeshoptDecoder/i.test(rawMsg)) {
    return new Error('ไฟล์ .glb ใช้การบีบอัด Meshopt แต่ตัวถอดรหัสยังไม่พร้อม กรุณาลองอัปโหลดอีกครั้ง');
  }
  if (/No DRACOLoader/i.test(rawMsg)) {
    return new Error('ไฟล์ .glb ใช้การบีบอัด Draco แต่ไม่สามารถเริ่มต้นตัวถอดรหัสได้');
  }
  if (/Unknown extension|not supported/i.test(rawMsg) && (ext === 'glb' || ext === 'gltf')) {
    return new Error(`ไฟล์ .${ext.toUpperCase()} ใช้ส่วนขยายพิเศษที่ยังไม่รองรับในเบราว์เซอร์ (${rawMsg})`);
  }
  return new Error(`ไม่สามารถอ่านไฟล์ .${ext.toUpperCase()} ได้: ${rawMsg}`);
}

function inspectObjFaces(text: string): Omit<FaceSourceBreakdown, 'totalRenderTriangles'> {
  let triangles = 0;
  let quads = 0;
  let ngons = 0;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith('f ')) {
      const tokens = line.slice(2).trim().split(/\s+/).filter(Boolean);
      const count = tokens.length;
      if (count === 3) triangles++;
      else if (count === 4) quads++;
      else if (count > 4) ngons++;
    }
  }
  const originalFaces = triangles + quads + ngons;
  return {
    sourceMode: quads > 0 || ngons > 0 ? 'mixed' : 'triangulated',
    originalFaces,
    triangles,
    quads,
    ngons,
    note:
      quads > 0 || ngons > 0
        ? 'ตรวจพบหน้าสี่เหลี่ยม (Quad) หรือหลายเหลี่ยม (N-gon) จากไฟล์ต้นฉบับ .obj โดยตรง'
        : 'ไฟล์ .obj นี้ใช้หน้าสามเหลี่ยม (Triangles) ทั้งหมด',
  };
}

function inspectPlyAsciiFaces(buffer: ArrayBuffer): Omit<FaceSourceBreakdown, 'totalRenderTriangles'> {
  const head = new TextDecoder().decode(buffer.slice(0, 4096));
  if (!head.includes('format ascii')) {
    return {
      sourceMode: 'triangulated',
      originalFaces: 0,
      triangles: 0,
      quads: 0,
      ngons: 0,
      note: 'ไฟล์ PLY แบบ Binary ระบบจะคำนวณจำนวนสามเหลี่ยมหลังการแปลงเป็น Mesh',
    };
  }
  const text = new TextDecoder().decode(buffer);
  const headerEnd = text.indexOf('end_header');
  if (headerEnd === -1) {
    return {
      sourceMode: 'triangulated',
      originalFaces: 0,
      triangles: 0,
      quads: 0,
      ngons: 0,
      note: 'อ่านจำนวนหน้าจากไฟล์ PLY อัตโนมัติ',
    };
  }
  const header = text.slice(0, headerEnd);
  const vertMatch = header.match(/element vertex (\d+)/);
  const faceMatch = header.match(/element face (\d+)/);
  const vertCount = vertMatch ? parseInt(vertMatch[1], 10) : 0;
  const faceCount = faceMatch ? parseInt(faceMatch[1], 10) : 0;
  const bodyLines = text.slice(headerEnd + 'end_header'.length).trim().split(/\r?\n/);

  let triangles = 0;
  let quads = 0;
  let ngons = 0;
  const startIdx = vertCount;
  const endIdx = Math.min(bodyLines.length, startIdx + faceCount);
  for (let i = startIdx; i < endIdx; i++) {
    const line = bodyLines[i]?.trim();
    if (!line) continue;
    const firstNum = parseInt(line.split(/\s+/)[0], 10);
    if (firstNum === 3) triangles++;
    else if (firstNum === 4) quads++;
    else if (firstNum > 4) ngons++;
  }
  return {
    sourceMode: quads > 0 || ngons > 0 ? 'mixed' : 'triangulated',
    originalFaces: triangles + quads + ngons,
    triangles,
    quads,
    ngons,
    note:
      quads > 0 || ngons > 0
        ? 'ตรวจพบสัดส่วนหน้าสามเหลี่ยมและสี่เหลี่ยมจากไฟล์ .ply ต้นฉบับ'
        : 'ไฟล์ .ply ใช้หน้าสามเหลี่ยมทั้งหมด',
  };
}

function inspectColladaFaces(text: string): Omit<FaceSourceBreakdown, 'totalRenderTriangles'> {
  let triangles = 0;
  let quads = 0;
  let ngons = 0;
  const vcountRegex = /<vcount>([\s\S]*?)<\/vcount>/g;
  let match: RegExpExecArray | null;
  while ((match = vcountRegex.exec(text)) !== null) {
    const nums = match[1].trim().split(/\s+/);
    for (let i = 0; i < nums.length; i++) {
      const n = parseInt(nums[i], 10);
      if (n === 3) triangles++;
      else if (n === 4) quads++;
      else if (n > 4) ngons++;
    }
  }
  const triTagRegex = /<triangles[^>]*count="(\d+)"/g;
  while ((match = triTagRegex.exec(text)) !== null) {
    triangles += parseInt(match[1], 10);
  }
  const originalFaces = triangles + quads + ngons;
  return {
    sourceMode: quads > 0 || ngons > 0 ? 'mixed' : 'triangulated',
    originalFaces,
    triangles,
    quads,
    ngons,
    note:
      quads > 0 || ngons > 0
        ? 'ตรวจพบหน้าสามเหลี่ยม/สี่เหลี่ยมจากโครงสร้าง Collada (.dae)'
        : 'ไฟล์ Collada (.dae) ถูกบันทึกแบบสามเหลี่ยม',
  };
}

function parseOffFile(text: string): {
  group: THREE.Group;
  breakdown: Omit<FaceSourceBreakdown, 'totalRenderTriangles'>;
} {
  const rawLines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*$/, '').trim())
    .filter(Boolean);

  let idx = 0;
  if (rawLines[idx]?.toUpperCase().endsWith('OFF')) {
    if (rawLines[idx].toUpperCase() === 'OFF' || rawLines[idx].toUpperCase() === 'COFF') {
      idx++;
    } else {
      rawLines[idx] = rawLines[idx].replace(/^C?OFF\s*/i, '');
    }
  }
  const counts = rawLines[idx++].split(/\s+/).map(Number);
  const vCount = counts[0] || 0;
  const fCount = counts[1] || 0;

  const verts: number[] = [];
  for (let i = 0; i < vCount; i++) {
    const parts = rawLines[idx++].split(/\s+/).map(Number);
    verts.push(parts[0] || 0, parts[1] || 0, parts[2] || 0);
  }

  const positions: number[] = [];
  let triangles = 0;
  let quads = 0;
  let ngons = 0;

  for (let i = 0; i < fCount && idx < rawLines.length; i++) {
    const parts = rawLines[idx++].split(/\s+/).map(Number);
    const n = parts[0];
    if (!n || n < 3) continue;
    if (n === 3) triangles++;
    else if (n === 4) quads++;
    else ngons++;

    const v0 = parts[1];
    for (let k = 1; k < n - 1; k++) {
      const v1 = parts[1 + k];
      const v2 = parts[2 + k];
      positions.push(
        verts[v0 * 3],
        verts[v0 * 3 + 1],
        verts[v0 * 3 + 2],
        verts[v1 * 3],
        verts[v1 * 3 + 1],
        verts[v1 * 3 + 2],
        verts[v2 * 3],
        verts[v2 * 3 + 1],
        verts[v2 * 3 + 2],
      );
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.48,
    metalness: 0.12,
  });
  const mesh = new THREE.Mesh(geom, mat);
  const group = new THREE.Group();
  group.add(mesh);

  return {
    group,
    breakdown: {
      sourceMode: quads > 0 || ngons > 0 ? 'mixed' : 'triangulated',
      originalFaces: triangles + quads + ngons,
      triangles,
      quads,
      ngons,
      note:
        quads > 0 || ngons > 0
          ? 'ตรวจพบสัดส่วนหน้าสามเหลี่ยมและสี่เหลี่ยมจากไฟล์ .off ต้นฉบับ'
          : 'ไฟล์ .off ใช้หน้าสามเหลี่ยมทั้งหมด',
    },
  };
}

function createDefaultClayMaterial(hasVertexColors = false): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: hasVertexColors ? 0xffffff : 0xd8dee9,
    roughness: 0.45,
    metalness: 0.12,
    vertexColors: hasVertexColors,
  });
}

async function parseGltfOrGlb(
  primaryFile: File,
  ext: string,
  manager: THREE.LoadingManager,
  primaryUrl: string,
): Promise<{ object: THREE.Object3D; animations: THREE.AnimationClip[] }> {
  const dracoLoader = new DRACOLoader(manager);
  dracoLoader.setDecoderPath('/libs/draco/');

  const ktx2Loader = new KTX2Loader(manager);
  ktx2Loader.setTranscoderPath('/libs/basis/');
  ktx2Loader.workerConfig = getKtx2WorkerConfig();

  await MeshoptDecoder.ready;

  const gltfLoader = new GLTFLoader(manager);
  gltfLoader.setDRACOLoader(dracoLoader);
  gltfLoader.setKTX2Loader(ktx2Loader);
  gltfLoader.setMeshoptDecoder(MeshoptDecoder);

  try {
    let gltf;
    if (ext === 'glb') {
      const buffer = await primaryFile.arrayBuffer();
      if (buffer.byteLength < 12) {
        throw new Error('ไฟล์ .glb มีขนาดเล็กเกินไปหรือข้อมูลไม่สมบูรณ์');
      }
      const view = new DataView(buffer);
      const magic = view.getUint32(0, true);
      // 0x46546C67 === "glTF" in little-endian
      if (magic !== 0x46546c67) {
        // Check if it's actually a JSON .gltf saved with .glb extension
        const headText = new TextDecoder().decode(buffer.slice(0, 64)).trimStart();
        if (headText.startsWith('{')) {
          const text = new TextDecoder().decode(buffer);
          gltf = await gltfLoader.parseAsync(text, '');
        } else {
          throw new Error('THREE.GLTFLoader: Unsupported glTF-Binary header.');
        }
      } else {
        gltf = await gltfLoader.parseAsync(buffer, '');
      }
    } else {
      // .gltf JSON file
      const text = await primaryFile.text();
      try {
        gltf = await gltfLoader.parseAsync(text, '');
      } catch {
        // Fallback via URL load in case relative paths behave differently
        gltf = await gltfLoader.loadAsync(primaryUrl);
      }
    }

    let root: THREE.Object3D = gltf.scene;
    if (!root || root.children.length === 0) {
      if (gltf.scenes && gltf.scenes.length > 0) {
        const group = new THREE.Group();
        gltf.scenes.forEach((s) => group.add(s));
        root = group;
      } else {
        root = new THREE.Group();
      }
    }

    // Ensure every mesh has a valid material and normal fallback if missing
    root.traverse((node) => {
      if ((node as THREE.Mesh).isMesh) {
        const mesh = node as THREE.Mesh;
        if (mesh.geometry && !mesh.geometry.attributes.normal && mesh.geometry.attributes.position) {
          mesh.geometry.computeVertexNormals();
        }
        if (!mesh.material) {
          mesh.material = createDefaultClayMaterial(Boolean(mesh.geometry?.attributes?.color));
        }
      }
    });

    return {
      object: root,
      animations: gltf.animations || [],
    };
  } finally {
    dracoLoader.dispose();
    ktx2Loader.dispose();
  }
}

export async function load3DFileSet(files: File[]): Promise<Loaded3DResult> {
  if (!files || files.length === 0) {
    throw new Error('กรุณาเลือกไฟล์โมเดล 3D อย่างน้อย 1 ไฟล์');
  }

  // Pick the primary 3D model file (ignore companion .mtl/.bin/images if a primary model exists)
  const primaryFile =
    files.find((f) => !COMPANION_EXTENSIONS.has(getExt(f.name))) || files[0];
  const ext = getExt(primaryFile.name);

  if (PROPRIETARY_FORMAT_HINTS[ext]) {
    throw new Error(PROPRIETARY_FORMAT_HINTS[ext]);
  }

  if (COMPANION_EXTENSIONS.has(ext)) {
    throw new Error(
      `ไฟล์ .${ext} เป็นไฟล์วัสดุหรือภาพพื้นผิวประกอบ (Texture/Material) กรุณาลากไฟล์โมเดลหลัก (เช่น .obj, .gltf, .glb, .fbx) มาพร้อมกันด้วย`,
    );
  }

  // Create Blob URL map for companion files (.mtl, .bin, textures)
  const blobUrls = new Map<string, string>();
  const createdUrls: string[] = [];

  for (const file of files) {
    const url = URL.createObjectURL(file);
    createdUrls.push(url);
    blobUrls.set(file.name.toLowerCase(), url);
    blobUrls.set(decodeURIComponent(file.name).toLowerCase(), url);
  }

  // Transparent 1x1 fallback data URL when an external .gltf texture file wasn't dropped alongside
  const TRANSPARENT_PNG =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';

  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (url.startsWith('blob:') || url.startsWith('data:')) return url;
    const cleanName = decodeURIComponent(url.split('/').pop() || url).split('?')[0].toLowerCase();
    const matched = blobUrls.get(cleanName);
    if (matched) return matched;
    // If an external image texture wasn't provided in a multi-file drop, avoid crashing the whole model
    const subExt = getExt(cleanName);
    if (['png', 'jpg', 'jpeg', 'webp', 'tga', 'bmp', 'gif'].includes(subExt)) {
      return TRANSPARENT_PNG;
    }
    return url;
  });

  const cleanupUrls = () => {
    window.setTimeout(() => {
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    }, 5000);
  };

  try {
    const animations: THREE.AnimationClip[] = [];
    let object: THREE.Object3D | null = null;
    let isPointCloud = false;
    let sourceBreakdown: Omit<FaceSourceBreakdown, 'totalRenderTriangles'> = {
      sourceMode: 'triangulated',
      originalFaces: 0,
      triangles: 0,
      quads: 0,
      ngons: 0,
      note: 'ฟอร์แมตนี้เก็บข้อมูลเป็นหน้าสามเหลี่ยม (Triangles) เพื่อแสดงผลและคำนวณโดยตรง',
    };

    const primaryUrl = blobUrls.get(primaryFile.name.toLowerCase())!;

    if (ext === 'glb' || ext === 'gltf') {
      const parsed = await parseGltfOrGlb(primaryFile, ext, manager, primaryUrl);
      object = parsed.object;
      animations.push(...parsed.animations);
      sourceBreakdown.note =
        'ไฟล์ glTF/GLB ใช้โครงสร้างสามเหลี่ยมล้วน (Triangles) ตามมาตรฐานเว็บและเกมเอนจิน (รองรับ Draco, Meshopt และ KTX2)';
    } else if (ext === 'obj') {
      const text = await primaryFile.text();
      sourceBreakdown = inspectObjFaces(text);

      const objLoader = new OBJLoader(manager);
      const mtlFile = files.find((f) => getExt(f.name) === 'mtl');
      if (mtlFile) {
        const mtlText = await mtlFile.text();
        const mtlLoader = new MTLLoader(manager);
        const materials = mtlLoader.parse(mtlText, '');
        materials.preload();
        objLoader.setMaterials(materials);
      }
      object = objLoader.parse(text);

      if (!mtlFile) {
        object.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const m = child as THREE.Mesh;
            m.material = createDefaultClayMaterial(Boolean(m.geometry.attributes.color));
          }
        });
      }
    } else if (ext === 'fbx') {
      const buffer = await primaryFile.arrayBuffer();
      const fbxLoader = new FBXLoader(manager);
      const group = fbxLoader.parse(buffer, '');
      object = group;
      animations.push(...(group.animations || []));
      sourceBreakdown.note =
        'ไฟล์ FBX มักรวมโครงกระดูกและอนิเมชัน ระบบได้คำนวณจำนวนสามเหลี่ยมทั้งหมดหลังการประมวลผล Mesh แล้ว';
    } else if (ext === 'stl') {
      const buffer = await primaryFile.arrayBuffer();
      const stlLoader = new STLLoader(manager);
      const geometry = stlLoader.parse(buffer);
      geometry.computeVertexNormals();
      const hasColor = Boolean(geometry.attributes.color);
      const mesh = new THREE.Mesh(geometry, createDefaultClayMaterial(hasColor));
      const group = new THREE.Group();
      group.add(mesh);
      object = group;
      sourceBreakdown.note =
        'ไฟล์ STL เป็นมาตรฐานงานพิมพ์ 3D ที่เก็บพื้นผิวเป็นสามเหลี่ยมล้วน (Triangles) ไม่มีข้อมูล UV หรือสีพื้นผิวแบบ Texture';
    } else if (ext === 'ply') {
      const buffer = await primaryFile.arrayBuffer();
      sourceBreakdown = inspectPlyAsciiFaces(buffer);
      const plyLoader = new PLYLoader(manager);
      const geometry = plyLoader.parse(buffer);
      geometry.computeVertexNormals();
      const hasColor = Boolean(geometry.attributes.color);
      const mesh = new THREE.Mesh(geometry, createDefaultClayMaterial(hasColor));
      const group = new THREE.Group();
      group.add(mesh);
      object = group;
    } else if (ext === '3mf') {
      const buffer = await primaryFile.arrayBuffer();
      const threeMfLoader = new ThreeMFLoader(manager);
      object = threeMfLoader.parse(buffer);
      sourceBreakdown.note =
        'ไฟล์ 3MF เป็นมาตรฐานงานพิมพ์ 3D ยุคใหม่ที่เก็บ Mesh เป็นสามเหลี่ยมพร้อมข้อมูลหน่วยวัดและหลายชิ้นส่วน';
    } else if (ext === 'dae') {
      const text = await primaryFile.text();
      sourceBreakdown = inspectColladaFaces(text);
      const colladaLoader = new ColladaLoader(manager);
      const collada = colladaLoader.parse(text, '');
      if (!collada) throw new Error('ไม่สามารถอ่านโครงสร้าง Collada (.dae) ได้');
      object = collada.scene;
    } else if (ext === 'amf') {
      const buffer = await primaryFile.arrayBuffer();
      const amfLoader = new AMFLoader(manager);
      object = amfLoader.parse(buffer);
      sourceBreakdown.note = 'ไฟล์ AMF สำหรับงาน Additive Manufacturing ใช้หน้าสามเหลี่ยม';
    } else if (ext === 'wrl' || ext === 'vrml') {
      const text = await primaryFile.text();
      const vrmlLoader = new VRMLLoader(manager);
      object = vrmlLoader.parse(text, '');
    } else if (ext === '3ds') {
      const buffer = await primaryFile.arrayBuffer();
      const tdsLoader = new TDSLoader(manager);
      object = tdsLoader.parse(buffer, '');
    } else if (ext === 'lwo') {
      const buffer = await primaryFile.arrayBuffer();
      const lwoLoader = new LWOLoader(manager);
      const lwo = lwoLoader.parse(buffer, '', primaryFile.name);
      const group = new THREE.Group();
      lwo.meshes.forEach((m) => group.add(m));
      object = group;
    } else if (ext === 'usd' || ext === 'usda' || ext === 'usdc' || ext === 'usdz') {
      const buffer = await primaryFile.arrayBuffer();
      const usdLoader = new USDLoader(manager);
      object = usdLoader.parse(buffer, '');
    } else if (ext === 'vox') {
      const buffer = await primaryFile.arrayBuffer();
      const voxLoader = new VOXLoader(manager);
      const res = voxLoader.parse(buffer);
      const group = new THREE.Group();
      res.chunks.forEach((chunk) => {
        group.add(buildMesh(chunk));
      });
      object = group;
      sourceBreakdown.note =
        'ไฟล์ MagicaVoxel (.vox) ถูกแปลงจากก้อนสี่เหลี่ยม Voxel เป็นพื้นผิวสามเหลี่ยมเพื่อแสดงผลและตรวจสอบ';
    } else if (ext === 'vtk' || ext === 'vtp') {
      const buffer = await primaryFile.arrayBuffer();
      const vtkLoader = new VTKLoader(manager);
      const geometry = vtkLoader.parse(buffer, '');
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, createDefaultClayMaterial(Boolean(geometry.attributes.color)));
      const group = new THREE.Group();
      group.add(mesh);
      object = group;
    } else if (ext === 'off') {
      const text = await primaryFile.text();
      const parsed = parseOffFile(text);
      object = parsed.group;
      sourceBreakdown = parsed.breakdown;
    } else if (ext === 'xyz' || ext === 'pcd') {
      isPointCloud = true;
      const group = new THREE.Group();
      if (ext === 'xyz') {
        const text = await primaryFile.text();
        const xyzLoader = new XYZLoader(manager);
        const geometry = await new Promise<THREE.BufferGeometry>((resolve) => {
          xyzLoader.parse(text, (geom) => resolve(geom));
        });
        const pts = new THREE.Points(
          geometry,
          new THREE.PointsMaterial({
            size: 0.02,
            vertexColors: Boolean(geometry.attributes.color),
            color: geometry.attributes.color ? 0xffffff : 0x2563eb,
          }),
        );
        group.add(pts);
      } else {
        const buffer = await primaryFile.arrayBuffer();
        const pcdLoader = new PCDLoader(manager);
        const pts = pcdLoader.parse(buffer);
        group.add(pts);
      }
      object = group;
      sourceBreakdown.note = 'ไฟล์นี้เป็น Point Cloud (กลุ่มจุดพิกัด 3 มิติ) ไม่มีพื้นผิวสามเหลี่ยมหรือสี่เหลี่ยม';
    } else {
      throw new Error(
        `ยังไม่รองรับนามสกุล .${ext} ในเบราว์เซอร์ — รองรับ .glb, .gltf, .obj, .fbx, .stl, .ply, .3mf, .dae, .amf, .wrl, .3ds, .lwo, .usdz, .vox, .vtk, .off, .xyz, .pcd`,
      );
    }

    if (!object) {
      throw new Error('ไม่สามารถอ่านโครงสร้างโมเดลจากไฟล์นี้ได้');
    }

    object.updateMatrixWorld(true);

    return {
      object,
      fileName: primaryFile.name,
      extension: ext,
      fileSizeBytes: primaryFile.size,
      animations,
      isPointCloud,
      defaultUnit: getDefaultUnitForExt(ext),
      sourceBreakdown,
    };
  } catch (err) {
    throw formatReadableError(err, ext);
  } finally {
    cleanupUrls();
  }
}
