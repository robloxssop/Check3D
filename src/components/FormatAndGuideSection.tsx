import React from 'react';

const FORMAT_GROUPS = [
  {
    category: 'เกมและเว็บ 3D',
    formats: '.GLB · .GLTF · .FBX · .OBJ (+ .MTL)',
    notes: 'รองรับวัสดุ สีพื้นผิว (Textures) กระดูกและอนิเมชัน นำเข้า Roblox Studio ได้โดยตรง',
  },
  {
    category: 'งานพิมพ์ 3D (3D Printing)',
    formats: '.STL · .3MF · .AMF · .PLY',
    notes: 'มาตรฐานสำหรับเครื่องปริ้น 3D ตรวจสอบรูรั่ว ขอบซ้อนทับ และปริมาตรได้แม่นยำ',
  },
  {
    category: 'งานออกแบบ / วิทยาศาสตร์ / Voxel',
    formats: '.DAE · .USD / .USDZ · .WRL · .3DS · .LWO · .VOX · .VTK · .OFF',
    notes: 'อ่านรูปทรงและคำนวณโพลิกอนได้ครบถ้วนในเบราว์เซอร์โดยไม่ต้องส่งไฟล์ไปเซิร์ฟเวอร์',
  },
  {
    category: 'กลุ่มจุดพิกัด 3 มิติ (Point Cloud)',
    formats: '.XYZ · .PCD',
    notes: 'แสดงผลกลุ่มจุดจากเครื่องสแกน 3D และแจ้งเตือนหากยังไม่ได้แปลงเป็นพื้นผิว Mesh',
  },
];

const CRITERIA_ROWS = [
  {
    topic: 'จำนวนสามเหลี่ยม / สี่เหลี่ยม',
    printRule: 'ยิ่งละเอียดผิวโค้งยิ่งเนียน (แนะนำ 5,000–200,000+)',
    robloxRule: 'ไม่เกิน 10,000 สามเหลี่ยมต่อ 1 ชิ้น (UGC แนะนำ ≤ 4,000)',
  },
  {
    topic: 'โครงสร้างพื้นผิว (Topology)',
    printRule: 'ต้องปิดสนิท 0 รูรั่ว (Watertight) และ 0 ขอบซ้อนทับ',
    robloxRule: 'หลีกเลี่ยงหน้า N-gon (> 4 ด้าน) เพื่อไม่ให้แสงเงาเพี้ยน',
  },
  {
    topic: 'ภาพพื้นผิว (Textures)',
    printRule: 'ไม่จำเป็นสำหรับงานพิมพ์สีเดียว (ยกเว้นปริ้นสี .3MF)',
    robloxRule: 'ขนาดสูงสุด 1024×1024 px ต่อภาพ',
  },
  {
    topic: 'นามสกุลที่แนะนำ',
    printRule: '.STL หรือ .3MF (หน่วยเป็นมิลลิเมตร mm)',
    robloxRule: '.FBX, .OBJ, .GLB หรือ .GLTF',
  },
];

export const FormatAndGuideSection: React.FC = () => {
  return (
    <div className="mt-12 space-y-12">
      {/* Supported Formats */}
      <section id="formats" className="scroll-mt-20">
        <div className="max-w-2xl">
          <h2 className="text-xl font-semibold text-slate-900 text-balance">
            รองรับไฟล์ 3D ครบทุกนามสกุลหลัก ทำงานในเครื่องคุณ 100%
          </h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            ไฟล์ทั้งหมดถูกประมวลผลภายในเบราว์เซอร์ของคุณโดยตรง ไม่มีการอัปโหลดโมเดลขึ้นเซิร์ฟเวอร์ภายนอก
            หากมีไฟล์ภาพ Texture หรือไฟล์ .MTL / .BIN แยกอยู่ สามารถลากวางพร้อมกันได้เลย
          </p>
        </div>

        <div className="mt-6 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {FORMAT_GROUPS.map((group) => (
            <div
              key={group.category}
              className="p-4 sm:px-6 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-6 items-baseline"
            >
              <div className="md:col-span-3 text-sm font-semibold text-slate-900">
                {group.category}
              </div>
              <div className="md:col-span-4 font-mono text-xs font-medium text-blue-700">
                {group.formats}
              </div>
              <div className="md:col-span-5 text-xs text-slate-600 leading-relaxed">
                {group.notes}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Criteria Comparison Table */}
      <section id="criteria" className="scroll-mt-20">
        <div className="max-w-2xl">
          <h2 className="text-xl font-semibold text-slate-900 text-balance">
            เกณฑ์เปรียบเทียบ: งานพิมพ์ 3D vs Roblox Studio
          </h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            งาน 3D แต่ละสายใช้เกณฑ์ต่างกัน — โมเดลที่ปริ้นสวยมากอาจหนักเกินไปสำหรับเกม
            ส่วนโมเดลเกมที่เบาและสวยอาจมีช่องเปิดทำให้เครื่องปริ้นพิมพ์ไม่ได้
          </p>
        </div>

        <div className="mt-6 bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[600px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-700">
                <th className="py-3 px-5">หัวข้อที่ตรวจ</th>
                <th className="py-3 px-5">เกณฑ์สำหรับเครื่องปริ้น 3D</th>
                <th className="py-3 px-5">เกณฑ์สำหรับ Roblox Studio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs text-slate-700">
              {CRITERIA_ROWS.map((row) => (
                <tr key={row.topic} className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-5 font-semibold text-slate-900">{row.topic}</td>
                  <td className="py-3.5 px-5 leading-relaxed">{row.printRule}</td>
                  <td className="py-3.5 px-5 leading-relaxed">{row.robloxRule}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Beginner Guide */}
      <section id="guide" className="scroll-mt-20 pb-8">
        <div className="max-w-2xl">
          <h2 className="text-xl font-semibold text-slate-900 text-balance">
            วิธีแก้ปัญหาเบื้องต้นสำหรับมือใหม่
          </h2>
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900">
              01. เจอเส้นสีแดง (รูรั่ว) ก่อนปริ้น 3D
            </h3>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              เส้นสีแดงคือขอบที่ไม่ได้ปิดสนิท ให้โยนไฟล์เข้าโปรแกรม Bambu Studio หรือ PrusaSlicer
              แล้วคลิกขวาเลือก Fix Model หรือเปิดใน Blender แล้วใช้คำสั่ง Fill (F) / Remesh
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900">
              02. สามเหลี่ยมเกิน 10,000 เข้า Roblox ไม่ได้
            </h3>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              เปิดไฟล์ใน Blender (ฟรี) แล้วเพิ่มตัวปรับแต่ง Modifier ชื่อ Decimate จากนั้นลดค่า Ratio
              ลงเรื่อยๆ จน Face/Triangles ต่ำกว่า 10,000 แล้ว Export เป็น .fbx หรือ .glb
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900">
              03. มีไฟล์ .blend, .step หรือ .skp ทำอย่างไร
            </h3>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              ไฟล์เหล่านี้เป็นไฟล์โปรเจกต์เฉพาะของโปรแกรม ให้เปิดในโปรแกรมต้นทางแล้วเลือกคำสั่ง
              Export เป็น .GLB, .OBJ หรือ .STL ก่อนนำมาตรวจบนเว็บนี้
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
