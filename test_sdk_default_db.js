const { initializeApp } = require("firebase/app");
const { getAuth, signInWithEmailAndPassword } = require("firebase/auth");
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
// Connect to database "default"
const db = getFirestore(app, "default");

async function testSDK() {
  console.log("1. Testing read public without auth...");
  try {
    const snap = await getDoc(doc(db, "tournaments", "test_auth_write"));
    console.log("Public read exists:", snap.exists(), snap.data());
  } catch (e) {
    console.error("Public read error:", e);
  }

  console.log("\n2. Testing Admin login and write...");
  try {
    const userCred = await signInWithEmailAndPassword(auth, "admindpe2026@gmail.com", "dpe@2026");
    console.log("Logged in user UID:", userCred.user.uid);

    await setDoc(doc(db, "tournaments", "test_auth_write"), {
      message: "SDK write test successful",
      time: new Date().toISOString()
    });
    console.log("✅ SDK write successful!");

    const check = await getDoc(doc(db, "tournaments", "test_auth_write"));
    console.log("✅ Verified document content:", check.data());
  } catch (e) {
    console.error("SDK write error:", e);
  }
}

testSDK().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
