import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Eye,
  Grid3X3,
  Layers,
  RotateCcw,
  Scan,
  UploadCloud,
} from 'lucide-react';
import type {
  CameraPreset,
  ModelInspectionReport,
  UnitType,
  ViewportDisplayMode,
} from '../types/inspection';

interface Viewport3DProps {
  modelObject: THREE.Object3D | null;
  report: ModelInspectionReport | null;
  unit: UnitType;
  onUnitChange: (unit: UnitType) => void;
  onFilesDropped: (files: File[]) => void;
  isLoading: boolean;
}

const _vecTarget = new THREE.Vector3();
const _vecPos = new THREE.Vector3();

function convertDimension(value: number, fromUnit: UnitType, toUnit: UnitType): number {
  const toMeters: Record<UnitType, number> = {
    mm: 0.001,
    cm: 0.01,
    m: 1,
    studs: 0.28,
  };
  const meters = value * toMeters[fromUnit];
  return meters / toMeters[toUnit];
}

function formatDim(val: number): string {
  if (val >= 100) return val.toFixed(0);
  if (val >= 10) return val.toFixed(1);
  return val.toFixed(2);
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.26)');
    grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.08)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  modelObject,
  report,
  unit,
  onUnitChange,
  onFilesDropped,
  isLoading,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [displayMode, setDisplayMode] = useState<ViewportDisplayMode>('shaded');
  const [showIssues, setShowIssues] = useState<boolean>(true);
  const [showBounds, setShowBounds] = useState<boolean>(false);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [contextLost, setContextLost] = useState<boolean>(false);

  // Refs holding Three.js scene objects across React re-renders
  const sceneRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    modelHolder: THREE.Group;
    overlayHolder: THREE.Group;
    gridHelper: THREE.GridHelper;
    shadowPlane: THREE.Mesh;
    isSoftwareGl: boolean;
    requestRender: () => void;
    transitionCamera: (preset: CameraPreset) => void;
    originalMaterials: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;
    normalization: { scale: number; offset: THREE.Vector3 };
  } | null>(null);

  // Keyboard shortcut 'H' to toggle HUD dock
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === 'h' &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Initialize Three.js WebGL Viewport once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const initW = container.clientWidth || 800;
    const initH = container.clientHeight || 600;
    renderer.setSize(initW, initH, false);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const handleContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    const bgHex = 0xeef2f6;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 10, 26);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 800) / (container.clientHeight || 600),
      0.05,
      100,
    );
    camera.position.set(2.8, 2.0, 2.8);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.4;
    controls.maxDistance = 18;
    controls.target.set(0, 0.75, 0);

    // 3-Point Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x94a3b8, 0.65);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.8);
    keyLight.position.set(4.5, 7, 5);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 20;
      keyLight.shadow.camera.left = -3;
      keyLight.shadow.camera.right = 3;
      keyLight.shadow.camera.top = 3;
      keyLight.shadow.camera.bottom = -3;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe0f2fe, 0.85);
    rimLight.position.set(-4, 3.5, -4.5);
    scene.add(rimLight);

    // Technical Floor Grid + Soft Contact Shadow
    const gridHelper = new THREE.GridHelper(12, 24, 0xcbd5e1, 0xdde3ec);
    gridHelper.position.y = 0;
    const gridMat = gridHelper.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.7;
    scene.add(gridHelper);

    const shadowTex = createContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 3.2),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.75,
      }),
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.004;
    scene.add(shadowPlane);

    const modelHolder = new THREE.Group();
    const overlayHolder = new THREE.Group();
    scene.add(modelHolder);
    scene.add(overlayHolder);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Coalesced On-Demand Rendering + Smooth Camera Transition Loop
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let animatingCamera = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        renderDirty = false;
        const dt = Math.min((now - lastTime) / 1000, 0.1);
        lastTime = now;

        if (animatingCamera) {
          if (isSoftwareGl) {
            camera.position.copy(_vecPos);
            controls.target.copy(_vecTarget);
            animatingCamera = false;
          } else {
            const lambda = 10;
            camera.position.x = THREE.MathUtils.damp(camera.position.x, _vecPos.x, lambda, dt);
            camera.position.y = THREE.MathUtils.damp(camera.position.y, _vecPos.y, lambda, dt);
            camera.position.z = THREE.MathUtils.damp(camera.position.z, _vecPos.z, lambda, dt);
            controls.target.x = THREE.MathUtils.damp(controls.target.x, _vecTarget.x, lambda, dt);
            controls.target.y = THREE.MathUtils.damp(controls.target.y, _vecTarget.y, lambda, dt);
            controls.target.z = THREE.MathUtils.damp(controls.target.z, _vecTarget.z, lambda, dt);

            if (
              camera.position.distanceToSquared(_vecPos) < 0.0005 &&
              controls.target.distanceToSquared(_vecTarget) < 0.0005
            ) {
              camera.position.copy(_vecPos);
              controls.target.copy(_vecTarget);
              animatingCamera = false;
            } else {
              renderDirty = true;
            }
          }
        }

        const dampingChanged = controls.update();
        if (dampingChanged && !isSoftwareGl) {
          renderDirty = true;
        }

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    const transitionCamera = (preset: CameraPreset) => {
      const box = new THREE.Box3().setFromObject(modelHolder);
      const center = new THREE.Vector3(0, 0.7, 0);
      let radius = 1.1;
      if (!box.isEmpty()) {
        box.getCenter(center);
        const sz = new THREE.Vector3();
        box.getSize(sz);
        radius = Math.max(sz.length() * 0.5, 0.6);
      }

      const dist = radius * 2.35;
      _vecTarget.copy(center);
      if (preset === 'iso') {
        _vecPos.set(center.x + dist * 0.68, center.y + dist * 0.48, center.z + dist * 0.68);
      } else if (preset === 'front') {
        _vecPos.set(center.x, center.y + dist * 0.08, center.z + dist);
      } else if (preset === 'top') {
        _vecPos.set(center.x, center.y + dist * 1.1, center.z + 0.01);
      } else if (preset === 'side') {
        _vecPos.set(center.x + dist, center.y + dist * 0.08, center.z);
      }
      animatingCamera = true;
      lastTime = performance.now();
      requestRender();
    };

    const onControlStart = () => {
      animatingCamera = false;
    };
    const onControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    let resizeRaf = 0;
    let lastW = initW;
    let lastH = initH;

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      const rect = entry?.contentRect;
      const w = Math.round(rect ? rect.width : container.clientWidth) || 800;
      const h = Math.round(rect ? rect.height : container.clientHeight) || 600;
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;

      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        requestRender();
      });
    });
    resizeObserver.observe(container);

    sceneRef.current = {
      renderer,
      scene,
      camera,
      controls,
      modelHolder,
      overlayHolder,
      gridHelper,
      shadowPlane,
      isSoftwareGl,
      requestRender,
      transitionCamera,
      originalMaterials: new Map(),
      normalization: { scale: 1, offset: new THREE.Vector3() },
    };

    requestRender();

    return () => {
      cancelAnimationFrame(frameId);
      cancelAnimationFrame(resizeRaf);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      envTarget.dispose();
      shadowTex.dispose();
      shadowPlane.geometry.dispose();
      (shadowPlane.material as THREE.Material).dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
    };
  }, []);

  // Load new model into the viewport & normalize scale/grounding
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;

    const { modelHolder, overlayHolder, originalMaterials, transitionCamera, requestRender } = ctx;

    // Dispose previous children
    while (modelHolder.children.length > 0) {
      const child = modelHolder.children[0];
      modelHolder.remove(child);
      child.traverse((node) => {
        if ((node as THREE.Mesh).isMesh || (node as THREE.Points).isPoints) {
          const m = node as THREE.Mesh;
          m.geometry?.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => mat?.dispose?.());
        }
      });
    }
    originalMaterials.clear();

    while (overlayHolder.children.length > 0) {
      const ov = overlayHolder.children[0];
      overlayHolder.remove(ov);
      ov.traverse((n) => {
        const ls = n as THREE.LineSegments;
        ls.geometry?.dispose();
        if (ls.material && !Array.isArray(ls.material)) ls.material.dispose();
      });
    }

    if (!modelObject) {
      requestRender();
      return;
    }

    // Clone or attach object, store original materials
    modelObject.traverse((node) => {
      if ((node as THREE.Mesh).isMesh) {
        const mesh = node as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
          const sm = mesh as THREE.SkinnedMesh;
          sm.skeleton?.update();
          sm.computeBoundingBox();
        } else if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
          (mesh as THREE.InstancedMesh).computeBoundingBox();
        }
        originalMaterials.set(mesh, mesh.material);
      }
    });

    // Compute bounds in model space and normalize to ~2.2m max dimension, grounded at y=0
    modelObject.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(modelObject);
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
      const tmp = new THREE.Vector3();
      modelObject.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) {
          const pos = (node as THREE.Mesh).geometry?.attributes?.position;
          if (!pos) return;
          for (let i = 0; i < pos.count; i++) {
            tmp.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
            if (Number.isFinite(tmp.x) && Number.isFinite(tmp.y) && Number.isFinite(tmp.z)) {
              box.expandByPoint(tmp);
            }
          }
        }
      });
      if (box.isEmpty()) {
        box.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5));
      }
    }

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
    const normScale = Number.isFinite(maxDim) && maxDim > 0 ? 2.2 / maxDim : 1;

    const wrapper = new THREE.Group();
    wrapper.add(modelObject);
    wrapper.scale.setScalar(normScale);
    const offset = new THREE.Vector3(
      Number.isFinite(center.x) ? -center.x * normScale : 0,
      Number.isFinite(box.min.y) ? -box.min.y * normScale : 0,
      Number.isFinite(center.z) ? -center.z * normScale : 0,
    );
    wrapper.position.copy(offset);

    ctx.normalization = { scale: normScale, offset };
    modelHolder.add(wrapper);

    // Adjust shadow plane footprint
    const footprint = Math.max(size.x * normScale, size.z * normScale, 1.2) * 1.45;
    ctx.shadowPlane.scale.set(footprint / 3.2, footprint / 3.2, 1);

    transitionCamera('iso');
  }, [modelObject]);

  // Apply Display Mode + Problem Edges + Bounding Box overlays without reloading geometry
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;

    const { modelHolder, overlayHolder, originalMaterials, normalization, gridHelper, requestRender } =
      ctx;

    gridHelper.visible = showGrid;

    // Update display mode on meshes
    modelHolder.traverse((node) => {
      if ((node as THREE.Mesh).isMesh) {
        const mesh = node as THREE.Mesh;
        const orig = originalMaterials.get(mesh);
        if (!orig) return;

        // Clean temporary cloned material if it wasn't original
        if (mesh.material !== orig) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => m?.dispose?.());
        }

        if (displayMode === 'shaded') {
          mesh.material = orig;
        } else if (displayMode === 'wireframe') {
          mesh.material = new THREE.MeshStandardMaterial({
            color: 0x334155,
            roughness: 0.6,
            wireframe: true,
          });
        } else if (displayMode === 'normals') {
          mesh.material = new THREE.MeshNormalMaterial({
            side: THREE.DoubleSide,
          });
        } else if (displayMode === 'xray') {
          mesh.material = new THREE.MeshStandardMaterial({
            color: 0x64748b,
            roughness: 0.35,
            transparent: true,
            opacity: 0.32,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
        }
      }
    });

    // Rebuild overlays (problem edges & bounding box)
    while (overlayHolder.children.length > 0) {
      const ov = overlayHolder.children[0];
      overlayHolder.remove(ov);
      ov.traverse((n) => {
        const ls = n as THREE.LineSegments;
        ls.geometry?.dispose();
        if (ls.material && !Array.isArray(ls.material)) ls.material.dispose();
      });
    }

    if (showIssues && report) {
      if (report.boundarySegments.length > 0) {
        const bGeom = new THREE.BufferGeometry();
        bGeom.setAttribute('position', new THREE.BufferAttribute(report.boundarySegments, 3));
        const bMat = new THREE.LineBasicMaterial({
          color: 0xdc2626,
          depthTest: false,
          transparent: true,
          opacity: 0.95,
        });
        const bLines = new THREE.LineSegments(bGeom, bMat);
        bLines.scale.setScalar(normalization.scale);
        bLines.position.copy(normalization.offset);
        bLines.renderOrder = 20;
        overlayHolder.add(bLines);
      }

      if (report.nonManifoldSegments.length > 0) {
        const nmGeom = new THREE.BufferGeometry();
        nmGeom.setAttribute('position', new THREE.BufferAttribute(report.nonManifoldSegments, 3));
        const nmMat = new THREE.LineBasicMaterial({
          color: 0xd97706,
          depthTest: false,
          transparent: true,
          opacity: 0.95,
        });
        const nmLines = new THREE.LineSegments(nmGeom, nmMat);
        nmLines.scale.setScalar(normalization.scale);
        nmLines.position.copy(normalization.offset);
        nmLines.renderOrder = 21;
        overlayHolder.add(nmLines);
      }
    }

    if (showBounds && modelObject) {
      const box = new THREE.Box3().setFromObject(modelHolder);
      if (!box.isEmpty()) {
        const boxHelper = new THREE.Box3Helper(box, 0x2563eb);
        overlayHolder.add(boxHelper);
      }
    }

    requestRender();
  }, [displayMode, showIssues, showBounds, showGrid, report, modelObject]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    const dropped = Array.from(e.dataTransfer.files || []);
    if (dropped.length > 0) {
      onFilesDropped(dropped);
    }
  };

  const hasIssuesOnModel =
    report &&
    (report.printReadiness.boundaryEdgesCount > 0 ||
      report.printReadiness.nonManifoldEdgesCount > 0);

  const displayDims = report
    ? {
        w: convertDimension(report.boundingBox.width, report.defaultUnit, unit),
        h: convertDimension(report.boundingBox.height, report.defaultUnit, unit),
        d: convertDimension(report.boundingBox.depth, report.defaultUnit, unit),
      }
    : null;

  return (
    <div
      className="relative w-full h-full min-h-[520px] lg:min-h-[640px] rounded-xl overflow-hidden border border-slate-200 bg-[#eef2f6] select-none"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Dedicated WebGL Mount Container */}
      <div ref={containerRef} className="absolute inset-0" />

      {/* Top-left subtle model dimensions & issue legend */}
      {report && (
        <div className="absolute top-4 left-4 z-10 flex flex-col gap-1.5 pointer-events-auto">
          <div className="bg-white/95 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 shadow-xs flex items-center gap-3">
            <span className="font-medium text-slate-900 truncate max-w-[180px]">
              {report.fileName}
            </span>
            <span className="text-slate-300">|</span>
            {displayDims && (
              <span className="font-mono tabular-nums text-slate-600 whitespace-nowrap">
                {formatDim(displayDims.w)} × {formatDim(displayDims.h)} × {formatDim(displayDims.d)}{' '}
                {unit}
              </span>
            )}
          </div>

          {hasIssuesOnModel && showIssues && (
            <div className="bg-white/95 border border-red-200 rounded-lg px-3 py-1.5 text-xs text-slate-700 flex items-center gap-3">
              {report.printReadiness.boundaryEdgesCount > 0 && (
                <span className="flex items-center gap-1.5 text-red-700 font-medium whitespace-nowrap">
                  <span className="inline-block w-3 h-0.5 bg-red-600" />
                  เส้นสีแดง = ขอบเปิด/รูรั่ว ({report.printReadiness.boundaryEdgesCount})
                </span>
              )}
              {report.printReadiness.nonManifoldEdgesCount > 0 && (
                <span className="flex items-center gap-1.5 text-amber-700 font-medium whitespace-nowrap">
                  <span className="inline-block w-3 h-0.5 bg-amber-600" />
                  เส้นสีส้ม = ขอบซ้อนทับ ({report.printReadiness.nonManifoldEdgesCount})
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Top-right Unit Selector + Quick Camera Presets */}
      <div className="absolute top-4 right-4 z-10 flex items-center gap-2 pointer-events-auto">
        <div className="bg-white/95 border border-slate-200 rounded-lg p-1 flex items-center gap-0.5 text-xs">
          {(['mm', 'cm', 'm', 'studs'] as UnitType[]).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => onUnitChange(u)}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                unit === u
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              {u === 'studs' ? 'Studs' : u}
            </button>
          ))}
        </div>
      </div>

      {/* Loading overlay */}
      {isLoading && (
        <div className="absolute inset-0 z-20 bg-slate-900/20 flex items-center justify-center">
          <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 text-sm font-medium text-slate-800 shadow-sm">
            กำลังอ่านและวิเคราะห์โครงสร้างโมเดล 3D...
          </div>
        </div>
      )}

      {/* Drag & Drop Active Overlay */}
      {isDragOver && (
        <div className="absolute inset-0 z-30 bg-blue-600/15 border-2 border-dashed border-blue-600 rounded-xl flex flex-col items-center justify-center gap-2 pointer-events-none">
          <div className="bg-white border border-blue-200 rounded-xl px-6 py-4 text-center shadow-sm">
            <UploadCloud className="w-8 h-8 text-blue-600 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-900">
              วางไฟล์ 3D ที่นี่เพื่อเริ่มตรวจสอบทันที
            </p>
            <p className="text-xs text-slate-500 mt-1">
              ลากมาได้ทั้งไฟล์เดี่ยว หรือหลายไฟล์พร้อมกัน (เช่น .obj + .mtl + รูปพื้นผิว)
            </p>
          </div>
        </div>
      )}

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-30 bg-slate-100 flex items-center justify-center p-6 text-center">
          <div className="max-w-sm">
            <p className="text-sm font-semibold text-slate-900">การแสดงผล 3D หยุดชั่วคราว</p>
            <p className="text-xs text-slate-600 mt-1">
              เบราว์เซอร์คืนค่าหน่วยความจำกราฟิก กรุณารีเฟรชหน้าเว็บหากภาพไม่กลับมา
            </p>
          </div>
        </div>
      )}

      {/* Collapsible Bottom Control Dock */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 w-[calc(100%-2rem)] max-w-[780px] flex flex-col items-center pointer-events-none">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto mb-1.5 px-3 py-1 rounded-md bg-white/95 border border-slate-200 text-[11px] font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer transition-colors"
          title="กดปุ่ม H เพื่อซ่อนหรือแสดงแถบควบคุม"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>แสดงเครื่องมือมุมมอง (H)</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>ซ่อนเครื่องมือ (H)</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full bg-white/95 border border-slate-200 rounded-xl px-3 py-2 shadow-sm flex flex-wrap items-center justify-between gap-2">
            {/* Display Modes */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
              {(
                [
                  { id: 'shaded', label: 'วัสดุจริง', icon: Eye },
                  { id: 'wireframe', label: 'เส้นโครง', icon: Layers },
                  { id: 'normals', label: 'ทิศผิว', icon: Scan },
                  { id: 'xray', label: 'โปร่งแสง', icon: Box },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDisplayMode(id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    displayMode === id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {/* Inspection Toggles */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowIssues((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showIssues
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                จุดรูรั่ว
              </button>
              <button
                type="button"
                onClick={() => setShowBounds((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showBounds
                    ? 'bg-blue-50 border-blue-200 text-blue-700'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                กรอบขนาด
              </button>
              <button
                type="button"
                onClick={() => setShowGrid((v) => !v)}
                className={`p-1.5 rounded-lg border transition-colors shrink-0 cursor-pointer ${
                  showGrid
                    ? 'bg-slate-100 border-slate-300 text-slate-900'
                    : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                }`}
                title="เปิด/ปิดเส้นตารางพื้น"
              >
                <Grid3X3 className="w-4 h-4" />
              </button>
            </div>

            {/* Camera Views */}
            <div className="flex items-center gap-1 border-l border-slate-200 pl-2">
              {(
                [
                  { id: 'iso', label: '3D' },
                  { id: 'front', label: 'หน้า' },
                  { id: 'top', label: 'บน' },
                  { id: 'side', label: 'ข้าง' },
                ] as const
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => sceneRef.current?.transitionCamera(cam.id)}
                  className="px-2 py-1.5 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {cam.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => sceneRef.current?.transitionCamera('iso')}
                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
                title="รีเซ็ตมุมกล้อง"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
