import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Check,
  Download,
  HelpCircle,
  XCircle,
} from 'lucide-react';
import type { ModelInspectionReport, UnitType, VerdictStatus } from '../types/inspection';

interface InspectionReportProps {
  report: ModelInspectionReport | null;
  unit: UnitType;
  errorMsg: string | null;
  onSelectFileClick: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function convertDimension(value: number, fromUnit: UnitType, toUnit: UnitType): number {
  const toMeters: Record<UnitType, number> = {
    mm: 0.001,
    cm: 0.01,
    m: 1,
    studs: 0.28,
  };
  return (value * toMeters[fromUnit]) / toMeters[toUnit];
}

function StatusLabel({ status, text }: { status: VerdictStatus; text: string }) {
  if (status === 'pass') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
        <CheckCircle2 className="w-4 h-4 shrink-0" />
        <span>{text}</span>
      </span>
    );
  }
  if (status === 'warn') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-700">
        <AlertTriangle className="w-4 h-4 shrink-0" />
        <span>{text}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-red-700">
      <XCircle className="w-4 h-4 shrink-0" />
      <span>{text}</span>
    </span>
  );
}

function buildPlainTextReport(report: ModelInspectionReport): string {
  const { geometryBreakdown, sharpness, printReadiness, robloxCompatibility, overall } = report;
  return [
    `=== รายงานตรวจสอบไฟล์ 3D: ${report.fileName} ===`,
    `นามสกุล: .${report.extension.toUpperCase()} | ขนาดไฟล์: ${formatBytes(report.fileSizeBytes)} | ชิ้นส่วน: ${report.loadedPartsCount}`,
    '',
    `01. จำนวนสามเหลี่ยม และ สี่เหลี่ยมที่ใช้`,
    `- จำนวนสามเหลี่ยมทั้งหมด (Render Triangles): ${geometryBreakdown.totalRenderTriangles.toLocaleString()}`,
    geometryBreakdown.sourceMode === 'mixed'
      ? `- โครงสร้างต้นฉบับ: สามเหลี่ยม ${geometryBreakdown.triangles.toLocaleString()} / สี่เหลี่ยม (Quads) ${geometryBreakdown.quads.toLocaleString()} / หลายเหลี่ยม (N-gons) ${geometryBreakdown.ngons.toLocaleString()}`
      : `- โครงสร้างต้นฉบับ: สามเหลี่ยมล้วน (${geometryBreakdown.note})`,
    `- จุดยอด (Vertices): ${report.vertexCount.toLocaleString()}`,
    '',
    `02. ความคมชัด และ ความละเอียด`,
    `- ระดับความละเอียด: ${sharpness.detailLabel}`,
    `- พื้นผิว UV: ${sharpness.hasUVs ? 'มี (พร้อมใส่สี/ลวดลาย)' : 'ไม่มี'}`,
    `- ภาพ Texture: ${sharpness.textureCount > 0 ? `${sharpness.textureCount} ภาพ (สูงสุด ${sharpness.maxTextureWidth}x${sharpness.maxTextureHeight} px)` : 'ไม่มีภาพ Texture ฝังในไฟล์'}`,
    '',
    `03. โมเดลพร้อมปริ้น 3D จริงไหม`,
    `- ผลตรวจ: ${printReadiness.verdictTitle}`,
    `- ขอบเปิด/รูรั่ว (Open Edges): ${printReadiness.boundaryEdgesCount.toLocaleString()}`,
    `- ขอบซ้อนทับ (Non-Manifold): ${printReadiness.nonManifoldEdgesCount.toLocaleString()}`,
    printReadiness.volumeCm3 !== null
      ? `- ปริมาตรโดยประมาณ: ${printReadiness.volumeCm3.toFixed(2)} cm³ (~${(printReadiness.estimatedWeightGrams || 0).toFixed(1)} กรัม PLA)`
      : '- ปริมาตร: ไม่สามารถคำนวณได้เนื่องจากโมเดลยังไม่ปิดสนิท',
    '',
    `04. รองรับ Roblox Studio มั้ย`,
    `- ผลตรวจ: ${robloxCompatibility.verdictTitle}`,
    `- นามสกุลไฟล์: ${robloxCompatibility.formatSupported ? 'รองรับโดยตรง' : 'ต้องแปลงเป็น .obj / .fbx / .glb ก่อน'}`,
    `- เกณฑ์สามเหลี่ยม: ${geometryBreakdown.totalRenderTriangles.toLocaleString()} / 10,000 ต่อ MeshPart`,
    '',
    `05. สรุปโดยรวม`,
    `- ${overall.headline}`,
    `- ${overall.summary}`,
    `- เหมาะกับ: ${overall.bestUseCases.join(', ')}`,
    `- คำแนะนำ: ${overall.actionSteps.join(' | ')}`,
  ].join('\n');
}

export const InspectionReport: React.FC<InspectionReportProps> = ({
  report,
  unit,
  errorMsg,
  onSelectFileClick,
}) => {
  const [copied, setCopied] = useState(false);
  const [openHelpId, setOpenHelpId] = useState<string | null>(null);

  const toggleHelp = (id: string) => {
    setOpenHelpId((prev) => (prev === id ? null : id));
  };

  const handleCopy = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(buildPlainTextReport(report));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in sandbox fallback: trigger download instead
      handleDownload();
    }
  };

  const handleDownload = () => {
    if (!report) return;
    const text = buildPlainTextReport(report);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.fileName}_report.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (errorMsg) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6">
        <StatusLabel status="fail" text="ไม่สามารถอ่านไฟล์ 3D นี้ได้" />
        <p className="mt-3 text-sm text-slate-700 leading-relaxed">{errorMsg}</p>
        <button
          type="button"
          onClick={onSelectFileClick}
          className="mt-4 px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          เลือกไฟล์อื่นเพื่อตรวจสอบ
        </button>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-center">
        <p className="text-base font-semibold text-slate-900">ยังไม่ได้เลือกไฟล์ 3D</p>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          ลากไฟล์ 3D มาวางในหน้าจอ หรือเลือกไฟล์ตัวอย่างด้านล่างเพื่อดูรายงานวิเคราะห์ทั้ง 5 หัวข้อ
        </p>
        <button
          type="button"
          onClick={onSelectFileClick}
          className="mt-4 px-4 py-2 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          อัปโหลดไฟล์ 3D
        </button>
      </div>
    );
  }

  const { geometryBreakdown, sharpness, printReadiness, robloxCompatibility, overall } = report;

  const dimW = convertDimension(report.boundingBox.width, report.defaultUnit, unit);
  const dimH = convertDimension(report.boundingBox.height, report.defaultUnit, unit);
  const dimD = convertDimension(report.boundingBox.depth, report.defaultUnit, unit);

  return (
    <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
      {/* File Metadata Header */}
      <div className="p-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900 truncate" title={report.fileName}>
            {report.fileName}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span className="font-mono uppercase">{report.extension}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatBytes(report.fileSizeBytes)}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{report.loadedPartsCount} ชิ้นส่วน</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {dimW.toFixed(1)}×{dimH.toFixed(1)}×{dimD.toFixed(1)} {unit}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'คัดลอกแล้ว' : 'คัดลอกสรุป'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="p-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 transition-colors shrink-0 cursor-pointer"
            title="ดาวน์โหลดรายงาน (.txt)"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 01. Triangles & Quads */}
      <section className="p-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            01. จำนวนสามเหลี่ยม และ สี่เหลี่ยมที่ใช้
          </h3>
          <button
            type="button"
            onClick={() => toggleHelp('poly')}
            className="text-slate-400 hover:text-slate-700 p-1 rounded cursor-pointer"
            title="คำอธิบายสำหรับมือใหม่"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>

        {openHelpId === 'poly' && (
          <p className="mt-2 text-xs text-slate-600 bg-slate-50 p-3 rounded-lg leading-relaxed">
            โมเดล 3D ทุกชิ้นสร้างขึ้นจากแผ่นโพลิกอน (Polygon) มาต่อกัน โดยปกติโปรแกรมปั้นจะใช้แผ่นสี่เหลี่ยม (Quads) แต่เวลาส่งเข้าเกม (เช่น Roblox) หรือเครื่องปริ้น 3D ระบบจะตัดแบ่งทุกหน้าให้กลายเป็นสามเหลี่ยม (Triangles) เสมอ
          </p>
        )}

        <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-4">
          <div>
            <div className="text-xs text-slate-500">สามเหลี่ยมทั้งหมด</div>
            <div className="mt-0.5 text-lg font-semibold font-mono tabular-nums text-slate-900">
              {geometryBreakdown.totalRenderTriangles.toLocaleString()}
            </div>
          </div>

          {geometryBreakdown.sourceMode === 'mixed' ? (
            <>
              <div>
                <div className="text-xs text-slate-500">หน้าสี่เหลี่ยม (Quads)</div>
                <div className="mt-0.5 text-lg font-semibold font-mono tabular-nums text-slate-900">
                  {geometryBreakdown.quads.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">จุดยอด (Vertices)</div>
                <div className="mt-0.5 text-lg font-semibold font-mono tabular-nums text-slate-900">
                  {report.vertexCount.toLocaleString()}
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <div className="text-xs text-slate-500">เทียบเท่าสี่เหลี่ยม (โดยประมาณ)</div>
                <div className="mt-0.5 text-lg font-semibold font-mono tabular-nums text-slate-700">
                  ~{Math.round(geometryBreakdown.totalRenderTriangles / 2).toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">จุดยอด (Vertices)</div>
                <div className="mt-0.5 text-lg font-semibold font-mono tabular-nums text-slate-900">
                  {report.vertexCount.toLocaleString()}
                </div>
              </div>
            </>
          )}
        </div>

        {geometryBreakdown.sourceMode === 'mixed' && (
          <div className="mt-2.5 text-xs text-slate-600 tabular-nums">
            จากไฟล์ต้นฉบับ: สามเหลี่ยม {geometryBreakdown.triangles.toLocaleString()} หน้า · สี่เหลี่ยม{' '}
            {geometryBreakdown.quads.toLocaleString()} หน้า
            {geometryBreakdown.ngons > 0 && (
              <span className="text-amber-700 font-medium">
                {' '}
                · หลายเหลี่ยมเกิน 4 ด้าน (N-gon) {geometryBreakdown.ngons.toLocaleString()} หน้า
              </span>
            )}
          </div>
        )}
        <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">{geometryBreakdown.note}</p>
      </section>

      {/* 02. Sharpness & Resolution */}
      <section className="p-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">
            02. ความคมชัด และ ความละเอียดของโมเดล
          </h3>
          <button
            type="button"
            onClick={() => toggleHelp('sharp')}
            className="text-slate-400 hover:text-slate-700 p-1 rounded cursor-pointer"
            title="คำอธิบายสำหรับมือใหม่"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>

        {openHelpId === 'sharp' && (
          <p className="mt-2 text-xs text-slate-600 bg-slate-50 p-3 rounded-lg leading-relaxed">
            ความคมชัดแบ่งเป็น 2 ส่วน คือ 1) ความเนียนของรูปทรง (ยิ่งจำนวนสามเหลี่ยมเยอะ เส้นโค้งยิ่งเนียนไม่เป็นเหลี่ยม) และ 2) ความชัดของลายภาพ (Texture) ที่แปะบนผิวโมเดล
          </p>
        )}

        <div className="mt-2.5">
          <div className="text-sm font-semibold text-slate-900">{sharpness.detailLabel}</div>
          <p className="mt-1 text-xs text-slate-600 leading-relaxed">{sharpness.detailDescription}</p>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
          <div className="flex items-center justify-between py-1 border-b border-slate-100">
            <span className="text-slate-500">ความเนียนแสงเงา (Normals)</span>
            <span className="font-medium text-slate-900">
              {sharpness.hasNormals ? 'ครบถ้วน' : 'คำนวณอัตโนมัติ'}
            </span>
          </div>
          <div className="flex items-center justify-between py-1 border-b border-slate-100">
            <span className="text-slate-500">แผนที่ลายผิว (UV Map)</span>
            <span className="font-medium text-slate-900">
              {sharpness.hasUVs ? 'มี (ใส่ Texture ได้)' : 'ไม่มี'}
            </span>
          </div>
          <div className="flex items-center justify-between py-1 border-b border-slate-100">
            <span className="text-slate-500">ภาพ Texture ในไฟล์</span>
            <span className="font-mono tabular-nums font-medium text-slate-900">
              {sharpness.textureCount > 0 ? `${sharpness.textureCount} ภาพ` : 'ไม่มี'}
            </span>
          </div>
          <div className="flex items-center justify-between py-1 border-b border-slate-100">
            <span className="text-slate-500">ความละเอียด Texture สูงสุด</span>
            <span className="font-mono tabular-nums font-medium text-slate-900">
              {sharpness.maxTextureWidth > 0
                ? `${sharpness.maxTextureWidth}×${sharpness.maxTextureHeight} px`
                : '—'}
            </span>
          </div>
        </div>
      </section>

      {/* 03. 3D Print Readiness */}
      <section className="p-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">03. โมเดลพร้อมปริ้น 3D จริงไหม</h3>
          <button
            type="button"
            onClick={() => toggleHelp('print')}
            className="text-slate-400 hover:text-slate-700 p-1 rounded cursor-pointer"
            title="คำอธิบายสำหรับมือใหม่"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>

        {openHelpId === 'print' && (
          <p className="mt-2 text-xs text-slate-600 bg-slate-50 p-3 rounded-lg leading-relaxed">
            โมเดลที่พร้อมปริ้น 3D ต้องปิดสนิทเหมือนขวดน้ำปิดฝา (Watertight) ไม่มีรูรั่วที่ผิว และไม่มีแผ่นซ้อนทับผิดปกติ หากมีรูรั่ว ระบบจะไฮไลต์เส้นสีแดงให้เห็นในหน้าจอ 3D ทันที
          </p>
        )}

        <div className="mt-2.5">
          <StatusLabel status={printReadiness.status} text={printReadiness.verdictTitle} />
          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
            {printReadiness.verdictSummary}
          </p>
        </div>

        {!printReadiness.isPointCloud && (
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-slate-50 rounded-lg p-2.5">
              <div className="text-slate-500">ขอบเปิด/รูรั่ว</div>
              <div
                className={`mt-0.5 font-mono tabular-nums font-semibold ${
                  printReadiness.boundaryEdgesCount === 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {printReadiness.boundaryEdgesCount.toLocaleString()} เส้น
              </div>
            </div>
            <div className="bg-slate-50 rounded-lg p-2.5">
              <div className="text-slate-500">ขอบซ้อนทับ</div>
              <div
                className={`mt-0.5 font-mono tabular-nums font-semibold ${
                  printReadiness.nonManifoldEdgesCount === 0 ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {printReadiness.nonManifoldEdgesCount.toLocaleString()} เส้น
              </div>
            </div>
            <div className="bg-slate-50 rounded-lg p-2.5">
              <div className="text-slate-500">ผิวกลับด้าน</div>
              <div
                className={`mt-0.5 font-mono tabular-nums font-semibold ${
                  printReadiness.flippedNormalEdgesCount === 0 ? 'text-slate-900' : 'text-amber-700'
                }`}
              >
                {printReadiness.flippedNormalEdgesCount.toLocaleString()} จุด
              </div>
            </div>
            <div className="bg-slate-50 rounded-lg p-2.5">
              <div className="text-slate-500">ปริมาตร (PLA)</div>
              <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-900">
                {printReadiness.volumeCm3 !== null
                  ? `${printReadiness.volumeCm3.toFixed(1)} cm³`
                  : 'ไม่ปิดสนิท'}
              </div>
            </div>
          </div>
        )}

        {printReadiness.issues.length > 0 && (
          <ul className="mt-3 space-y-1.5 text-xs text-slate-700">
            {printReadiness.issues.map((issue, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="text-slate-400 select-none">•</span>
                <span>{issue}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 04. Roblox Studio Compatibility */}
      <section className="p-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">04. รองรับ Roblox Studio มั้ย</h3>
          <button
            type="button"
            onClick={() => toggleHelp('roblox')}
            className="text-slate-400 hover:text-slate-700 p-1 rounded cursor-pointer"
            title="คำอธิบายสำหรับมือใหม่"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>

        {openHelpId === 'roblox' && (
          <p className="mt-2 text-xs text-slate-600 bg-slate-50 p-3 rounded-lg leading-relaxed">
            Roblox Studio นำเข้าไฟล์ .fbx, .obj, .gltf, .glb ได้โดยตรง โดยมีข้อจำกัดสำคัญคือ 1 ชิ้น (MeshPart) ห้ามเกิน 10,000 สามเหลี่ยม (หรือ 20,000 เมื่อแยกชิ้นผ่าน 3D Importer) และภาพ Texture ไม่เกิน 1024×1024 px
          </p>
        )}

        <div className="mt-2.5">
          <StatusLabel
            status={robloxCompatibility.status}
            text={robloxCompatibility.verdictTitle}
          />
          <p className="mt-1 text-xs text-slate-600 leading-relaxed">
            {robloxCompatibility.verdictSummary}
          </p>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
          <div className="flex items-center justify-between py-1 border-b border-slate-100">
            <span className="text-slate-500">นามสกุลไฟล์</span>
            <span
              className={`font-medium ${
                robloxCompatibility.formatSupported ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {robloxCompatibility.formatSupported
                ? `รองรับ (.${report.extension})`
                : `ต้องแปลงไฟล์ก่อน (.${report.extension})`}
            </span>
          </div>
          <div className="flex items-center justify-between py-1 border-b border-slate-100">
            <span className="text-slate-500">โควตาสามเหลี่ยม</span>
            <span
              className={`font-mono tabular-nums font-medium ${
                robloxCompatibility.triBudgetStatus === 'over_limit'
                  ? 'text-red-700'
                  : robloxCompatibility.triBudgetStatus === 'split_needed'
                    ? 'text-amber-700'
                    : 'text-emerald-700'
              }`}
            >
              {geometryBreakdown.totalRenderTriangles.toLocaleString()} / 10,000
            </span>
          </div>
          <div className="flex items-center justify-between py-1 border-b border-slate-100">
            <span className="text-slate-500">ขนาดใน Roblox</span>
            <span className="font-mono tabular-nums font-medium text-slate-900">
              {robloxCompatibility.dimensionsStuds.x.toFixed(1)}×
              {robloxCompatibility.dimensionsStuds.y.toFixed(1)}×
              {robloxCompatibility.dimensionsStuds.z.toFixed(1)} Studs
            </span>
          </div>
          <div className="flex items-center justify-between py-1 border-b border-slate-100">
            <span className="text-slate-500">กระดูก (Bones)</span>
            <span className="font-mono tabular-nums font-medium text-slate-900">
              {robloxCompatibility.boneCount} / 256
            </span>
          </div>
        </div>

        {robloxCompatibility.issues.length > 0 && (
          <ul className="mt-3 space-y-1.5 text-xs text-slate-700">
            {robloxCompatibility.issues.map((issue, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="text-slate-400 select-none">•</span>
                <span>{issue}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 05. Overall Summary & Action Steps */}
      <section className="p-5 bg-slate-50/70 rounded-b-xl">
        <h3 className="text-sm font-semibold text-slate-900">05. โดยรวม และ คำแนะนำสำหรับคุณ</h3>
        <div className="mt-2">
          <StatusLabel status={overall.status} text={overall.headline} />
          <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{overall.summary}</p>
        </div>

        <div className="mt-3.5 text-xs">
          <div className="font-medium text-slate-800">เหมาะกับงานประเภท:</div>
          <div className="mt-1 text-slate-700">{overall.bestUseCases.join(' · ')}</div>
        </div>

        <div className="mt-3.5 text-xs">
          <div className="font-medium text-slate-800">สิ่งที่แนะนำให้ทำต่อ:</div>
          <ol className="mt-1.5 space-y-1.5 text-slate-700 list-decimal list-inside leading-relaxed">
            {overall.actionSteps.map((step, idx) => (
              <li key={idx}>{step}</li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
};
