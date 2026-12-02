import * as THREE from 'three';
import type {
  ModelInspectionReport,
  PrintCheckResult,
  RobloxCheckResult,
  SharpnessResolutionResult,
  TextureDetail,
  OverallVerdict,
  VerdictStatus,
} from '../types/inspection';
import type { Loaded3DResult } from './formatParsers';

const ROBLOX_NATIVE_FORMATS = new Set(['fbx', 'obj', 'gltf', 'glb']);
const ROBLOX_STUD_IN_METERS = 0.28;

const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _cross = new THREE.Vector3();

function getTextureSize(tex: THREE.Texture): { width: number; height: number } {
  const img = tex.image as
    | { width?: number; height?: number; videoWidth?: number; videoHeight?: number }
    | undefined;
  if (!img) return { width: 0, height: 0 };
  const width = img.width || img.videoWidth || 0;
  const height = img.height || img.videoHeight || 0;
  return { width, height };
}

function unitToMillimetersFactor(unit: Loaded3DResult['defaultUnit']): number {
  switch (unit) {
    case 'mm':
      return 1;
    case 'cm':
      return 10;
    case 'm':
      return 1000;
    case 'studs':
      return ROBLOX_STUD_IN_METERS * 1000;
  }
}

function unitToMetersFactor(unit: Loaded3DResult['defaultUnit']): number {
  switch (unit) {
    case 'mm':
      return 0.001;
    case 'cm':
      return 0.01;
    case 'm':
      return 1;
    case 'studs':
      return ROBLOX_STUD_IN_METERS;
  }
}

export function analyzeLoadedModel(loaded: Loaded3DResult): ModelInspectionReport {
  const { object, fileName, extension, fileSizeBytes, animations, isPointCloud, defaultUnit, sourceBreakdown } =
    loaded;

  object.updateMatrixWorld(true);
  object.traverse((child) => {
    if ((child as THREE.SkinnedMesh).isSkinnedMesh) {
      const sm = child as THREE.SkinnedMesh;
      sm.skeleton?.update();
      sm.computeBoundingBox();
    } else if ((child as THREE.InstancedMesh).isInstancedMesh) {
      (child as THREE.InstancedMesh).computeBoundingBox();
    }
  });

  const box = new THREE.Box3().setFromObject(object);
  const size = new THREE.Vector3();
  if (
    box.isEmpty() ||
    !Number.isFinite(box.min.x) ||
    !Number.isFinite(box.max.x) ||
    !Number.isFinite(box.min.y) ||
    !Number.isFinite(box.max.y) ||
    !Number.isFinite(box.min.z) ||
    !Number.isFinite(box.max.z)
  ) {
    box.makeEmpty();
    object.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        const pos = m.geometry?.attributes?.position;
        if (!pos) return;
        for (let i = 0; i < pos.count; i++) {
          _v0.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          if (Number.isFinite(_v0.x) && Number.isFinite(_v0.y) && Number.isFinite(_v0.z)) {
            box.expandByPoint(_v0);
          }
        }
      }
    });
    if (box.isEmpty()) {
      box.set(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 0));
    }
  }
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z, 1e-6);

  const meshes: THREE.Mesh[] = [];
  const pointClouds: THREE.Points[] = [];
  const materialSet = new Set<THREE.Material>();
  const boneSet = new Set<THREE.Bone>();
  const textureMap = new Map<string, TextureDetail>();

  let totalVertices = 0;
  let totalTriangles = 0;
  let meshesWithNormals = 0;
  let meshesWithUVs = 0;
  let totalSurfaceArea = 0;

  object.traverse((child) => {
    if ((child as THREE.Bone).isBone) {
      boneSet.add(child as THREE.Bone);
    }
    if ((child as THREE.Points).isPoints) {
      const pts = child as THREE.Points;
      pointClouds.push(pts);
      const pos = pts.geometry?.attributes?.position;
      if (pos) totalVertices += pos.count;
    }
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      meshes.push(mesh);

      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
        const skel = (mesh as THREE.SkinnedMesh).skeleton;
        if (skel?.bones) {
          skel.bones.forEach((b) => boneSet.add(b));
        }
      }

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat) continue;
        materialSet.add(mat);
        const mAny = mat as unknown as Record<string, unknown>;
        const channels: Array<[string, string]> = [
          ['map', 'สีหลัก (Albedo/Color)'],
          ['normalMap', 'ความนูน (Normal Map)'],
          ['roughnessMap', 'ความหยาบ (Roughness)'],
          ['metalnessMap', 'ความเป็นโลหะ (Metalness)'],
          ['aoMap', 'เงาซอกมุม (AO)'],
          ['emissiveMap', 'เรืองแสง (Emissive)'],
        ];
        for (const [prop, label] of channels) {
          const tex = mAny[prop];
          if (tex && (tex as THREE.Texture).isTexture) {
            const t = tex as THREE.Texture;
            const { width, height } = getTextureSize(t);
            const key = `${t.uuid}_${prop}`;
            if (!textureMap.has(key)) {
              textureMap.set(key, {
                name: t.name || `Texture_${textureMap.size + 1}`,
                channel: label,
                width,
                height,
              });
            }
          }
        }
      }

      const geom = mesh.geometry;
      if (geom?.attributes?.position) {
        const instCount = (mesh as THREE.InstancedMesh).isInstancedMesh
          ? Math.max(1, (mesh as THREE.InstancedMesh).count)
          : 1;
        totalVertices += geom.attributes.position.count * instCount;
        if (geom.attributes.normal) meshesWithNormals++;
        if (geom.attributes.uv) meshesWithUVs++;

        const triCount = geom.index
          ? Math.floor(geom.index.count / 3)
          : Math.floor(geom.attributes.position.count / 3);
        totalTriangles += triCount * instCount;
      }
    }
  });

  // Topology & Spatial-Welded Half-Edge Analysis
  let boundaryEdgesCount = 0;
  let nonManifoldEdgesCount = 0;
  let degenerateFacesCount = 0;
  let flippedNormalEdgesCount = 0;
  let totalUniqueEdges = 0;
  let rawSignedVolume = 0;

  const boundarySegList: number[] = [];
  const nonManifoldSegList: number[] = [];

  if (!isPointCloud && totalTriangles > 0 && totalTriangles <= 800000) {
    // Quantize coordinates onto a 50,000-step grid across bounding box so seams in STL/OBJ weld cleanly
    const gridSteps = 50000;
    const scaleInv = gridSteps / maxDim;
    const minX = box.min.x;
    const minY = box.min.y;
    const minZ = box.min.z;

    const weldedVertMap = new Map<number, number>();
    const weldedPositions: number[] = []; // [x,y,z, ...]
    let nextVertId = 0;

    const getWeldedId = (x: number, y: number, z: number): number => {
      const qx = Math.min(65535, Math.max(0, Math.round((x - minX) * scaleInv)));
      const qy = Math.min(65535, Math.max(0, Math.round((y - minY) * scaleInv)));
      const qz = Math.min(65535, Math.max(0, Math.round((z - minZ) * scaleInv)));
      const key = (qx * 65536 + qy) * 65536 + qz;
      const existing = weldedVertMap.get(key);
      if (existing !== undefined) return existing;
      const id = nextVertId++;
      weldedVertMap.set(key, id);
      weldedPositions.push(x, y, z);
      return id;
    };

    // Track edges per undirected pair: store count and directed count
    // undirectedKey -> { a, b, abCount, baCount }
    interface EdgeInfo {
      a: number;
      b: number;
      ab: number;
      ba: number;
    }
    const edgeMap = new Map<number, EdgeInfo>();
    const STRIDE = 4194304; // 2^22 > max unique vertices (~1M)

    const recordEdge = (u: number, v: number) => {
      if (u === v) return;
      const isForward = u < v;
      const a = isForward ? u : v;
      const b = isForward ? v : u;
      const key = a * STRIDE + b;
      let info = edgeMap.get(key);
      if (!info) {
        info = { a, b, ab: 0, ba: 0 };
        edgeMap.set(key, info);
      }
      if (isForward) info.ab++;
      else info.ba++;
    };

    const areaThreshold = maxDim * maxDim * 1e-12;
    const _instMat = new THREE.Matrix4();
    const _combinedMat = new THREE.Matrix4();

    for (const mesh of meshes) {
      const geom = mesh.geometry;
      const posAttr = geom?.attributes?.position;
      if (!posAttr || posAttr.count === 0) continue;

      const indexAttr = geom.index;
      const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
      const isInstanced = Boolean((mesh as THREE.InstancedMesh).isInstancedMesh);
      const instCount = isInstanced ? Math.max(1, (mesh as THREE.InstancedMesh).count) : 1;

      for (let instIdx = 0; instIdx < instCount; instIdx++) {
        if (isInstanced) {
          (mesh as THREE.InstancedMesh).getMatrixAt(instIdx, _instMat);
          _combinedMat.multiplyMatrices(mesh.matrixWorld, _instMat);
        } else {
          _combinedMat.copy(mesh.matrixWorld);
        }

        for (let t = 0; t < triCount; t++) {
          const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
          const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

          if (
            i0 < 0 ||
            i1 < 0 ||
            i2 < 0 ||
            i0 >= posAttr.count ||
            i1 >= posAttr.count ||
            i2 >= posAttr.count
          ) {
            continue;
          }

          _v0.fromBufferAttribute(posAttr, i0).applyMatrix4(_combinedMat);
          _v1.fromBufferAttribute(posAttr, i1).applyMatrix4(_combinedMat);
          _v2.fromBufferAttribute(posAttr, i2).applyMatrix4(_combinedMat);

          if (
            !Number.isFinite(_v0.x) ||
            !Number.isFinite(_v0.y) ||
            !Number.isFinite(_v0.z) ||
            !Number.isFinite(_v1.x) ||
            !Number.isFinite(_v1.y) ||
            !Number.isFinite(_v1.z) ||
            !Number.isFinite(_v2.x) ||
            !Number.isFinite(_v2.y) ||
            !Number.isFinite(_v2.z)
          ) {
            degenerateFacesCount++;
            continue;
          }

          _e1.subVectors(_v1, _v0);
          _e2.subVectors(_v2, _v0);
          _cross.crossVectors(_e1, _e2);
          const area = 0.5 * _cross.length();
          totalSurfaceArea += area;

          if (area <= areaThreshold || !Number.isFinite(area)) {
            degenerateFacesCount++;
            continue;
          }

          // Signed volume contribution: v0 . (v1 x v2) / 6
          _cross.crossVectors(_v1, _v2);
          rawSignedVolume += _v0.dot(_cross) / 6.0;

          const w0 = getWeldedId(_v0.x, _v0.y, _v0.z);
          const w1 = getWeldedId(_v1.x, _v1.y, _v1.z);
          const w2 = getWeldedId(_v2.x, _v2.y, _v2.z);

          if (w0 === w1 || w1 === w2 || w2 === w0) {
            degenerateFacesCount++;
            continue;
          }

          recordEdge(w0, w1);
          recordEdge(w1, w2);
          recordEdge(w2, w0);
        }
      }
    }

    totalUniqueEdges = edgeMap.size;
    const MAX_HIGHLIGHT_VERTS = 60000;

    edgeMap.forEach((info) => {
      const total = info.ab + info.ba;
      if (total === 1) {
        boundaryEdgesCount++;
        if (boundarySegList.length < MAX_HIGHLIGHT_VERTS) {
          boundarySegList.push(
            weldedPositions[info.a * 3],
            weldedPositions[info.a * 3 + 1],
            weldedPositions[info.a * 3 + 2],
            weldedPositions[info.b * 3],
            weldedPositions[info.b * 3 + 1],
            weldedPositions[info.b * 3 + 2],
          );
        }
      } else if (total > 2) {
        nonManifoldEdgesCount++;
        if (nonManifoldSegList.length < MAX_HIGHLIGHT_VERTS) {
          nonManifoldSegList.push(
            weldedPositions[info.a * 3],
            weldedPositions[info.a * 3 + 1],
            weldedPositions[info.a * 3 + 2],
            weldedPositions[info.b * 3],
            weldedPositions[info.b * 3 + 1],
            weldedPositions[info.b * 3 + 2],
          );
        }
      } else if (total === 2 && (info.ab === 2 || info.ba === 2)) {
        // Two adjacent faces share the edge with conflicting winding order (flipped normal)
        flippedNormalEdgesCount++;
      }
    });
  }

  // 1. Face & Polygon Breakdown
  const geometryBreakdown = {
    ...sourceBreakdown,
    totalRenderTriangles: totalTriangles,
  };

  // 2. Sharpness & Resolution
  const textures = Array.from(textureMap.values());
  let maxTexW = 0;
  let maxTexH = 0;
  for (const t of textures) {
    if (t.width > maxTexW) maxTexW = t.width;
    if (t.height > maxTexH) maxTexH = t.height;
  }

  let detailLevel: SharpnessResolutionResult['detailLevel'] = 'low';
  let detailLabel = 'ความละเอียดต่ำ (Low-Poly)';
  let detailDescription =
    'เส้นขอบโค้งอาจดูเป็นเหลี่ยมมุม เหมาะกับงานเกมสไตล์ Low-Poly, Roblox หรือโมเดลชิ้นส่วนพื้นฐาน';

  if (isPointCloud) {
    detailLevel = totalVertices > 50000 ? 'high' : 'medium';
    detailLabel = `กลุ่มจุดพิกัด ${totalVertices.toLocaleString()} จุด (Point Cloud)`;
    detailDescription = 'ไฟล์นี้เก็บเฉพาะจุดพิกัด 3 มิติ ยังไม่ได้แปลงเป็นพื้นผิว Mesh';
  } else if (totalTriangles >= 100000) {
    detailLevel = 'ultra';
    detailLabel = 'คมชัดสูงมาก (Ultra-High / Sculpt)';
    detailDescription =
      'ผิวโค้งเนียนละเอียดระดับงานปั้นหรือสแกน 3D พิมพ์ 3D ได้สวยมาก แต่อาจหนักเกินไปสำหรับเกมออนไลน์';
  } else if (totalTriangles >= 15000) {
    detailLevel = 'high';
    detailLabel = 'ความละเอียดสูง (High-Detail)';
    detailDescription =
      'ส่วนโค้งมนเรียบเนียน เหมาะทั้งงานพิมพ์ 3D คุณภาพสูง และงานเรนเดอร์โชว์สินค้า';
  } else if (totalTriangles >= 2500) {
    detailLevel = 'medium';
    detailLabel = 'ความละเอียดปานกลาง (Game-Ready)';
    detailDescription =
      'สมดุลดีระหว่างความสวยงามและความเบาไฟล์ เหมาะกับงานเกม Roblox Studio และเว็บ 3D';
  }

  const normalizedArea = totalSurfaceArea > 0 ? totalSurfaceArea / (maxDim * maxDim) : 1;
  const triangleDensity = Math.round(totalTriangles / Math.max(normalizedArea, 0.01));

  const sharpness: SharpnessResolutionResult = {
    detailLevel,
    detailLabel,
    detailDescription,
    hasNormals: meshes.length > 0 && meshesWithNormals === meshes.length,
    smoothShadingRatio: meshes.length > 0 ? meshesWithNormals / meshes.length : 0,
    hasUVs: meshes.length > 0 && meshesWithUVs > 0,
    textureCount: textures.length,
    maxTextureWidth: maxTexW,
    maxTextureHeight: maxTexH,
    textures,
    surfaceArea: totalSurfaceArea,
    triangleDensity,
  };

  // 3. 3D Print Readiness Check
  const mmFactor = unitToMillimetersFactor(defaultUnit);
  const dimMm = {
    x: size.x * mmFactor,
    y: size.y * mmFactor,
    z: size.z * mmFactor,
  };
  const fitsStandardBed = dimMm.x <= 220 && dimMm.y <= 220 && dimMm.z <= 250;
  const isTooSmall = Math.max(dimMm.x, dimMm.y, dimMm.z) < 2;

  const isWatertight =
    !isPointCloud && totalTriangles > 0 && boundaryEdgesCount === 0 && nonManifoldEdgesCount === 0;

  // Volume in cm^3 using default unit
  const cmFactor = mmFactor / 10;
  const volumeCm3 =
    isWatertight && Math.abs(rawSignedVolume) > 0
      ? Math.abs(rawSignedVolume) * Math.pow(cmFactor, 3)
      : null;
  const estimatedWeightGrams = volumeCm3 !== null ? volumeCm3 * 1.24 : null; // PLA ~1.24 g/cm3

  const printIssues: string[] = [];
  const printTips: string[] = [];
  let printStatus: VerdictStatus = 'pass';
  let printTitle = 'พร้อมปริ้น 3D (Watertight Manifold)';
  let printSummary =
    'โครงสร้างโมเดลปิดสนิททุกด้าน ไม่มีรูรั่วและไม่มีขอบซ้อนทับ สามารถโยนเข้าโปรแกรม Slicer (Cura / Bambu Studio / PrusaSlicer) ได้ทันที';

  if (isPointCloud || totalTriangles === 0) {
    printStatus = 'fail';
    printTitle = 'ไม่สามารถปริ้น 3D ได้';
    printSummary = 'ไฟล์นี้ไม่มีพื้นผิว Mesh (เป็นเพียงจุดพิกัดหรือไฟล์ว่าง) เครื่องปริ้น 3D ต้องการพื้นผิวสามเหลี่ยมที่ปิดสนิท';
    printIssues.push('ไม่พบพื้นผิวสามเหลี่ยม (Mesh Surface)');
    printTips.push('ต้องแปลง Point Cloud เป็น Mesh (เช่นใช้ MeshLab ทำ Poisson Surface Reconstruction) ก่อนส่งปริ้น');
  } else {
    if (boundaryEdgesCount > 0) {
      printStatus = 'fail';
      printIssues.push(
        `พบขอบเปิด/รูรั่ว (Open Boundary Edges) จำนวน ${boundaryEdgesCount.toLocaleString()} เส้น — โมเดลยังไม่ปิดสนิทเป็นทรงตัน`,
      );
      printTips.push(
        'เปิดดูจุดสีแดงในมุมมอง 3D เพื่อหาตำแหน่งรูรั่ว แล้วอุดรู (Fill Holes / Cap) หรือใช้ฟังก์ชัน Fix Model ใน Bambu Studio / PrusaSlicer',
      );
    }
    if (nonManifoldEdgesCount > 0) {
      printStatus = 'fail';
      printIssues.push(
        `พบขอบผิดปกติ (Non-Manifold Edges) จำนวน ${nonManifoldEdgesCount.toLocaleString()} เส้น — มีพื้นผิวมากกว่า 2 แผ่นมาชนกันที่เส้นเดียว`,
      );
      printTips.push(
        'ใช้คำสั่ง Make Manifold หรือ Remesh ใน Blender / Meshmixer เพื่อลบพื้นผิวซ้อนทับภายใน',
      );
    }
    if (flippedNormalEdgesCount > 0) {
      if (printStatus === 'pass') printStatus = 'warn';
      printIssues.push(
        `พบขอบที่หันด้านผิดทาง (Flipped Normals) ${flippedNormalEdgesCount.toLocaleString()} จุด — บางชิ้นหันด้านในออกนอก`,
      );
      printTips.push('ใน Blender กด Edit Mode > Select All > Mesh > Normals > Recalculate Outside (Shift+N)');
    }
    if (degenerateFacesCount > 0) {
      if (printStatus === 'pass') printStatus = 'warn';
      printIssues.push(
        `พบสามเหลี่ยมแบนลีบ (Degenerate Faces) ${degenerateFacesCount.toLocaleString()} ชิ้น`,
      );
    }
    if (isTooSmall) {
      if (printStatus === 'pass') printStatus = 'warn';
      printIssues.push('ขนาดตามหน่วยไฟล์เล็กมาก (< 2 มม.) อาจต้องขยายสเกลในโปรแกรม Slicer');
    } else if (!fitsStandardBed) {
      if (printStatus === 'pass') printStatus = 'warn';
      printIssues.push(
        `ขนาดตามหน่วยไฟล์ (${dimMm.x.toFixed(0)}×${dimMm.y.toFixed(0)}×${dimMm.z.toFixed(0)} มม.) ใหญ่กว่าฐานปริ้นมาตรฐาน 220×220×250 มม.`,
      );
      printTips.push('ย่อสเกล (Scale) หรือแบ่งชิ้นส่วนในโปรแกรม Slicer ให้พอดีกับขนาดฐานเครื่องปริ้นของคุณ');
    }

    if (printStatus === 'fail') {
      printTitle = 'ยังไม่พร้อมปริ้น 3D (พบรูรั่ว/ขอบผิดปกติ)';
      printSummary =
        'หากนำไปสไลซ์ทันที โปรแกรมปริ้นอาจข้ามเลเยอร์หรือพิมพ์ชิ้นงานหายบางส่วน แนะนำให้ซ่อมขอบสีแดงที่ไฮไลต์ไว้ก่อน';
    } else if (printStatus === 'warn') {
      printTitle = 'เกือบพร้อมปริ้น (ควรตรวจเช็กเล็กน้อย)';
      printSummary =
        'โครงสร้างหลักปิดสนิทดี แต่มีจุดควรปรับแก้เล็กน้อย (เช่น ขนาดสเกลหรือทิศทาง Normal) เพื่อให้พิมพ์ออกมาสมบูรณ์ที่สุด';
    }
  }

  const printReadiness: PrintCheckResult = {
    status: printStatus,
    verdictTitle: printTitle,
    verdictSummary: printSummary,
    isWatertight,
    boundaryEdgesCount,
    nonManifoldEdgesCount,
    degenerateFacesCount,
    flippedNormalEdgesCount,
    totalUniqueEdges,
    volumeCm3,
    estimatedWeightGrams,
    fitsStandardBed,
    isTooSmall,
    isPointCloud,
    issues: printIssues,
    tips: printTips,
  };

  // 4. Roblox Studio Compatibility Check
  const mFactor = unitToMetersFactor(defaultUnit);
  const dimensionsStuds = {
    x: (size.x * mFactor) / ROBLOX_STUD_IN_METERS,
    y: (size.y * mFactor) / ROBLOX_STUD_IN_METERS,
    z: (size.z * mFactor) / ROBLOX_STUD_IN_METERS,
  };

  const formatSupported = ROBLOX_NATIVE_FORMATS.has(extension);
  let triBudgetStatus: RobloxCheckResult['triBudgetStatus'] = 'ugc_ready';
  if (totalTriangles > 20000) triBudgetStatus = 'over_limit';
  else if (totalTriangles > 10000) triBudgetStatus = 'split_needed';
  else if (totalTriangles > 4000) triBudgetStatus = 'meshpart_ok';

  const maxTexPx = Math.max(maxTexW, maxTexH);
  const hasNgons = sourceBreakdown.ngons > 0;
  const robloxIssues: string[] = [];
  const robloxTips: string[] = [];
  let robloxStatus: VerdictStatus = 'pass';
  let robloxTitle = 'รองรับ Roblox Studio พร้อมนำเข้า';
  let robloxSummary =
    'นามสกุลไฟล์และจำนวนสามเหลี่ยมอยู่ในเกณฑ์ที่ Roblox Studio นำเข้าเป็น MeshPart ได้ทันที';

  if (isPointCloud || totalTriangles === 0) {
    robloxStatus = 'fail';
    robloxTitle = 'ไม่รองรับใน Roblox Studio';
    robloxSummary = 'Roblox Studio ไม่รองรับไฟล์ Point Cloud หรือโมเดลที่ไม่มีพื้นผิว Mesh';
    robloxIssues.push('ไฟล์ไม่มีพื้นผิวสามเหลี่ยม');
  } else {
    if (!formatSupported) {
      robloxStatus = 'warn';
      robloxIssues.push(
        `นามสกุล .${extension.toUpperCase()} ยังนำเข้า Roblox Studio โดยตรงไม่ได้ (Roblox รองรับ .fbx, .obj, .gltf, .glb)`,
      );
      robloxTips.push('นำไฟล์นี้ไปเปิดใน Blender แล้ว Export ออกมาเป็น .fbx หรือ .obj หรือ .glb ก่อนนำเข้า Roblox Studio');
    }

    if (triBudgetStatus === 'over_limit') {
      robloxStatus = 'fail';
      robloxIssues.push(
        `จำนวนสามเหลี่ยม (${totalTriangles.toLocaleString()}) เกินขีดจำกัดต่อชิ้นของ Roblox Studio (สูงสุด 10,000 ต่อ MeshPart หรือ 20,000 สำหรับการนำเข้าแบบแบ่งชิ้น)`,
      );
      robloxTips.push(
        'ใช้ตัวลดโพลิกอน (Decimate Modifier ใน Blender) ให้เหลือต่ำกว่า 10,000 สามเหลี่ยม หรือแยกโมเดลออกเป็นหลายชิ้นส่วนย่อย',
      );
    } else if (triBudgetStatus === 'split_needed') {
      if (robloxStatus === 'pass') robloxStatus = 'warn';
      robloxIssues.push(
        `จำนวนสามเหลี่ยม (${totalTriangles.toLocaleString()}) เกิน 10,000 ต่อ 1 MeshPart แต่อยู่ในช่วง 10,001–20,000`,
      );
      robloxTips.push(
        'ใช้เครื่องมือ 3D Importer ของ Roblox Studio และแบ่งโมเดลเป็นชิ้นย่อยที่แต่ละชิ้นไม่เกิน 10,000 สามเหลี่ยม หรือลดโพลิกอนลงเล็กน้อย',
      );
    }

    if (maxTexPx > 1024) {
      if (robloxStatus === 'pass') robloxStatus = 'warn';
      robloxIssues.push(
        `ภาพ Texture มีขนาด ${maxTexW}×${maxTexH} px (Roblox จำกัดสูงสุดที่ 1024×1024 px และจะย่อภาพให้อัตโนมัติ)`,
      );
      robloxTips.push('ลดขนาด Texture เป็น 1024×1024 px เพื่อให้ความคมชัดถูกต้องและโหลดในเกมได้เร็ว');
    }

    if (hasNgons) {
      if (robloxStatus === 'pass') robloxStatus = 'warn';
      robloxIssues.push(
        `มีหน้าหลายเหลี่ยมเกิน 4 ด้าน (N-gon) ${sourceBreakdown.ngons.toLocaleString()} หน้า อาจทำให้แสงเงาเพี้ยนหลังอัปโหลด`,
      );
      robloxTips.push('แปลงหน้าทั้งหมดเป็นสามเหลี่ยม (Triangulate) ก่อน Export เพื่อคุมรูปทรงให้ตรงเป๊ะ');
    }

    if (boneSet.size > 256) {
      robloxStatus = 'fail';
      robloxIssues.push(`จำนวนกระดูก (Bones) ${boneSet.size} ชิ้น เกินขีดจำกัด 256 ชิ้นของ Roblox`);
    }

    if (robloxStatus === 'fail') {
      robloxTitle = 'ยังไม่รองรับ Roblox Studio โดยตรง';
      robloxSummary =
        'จำนวนสามเหลี่ยมหรือโครงสร้างเกินขีดจำกัดของ Roblox Studio ต้องลดโพลิกอนหรือปรับแก้ไฟล์ก่อนนำเข้า';
    } else if (robloxStatus === 'warn') {
      robloxTitle = 'นำเข้าได้ แต่ควรปรับแก้/แปลงไฟล์ก่อน';
      robloxSummary =
        'โครงสร้างใกล้เคียงเกณฑ์แล้ว แต่ติดเงื่อนไขเรื่องนามสกุลไฟล์หรือขนาดโพลิกอน/เท็กซ์เจอร์เล็กน้อย';
    }
  }

  const robloxCompatibility: RobloxCheckResult = {
    status: robloxStatus,
    verdictTitle: robloxTitle,
    verdictSummary: robloxSummary,
    formatSupported,
    triBudgetStatus,
    maxTexturePx: maxTexPx,
    textureCount: textures.length,
    materialCount: materialSet.size,
    boneCount: boneSet.size,
    hasNgons,
    dimensionsStuds,
    issues: robloxIssues,
    tips: robloxTips,
  };

  // 5. Overall Verdict & Beginner Summary
  const bestUseCases: string[] = [];
  const actionSteps: string[] = [];

  if (printReadiness.status === 'pass') {
    bestUseCases.push('งานพิมพ์ 3D (3D Printing)');
  }
  if (robloxCompatibility.status === 'pass') {
    bestUseCases.push('เกม Roblox Studio / เกมออนไลน์');
  }
  if (!isPointCloud && totalTriangles > 0) {
    if (totalTriangles <= 50000) bestUseCases.push('แสดงผลบนเว็บไซต์ / AR');
    if (totalTriangles >= 15000) bestUseCases.push('งานเรนเดอร์ภาพนิ่ง / โชว์สินค้าความละเอียดสูง');
  }
  if (bestUseCases.length === 0) {
    bestUseCases.push('ต้องซ่อมหรือปรับแต่งไฟล์ก่อนนำไปใช้งานจริง');
  }

  actionSteps.push(...printTips, ...robloxTips);
  if (actionSteps.length === 0) {
    actionSteps.push(
      'โมเดลนี้สมบูรณ์มาก สามารถนำไปใช้งานได้ทันทีตามเป้าหมายที่ต้องการ',
    );
  }

  let overallStatus: VerdictStatus = 'pass';
  let overallHeadline = 'โมเดลคุณภาพดี พร้อมใช้งานทั้งงานพิมพ์ 3D และ Roblox Studio';

  if (printStatus === 'fail' && robloxStatus === 'fail') {
    overallStatus = 'fail';
    overallHeadline = 'พบปัญหาสำคัญ — ควรซ่อมพื้นผิวและลดโพลิกอนก่อนใช้งาน';
  } else if (printStatus === 'fail' || robloxStatus === 'fail') {
    overallStatus = 'warn';
    if (printStatus === 'pass' && robloxStatus !== 'pass') {
      overallHeadline = 'เหมาะสำหรับพิมพ์ 3D — แต่ยังไม่พร้อมนำเข้า Roblox Studio โดยตรง';
    } else if (robloxStatus === 'pass' && printStatus !== 'pass') {
      overallHeadline = 'เหมาะสำหรับ Roblox Studio / เกม — แต่มีรูรั่ว ยังไม่พร้อมพิมพ์ 3D';
    } else {
      overallHeadline = 'ใช้งานได้บางประเภท — ควรแก้ไขจุดที่แจ้งเตือนก่อนนำไปใช้';
    }
  } else if (printStatus === 'warn' || robloxStatus === 'warn') {
    overallStatus = 'warn';
    overallHeadline = 'โมเดลอยู่ในเกณฑ์ดี มีข้อควรระวังเล็กน้อยก่อนนำไปใช้งานจริง';
  }

  const overallSummary = `ไฟล์ ${fileName} มีความละเอียด ${totalTriangles.toLocaleString()} สามเหลี่ยม (${detailLabel}) · ${
    printReadiness.isWatertight
      ? 'โครงสร้างปิดสนิทพร้อมพิมพ์ 3D'
      : `พบจุดต้องซ่อมสำหรับการพิมพ์ 3D (${boundaryEdgesCount.toLocaleString()} ขอบเปิด)`
  } · ${
    robloxStatus === 'pass'
      ? 'ผ่านเกณฑ์นำเข้า Roblox Studio'
      : robloxStatus === 'warn'
        ? 'นำเข้า Roblox ได้หลังปรับแต่งเล็กน้อย'
        : 'ยังไม่ผ่านเกณฑ์ Roblox Studio'
  }`;

  const overall: OverallVerdict = {
    status: overallStatus,
    headline: overallHeadline,
    summary: overallSummary,
    bestUseCases,
    actionSteps: Array.from(new Set(actionSteps)).slice(0, 4),
  };

  return {
    fileName,
    extension,
    fileSizeBytes,
    loadedPartsCount: meshes.length + pointClouds.length,
    vertexCount: totalVertices,
    materialCount: materialSet.size,
    animationCount: animations.length,
    isPointCloud,
    boundingBox: {
      width: size.x,
      height: size.y,
      depth: size.z,
      min: [box.min.x, box.min.y, box.min.z],
      max: [box.max.x, box.max.y, box.max.z],
    },
    defaultUnit,
    geometryBreakdown,
    sharpness,
    printReadiness,
    robloxCompatibility,
    overall,
    boundarySegments: new Float32Array(boundarySegList),
    nonManifoldSegments: new Float32Array(nonManifoldSegList),
  };
}
