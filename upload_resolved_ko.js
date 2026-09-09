const { initializeApp } = require("firebase/app");
const { getAuth, signInWithEmailAndPassword } = require("firebase/auth");
const { getFirestore, doc, setDoc } = require("firebase/firestore");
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

const ADMIN_EMAIL = "admindpe2026@gmail.com";
const ADMIN_PASS  = "dpe@122112";

async function upload() {
  console.log("Signing in as admin...");
  await signInWithEmailAndPassword(auth, ADMIN_EMAIL, ADMIN_PASS);
  console.log("Signed in successfully.");

  const data = JSON.parse(fs.readFileSync("firestore_data_resolved.json", "utf8"));
  data.updatedAtISO = new Date().toISOString();
  data.updatedAtTime = new Date().toLocaleTimeString("th-TH");
  data.updatedBy = "Admin (Auto-resolved Knockout Teams)";

  console.log("Saving resolved tournament data to Firestore tournaments/futsal_tournament_2569...");
  await setDoc(doc(db, "tournaments", "futsal_tournament_2569"), data);
  console.log("✅ Successfully updated Cloud Firestore with resolved knockout teams!");
}

upload().then(() => process.exit(0)).catch(e => { console.error("Upload error:", e); process.exit(1); });
