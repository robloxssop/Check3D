import * as THREE from 'three';

export interface SampleModelPreset {
  id: string;
  title: string;
  subtitle: string;
  fileName: string;
  createFile: () => File;
}

function geometryToAsciiStl(geometry: THREE.BufferGeometry, name: string): string {
  const nonIndexed = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = nonIndexed.attributes.position;
  const lines: string[] = [`solid ${name}`];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    n.crossVectors(ab, ac).normalize();
    lines.push(`  facet normal ${n.x.toFixed(6)} ${n.y.toFixed(6)} ${n.z.toFixed(6)}`);
    lines.push('    outer loop');
    lines.push(`      vertex ${a.x.toFixed(5)} ${a.y.toFixed(5)} ${a.z.toFixed(5)}`);
    lines.push(`      vertex ${b.x.toFixed(5)} ${b.y.toFixed(5)} ${b.z.toFixed(5)}`);
    lines.push(`      vertex ${c.x.toFixed(5)} ${c.y.toFixed(5)} ${c.z.toFixed(5)}`);
    lines.push('    endloop');
    lines.push('  endfacet');
  }
  lines.push(`endsolid ${name}`);
  if (geometry.index) nonIndexed.dispose();
  return lines.join('\n');
}

function createGearStlFile(): File {
  const teeth = 16;
  const outerR = 32;
  const rootR = 26;
  const boreR = 9;
  const shape = new THREE.Shape();

  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const baseAngle = i * step;
    const a0 = baseAngle;
    const a1 = baseAngle + step * 0.18;
    const a2 = baseAngle + step * 0.32;
    const a3 = baseAngle + step * 0.56;
    const a4 = baseAngle + step * 0.70;

    const p0x = Math.cos(a0) * rootR;
    const p0y = Math.sin(a0) * rootR;
    if (i === 0) shape.moveTo(p0x, p0y);
    else shape.lineTo(p0x, p0y);

    shape.lineTo(Math.cos(a1) * rootR, Math.sin(a1) * rootR);
    shape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    shape.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR);
    shape.lineTo(Math.cos(a4) * rootR, Math.sin(a4) * rootR);
  }
  shape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 14,
    bevelEnabled: true,
    bevelThickness: 1.5,
    bevelSize: 1.2,
    bevelSegments: 2,
    curveSegments: 24,
  });
  geom.rotateX(-Math.PI / 2);
  geom.center();

  const stlText = geometryToAsciiStl(geom, 'precision_gear');
  geom.dispose();
  return new File([stlText], 'precision_gear_64mm.stl', { type: 'model/stl' });
}

function createQuadDroneObjFile(): File {
  // Builds a stylized multi-part quad-based Low-Poly Prop with an open bottom vent (non-watertight)
  // so users can see Quads + Triangles count, UVs, Roblox pass, and open-edge highlighting!
  const lines: string[] = [
    '# MeshCheck 3D Sample - Quad-based Low-Poly Game Prop',
    'o Drone_Body',
  ];

  let vOffset = 1;
  let vtOffset = 1;

  const appendBox = (
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    skipBottomFace = false,
  ) => {
    const hx = sx / 2;
    const hy = sy / 2;
    const hz = sz / 2;
    const verts = [
      [cx - hx, cy - hy, cz + hz],
      [cx + hx, cy - hy, cz + hz],
      [cx + hx, cy + hy, cz + hz],
      [cx - hx, cy + hy, cz + hz],
      [cx - hx, cy - hy, cz - hz],
      [cx + hx, cy - hy, cz - hz],
      [cx + hx, cy + hy, cz - hz],
      [cx - hx, cy + hy, cz - hz],
    ];
    for (const v of verts) {
      lines.push(`v ${v[0].toFixed(4)} ${v[1].toFixed(4)} ${v[2].toFixed(4)}`);
    }
    lines.push(`vt 0.0 0.0`);
    lines.push(`vt 1.0 0.0`);
    lines.push(`vt 1.0 1.0`);
    lines.push(`vt 0.0 1.0`);

    // 6 quad faces (indices 0..7 relative to vOffset)
    const faces: number[][] = [
      [0, 1, 2, 3], // front
      [1, 5, 6, 2], // right
      [5, 4, 7, 6], // back
      [4, 0, 3, 7], // left
      [3, 2, 6, 7], // top
    ];
    if (!skipBottomFace) {
      faces.push([4, 5, 1, 0]); // bottom
    }

    for (const f of faces) {
      const a = vOffset + f[0];
      const b = vOffset + f[1];
      const c = vOffset + f[2];
      const d = vOffset + f[3];
      const t0 = vtOffset;
      const t1 = vtOffset + 1;
      const t2 = vtOffset + 2;
      const t3 = vtOffset + 3;
      lines.push(`f ${a}/${t0} ${b}/${t1} ${c}/${t2} ${d}/${t3}`);
    }
    vOffset += 8;
    vtOffset += 4;
  };

  // Main chassis (open bottom intake vent -> creates visible boundary edges for 3D print audit)
  appendBox(0, 0.35, 0, 1.2, 0.38, 0.9, true);
  // Top sensor dome (beveled pyramid-cap using triangles + quads)
  appendBox(0, 0.62, 0.08, 0.56, 0.18, 0.5, false);
  // 4 arms + rotor rings
  const armPositions: Array<[number, number]> = [
    [-0.78, -0.58],
    [0.78, -0.58],
    [-0.78, 0.58],
    [0.78, 0.58],
  ];
  for (const [ax, az] of armPositions) {
    appendBox(ax * 0.6, 0.36, az * 0.6, 0.45, 0.08, 0.12, false);
    appendBox(ax, 0.42, az, 0.34, 0.14, 0.34, false);
  }
  // Front camera lens (octagonal prism with triangle fan front)
  const segs = 12;
  const r = 0.14;
  const centerIdx = vOffset;
  lines.push(`v 0.0000 0.3400 0.5200`);
  vOffset++;
  for (let i = 0; i < segs; i++) {
    const ang = (i / segs) * Math.PI * 2;
    lines.push(
      `v ${(Math.cos(ang) * r).toFixed(4)} ${(0.34 + Math.sin(ang) * r).toFixed(4)} 0.4600`,
    );
  }
  for (let i = 0; i < segs; i++) {
    const next = (i + 1) % segs;
    lines.push(`f ${centerIdx} ${centerIdx + 1 + i} ${centerIdx + 1 + next}`);
  }
  vOffset += segs;

  return new File([lines.join('\n')], 'scout_drone_game_prop.obj', { type: 'text/plain' });
}

function createHighPolyTorusObjFile(): File {
  // 24,576 triangles smooth torus knot: Watertight for 3D printing, Ultra-high smooth, Over Roblox 10k/20k limit
  const geom = new THREE.TorusKnotGeometry(0.45, 0.14, 192, 64, 2, 3);
  const pos = geom.attributes.position;
  const index = geom.index;
  const lines: string[] = ['# MeshCheck 3D Sample - High Poly Sculpture', 'o Torus_Sculpture'];

  for (let i = 0; i < pos.count; i++) {
    lines.push(
      `v ${pos.getX(i).toFixed(5)} ${pos.getY(i).toFixed(5)} ${pos.getZ(i).toFixed(5)}`,
    );
  }
  if (index) {
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i) + 1;
      const b = index.getX(i + 1) + 1;
      const c = index.getX(i + 2) + 1;
      lines.push(`f ${a} ${b} ${c}`);
    }
  }
  geom.dispose();
  return new File([lines.join('\n')], 'sculpture_highpoly_24k.obj', { type: 'text/plain' });
}

export const SAMPLE_MODELS: SampleModelPreset[] = [
  {
    id: 'gear',
    title: 'เฟืองกลไก (STL)',
    subtitle: 'พร้อมปริ้น 3D · ปิดสนิทไม่มีรูรั่ว',
    fileName: 'precision_gear_64mm.stl',
    createFile: createGearStlFile,
  },
  {
    id: 'drone',
    title: 'โดรนเกม Low-Poly (OBJ)',
    subtitle: 'มีหน้าสี่เหลี่ยม · รองรับ Roblox Studio',
    fileName: 'scout_drone_game_prop.obj',
    createFile: createQuadDroneObjFile,
  },
  {
    id: 'sculpture',
    title: 'ประติมากรรม High-Poly (OBJ)',
    subtitle: 'ความละเอียด 24K+ · เกินขีดจำกัด Roblox',
    fileName: 'sculpture_highpoly_24k.obj',
    createFile: createHighPolyTorusObjFile,
  },
];
