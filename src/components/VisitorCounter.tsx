"use client";

import { useEffect, useState } from "react";
import { doc, updateDoc, increment, setDoc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";

const COUNTER_DOC = "site_stats";
const SESSION_KEY = "futsal_session_view_2569_v1";

export default function VisitorCounter() {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    const statsRef = doc(db, "stats", COUNTER_DOC);

    // 1. Increment view once per session
    try {
      const alreadyCounted = sessionStorage.getItem(SESSION_KEY);
      if (!alreadyCounted) {
        const today = new Date().toISOString().slice(0, 10);
        updateDoc(statsRef, {
          views: increment(1),
          todayViews: increment(1),
          todayDate: today,
          lastVisitedAt: new Date().toISOString(),
        }).catch(() => {
          // If doc doesn't exist yet, create initial document
          setDoc(statsRef, {
            views: 1,
            todayViews: 1,
            todayDate: today,
            lastVisitedAt: new Date().toISOString(),
          }).catch((err) => console.warn("Visitor counter init warning:", err));
        });
        sessionStorage.setItem(SESSION_KEY, "true");
      }
    } catch (e) {
      console.warn("Session storage access warning:", e);
    }

    // 2. Realtime listener for live visitor count
    const unsubscribe = onSnapshot(
      statsRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          const total = typeof data.views === "number" ? data.views : Number(data.views) || 1;
          setCount(total);
        }
      },
      (err) => {
        console.warn("Visitor counter listener warning:", err);
      }
    );

    return () => unsubscribe();
  }, []);

  if (count === null) {
    return <span style={{ color: "var(--accent-color)", fontWeight: "bold" }}>...</span>;
  }

  return (
    <span
      style={{
        color: "var(--accent-color)",
        fontWeight: 800,
        letterSpacing: "0.5px",
      }}
    >
      {count.toLocaleString("th-TH")}
    </span>
  );
}
