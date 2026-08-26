const { initializeApp } = require("firebase/app");
const { getAuth, signInWithEmailAndPassword, signOut } = require("firebase/auth");
const { getFirestore, doc, setDoc, getDoc } = require("firebase/firestore");

const firebaseConfig = {
  apiKey: "AIzaSyA5bsKVNbV0G6u7GLp6wGDLfAfuwknoSZ8",
  authDomain: "futsul-dpe-2569.firebaseapp.com",
  projectId: "futsul-dpe-2569",
  storageBucket: "futsul-dpe-2569.firebasestorage.app",
  messagingSenderId: "965832280562",
  appId: "1:965832280562:web:f878cd2440c17e4f86436b",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app, "default");

async function auditAdminToGuest() {
  console.log("==================================================================");
  console.log("🔍 AUDIT: การกรอกข้อมูลจาก Admin -> Guest/ผู้ชมทั่วไป เห็นหรือไม่?");
  console.log("==================================================================\n");

  // Step 1: Check current state as Guest
  console.log("1️⃣ ตรวจสอบข้อมูลปัจจุบันในมุมมอง Guest (ไม่มีการ Login)...");
  let guestBefore = await getDoc(doc(db, "tournaments", "futsal_tournament_2569"));
  if (!guestBefore.exists()) {
    console.error("❌ Guest ไม่สามารถเข้าถึง Document ได้ (ไม่พบข้อมูล)");
    return;
  }
  console.log("   ✅ Guest อ่านข้อมูลจาก Cloud ได้สำเร็จ 100%");
  console.log(`   🕒 ข้อมูลอัปเดตล่าสุด: ${guestBefore.data().updatedAtTime || "ไม่มี"} โดย ${guestBefore.data().updatedBy || "ไม่ระบุ"}`);

  // Step 2: Admin signs in
  console.log("\n2️⃣ Admin เข้าสู่ระบบ (admindpe2026@gmail.com)...");
  const userCred = await signInWithEmailAndPassword(auth, "admindpe2026@gmail.com", "dpe@122112");
  console.log(`   ✅ Admin เข้าสู่ระบบสำเร็จ (UID: ${userCred.user.uid})`);

  // Step 3: Admin enters match result & scorer event
  console.log("\n3️⃣ จำลอง Admin กรอกผลการแข่งขัน...");
  const currentData = (await getDoc(doc(db, "tournaments", "futsal_tournament_2569"))).data();
  const testCategory = "ก_U18";
  const testMatch = currentData.fixtures[testCategory][0]; // คู่ที่ 1
  
  const testTime = new Date().toLocaleTimeString("th-TH");
  console.log(`   📝 กรอกผลคู่ที่ ${testMatch.matchNo}: ${testMatch.teamA} vs ${testMatch.teamB}`);
  
  // Update score & event
  testMatch.scoreA = 3;
  testMatch.scoreB = 1;
  testMatch.status = "จบการแข่งขัน";
  testMatch.events = [
    { id: "ev-1", type: "goal", team: "A", player: "นายสมชาย ยิงดี", minute: "12" },
    { id: "ev-2", type: "goal", team: "A", player: "นายสมชาย ยิงดี", minute: "25" },
    { id: "ev-3", type: "goal", team: "B", player: "นายธนา ว่องไว", minute: "30" },
    { id: "ev-4", type: "goal", team: "A", player: "นายอนุชา คล่องแคล่ว", minute: "38" }
  ];

  currentData.updatedAtISO = new Date().toISOString();
  currentData.updatedAtTime = testTime;
  currentData.updatedBy = "admindpe2026@gmail.com (Audit Bot)";

  await setDoc(doc(db, "tournaments", "futsal_tournament_2569"), currentData);
  console.log(`   ✅ Admin บันทึกข้อมูลขึ้น Cloud Firestore สำเร็จ [${testTime}]`);

  // Step 4: Admin signs out completely (Simulating unauthenticated Guest / Visitor)
  console.log("\n4️⃣ ออกจากระบบ Admin -> จำลองสถานะเป็น Guest / ผู้ชมทั่วไป...");
  await signOut(auth);
  console.log("   ✅ Logout เรียบร้อย (auth.currentUser = null)");

  // Step 5: Guest reads data from Cloud
  console.log("\n5️⃣ ผู้ชมทั่วไป (Guest) โหลดหน้าเว็บ และดึงข้อมูลจาก Cloud...");
  const guestAfter = await getDoc(doc(db, "tournaments", "futsal_tournament_2569"));
  const guestData = guestAfter.data();
  const guestMatch = guestData.fixtures[testCategory][0];

  console.log(`   📊 ตรวจสอบผลคู่ที่ 1 ในมุมมอง Guest:`);
  console.log(`      - สกอร์ที่ Guest เห็น: ${guestMatch.teamA} [${guestMatch.scoreA}] - [${guestMatch.scoreB}] ${guestMatch.teamB}`);
  console.log(`      - สถานะที่ Guest เห็น: ${guestMatch.status}`);
  console.log(`      - Events ที่ Guest เห็น: ${guestMatch.events?.length} รายการ`);
  console.log(`      - เวลาบันทึกล่าสุดที่ Guest เห็น: ${guestData.updatedAtTime}`);

  const isScoreMatched = guestMatch.scoreA === 3 && guestMatch.scoreB === 1;
  const isEventsMatched = guestMatch.events?.length === 4;
  const isTimeMatched = guestData.updatedAtTime === testTime;

  if (isScoreMatched && isEventsMatched && isTimeMatched) {
    console.log("\n==================================================================");
    console.log("🎉 ผลการ AUDIT: ผ่าน 100% (PASSED)");
    console.log("✨ ยืนยัน: ข้อมูลที่ Admin กรอก ผู้ชมทั่วไป (Guest) เห็นผลสดทันที!");
    console.log("==================================================================");
  } else {
    console.log("\n❌ ผลการ AUDIT: ไม่ตรงกัน");
  }

  // Step 6: Clean up test match back to clean state
  console.log("\n6️⃣ ล้างข้อมูลทดสอบกลับสู่สถานะเดิม...");
  await signInWithEmailAndPassword(auth, "admindpe2026@gmail.com", "dpe@122112");
  testMatch.scoreA = "";
  testMatch.scoreB = "";
  testMatch.status = "ยังไม่แข่งขัน";
  testMatch.events = [];
  currentData.updatedAtTime = new Date().toLocaleTimeString("th-TH");
  currentData.updatedBy = "admindpe2026@gmail.com";
  await setDoc(doc(db, "tournaments", "futsal_tournament_2569"), currentData);
  console.log("   ✅ รีเซ็ตข้อมูลกลับสู่สถานะพร้อมเริ่มการแข่งขันจริงเรียบร้อย");
}

auditAdminToGuest().then(() => process.exit(0)).catch(e => { console.error("Audit error:", e); process.exit(1); });
