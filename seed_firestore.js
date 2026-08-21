const { initializeApp } = require("firebase/app");
const { getAuth, signInWithEmailAndPassword } = require("firebase/auth");
const { getFirestore, doc, setDoc, getDoc } = require("firebase/firestore");
const fs = require("fs");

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

async function seedData() {
  console.log("1. Signing in as Admin...");
  await signInWithEmailAndPassword(auth, "admindpe2026@gmail.com", "dpe@2026");
  console.log("✅ Admin signed in.");

  console.log("2. Uploading tournament_data.json to Cloud Firestore (futsal_tournament_2569)...");
  const tournamentData = JSON.parse(fs.readFileSync('src/data/tournament_data.json', 'utf8'));
  tournamentData.updatedAtISO = new Date().toISOString();
  tournamentData.updatedAtTime = new Date().toLocaleTimeString('th-TH');
  tournamentData.updatedBy = "admindpe2026@gmail.com";

  await setDoc(doc(db, "tournaments", "futsal_tournament_2569"), tournamentData);
  console.log("✅ Tournament data uploaded to Cloud Firestore!");

  console.log("3. Initializing stats/site_stats...");
  const statsSnap = await getDoc(doc(db, "stats", "site_stats"));
  if (!statsSnap.exists()) {
    await setDoc(doc(db, "stats", "site_stats"), { views: 1234 });
    console.log("✅ stats/site_stats initialized with initial counter!");
  } else {
    console.log("✅ stats/site_stats already exists:", statsSnap.data());
  }

  console.log("\n4. Verifying Cloud Read...");
  const verify = await getDoc(doc(db, "tournaments", "futsal_tournament_2569"));
  console.log("Cloud doc exists:", verify.exists(), "Fixtures count:", Object.keys(verify.data().fixtures));
}

seedData().then(() => process.exit(0)).catch(e => { console.error("Seed error:", e); process.exit(1); });
