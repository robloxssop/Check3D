import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { UploadCloud } from 'lucide-react';
import { Viewport3D } from './components/Viewport3D';
import { InspectionReport } from './components/InspectionReport';
import { FormatAndGuideSection } from './components/FormatAndGuideSection';
import { load3DFileSet, SUPPORTED_EXTENSIONS } from './utils/formatParsers';
import { analyzeLoadedModel } from './utils/meshAnalyzer';
import { SAMPLE_MODELS } from './utils/sampleModels';
import type { ModelInspectionReport, UnitType } from './types/inspection';

export default function App() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [modelObject, setModelObject] = useState<THREE.Object3D | null>(null);
  const [report, setReport] = useState<ModelInspectionReport | null>(null);
  const [unit, setUnit] = useState<UnitType>('mm');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeSampleId, setActiveSampleId] = useState<string | null>('gear');

  const processFiles = useCallback(async (files: File[], sampleId: string | null = null) => {
    if (!files || files.length === 0) return;
    setIsLoading(true);
    setErrorMsg(null);
    setActiveSampleId(sampleId);

    try {
      const loaded = await load3DFileSet(files);
      const analyzed = analyzeLoadedModel(loaded);
      setModelObject(loaded.object);
      setReport(analyzed);
      setUnit(analyzed.defaultUnit);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'เกิดข้อผิดพลาดระหว่างอ่านไฟล์ 3D กรุณาลองแปลงไฟล์เป็น .glb หรือ .obj';
      setErrorMsg(message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Load initial sample model on mount so the workbench is immediately interactive
  useEffect(() => {
    const initialSample = SAMPLE_MODELS[0];
    if (initialSample) {
      const file = initialSample.createFile();
      void processFiles([file], initialSample.id);
    }
  }, [processFiles]);

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      void processFiles(files, null);
    }
    e.target.value = '';
  };

  const handleSampleClick = (sampleId: string) => {
    const preset = SAMPLE_MODELS.find((s) => s.id === sampleId);
    if (!preset) return;
    const file = preset.createFile();
    void processFiles([file], preset.id);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FB] text-slate-900">
      {/* Hidden Multi-File Input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={[...SUPPORTED_EXTENSIONS, '.mtl', '.bin', '.png', '.jpg', '.jpeg', '.webp'].join(',')}
        onChange={handleFileInputChange}
        className="hidden"
      />

      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 bg-white/95 border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <a
            href="#workbench"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            MeshCheck 3D
          </a>

          {/* Zone 2: Clean single-line text links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#workbench"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              ตัวตรวจสอบ
            </a>
            <a
              href="#samples"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              โมเดลตัวอย่าง
            </a>
            <a
              href="#formats"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              นามสกุลที่รองรับ
            </a>
            <a
              href="#criteria"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              เกณฑ์การตรวจ
            </a>
          </nav>

          {/* Zone 3: 1 Primary Action Button */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleUploadClick}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UploadCloud className="w-4 h-4 shrink-0" />
              <span>อัปโหลดไฟล์ 3D</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="workbench" className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* Intro + Sample Strip */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200">
          <div className="max-w-2xl">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
              ตรวจสอบไฟล์โมเดล 3D ทุกนามสกุลในคลิกเดียว
            </h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              ลากไฟล์มาวางหรือกดอัปโหลดเพื่อเช็กจำนวนสามเหลี่ยม/สี่เหลี่ยม ความคมชัด
              ความพร้อมก่อนปริ้น 3D และความเข้ากันได้กับ Roblox Studio ทันที
            </p>
          </div>

          <div id="samples" className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500 mr-1 whitespace-nowrap">ลองดูตัวอย่าง:</span>
            {SAMPLE_MODELS.map((sample) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => handleSampleClick(sample.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSampleId === sample.id
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {sample.title}
              </button>
            ))}
          </div>
        </div>

        {/* Main 2-Column Workbench */}
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Dominant 3D Viewport */}
          <div className="lg:col-span-7 flex flex-col">
            <Viewport3D
              modelObject={modelObject}
              report={report}
              unit={unit}
              onUnitChange={setUnit}
              onFilesDropped={(files) => void processFiles(files, null)}
              isLoading={isLoading}
            />
          </div>

          {/* 5-Point Inspection Report */}
          <div className="lg:col-span-5">
            <InspectionReport
              report={report}
              unit={unit}
              errorMsg={errorMsg}
              onSelectFileClick={handleUploadClick}
            />
          </div>
        </div>

        {/* Reference Sections Below the Fold */}
        <FormatAndGuideSection />
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>MeshCheck 3D · ตรวจสอบไฟล์โมเดล 3 มิติบนเบราว์เซอร์อย่างปลอดภัย</span>
          <span>รองรับ GLB, GLTF, OBJ, FBX, STL, PLY, 3MF, DAE, USDZ, VOX, OFF และ Point Cloud</span>
        </div>
      </footer>
    </div>
  );
}
