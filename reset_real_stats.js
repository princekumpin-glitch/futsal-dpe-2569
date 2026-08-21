const { initializeApp } = require("firebase/app");
const { getFirestore, doc, setDoc } = require("firebase/firestore");

const firebaseConfig = {
  apiKey: "AIzaSyA5bsKVNbV0G6u7GLp6wGDLfAfuwknoSZ8",
  authDomain: "futsul-dpe-2569.firebaseapp.com",
  projectId: "futsul-dpe-2569",
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app, "default");

async function resetStatsToReal() {
  const today = new Date().toISOString().slice(0, 10);
  const realStats = {
    views: 1,
    todayDate: today,
    todayViews: 1,
    updatedAt: new Date().toISOString(),
    initializedAt: new Date().toISOString(),
  };

  await setDoc(doc(db, "stats", "site_stats"), realStats);
  console.log("✅ stats/site_stats reset to real counting stats:", realStats);
}

resetStatsToReal().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
