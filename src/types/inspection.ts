export type UnitType = 'mm' | 'cm' | 'm' | 'studs';

export type ViewportDisplayMode = 'shaded' | 'wireframe' | 'normals' | 'xray';

export type CameraPreset = 'iso' | 'front' | 'top' | 'side';

export type VerdictStatus = 'pass' | 'warn' | 'fail';

export interface FaceSourceBreakdown {
  /** Whether the source file preserves original quads/n-gons or stores pure triangles */
  sourceMode: 'mixed' | 'triangulated';
  originalFaces: number;
  triangles: number;
  quads: number;
  ngons: number;
  /** GPU-rendered triangle count after triangulation */
  totalRenderTriangles: number;
  note: string;
}

export interface TextureDetail {
  name: string;
  channel: string;
  width: number;
  height: number;
}

export interface SharpnessResolutionResult {
  detailLevel: 'low' | 'medium' | 'high' | 'ultra';
  detailLabel: string;
  detailDescription: string;
  hasNormals: boolean;
  smoothShadingRatio: number;
  hasUVs: boolean;
  textureCount: number;
  maxTextureWidth: number;
  maxTextureHeight: number;
  textures: TextureDetail[];
  surfaceArea: number;
  triangleDensity: number;
}

export interface PrintCheckResult {
  status: VerdictStatus;
  verdictTitle: string;
  verdictSummary: string;
  isWatertight: boolean;
  boundaryEdgesCount: number;
  nonManifoldEdgesCount: number;
  degenerateFacesCount: number;
  flippedNormalEdgesCount: number;
  totalUniqueEdges: number;
  volumeCm3: number | null;
  estimatedWeightGrams: number | null;
  fitsStandardBed: boolean;
  isTooSmall: boolean;
  isPointCloud: boolean;
  issues: string[];
  tips: string[];
}

export interface RobloxCheckResult {
  status: VerdictStatus;
  verdictTitle: string;
  verdictSummary: string;
  formatSupported: boolean;
  triBudgetStatus: 'ugc_ready' | 'meshpart_ok' | 'split_needed' | 'over_limit';
  maxTexturePx: number;
  textureCount: number;
  materialCount: number;
  boneCount: number;
  hasNgons: boolean;
  dimensionsStuds: { x: number; y: number; z: number };
  issues: string[];
  tips: string[];
}

export interface OverallVerdict {
  status: VerdictStatus;
  headline: string;
  summary: string;
  bestUseCases: string[];
  actionSteps: string[];
}

export interface ModelInspectionReport {
  fileName: string;
  extension: string;
  fileSizeBytes: number;
  loadedPartsCount: number;
  vertexCount: number;
  materialCount: number;
  animationCount: number;
  isPointCloud: boolean;
  boundingBox: {
    width: number;
    height: number;
    depth: number;
    min: [number, number, number];
    max: [number, number, number];
  };
  defaultUnit: UnitType;
  geometryBreakdown: FaceSourceBreakdown;
  sharpness: SharpnessResolutionResult;
  printReadiness: PrintCheckResult;
  robloxCompatibility: RobloxCheckResult;
  overall: OverallVerdict;
  /** World-space line segment positions [x1,y1,z1, x2,y2,z2, ...] for open boundary edges */
  boundarySegments: Float32Array;
  /** World-space line segment positions for non-manifold edges */
  nonManifoldSegments: Float32Array;
}
