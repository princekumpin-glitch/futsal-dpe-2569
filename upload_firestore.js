const { initializeApp } = require("firebase/app");
const { getAuth, signInWithEmailAndPassword } = require("firebase/auth");
const { getFirestore, doc, setDoc } = require("firebase/firestore");
const fs = require("fs");

// Extract config from src/lib/firebase.ts using regex
const firebaseFile = fs.readFileSync('src/lib/firebase.ts', 'utf8');
const configMatch = firebaseFile.match(/const firebaseConfig = (\{[\s\S]*?\});/);

if (!configMatch) {
    console.error("Could not find firebaseConfig");
    process.exit(1);
}

// Evaluate the config string to an object
const firebaseConfig = eval("(" + configMatch[1] + ")");

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const DATA_JSON = 'src/data/tournament_data.json';
const dataToSave = JSON.parse(fs.readFileSync(DATA_JSON, 'utf8'));

// The date we parse must be uploaded exactly as is
async function uploadToFirestore() {
    try {
        console.log("Signing in...");
        await signInWithEmailAndPassword(auth, "admindpe2026@gmail.com", "dpe@2026");
        console.log("Signed in successfully!");
        
        console.log("Uploading data to Firestore (futsal_tournament_2569)...");
        // Add timestamp to mimic admin save behavior
        dataToSave.updatedAtTime = new Date().toLocaleTimeString('th-TH');
        
        await setDoc(doc(db, "tournaments", "futsal_tournament_2569"), dataToSave);
        console.log("✅ Successfully updated Firestore data with exact dates!");
        process.exit(0);
    } catch (e) {
        console.error("Error uploading:", e);
        process.exit(1);
    }
}

uploadToFirestore();
