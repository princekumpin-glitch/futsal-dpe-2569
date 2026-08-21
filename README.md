# ⚽ ระบบรายงานผลการแข่งขันฟุตซอล กรมพลศึกษา ประจำปี 2569 (Futsal DPE 2569)

ระบบเว็บแอปพลิเคชันรายงานผลการแข่งขันฟุตซอล กีฬาระหว่างโรงเรียน ประจำปีการศึกษา 2569 จัดทำขึ้นเพื่อรายงานผลการแข่งขันสด ตารางคะแนน อันดับดาวซัลโว ผังรอบน็อคเอาท์ และเครื่องมือสร้างภาพกราฟิกสรุปผล (Canva Studio) พร้อมระบบจัดการข้อมูลสำหรับผู้ดูแลระบบ (Admin Dashboard)

🌐 **เว็บไซต์ใช้งานจริง:** [https://futsul-dpe-2569.web.app](https://futsul-dpe-2569.web.app)  
🛡️ **ระบบจัดการแอดมิน:** [https://futsul-dpe-2569.web.app/admin](https://futsul-dpe-2569.web.app/admin) (PIN: `122112`)

---

## 🌟 ฟีเจอร์หลักของระบบ (Features)

1. **🏆 รองรับการแข่งขันครบ 2 ถ้วย 6 รุ่นอายุ:**
   - **ถ้วย ก:** รุ่น 14 ปี (U14), 16 ปี (U16), 18 ปี (U18) — แบ่ง 4 สาย (A, B, C, D) 16 ทีม ➔ รอบ 8 ทีม ➔ รอบรองฯ ➔ รอบชิงฯ
   - **ถ้วย ข:** รุ่น 14 ปี (U14), 16 ปี (U16), 18 ปี (U18) — แบ่ง 2 สาย (A, B) 12 ทีม ➔ รอบรองฯ ➔ รอบชิงฯ
2. **⚡ Real-time Cloud Sync:** เชื่อมต่อกับ Google Cloud Firestore สด ทุกการอัปเดตสกอร์จากแอดมินจะกระจายไปยังผู้ชมทุกเครื่องทันทีแบบเรียลไทม์
3. **📊 Dynamic Standings & Qualification:** ตารางคะแนนคำนวณอัตโนมัติตามผลการแข่งขันจริง พร้อมไฮไลท์ทีมเข้ารอบและทีมตกชั้น
4. **🔍 Team Match History Modal:** คลิกที่ชื่อทีมในตารางคะแนนเพื่อเปิดดูประวัติและผลการแข่งขันย้อนหลังทุกนัด
5. **🎯 Dynamic Top 8 Scorers:** จัดอันดับดาวซัลโวสูงสุดแบบไดนามิกจาก Event ประตูจริง
6. **🎨 Canva Studio (Graphic Generator):** เครื่องมือสร้างภาพโปสเตอร์ผลการแข่งขันความละเอียดสูง HD สำหรับแชร์ลงโซเชียลมีเดีย
7. **📱 Mobile & Desktop Optimized:** รองรับการแสดงผลทุกขนาดหน้าจอ ทั้งมือถือ แท็บเล็ต และคอมพิวเตอร์
8. **👥 Real-time Visitor Counter:** ระบบนับสถิติยอดผู้เข้าชมจริงแบบ Session-based ไม่กินโควต้า

---

## 🛠️ เทคโนโลยีที่ใช้ (Tech Stack)

- **Framework:** Next.js (App Router) + React
- **Language:** TypeScript
- **Backend & Database:** Google Firebase (Cloud Firestore Native, Firebase Authentication)
- **Hosting:** Firebase Hosting (CDN Global Edge)
- **Image Export:** `html-to-image` (Client-side HD Canvas render)
- **Data Parser:** `xlsx` (Excel Spreadsheet Parser)

---

## 🚀 การติดตั้งและรันในเครื่อง (Local Setup)

```bash
# 1. ติดตั้ง Dependencies
npm install

# 2. รันโหมด Development
npm run dev

# 3. สร้าง Production Build
npm run build
```

---

## 📁 โครงสร้างโปรเจกต์ (Project Structure)

```text
futsal-report/
├── src/
│   ├── app/
│   │   ├── admin/
│   │   │   ├── dashboard/page.tsx   # หน้าระบบจัดการผลการแข่งขันสำหรับแอดมิน
│   │   │   └── page.tsx             # หน้าเข้าสู่ระบบแอดมิน (PIN / Email)
│   │   ├── globals.css              # สไตล์ CSS และแอนิเมชัน Interactive
│   │   ├── layout.tsx               # โครงสร้าง Layout หลัก + Header + Footer
│   │   └── page.tsx                 # หน้าแรกสำหรับผู้ชมทั่วไป (7 Sectors)
│   ├── components/
│   │   ├── ViewController.tsx       # แถบควบคุมมุมมองและสัดส่วนหน้าจอ
│   │   └── VisitorCounter.tsx       # ตัวนับยอดผู้เข้าชมสด Real-time
│   ├── data/
│   │   └── tournament_data.json     # ฐานข้อมูลโปรแกรมแข่งขัน 6 รุ่น (192 แมตช์)
│   └── lib/
│       └── firebase.ts              # การตั้งค่าเชื่อมต่อ Firebase App, Auth, Firestore
├── firebase.json                    # การตั้งค่า Firebase Hosting & Rules
├── firestore.rules                  # Security Rules สำหรับความปลอดภัย
└── package.json
```
