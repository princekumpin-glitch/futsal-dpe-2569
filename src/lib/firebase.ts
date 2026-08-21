import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "AIzaSyA5bsKVNbV0G6u7GLp6wGDLfAfuwknoSZ8",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "futsul-dpe-2569.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "futsul-dpe-2569",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "futsul-dpe-2569.firebasestorage.app",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "965832280562",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:965832280562:web:f878cd2440c17e4f86436b",
};

// Initialize Firebase safely
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
const auth = getAuth(app);
// Explicitly specify "default" database ID (Standard Firestore Native instance)
const db = getFirestore(app, "default");

export { app, auth, db };
