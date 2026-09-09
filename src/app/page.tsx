"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { toPng } from "html-to-image";
import "./globals.css";
import initialTournamentData from "../data/tournament_data.json";
import { auth, db } from "../lib/firebase";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  User,
} from "firebase/auth";
import { doc, getDoc, setDoc, onSnapshot } from "firebase/firestore";




// Canva Studio Templates
const STUDIO_TEMPLATES = [
  {
    id: "official-white",
    name: "⚪ ขาวคลีน กรมพลศึกษา",
    desc: "สไตล์มินิมอลทางการ อ่านง่าย คมชัดสูงสุด",
    bg: "#FFFFFF",
    cardBg: "#F8FAFC",
    cardBorder: "#E2E8F0",
    headerBg: "#F1F5F9",
    primary: "#1B5E20",
    secondary: "#0F172A",
    subtext: "#64748B",
    accent: "#2E7D32",
    badgeBg: "#1B5E20",
    badgeText: "#FFFFFF",
    scoreBg: "#1B5E20",
    scoreText: "#FFFFFF",
  },
  {
    id: "emerald-dark",
    name: "🟢 เขียวมรกต พรีเมียม",
    desc: "ดุดัน ทันสมัย มีมิติ สไตล์แมตช์เดย์ระดับท็อป",
    bg: "radial-gradient(circle at 50% 15%, #152815 0%, #080f08 100%)",
    cardBg: "rgba(255, 255, 255, 0.05)",
    cardBorder: "rgba(102, 187, 106, 0.25)",
    headerBg: "rgba(27, 94, 32, 0.4)",
    primary: "#66BB6A",
    secondary: "#E8F5E9",
    subtext: "#A5D6A7",
    accent: "#66BB6A",
    badgeBg: "#66BB6A",
    badgeText: "#000000",
    scoreBg: "rgba(0, 0, 0, 0.6)",
    scoreText: "#66BB6A",
  },
  {
    id: "berry-sunset",
    name: "🌸 เบอร์รี่ โรส นีออน",
    desc: "โทนสีสดใส สำหรับถ้วย ข และสื่อโซเชียล",
    bg: "radial-gradient(circle at 50% 15%, #2d121e 0%, #11060c 100%)",
    cardBg: "rgba(255, 255, 255, 0.05)",
    cardBorder: "rgba(207, 65, 115, 0.25)",
    headerBg: "rgba(93, 49, 64, 0.4)",
    primary: "#CF4173",
    secondary: "#F6D8BD",
    subtext: "#F39399",
    accent: "#CF4173",
    badgeBg: "#CF4173",
    badgeText: "#FFFFFF",
    scoreBg: "rgba(0, 0, 0, 0.6)",
    scoreText: "#CF4173",
  },
  {
    id: "midnight-gold",
    name: "👑 มิดไนท์ โกลด์ แชมเปี้ยน",
    desc: "ดำตัดทอง หรูหรา สำหรับรอบชิงชนะเลิศ",
    bg: "radial-gradient(circle at 50% 15%, #1e1b10 0%, #0a0904 100%)",
    cardBg: "rgba(255, 255, 255, 0.04)",
    cardBorder: "rgba(245, 158, 11, 0.3)",
    headerBg: "rgba(245, 158, 11, 0.15)",
    primary: "#F59E0B",
    secondary: "#FEF3C7",
    subtext: "#FDE68A",
    accent: "#F59E0B",
    badgeBg: "#F59E0B",
    badgeText: "#000000",
    scoreBg: "rgba(0, 0, 0, 0.7)",
    scoreText: "#F59E0B",
  },
];

const LOCAL_STORAGE_KEY = "futsal_tournament_data_draft_v5";
const LOCAL_STORAGE_TIME_KEY = "futsal_tournament_last_saved_v5";
const FIRESTORE_DOC_PATH = "futsal_tournament_2569";

// 🏆 Helper function to dynamically resolve Knockout teams from group rankings and match winners
function resolveKnockoutFixtures(fixtures: any[], calculatedGroups: any[]) {
  if (!fixtures || !Array.isArray(fixtures)) return [];
  const groupRankings: Record<string, string[]> = {};

  if (Array.isArray(calculatedGroups)) {
    calculatedGroups.forEach(grp => {
      if (grp.teams && Array.isArray(grp.teams)) {
        groupRankings[grp.name] = grp.teams.map((t: any) => t.name);
      }
    });
  }

  const resolved = fixtures.map(f => ({ ...f }));
  const matchMap = new Map<number, any>();
  resolved.forEach(m => matchMap.set(m.matchNo, m));

  const resolveTeamName = (teamName: string) => {
    if (!teamName || typeof teamName !== "string") return teamName;
    const trimmed = teamName.trim();

    // Check group rank: e.g. "ที่ 1 สาย D", "ที่ 2 สาย A"
    const grpMatch = trimmed.match(/(?:ที่|อันดับ)?\s*([1-4])\s*(?:สาย|กลุ่ม)\s*([A-Z])/i);
    if (grpMatch) {
      const rankIdx = parseInt(grpMatch[1], 10) - 1;
      const grpLetter = grpMatch[2].toUpperCase();
      if (groupRankings[grpLetter] && groupRankings[grpLetter][rankIdx]) {
        return groupRankings[grpLetter][rankIdx];
      }
      return teamName;
    }

    // Check match winner: e.g. "ผู้ชนะคู่ที่ 25", "ทีมชนะคู่ที่ 31"
    const winMatch = trimmed.match(/(?:ผู้ชนะ|ทีมชนะ|ชนะ)\s*(?:คู่ที่|นัดที่)?\s*(\d+)/);
    if (winMatch) {
      const targetNo = parseInt(winMatch[1], 10);
      const target = matchMap.get(targetNo);
      if (target) {
        const isPlayed = target.status === "จบการแข่งขัน" || target.status === "finished" || target.status === "ชนะบาย" ||
          (target.scoreA !== "" && target.scoreA !== undefined && target.scoreA !== null &&
           target.scoreB !== "" && target.scoreB !== undefined && target.scoreB !== null && target.status !== "ยังไม่แข่งขัน");

        if (isPlayed) {
          const sA = Number(target.scoreA || 0);
          const sB = Number(target.scoreB || 0);
          const pA = target.penaltyA !== "" && target.penaltyA !== undefined && target.penaltyA !== null ? Number(target.penaltyA) : null;
          const pB = target.penaltyB !== "" && target.penaltyB !== undefined && target.penaltyB !== null ? Number(target.penaltyB) : null;

          if (pA !== null && pB !== null && pA !== pB) {
            return pA > pB ? target.teamA : target.teamB;
          }
          if (sA > sB) return target.teamA;
          if (sB > sA) return target.teamB;
        }
      }
      return teamName;
    }

    return teamName;
  };

  for (let pass = 0; pass < 3; pass++) {
    resolved.forEach(m => {
      m.teamA = resolveTeamName(m.teamA);
      m.teamB = resolveTeamName(m.teamB);
    });
  }

  return resolved;
}

export default function Home() {
  const [division, setDivision] = useState<"ก" | "ข">("ก");
  const [ageGroup, setAgeGroup] = useState<"U14" | "U16" | "U18">("U18");
  const [activeTab, setActiveTab] = useState<"matches" | "table" | "knockout" | "stats">("matches");
  const [selectedTeamHistory, setSelectedTeamHistory] = useState<string | null>(null);
  
  // Firebase Auth State
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  // Tournament Data State
  const [tournamentData, setTournamentData] = useState<any>(initialTournamentData);

  // Cloud & Auto Draft State
  const [cloudSyncStatus, setCloudSyncStatus] = useState<string>("🔄 กำลังเชื่อมต่อ Cloud...");
  const [lastSavedTime, setLastSavedTime] = useState<string>("");
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [hasLoadedDraft, setHasLoadedDraft] = useState(false);

  // 🏆 Calculate Top Scorers Dynamically
  const topScorers = useMemo(() => {
    const scorerMap: Record<string, { id: number, name: string, team: string, goals: number }> = {};
    let idCounter = 1;
    const currentKey = `${division}_${ageGroup}`;
    const fixtures = tournamentData?.fixtures?.[currentKey] || [];
    
    fixtures.forEach((match: any) => {
      if (match.events && Array.isArray(match.events)) {
        match.events.forEach((ev: any) => {
          if (ev.type === "goal" && ev.player && ev.player !== "-") {
            const teamName = ev.team === "A" ? match.teamA : match.teamB;
            const rawPlayer = ev.player.replace(/\s*\(ประตู\)/g, "").trim();
            const key = `${rawPlayer}-${teamName}`;
            if (!scorerMap[key]) {
              scorerMap[key] = { id: idCounter++, name: rawPlayer, team: teamName, goals: 0 };
            }
            scorerMap[key].goals += 1;
          }
        });
      }
    });
    return Object.values(scorerMap).sort((a, b) => b.goals - a.goals).slice(0, 8);
  }, [tournamentData, division, ageGroup]);

  // Dynamic Palettes for Main Web App (Clean White Base)
  const palette = useMemo(() => {
    if (division === "ก") {
      return {
        bgBase: "#FFFFFF",
        bgSubtle: "#F4F8F4",
        bgHeader: "#E8F5E9",
        lightest: "#E8F5E9",
        light: "#A5D6A7",
        main: "#2E7D32",
        dark: "#1B5E20",
        border: "#C8E6C9",
        cardBg: "#FFFFFF",
        textPrimary: "#0F172A",
        textSecondary: "#475569",
      };
    } else {
      return {
        bgBase: "#FFFFFF",
        bgSubtle: "#FDF5F7",
        bgHeader: "#FCE4EC",
        lightest: "#F6D8BD",
        light: "#F39399",
        main: "#CF4173",
        dark: "#5D3140",
        border: "#F8BBD0",
        cardBg: "#FFFFFF",
        textPrimary: "#0F172A",
        textSecondary: "#475569",
      };
    }
  }, [division]);

  // 1. Listen for Firebase Auth State Changes
  useEffect(() => {
    try {
      const unsubscribe = onAuthStateChanged(auth, (user) => {
        if (user) {
          setCurrentUser(user);
          setIsAdmin(true);
        } else {
          setCurrentUser(null);
          // Keep admin status controllable
        }
      });
      return () => unsubscribe();
    } catch (e) {
      console.warn("Firebase Auth listener not active in this context", e);
    }
  }, []);

  // 2. Realtime Cloud Firestore Sync & LocalStorage Fallback
  useEffect(() => {
    // Initial Local Draft Load
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      const savedTime = localStorage.getItem(LOCAL_STORAGE_TIME_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.fixtures && parsed.groups) {
          setTournamentData(parsed);
          setLastSavedTime(savedTime || "ก่อนหน้านี้");
          setHasLoadedDraft(true);
        }
      }
    } catch (e) {
      console.error("Local draft read failed", e);
    }

    // Subscribe to Firebase Firestore Live Cloud Data
    try {
      const docRef = doc(db, "tournaments", FIRESTORE_DOC_PATH);
      const unsubscribe = onSnapshot(
        docRef,
        (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data();
            if (data && data.fixtures && data.groups) {
              setTournamentData(data);
              setCloudSyncStatus("🟢 Cloud เชื่อมต่อสด (Realtime)");
              setLastSavedTime(data.updatedAtTime || "ล่าสุด");
            }
          } else {
            setCloudSyncStatus("☁️ พร้อมอัปโหลดขึ้น Cloud");
          }
        },
        (error) => {
          console.warn("Firestore listener fallback to local mode:", error.message);
          setCloudSyncStatus("💾 ทำงานในโหมด Local Draft (พร้อมขึ้น Cloud)");
        }
      );
      return () => unsubscribe();
    } catch (e) {
      setCloudSyncStatus("💾 ทำงานในโหมด Local Draft");
    }
  }, []);

  // 3. Background Auto Save to LocalStorage
  useEffect(() => {
    if (tournamentData && tournamentData !== initialTournamentData) {
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(tournamentData));
        const now = new Date();
        const timeStr = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}:${now.getSeconds().toString().padStart(2, "0")}`;
        localStorage.setItem(LOCAL_STORAGE_TIME_KEY, timeStr);
        setLastSavedTime(timeStr);
      } catch (e) {
        console.error("Auto draft save failed", e);
      }
    }
  }, [tournamentData]);

  // Handle Firebase Login
  const handleFirebaseLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthLoading(true);

    try {
      if (authMode === "login") {
        const userCredential = await signInWithEmailAndPassword(auth, authEmail, authPassword);
        setCurrentUser(userCredential.user);
        setIsAdmin(true);
        setIsAuthModalOpen(false);
        setSaveToast(`🎉 เข้าสู่ระบบ Admin สำเร็จ: ${userCredential.user.email}`);
        setTimeout(() => setSaveToast(null), 3500);
      } else {
        const userCredential = await createUserWithEmailAndPassword(auth, authEmail, authPassword);
        setCurrentUser(userCredential.user);
        setIsAdmin(true);
        setIsAuthModalOpen(false);
        setSaveToast(`🎉 สร้างบัญชี Admin สำเร็จ: ${userCredential.user.email}`);
        setTimeout(() => setSaveToast(null), 3500);
      }
    } catch (err: any) {
      console.error(err);
      if (err.code === "auth/user-not-found" || err.code === "auth/invalid-credential") {
        setAuthError("อีเมลหรือรหัสผ่านไม่ถูกต้อง หรือยังไม่มีบัญชีนี้ (ลองกด 'สร้างบัญชี Admin ใหม่')");
      } else if (err.code === "auth/email-already-in-use") {
        setAuthError("อีเมลนี้ถูกใช้งานแล้ว กรุณากดสลับไปที่ 'เข้าสู่ระบบ'");
      } else if (err.code === "auth/weak-password") {
        setAuthError("รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร");
      } else if (err.code === "auth/invalid-email") {
        setAuthError("รูปแบบอีเมลไม่ถูกต้อง");
      } else {
        setAuthError(err.message || "เกิดข้อผิดพลาดในการยืนยันตัวตน");
      }
    } finally {
      setAuthLoading(false);
    }
  };

  // Handle Firebase Logout
  const handleFirebaseLogout = async () => {
    try {
      await signOut(auth);
      setCurrentUser(null);
      setIsAdmin(false);
      setSaveToast("🔒 ออกจากระบบ Admin เรียบร้อยแล้ว");
      setTimeout(() => setSaveToast(null), 3000);
    } catch (e) {
      setIsAdmin(false);
    }
  };

  // Manual Save Results Button Handler (Saves to both Firestore Cloud and LocalStorage)
  const handleSaveResults = async (customMessage?: string) => {
    const now = new Date();
    const timeStr = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}:${now.getSeconds().toString().padStart(2, "0")}`;
    
    // Save to LocalStorage
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(tournamentData));
      localStorage.setItem(LOCAL_STORAGE_TIME_KEY, timeStr);
      setLastSavedTime(timeStr);
    } catch (e) {
      console.error(e);
    }

    // Save to Cloud Firestore
    try {
      const docRef = doc(db, "tournaments", FIRESTORE_DOC_PATH);
      await setDoc(docRef, {
        ...tournamentData,
        updatedAtISO: now.toISOString(),
        updatedAtTime: timeStr,
        updatedBy: currentUser?.email || "admin@futsal-dpe2569.com",
      });
      setCloudSyncStatus("🟢 ซิงค์ขึ้น Cloud เรียบร้อยแล้ว");
      setSaveToast(customMessage || "✅ บันทึกผลขึ้น Cloud และหน้าเว็บสำเร็จเรียบร้อยแล้ว!");
    } catch (cloudErr: any) {
      console.warn("Cloud save warning (saved locally):", cloudErr.message);
      setSaveToast(customMessage || "✅ บันทึกผลการแข่งขันสำเร็จ (Local & Draft)!");
    }

    setTimeout(() => setSaveToast(null), 3500);
  };

  // Export Backup JSON File
  const handleExportBackup = () => {
    try {
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(tournamentData, null, 2));
      const downloadAnchor = document.createElement("a");
      const dateStr = new Date().toISOString().slice(0, 10);
      downloadAnchor.setAttribute("href", dataStr);
      downloadAnchor.setAttribute("download", `Futsal_Backup_${dateStr}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      setSaveToast("📥 ดาวน์โหลดไฟล์สำรองข้อมูล JSON สำเร็จ!");
      setTimeout(() => setSaveToast(null), 3000);
    } catch (e) {
      alert("เกิดข้อผิดพลาดในการดาวน์โหลดไฟล์สำรอง");
    }
  };

  // Reset to Original Excel Data
  const handleResetData = async () => {
    if (window.confirm("คุณแน่ใจหรือไม่ว่าต้องการคืนค่าข้อมูลทั้งหมดกลับเป็นค่าเริ่มต้นตามไฟล์ Excel?")) {
      try {
        localStorage.removeItem(LOCAL_STORAGE_KEY);
        localStorage.removeItem(LOCAL_STORAGE_TIME_KEY);
        setTournamentData(initialTournamentData);
        setLastSavedTime("");
        setHasLoadedDraft(false);

        // Reset in Cloud Firestore as well
        try {
          const docRef = doc(db, "tournaments", FIRESTORE_DOC_PATH);
          await setDoc(docRef, {
            ...initialTournamentData,
            updatedAtISO: new Date().toISOString(),
            updatedAtTime: "คืนค่าตั้งต้น",
            updatedBy: currentUser?.email || "admin",
          });
        } catch (e) {
          // ignore
        }

        setSaveToast("🔄 คืนค่าข้อมูลเริ่มต้นเรียบร้อยแล้ว!");
        setTimeout(() => setSaveToast(null), 3000);
      } catch (e) {
        console.error(e);
      }
    }
  };

  // Active Key
  const currentKey = `${division}_${ageGroup}`;
  const currentFixtures: any[] = tournamentData.fixtures[currentKey] || [];
  const currentGroupsConfig: any[] = tournamentData.groups[currentKey] || [];

  // Dynamic Standings Calculation based on official group teams and match results
  const calculatedGroups = useMemo(() => {
    return currentGroupsConfig.map(group => {
      // 1. Check for custom manual standings override from Admin
      const overrideTable = tournamentData?.standingsOverrides?.[currentKey]?.[group.name];
      if (overrideTable && Array.isArray(overrideTable) && overrideTable.length > 0) {
        return {
          name: group.name,
          teams: overrideTable,
          isOverridden: true,
        };
      }

      // 2. Dynamic calculation from match fixtures
      const teamsStats = group.teams.map((teamName: string) => {
        let played = 0, won = 0, drawn = 0, lost = 0, gf = 0, ga = 0;

        currentFixtures.forEach(match => {
          // Only count matches that belong to this group stage
          const matchGrp = (match.group || "").trim();
          const isThisGroupMatch = matchGrp === group.name || matchGrp === `สาย ${group.name}` || matchGrp === `กลุ่ม ${group.name}`;
          if (!isThisGroupMatch) return;

          const isPlayedMatch = match.status === "จบการแข่งขัน" ||
                                match.status === "finished" ||
                                match.status === "ชนะบาย" ||
                                (match.scoreA !== undefined && match.scoreA !== null && match.scoreA !== "" && match.scoreB !== undefined && match.scoreB !== null && match.scoreB !== "" && match.status !== "ยังไม่แข่งขัน" && match.status !== "เลื่อนการแข่งขัน" && match.status !== "ยกเลิกการแข่งขัน") ||
                                (Number(match.scoreA) > 0 || Number(match.scoreB) > 0);
          if (!isPlayedMatch) return;
          if (match.teamA === teamName || match.teamB === teamName) {
            played++;
            const isA = match.teamA === teamName;
            const myScore = isA ? Number(match.scoreA || 0) : Number(match.scoreB || 0);
            const theirScore = isA ? Number(match.scoreB || 0) : Number(match.scoreA || 0);

            gf += myScore;
            ga += theirScore;
            if (myScore > theirScore) won++;
            else if (myScore === theirScore) drawn++;
            else lost++;
          }
        });

        const gd = gf - ga;
        const points = (won * 3) + drawn;

        return {
          id: teamName,
          name: teamName,
          played,
          won,
          drawn,
          lost,
          gf,
          ga,
          gd,
          points,
        };
      }).sort((a: any, b: any) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.gd !== a.gd) return b.gd - a.gd;
        if (b.gf !== a.gf) return b.gf - a.gf;
        return a.name.localeCompare(b.name);
      });

      return {
        name: group.name,
        teams: teamsStats,
      };
    });
  }, [currentGroupsConfig, currentFixtures, tournamentData, currentKey]);

  // 🏆 Dynamically resolve Knockout teams (Quarter Finals, Semi Finals, Final) from group standings and winners
  const resolvedFixtures = useMemo(() => {
    return resolveKnockoutFixtures(currentFixtures, calculatedGroups);
  }, [currentFixtures, calculatedGroups]);

  // Available Dates for Day-by-Day View
  const availableDates = useMemo(() => {
    const dates = Array.from(new Set(resolvedFixtures.map(f => f.date))).filter(Boolean);
    return dates;
  }, [resolvedFixtures]);

  const [selectedDateIndex, setSelectedDateIndex] = useState(0);
  const [showAllDates, setShowAllDates] = useState(false);

  // Keep date index within bounds when division/age changes
  useEffect(() => {
    setSelectedDateIndex(0);
  }, [division, ageGroup]);

  // Sync Division and Age Group attributes
  useEffect(() => {
    document.documentElement.setAttribute("data-division", division);
    document.documentElement.setAttribute("data-age", ageGroup);
  }, [division, ageGroup]);

  const selectedDate = availableDates[selectedDateIndex] || availableDates[0] || "";

  // Filter matches for the selected date (or all if toggled)
  const displayMatches = useMemo(() => {
    if (showAllDates) return resolvedFixtures;
    return resolvedFixtures.filter(f => f.date === selectedDate);
  }, [resolvedFixtures, selectedDate, showAllDates]);

  // Jump to "Today" handler
  const handleJumpToToday = () => {
    setShowAllDates(false);
    const today = new Date();
    const monthNames = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
    const dayStr = `${today.getDate()} ${monthNames[today.getMonth()]} 69`;
    const foundIdx = availableDates.findIndex(d => d.includes(dayStr) || d.includes(`${today.getDate()} ${monthNames[today.getMonth()]}`));
    if (foundIdx >= 0) {
      setSelectedDateIndex(foundIdx);
    } else {
      setSelectedDateIndex(0);
    }
  };

  // Modal State
  const [selectedMatch, setSelectedMatch] = useState<any>(null);

  // All unique team names for Admin dropdown
  const allKnownTeams = useMemo(() => {
    const teams = new Set<string>();
    currentGroupsConfig.forEach(g => g.teams.forEach((t: string) => teams.add(t)));
    resolvedFixtures.forEach(f => {
      if (f.teamA) teams.add(f.teamA);
      if (f.teamB) teams.add(f.teamB);
    });
    return Array.from(teams).sort();
  }, [currentGroupsConfig, resolvedFixtures]);

  // =========================================================================
  // CANVA-STYLE PATTERN GRAPHIC STUDIO (Auto-Proportion & Editable Match List)
  // =========================================================================
  const [isGraphicStudioOpen, setIsGraphicStudioOpen] = useState(false);
  const [studioActiveTab, setStudioActiveTab] = useState<"pattern" | "editor" | "template" | "text">("pattern");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("clean-corporate");
  const [posterAspect, setPosterAspect] = useState<"portrait" | "landscape" | "story">("portrait");
  
  // Match Pattern Count (1, 2, 4, 6, 8 คู่)
  const [patternMatchCount, setPatternMatchCount] = useState<number>(4);

  // Custom Typography & Content
  const [infoTitle, setInfoTitle] = useState("ผลการแข่งขันและโปรแกรมฟุตซอล");
  const [infoSubtitle, setInfoSubtitle] = useState("กีฬาระหว่างโรงเรียน กรมพลศึกษา ประจำปีการศึกษา 2569");
  const [infoVenue, setInfoVenue] = useState("ณ อาคารกีฬานิมิบุตร สนามกีฬาแห่งชาติ");
  const [infoCustomDate, setInfoCustomDate] = useState("");
  const [infoBadge, setInfoBadge] = useState("MATCHDAY REPORT");
  const [infoFooter, setInfoFooter] = useState("กรมพลศึกษา กระทรวงการท่องเที่ยวและกีฬา (DPE) • Futsal DPE Report 2569");

  // Editable Studio Match Slots
  const [customStudioMatches, setCustomStudioMatches] = useState<any[]>([]);

  // Initialize or re-sync Studio Matches from Current Date Fixtures
  const syncMatchesFromSchedule = useCallback(() => {
    const sourceMatches = displayMatches.length > 0 ? displayMatches : resolvedFixtures.slice(0, 8);
    const slots = [];
    for (let i = 0; i < 8; i++) {
      if (sourceMatches[i]) {
        slots.push({
          id: sourceMatches[i].id || i + 1,
          matchNo: sourceMatches[i].matchNo || i + 1,
          teamA: sourceMatches[i].teamA || "ทีม A",
          scoreA: sourceMatches[i].scoreA ?? 0,
          scoreB: sourceMatches[i].scoreB ?? 0,
          teamB: sourceMatches[i].teamB || "ทีม B",
          time: sourceMatches[i].time || "10:00",
          group: sourceMatches[i].group || "A",
          status: sourceMatches[i].status || "ยังไม่แข่งขัน",
        });
      } else {
        slots.push({
          id: i + 1,
          matchNo: i + 1,
          teamA: allKnownTeams[i % allKnownTeams.length] || `โรงเรียนตัวอย่าง ${i + 1}`,
          scoreA: 0,
          scoreB: 0,
          teamB: allKnownTeams[(i + 4) % allKnownTeams.length] || `โรงเรียนตัวอย่าง ${i + 2}`,
          time: `${9 + i}:00`,
          group: String.fromCharCode(65 + (i % 4)),
          status: "ยังไม่แข่งขัน",
        });
      }
    }
    setCustomStudioMatches(slots);
    setInfoCustomDate(selectedDate);
    setPatternMatchCount(Math.min(8, Math.max(1, sourceMatches.length || 6)));
  }, [displayMatches, resolvedFixtures, selectedDate, allKnownTeams]);

  // Sync on open
  useEffect(() => {
    if (isGraphicStudioOpen && customStudioMatches.length === 0) {
      syncMatchesFromSchedule();
    }
  }, [isGraphicStudioOpen, syncMatchesFromSchedule, customStudioMatches.length]);

  // Update specific field in studio match
  const updateStudioMatchField = (index: number, field: string, value: any) => {
    setCustomStudioMatches(prev => {
      const copy = [...prev];
      if (copy[index]) {
        copy[index] = { ...copy[index], [field]: value };
      }
      return copy;
    });
  };

  // Adjust score in studio match
  const adjustStudioMatchScore = (index: number, teamField: "scoreA" | "scoreB", delta: number) => {
    setCustomStudioMatches(prev => {
      const copy = [...prev];
      if (copy[index]) {
        const cur = Number(copy[index][teamField]) || 0;
        copy[index] = { ...copy[index], [teamField]: Math.max(0, cur + delta) };
      }
      return copy;
    });
  };

  // Current Template Style Object
  const currentTemplate = useMemo(() => {
    return STUDIO_TEMPLATES.find(t => t.id === selectedTemplateId) || STUDIO_TEMPLATES[0];
  }, [selectedTemplateId]);

  // Download Canvas Refs
  const canvaLivePosterRef = useRef<HTMLDivElement>(null);
  const tablePosterRef = useRef<HTMLDivElement>(null);


  // Overall Stats
  const allTeamsFlat = useMemo(() => calculatedGroups.flatMap(g => g.teams), [calculatedGroups]);
  const mostGoalsTeam = useMemo(() => {
    if (!allTeamsFlat.length) return null;
    return [...allTeamsFlat].sort((a, b) => b.gf - a.gf)[0];
  }, [allTeamsFlat]);

  const leastGoalsTeam = useMemo(() => {
    const active = allTeamsFlat.filter(t => t.played > 0);
    if (!active.length) return null;
    return [...active].sort((a, b) => a.ga - b.ga)[0];
  }, [allTeamsFlat]);

  // Selected Team History Data
  const selectedTeamStats = useMemo(() => {
    if (!selectedTeamHistory) return null;
    for (const group of calculatedGroups) {
      const found = group.teams.find((t: any) => t.name === selectedTeamHistory);
      if (found) {
        return {
          ...found,
          groupName: group.name,
        };
      }
    }
    return null;
  }, [selectedTeamHistory, calculatedGroups]);

  const selectedTeamMatches = useMemo(() => {
    if (!selectedTeamHistory) return [];
    return currentFixtures.filter(
      (m: any) => m.teamA === selectedTeamHistory || m.teamB === selectedTeamHistory
    );
  }, [selectedTeamHistory, currentFixtures]);

  // Update Match helper for Admin
  const updateMatch = (id: number, field: string, value: any) => {
    setTournamentData((prev: any) => {
      const updated = JSON.parse(JSON.stringify(prev));
      const fixtures = updated.fixtures[currentKey] || [];
      const matchIndex = fixtures.findIndex((m: any) => m.id === id);
      if (matchIndex >= 0) {
        fixtures[matchIndex][field] = value;
        // If score is edited, automatically mark status as 'จบการแข่งขัน' if it was 'ยังไม่แข่งขัน'
        if ((field === "scoreA" || field === "scoreB") && fixtures[matchIndex].status === "ยังไม่แข่งขัน") {
          fixtures[matchIndex].status = "จบการแข่งขัน";
        }
      }
      return updated;
    });
  };

  // Adjust score helper for Admin (+1 / -1)
  const adjustScore = (id: number, teamField: "scoreA" | "scoreB", delta: number) => {
    const match = currentFixtures.find(m => m.id === id);
    if (!match) return;
    const newScore = Math.max(0, (Number(match[teamField]) || 0) + delta);
    setTournamentData((prev: any) => {
      const updated = JSON.parse(JSON.stringify(prev));
      const fixtures = updated.fixtures[currentKey] || [];
      const matchIndex = fixtures.findIndex((m: any) => m.id === id);
      if (matchIndex >= 0) {
        fixtures[matchIndex][teamField] = newScore;
        if (fixtures[matchIndex].status === "ยังไม่แข่งขัน") {
          fixtures[matchIndex].status = "จบการแข่งขัน";
        }
      }
      return updated;
    });
  };

  // Update Group Team helper for Admin
  const updateGroupTeam = (groupIndex: number, teamIndex: number, newTeamName: string) => {
    setTournamentData((prev: any) => {
      const updated = JSON.parse(JSON.stringify(prev));
      const groups = updated.groups[currentKey] || [];
      if (groups[groupIndex] && groups[groupIndex].teams) {
        const oldTeam = groups[groupIndex].teams[teamIndex];
        groups[groupIndex].teams[teamIndex] = newTeamName;
        const fixtures = updated.fixtures[currentKey] || [];
        fixtures.forEach((f: any) => {
          if (f.teamA === oldTeam) f.teamA = newTeamName;
          if (f.teamB === oldTeam) f.teamB = newTeamName;
        });
      }
      return updated;
    });
  };

  // Export Table PNG (Admin Only)
  const downloadTableImage = useCallback(() => {
    if (!tablePosterRef.current) return;
    const btn = document.getElementById("download-table-btn");
    if (btn) btn.style.opacity = "0.5";
    toPng(tablePosterRef.current, {
      cacheBust: true,
      pixelRatio: 2,
      quality: 0.98,
      width: 1200,
      height: 1400,
      canvasWidth: 1200,
      canvasHeight: 1400,
      backgroundColor: "#FFFFFF",
    })
      .then((dataUrl) => {
        const link = document.createElement("a");
        link.download = `ตารางคะแนน-ถ้วย${division}-${ageGroup}.png`;
        link.href = dataUrl;
        link.click();
      })
      .catch((err) => {
        console.error(err);
        alert("เกิดข้อผิดพลาดในการบันทึกภาพตารางคะแนน");
      })
      .finally(() => {
        if (btn) btn.style.opacity = "1";
      });
  }, [tablePosterRef, division, ageGroup]);

  // Export Canva-Style Infographic Poster (Instant HD Download)
  const downloadCanvaPoster = useCallback(() => {
    if (!canvaLivePosterRef.current) return;
    const btn = document.getElementById("download-canva-poster-btn");
    if (btn) btn.style.opacity = "0.5";

    let width = 1080;
    let height = 1440;
    if (posterAspect === "landscape") {
      width = 1600;
      height = 900;
    } else if (posterAspect === "story") {
      width = 1080;
      height = 1920;
    }

    toPng(canvaLivePosterRef.current, {
      cacheBust: true,
      pixelRatio: 2,
      quality: 0.98,
      width: width,
      height: height,
      canvasWidth: width,
      canvasHeight: height,
    })
      .then((dataUrl) => {
        const link = document.createElement("a");
        const dateClean = (infoCustomDate || selectedDate || "info").replace(/\s+/g, "_").replace(/\./g, "");
        link.download = `Canva-Infographic-${patternMatchCount}คู่-${posterAspect}-${dateClean}-ถ้วย${division}-${ageGroup}.png`;
        link.href = dataUrl;
        link.click();
      })
      .catch((err) => {
        console.error(err);
        alert("เกิดข้อผิดพลาดในการบันทึกภาพ");
      })
      .finally(() => {
        if (btn) btn.style.opacity = "1";
      });
  }, [posterAspect, patternMatchCount, canvaLivePosterRef, infoCustomDate, selectedDate, division, ageGroup]);

  // Active matches displayed in the Canva Pattern Poster
  const activePosterMatches = useMemo(() => {
    return customStudioMatches.slice(0, patternMatchCount);
  }, [customStudioMatches, patternMatchCount]);

  // Proportional layout calculations based on match count (1, 2, 4, 6, 8)
  const layoutProportions = useMemo(() => {
    const count = activePosterMatches.length;
    if (count === 1) {
      return {
        cardPadding: "2.2rem 2rem",
        teamFontSize: "2.2rem",
        scoreFontSize: "3rem",
        scorePadding: "0.8rem 2.2rem",
        gap: "0rem",
        showDetails: true,
      };
    } else if (count === 2) {
      return {
        cardPadding: "1.8rem 2rem",
        teamFontSize: "1.8rem",
        scoreFontSize: "2.4rem",
        scorePadding: "0.6rem 1.8rem",
        gap: "1.8rem",
        showDetails: true,
      };
    } else if (count <= 4) {
      return {
        cardPadding: "1.2rem 1.8rem",
        teamFontSize: "1.45rem",
        scoreFontSize: "1.8rem",
        scorePadding: "0.45rem 1.4rem",
        gap: "1.2rem",
        showDetails: true,
      };
    } else if (count <= 6) {
      return {
        cardPadding: "0.85rem 1.4rem",
        teamFontSize: "1.25rem",
        scoreFontSize: "1.5rem",
        scorePadding: "0.35rem 1.1rem",
        gap: "0.85rem",
        showDetails: true,
      };
    } else {
      // 8 Matches
      return {
        cardPadding: "0.55rem 1.1rem",
        teamFontSize: "1.1rem",
        scoreFontSize: "1.3rem",
        scorePadding: "0.25rem 0.85rem",
        gap: "0.55rem",
        showDetails: true,
      };
    }
  }, [activePosterMatches.length]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.8rem", maxWidth: "1350px", margin: "0 auto", width: "100%", padding: "0.5rem 0.6rem" }}>
      
      {/* Toast Notification Alert */}
      {saveToast && (
        <div
          style={{
            position: "fixed",
            top: "20px",
            right: "20px",
            zIndex: 99999,
            background: "#0F172A",
            color: "#FFFFFF",
            padding: "0.8rem 1.4rem",
            borderRadius: "10px",
            border: "1.5px solid #10B981",
            boxShadow: "0 10px 25px rgba(0,0,0,0.3)",
            fontWeight: "900",
            fontSize: "0.88rem",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            animation: "fadeIn 0.3s ease-out",
          }}
        >
          {saveToast}
        </div>
      )}

      {/* Top Header Bar: [เลือกถ้วย] + [เลือกอายุ] + [สร้างภาพ Info Pattern แบบ Canva] + [Firebase Admin Mode] */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem", background: "#FFFFFF", padding: "0.5rem 0.8rem", borderRadius: "12px", border: `1px solid ${palette.border}`, boxShadow: "0 2px 8px rgba(0,0,0,0.03)" }}>
        
        {/* Left: Switchers & Canva Studio Button */}
        <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap", alignItems: "center" }}>
          
          {/* Division Switch */}
          <div style={{ display: "flex", gap: "0.2rem", background: "#F1F5F9", padding: "0.2rem", borderRadius: "8px", border: "1px solid #E2E8F0" }}>
            <button
              className="hover-scale"
              onClick={() => setDivision("ก")}
              style={{
                padding: "0.35rem 1rem",
                borderRadius: "6px",
                background: division === "ก" ? "#1B5E20" : "transparent",
                color: division === "ก" ? "#FFFFFF" : "#475569",
                fontWeight: "900",
                fontSize: "0.88rem",
                transition: "all 0.15s",
                boxShadow: division === "ก" ? "0 2px 6px rgba(27, 94, 32, 0.25)" : "none",
              }}
            >
              ถ้วย ก
            </button>
            <button
              className="hover-scale"
              onClick={() => setDivision("ข")}
              style={{
                padding: "0.35rem 1rem",
                borderRadius: "6px",
                background: division === "ข" ? "#5D3140" : "transparent",
                color: division === "ข" ? "#FFFFFF" : "#475569",
                fontWeight: "900",
                fontSize: "0.88rem",
                transition: "all 0.15s",
                boxShadow: division === "ข" ? "0 2px 6px rgba(93, 49, 64, 0.25)" : "none",
              }}
            >
              ถ้วย ข
            </button>
          </div>

          {/* Age Group Switch */}
          <div style={{ display: "flex", gap: "0.2rem", background: "#F1F5F9", padding: "0.2rem", borderRadius: "8px", border: "1px solid #E2E8F0" }}>
            {(["U14", "U16", "U18"] as const).map((age) => (
              <button
                key={age}
                className="hover-scale"
                onClick={() => setAgeGroup(age)}
                style={{
                  padding: "0.35rem 0.8rem",
                  borderRadius: "6px",
                  background: ageGroup === age ? palette.dark : "transparent",
                  color: ageGroup === age ? "#FFFFFF" : "#64748B",
                  fontWeight: "bold",
                  fontSize: "0.82rem",
                  transition: "all 0.15s",
                }}
              >
                {age === "U14" ? "14 ปี" : age === "U16" ? "16 ปี" : "18 ปี"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Navigation Tabs (เอาคำว่าคู่ออก) */}
      <div style={{ display: "flex", gap: "0.35rem", background: "#FFFFFF", padding: "0.35rem", borderRadius: "10px", border: `1px solid ${palette.border}`, overflowX: "auto" }}>
        {[
          { id: "matches", label: "⚽ โปรแกรมการแข่งขัน", badge: `${displayMatches.length}` },
          { id: "table", label: "📊 ตารางคะแนน", badge: `${calculatedGroups.length} สาย` },
          { id: "knockout", label: "🏆 รอบน็อคเอาท์", badge: "16 ทีม" },
          { id: "stats", label: "🔥 สถิติ & ดาวซัลโว", badge: "Top 8" },
        ].map((tab) => (
          <button
            key={tab.id}
            className="hover-scale"
            onClick={() => setActiveTab(tab.id as any)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.35rem",
              padding: "0.45rem 1rem",
              borderRadius: "8px",
              background: activeTab === tab.id ? palette.bgHeader : "transparent",
              color: activeTab === tab.id ? palette.dark : "#64748B",
              fontWeight: activeTab === tab.id ? "900" : "600",
              fontSize: "0.88rem",
              whiteSpace: "nowrap",
              transition: "all 0.15s",
              border: activeTab === tab.id ? `1px solid ${palette.border}` : "1px solid transparent",
            }}
          >
            <span>{tab.label}</span>
            <span
              style={{
                fontSize: "0.68rem",
                padding: "0.08rem 0.4rem",
                borderRadius: "10px",
                background: activeTab === tab.id ? palette.dark : "#E2E8F0",
                color: activeTab === tab.id ? "#FFFFFF" : "#475569",
                fontWeight: "bold",
              }}
            >
              {tab.badge}
            </span>
          </button>
        ))}
      </div>

      {/* Main Content Area */}
      <div style={{ minHeight: "500px" }}>
        
        {/* ======================================================== */}
        {/* 1. MATCHES TAB (Clean White Cards + Fast Score Entry)     */}
        {/* ======================================================== */}
        {activeTab === "matches" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
            
            {/* Day Navigation Bar */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                background: "#FFFFFF",
                padding: "0.5rem 0.85rem",
                borderRadius: "10px",
                border: `1px solid ${palette.border}`,
                boxShadow: "0 2px 6px rgba(0,0,0,0.02)",
                flexWrap: "wrap",
                gap: "0.5rem",
              }}
            >
              {/* Prev / Today / Next Navigation */}
              <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", flexWrap: "wrap" }}>
                {/* Prev Day Button */}
                <button
                  disabled={selectedDateIndex <= 0 || showAllDates}
                  onClick={() => setSelectedDateIndex(prev => Math.max(0, prev - 1))}
                  className="hover-scale"
                  style={{
                    padding: "0.32rem 0.65rem",
                    borderRadius: "6px",
                    background: selectedDateIndex > 0 && !showAllDates ? "#F1F5F9" : "#F8FAFC",
                    color: selectedDateIndex > 0 && !showAllDates ? "#0F172A" : "#94A3B8",
                    opacity: selectedDateIndex > 0 && !showAllDates ? 1 : 0.4,
                    cursor: selectedDateIndex > 0 && !showAllDates ? "pointer" : "not-allowed",
                    fontWeight: "bold",
                    fontSize: "0.78rem",
                    border: "1px solid #E2E8F0",
                  }}
                >
                  ◀ ย้อนหลัง
                </button>

                {/* วันนี้ (Today) Button */}
                <button
                  onClick={handleJumpToToday}
                  className="hover-scale"
                  style={{
                    padding: "0.32rem 0.75rem",
                    borderRadius: "6px",
                    background: palette.bgHeader,
                    color: palette.dark,
                    fontWeight: "900",
                    fontSize: "0.78rem",
                    border: `1px solid ${palette.border}`,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.25rem",
                  }}
                >
                  <span>🌟</span>
                  <span>วันนี้</span>
                </button>

                {/* Date Dropdown */}
                <div style={{ display: "flex", alignItems: "center", gap: "0.25rem" }}>
                  <span style={{ fontSize: "0.9rem" }}>📅</span>
                  <select
                    disabled={showAllDates}
                    value={selectedDateIndex}
                    onChange={(e) => setSelectedDateIndex(Number(e.target.value))}
                    style={{
                      padding: "0.32rem 0.55rem",
                      borderRadius: "6px",
                      background: "#FFFFFF",
                      color: palette.dark,
                      border: `1.5px solid ${palette.dark}`,
                      fontWeight: "800",
                      fontSize: "0.82rem",
                      cursor: "pointer",
                      outline: "none",
                    }}
                  >
                    {availableDates.map((date, idx) => {
                      const count = currentFixtures.filter(f => f.date === date).length;
                      return (
                        <option key={date} value={idx}>
                          {date} ({count})
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* Next Day Button */}
                <button
                  disabled={selectedDateIndex >= availableDates.length - 1 || showAllDates}
                  onClick={() => setSelectedDateIndex(prev => Math.min(availableDates.length - 1, prev + 1))}
                  className="hover-scale"
                  style={{
                    padding: "0.32rem 0.65rem",
                    borderRadius: "6px",
                    background: selectedDateIndex < availableDates.length - 1 && !showAllDates ? "#F1F5F9" : "#F8FAFC",
                    color: selectedDateIndex < availableDates.length - 1 && !showAllDates ? "#0F172A" : "#94A3B8",
                    opacity: selectedDateIndex < availableDates.length - 1 && !showAllDates ? 1 : 0.4,
                    cursor: selectedDateIndex < availableDates.length - 1 && !showAllDates ? "pointer" : "not-allowed",
                    fontWeight: "bold",
                    fontSize: "0.78rem",
                    border: "1px solid #E2E8F0",
                  }}
                >
                  ถัดไป ▶
                </button>

                {/* View All Toggle */}
                <button
                  onClick={() => setShowAllDates(!showAllDates)}
                  style={{
                    padding: "0.28rem 0.6rem",
                    borderRadius: "6px",
                    background: showAllDates ? palette.dark : "transparent",
                    color: showAllDates ? "#FFFFFF" : "#64748B",
                    fontSize: "0.72rem",
                    fontWeight: "bold",
                    border: `1px dashed ${palette.border}`,
                    cursor: "pointer",
                  }}
                >
                  {showAllDates ? "✓ ทุกวัน" : "ดูทุกวัน"}
                </button>
              </div>

              {/* Day Label */}
              <div style={{ fontSize: "0.78rem", color: "#475569", fontWeight: "600" }}>
                {showAllDates ? `ทั้งหมด ${currentFixtures.length} นัด` : `วันที่ ${selectedDate}`}
              </div>
            </div>

            {/* Quick Date Pills */}
            {!showAllDates && (
              <div style={{ display: "flex", gap: "0.3rem", overflowX: "auto", paddingBottom: "0.1rem" }}>
                {availableDates.map((date, idx) => (
                  <button
                    key={date}
                    onClick={() => setSelectedDateIndex(idx)}
                    style={{
                      padding: "0.2rem 0.6rem",
                      borderRadius: "10px",
                      background: selectedDateIndex === idx ? palette.dark : "#FFFFFF",
                      color: selectedDateIndex === idx ? "#FFFFFF" : "#475569",
                      fontWeight: selectedDateIndex === idx ? "bold" : "normal",
                      fontSize: "0.72rem",
                      whiteSpace: "nowrap",
                      border: `1px solid ${selectedDateIndex === idx ? palette.dark : "#E2E8F0"}`,
                      cursor: "pointer",
                      transition: "all 0.15s",
                    }}
                  >
                    {date}
                  </button>
                ))}
              </div>
            )}

            {/* Match List (Clean White Cards) */}
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              {displayMatches.length === 0 ? (
                <div style={{ textAlign: "center", padding: "2.5rem", background: "#FFFFFF", borderRadius: "10px", color: "#64748B", fontSize: "0.85rem", border: "1px solid #E2E8F0" }}>
                  ไม่มีโปรแกรมการแข่งขันในวันที่เลือก
                </div>
              ) : (
                displayMatches.map((match: any) => {
                  const isFinished = match.status === "จบการแข่งขัน";
                  const isLive = match.status.includes("Live") || match.status.includes("กำลัง");
                  const isPlayed = isFinished || isLive || Number(match.scoreA) > 0 || Number(match.scoreB) > 0 || (match.scoreA !== undefined && match.scoreA !== null && match.scoreA !== "" && match.status !== "ยังไม่แข่งขัน");
                  const isWinA = isPlayed && Number(match.scoreA) > Number(match.scoreB);
                  const isWinB = isPlayed && Number(match.scoreB) > Number(match.scoreA);

                  return (
                    <div
                      key={match.id}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        background: "#FFFFFF",
                        borderRadius: "10px",
                        border: isLive ? "1.5px solid #DC2626" : `1px solid ${palette.border}`,
                        padding: "0.55rem 0.9rem",
                        gap: "0.35rem",
                        boxShadow: "0 2px 6px rgba(0,0,0,0.02)",
                        transition: "all 0.15s",
                      }}
                    >
                      {/* Match Row */}
                      <div
                        onClick={() => { if (!isAdmin) setSelectedMatch(match); }}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          cursor: isAdmin ? "default" : "pointer",
                          gap: "0.6rem",
                        }}
                      >
                        {/* Time, Group & Venue */}
                        <div style={{ width: "100px", display: "flex", flexDirection: "column" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "0.2rem", flexWrap: "wrap" }}>
                            <span style={{ fontSize: "0.65rem", background: "#F1F5F9", padding: "0.02rem 0.25rem", borderRadius: "3px", color: "#475569", fontWeight: "bold" }}>
                              #{match.matchNo || match.id}
                            </span>
                            {match.group && (
                              <span style={{ fontSize: "0.68rem", color: palette.dark, fontWeight: "900" }}>
                                สาย {match.group}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: "0.85rem", fontWeight: "900", color: "#0F172A" }}>
                            {match.time}
                          </div>
                          {match.venue && (
                            <div style={{ fontSize: "0.64rem", color: "#64748B", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "95px" }}>
                              📍 {match.venue}
                            </div>
                          )}
                        </div>

                        {/* Middle: Teams & Scores */}
                        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: "0.6rem" }}>
                          {/* Team A */}
                          <div style={{ flex: 1, textAlign: "right", fontWeight: isWinA ? "900" : "600", fontSize: "0.9rem", color: isWinA ? palette.dark : "#0F172A", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {match.teamA}
                          </div>

                          {/* Score / VS Badge */}
                          <div
                            style={{
                              padding: "0.15rem 0.65rem",
                              background: isLive ? "#FEE2E2" : isPlayed ? palette.bgHeader : "#F1F5F9",
                              borderRadius: "6px",
                              fontSize: isPlayed ? "0.98rem" : "0.75rem",
                              fontWeight: "900",
                              color: isLive ? "#DC2626" : isPlayed ? palette.dark : "#64748B",
                              minWidth: "62px",
                              textAlign: "center",
                              border: isLive ? "1px solid #F87171" : `1px solid ${palette.border}`,
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                            }}
                          >
                            <span>{isPlayed ? `${match.scoreA ?? 0} - ${match.scoreB ?? 0}` : "VS"}</span>
                            {match.penaltyA !== undefined && match.penaltyA !== null && match.penaltyA !== "" && match.penaltyB !== undefined && match.penaltyB !== null && match.penaltyB !== "" && (
                              <span style={{ fontSize: "0.62rem", color: "#D97706", fontWeight: "800", marginTop: "1px" }}>
                                (จุดโทษ {match.penaltyA}-{match.penaltyB})
                              </span>
                            )}
                          </div>

                          {/* Team B */}
                          <div style={{ flex: 1, textAlign: "left", fontWeight: isWinB ? "900" : "600", fontSize: "0.9rem", color: isWinB ? palette.dark : "#0F172A", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {match.teamB}
                          </div>
                        </div>

                        {/* Right: Status Pill */}
                        <div style={{ width: "85px", textAlign: "right" }}>
                          {(() => {
                            const isPostponed = match.status === "เลื่อนการแข่งขัน";
                            const isCancelled = match.status === "ยกเลิกการแข่งขัน";
                            const isWalkover  = match.status === "ชนะบาย";
                            const isHT        = match.status === "พักครึ่ง";
                            const bg = isLive ? "#FEE2E2" : isHT ? "#FEF3C7" : isPostponed ? "#FEF3C7" : isCancelled ? "#FEE2E2" : isWalkover ? "#E0E7FF" : isPlayed ? palette.bgHeader : "#F1F5F9";
                            const fg = isLive ? "#DC2626" : isHT ? "#B45309" : isPostponed ? "#D97706" : isCancelled ? "#DC2626" : isWalkover ? "#4338CA" : isPlayed ? palette.dark : "#64748B";
                            const borderCol = isLive ? "#F87171" : isHT ? "#FCD34D" : isPostponed ? "#FCD34D" : isCancelled ? "#FCA5A5" : isWalkover ? "#A5B4FC" : palette.border;

                            return (
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "0.2rem",
                                  fontSize: "0.68rem",
                                  fontWeight: "bold",
                                  padding: "0.12rem 0.4rem",
                                  borderRadius: "4px",
                                  background: bg,
                                  color: fg,
                                  border: `1px solid ${borderCol}`,
                                }}
                              >
                                {isLive && <span style={{ width: "4px", height: "4px", borderRadius: "50%", background: "#DC2626", animation: "pulse 1.5s infinite" }} />}
                                {match.status}
                              </span>
                            );
                          })()}
                        </div>
                      </div>

                      {/* ADMIN EASY SCORE INPUT BAR */}
                      {isAdmin && (
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            flexWrap: "wrap",
                            gap: "0.4rem",
                            background: "#F8FAFC",
                            padding: "0.4rem 0.65rem",
                            borderRadius: "6px",
                            borderTop: `1px solid ${palette.border}`,
                          }}
                        >
                          {/* Team A Select & Quick Score Stepper */}
                          <div style={{ display: "flex", alignItems: "center", gap: "0.25rem", flex: 1, minWidth: "180px" }}>
                            <select
                              value={match.teamA}
                              onChange={(e) => updateMatch(match.id, "teamA", e.target.value)}
                              style={{ flex: 1, padding: "0.2rem 0.4rem", background: "#FFFFFF", color: "#0F172A", border: "1px solid #CBD5E1", borderRadius: "4px", fontSize: "0.72rem" }}
                            >
                              {allKnownTeams.map(t => <option key={t} value={t}>{t}</option>)}
                            </select>
                            <button onClick={() => adjustScore(match.id, "scoreA", -1)} style={{ width: "22px", height: "22px", background: "#E2E8F0", color: "#0F172A", borderRadius: "4px", fontSize: "0.8rem", fontWeight: "bold" }}>-</button>
                            <input
                              type="number"
                              value={match.scoreA}
                              onChange={(e) => updateMatch(match.id, "scoreA", Number(e.target.value))}
                              style={{ width: "32px", height: "22px", textAlign: "center", background: "#FFFFFF", color: palette.dark, border: `1.5px solid ${palette.dark}`, borderRadius: "4px", fontWeight: "900", fontSize: "0.85rem" }}
                            />
                            <button onClick={() => adjustScore(match.id, "scoreA", 1)} style={{ width: "22px", height: "22px", background: "#E2E8F0", color: "#0F172A", borderRadius: "4px", fontSize: "0.8rem", fontWeight: "bold" }}>+</button>
                          </div>

                          {/* Quick 1-Tap Status Toggles */}
                          <div style={{ display: "flex", gap: "0.2rem" }}>
                            <button
                              onClick={() => updateMatch(match.id, "status", "ยังไม่แข่งขัน")}
                              style={{ padding: "0.15rem 0.45rem", borderRadius: "4px", fontSize: "0.68rem", background: match.status === "ยังไม่แข่งขัน" ? "#64748B" : "#FFFFFF", color: match.status === "ยังไม่แข่งขัน" ? "#FFFFFF" : "#64748B", border: "1px solid #CBD5E1" }}
                            >
                              ⏳ รอแข่ง
                            </button>
                            <button
                              onClick={() => updateMatch(match.id, "status", "กำลังแข่งขัน (Live)")}
                              style={{ padding: "0.15rem 0.45rem", borderRadius: "4px", fontSize: "0.68rem", background: match.status.includes("Live") ? "#DC2626" : "#FFFFFF", color: match.status.includes("Live") ? "#FFFFFF" : "#DC2626", border: "1px solid #DC2626" }}
                            >
                              🔴 Live
                            </button>
                            <button
                              onClick={() => updateMatch(match.id, "status", "จบการแข่งขัน")}
                              style={{ padding: "0.15rem 0.45rem", borderRadius: "4px", fontSize: "0.68rem", background: match.status === "จบการแข่งขัน" ? palette.dark : "#FFFFFF", color: match.status === "จบการแข่งขัน" ? "#FFFFFF" : palette.dark, border: `1px solid ${palette.dark}`, fontWeight: "bold" }}
                            >
                              ✅ จบเกม
                            </button>
                          </div>

                          {/* Team B Select & Quick Score Stepper */}
                          <div style={{ display: "flex", alignItems: "center", gap: "0.25rem", flex: 1, minWidth: "180px", justifyContent: "flex-end" }}>
                            <button onClick={() => adjustScore(match.id, "scoreB", -1)} style={{ width: "22px", height: "22px", background: "#E2E8F0", color: "#0F172A", borderRadius: "4px", fontSize: "0.8rem", fontWeight: "bold" }}>-</button>
                            <input
                              type="number"
                              value={match.scoreB}
                              onChange={(e) => updateMatch(match.id, "scoreB", Number(e.target.value))}
                              style={{ width: "32px", height: "22px", textAlign: "center", background: "#FFFFFF", color: palette.dark, border: `1.5px solid ${palette.dark}`, borderRadius: "4px", fontWeight: "900", fontSize: "0.85rem" }}
                            />
                            <button onClick={() => adjustScore(match.id, "scoreB", 1)} style={{ width: "22px", height: "22px", background: "#E2E8F0", color: "#0F172A", borderRadius: "4px", fontSize: "0.8rem", fontWeight: "bold" }}>+</button>
                            <select
                              value={match.teamB}
                              onChange={(e) => updateMatch(match.id, "teamB", e.target.value)}
                              style={{ flex: 1, padding: "0.2rem 0.4rem", background: "#FFFFFF", color: "#0F172A", border: "1px solid #CBD5E1", borderRadius: "4px", fontSize: "0.72rem" }}
                            >
                              {allKnownTeams.map(t => <option key={t} value={t}>{t}</option>)}
                            </select>

                            {/* Quick Save Single Match Button */}
                            <button
                              onClick={() => handleSaveResults(`✅ บันทึกผลคู่ ${match.teamA} VS ${match.teamB} สำเร็จ!`)}
                              style={{
                                padding: "0.2rem 0.5rem",
                                background: palette.dark,
                                color: "#fff",
                                borderRadius: "4px",
                                fontSize: "0.72rem",
                                fontWeight: "bold",
                                border: "none",
                                cursor: "pointer",
                                marginLeft: "0.2rem",
                              }}
                              title="บันทึกผลคู่นี้ขึ้น Cloud ทันที"
                            >
                              💾 บันทึก
                            </button>
                          </div>
                        </div>
                      )}

                    </div>
                  );
                })
              )}
            </div>

          </div>
        )}

        {/* ======================================================== */}
        {/* 2. LEAGUE TABLE TAB (Clean White Minimalist Tables)      */}
        {/* ======================================================== */}
        {activeTab === "table" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.8rem" }}>
            
            {/* Header & Export Button (Admin Only) */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1.15rem", color: "#0F172A", fontWeight: "800", display: "flex", alignItems: "center", gap: "0.4rem" }}>
                  <span>ตารางคะแนน</span>
                  <span style={{ fontSize: "0.78rem", color: palette.dark, fontWeight: "bold" }}>
                    • ถ้วย {division} รุ่น {ageGroup === "U14" ? "14 ปี" : ageGroup === "U16" ? "16 ปี" : "18 ปี"} ({calculatedGroups.length} สาย)
                  </span>
                </h2>
              </div>

              {/* Admin Save Image Button */}
              {isAdmin && (
                <button
                  id="download-table-btn"
                  onClick={downloadTableImage}
                  className="hover-scale"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.3rem",
                    padding: "0.35rem 0.85rem",
                    background: palette.dark,
                    color: "#FFFFFF",
                    border: "none",
                    borderRadius: "6px",
                    fontWeight: "bold",
                    fontSize: "0.78rem",
                    cursor: "pointer",
                    boxShadow: "0 2px 6px rgba(0,0,0,0.1)",
                  }}
                >
                  <span>📸</span>
                  <span>บันทึกภาพตารางคะแนน (HD)</span>
                </button>
              )}
            </div>

            {/* Score Tables List (1 กลุ่มต่อ 1 แถว พื้นหลังสีขาว เห็นชื่อเต็มๆ) */}
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              {calculatedGroups.map((group, groupIdx) => (
                <div
                  key={group.name}
                  style={{
                    background: "#FFFFFF",
                    borderRadius: "10px",
                    border: `1px solid ${palette.border}`,
                    padding: "0.85rem 1.1rem",
                    display: "flex",
                    flexDirection: "column",
                    boxShadow: "0 2px 8px rgba(0,0,0,0.02)",
                  }}
                >
                  {/* Minimal Group Header */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem", paddingBottom: "0.35rem", borderBottom: `1px solid ${palette.border}` }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <span style={{ fontWeight: "900", fontSize: "0.95rem", color: palette.dark, background: palette.bgHeader, padding: "0.15rem 0.55rem", borderRadius: "6px" }}>
                        สาย {group.name}
                      </span>
                      <span style={{ fontSize: "0.78rem", color: "#64748B" }}>
                        ({division === "ก" ? "ประเภท ก" : "ประเภท ข"})
                      </span>
                    </div>
                    <span style={{ fontSize: "0.72rem", color: "#64748B" }}>
                      {group.teams.length} ทีม
                    </span>
                  </div>

                  {/* Clean Minimal Table with Full Width & No Team Truncation */}
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "center", fontSize: "0.82rem" }}>
                      <thead>
                        <tr style={{ color: "#64748B", background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", height: "30px", fontSize: "0.75rem" }}>
                          <th style={{ width: "35px", textAlign: "left", paddingLeft: "6px" }}>#</th>
                          <th style={{ textAlign: "left", paddingLeft: "6px" }}>ชื่อทีม / โรงเรียน</th>
                          <th style={{ width: "45px" }} title="จำนวนนัดที่แข่ง">แข่ง (P)</th>
                          <th style={{ width: "42px" }} title="ชนะ">ชนะ (W)</th>
                          <th style={{ width: "42px" }} title="เสมอ">เสมอ (D)</th>
                          <th style={{ width: "42px" }} title="แพ้">แพ้ (L)</th>
                          <th style={{ width: "48px" }} title="ประตูได้">ได้ (GF)</th>
                          <th style={{ width: "48px" }} title="ประตูเสีย">เสีย (GA)</th>
                          <th style={{ width: "52px" }} title="ผลต่างประตู">+/- (GD)</th>
                          <th style={{ width: "55px", color: palette.dark, fontWeight: "900" }} title="แต้ม">แต้ม (PTS)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.teams.map((team: any, idx: number) => {
                          const rank = idx + 1;
                          const isQualify = rank <= 2;
                          const isRelegated = rank === group.teams.length;

                          return (
                            <tr
                              key={team.id}
                              style={{
                                height: "34px",
                                borderBottom: "1px solid #F1F5F9",
                                background: isQualify ? palette.bgHeader : isRelegated ? "#FEF2F2" : "transparent",
                              }}
                            >
                              {/* Rank */}
                              <td style={{ textAlign: "left", paddingLeft: "6px", fontWeight: "bold", color: isQualify ? palette.dark : isRelegated ? "#DC2626" : "#64748B" }}>
                                {rank}
                              </td>

                              {/* Full Team Name (เห็นชื่อเต็มๆ ไม่ตัดทอน - คลิกเพื่อดูประวัติ) */}
                              <td
                                style={{
                                  textAlign: "left",
                                  fontWeight: isQualify ? "700" : "500",
                                  color: "#0F172A",
                                  paddingLeft: "6px",
                                  paddingRight: "10px",
                                  fontSize: "0.86rem",
                                }}
                              >
                                {isAdmin ? (
                                  <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
                                    <input
                                      type="text"
                                      value={team.name}
                                      onChange={(e) => updateGroupTeam(groupIdx, idx, e.target.value)}
                                      style={{ width: "100%", maxWidth: "320px", background: "#FFFFFF", color: "#0F172A", border: "1px solid #CBD5E1", borderRadius: "4px", padding: "0.15rem 0.4rem", fontSize: "0.8rem" }}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setSelectedTeamHistory(team.name)}
                                      title="ดูประวัติการแข่งขัน"
                                      style={{
                                        background: palette.bgHeader,
                                        border: `1px solid ${palette.border}`,
                                        color: palette.dark,
                                        borderRadius: "4px",
                                        padding: "0.15rem 0.4rem",
                                        fontSize: "0.72rem",
                                        fontWeight: "bold",
                                        cursor: "pointer",
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      🔍 ประวัติ
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedTeamHistory(team.name)}
                                    title="คลิกเพื่อดูประวัติการแข่งขันและผลย้อนหลัง"
                                    className="hover-scale"
                                    style={{
                                      background: "transparent",
                                      border: "none",
                                      padding: "0.2rem 0.45rem",
                                      margin: "-0.2rem -0.45rem",
                                      color: isQualify ? palette.dark : "#0F172A",
                                      fontWeight: isQualify ? "800" : "600",
                                      fontSize: "0.86rem",
                                      textAlign: "left",
                                      cursor: "pointer",
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: "0.35rem",
                                      borderRadius: "6px",
                                      transition: "all 0.15s ease",
                                    }}
                                    onMouseEnter={(e) => {
                                      e.currentTarget.style.background = palette.bgHeader;
                                      e.currentTarget.style.color = palette.dark;
                                      e.currentTarget.style.textDecoration = "underline";
                                    }}
                                    onMouseLeave={(e) => {
                                      e.currentTarget.style.background = "transparent";
                                      e.currentTarget.style.color = isQualify ? palette.dark : "#0F172A";
                                      e.currentTarget.style.textDecoration = "none";
                                    }}
                                  >
                                    <span>{team.name}</span>
                                    <span style={{ fontSize: "0.75rem", opacity: 0.7 }}>🔍</span>
                                  </button>
                                )}
                              </td>

                              {/* Stats Columns */}
                              <td style={{ color: "#475569" }}>{team.played}</td>
                              <td style={{ color: team.won > 0 ? palette.dark : "#64748B", fontWeight: team.won > 0 ? "bold" : "normal" }}>{team.won}</td>
                              <td style={{ color: "#64748B" }}>{team.drawn}</td>
                              <td style={{ color: team.lost > 0 ? "#DC2626" : "#64748B" }}>{team.lost}</td>
                              <td style={{ color: "#475569" }}>{team.gf}</td>
                              <td style={{ color: "#475569" }}>{team.ga}</td>
                              <td style={{ color: team.gd > 0 ? palette.dark : team.gd < 0 ? "#DC2626" : "#64748B", fontWeight: "bold" }}>
                                {team.gd > 0 ? `+${team.gd}` : team.gd}
                              </td>

                              {/* PTS */}
                              <td style={{ fontWeight: "900", color: isQualify ? palette.dark : "#0F172A", fontSize: "0.95rem" }}>
                                {team.points}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>

            {/* Minimal Legend */}
            <div style={{ display: "flex", gap: "1.2rem", justifyContent: "center", fontSize: "0.72rem", color: "#64748B" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
                <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: palette.dark }} />
                <span>อันดับ 1-2 เข้ารอบน็อคเอาท์</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
                <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#DC2626" }} />
                <span>อันดับสุดท้ายตกชั้น</span>
              </div>
            </div>

          </div>
        )}

        {/* ======================================================== */}
        {/* 3. KNOCKOUT TAB (ผังสายรอบน็อคเอาท์ ตามรูปแบบจริง)         */}
        {/* ======================================================== */}
        {activeTab === "knockout" && (() => {
          // Extract Knockout fixtures for current tournament
          const koFixtures = resolvedFixtures.filter(
            (m: any) => m.group && (m.group.includes("รอบ") || m.group.includes("ชิง") || (m.matchNo >= (division === "ก" ? 25 : 31)))
          );

          if (division === "ก") {
            const qfMatches = koFixtures.filter((m: any) => m.matchNo >= 25 && m.matchNo <= 28);
            const sfMatches = koFixtures.filter((m: any) => m.matchNo >= 29 && m.matchNo <= 30);
            const finalMatch = koFixtures.find((m: any) => m.matchNo === 31);

            return (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
                  <div>
                    <h2 style={{ margin: 0, color: "#0F172A", fontSize: "1.15rem", fontWeight: "800", display: "flex", alignItems: "center", gap: "0.4rem" }}>
                      <span>🏆 ผังสายรอบน็อคเอาท์</span>
                      <span style={{ fontSize: "0.78rem", color: palette.dark, fontWeight: "bold" }}>
                        • ถ้วย ก รุ่น {ageGroup === "U14" ? "14 ปี" : ageGroup === "U16" ? "16 ปี" : "18 ปี"} (8 ทีมสุดท้าย)
                      </span>
                    </h2>
                  </div>
                </div>

                <div style={{ display: "flex", gap: "1rem", overflowX: "auto", paddingBottom: "0.6rem" }}>
                  {/* Column 1: Quarter Finals (8 Teams) */}
                  <div style={{ flex: 1, minWidth: "220px", display: "flex", flexDirection: "column", gap: "0.7rem" }}>
                    <div style={{ textAlign: "center", color: "#64748B", fontWeight: "bold", fontSize: "0.8rem", background: "#F1F5F9", padding: "0.3rem", borderRadius: "6px" }}>
                      ⚔️ รอบ 8 ทีมสุดท้าย (4 คู่)
                    </div>
                    {qfMatches.map((m: any) => {
                      const isFinished = m.status === "จบการแข่งขัน" || m.status === "finished";
                      const winA = isFinished && Number(m.scoreA) > Number(m.scoreB);
                      const winB = isFinished && Number(m.scoreB) > Number(m.scoreA);
                      return (
                        <div
                          key={m.id || m.matchNo}
                          onClick={() => setSelectedMatch(m)}
                          className="hover-scale"
                          style={{
                            background: "#FFFFFF",
                            borderRadius: "10px",
                            padding: "0.65rem 0.8rem",
                            border: `1px solid ${palette.border}`,
                            borderLeft: `4px solid ${palette.dark}`,
                            boxShadow: "0 2px 6px rgba(0,0,0,0.03)",
                            cursor: "pointer",
                            display: "flex",
                            flexDirection: "column",
                            gap: "0.35rem",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.72rem", color: "#64748B" }}>
                            <span>คู่ที่ {m.matchNo}</span>
                            <span>🗓️ {m.date} {m.time}</span>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontWeight: winA ? "900" : "600", color: winA ? palette.dark : "#0F172A", fontSize: "0.82rem" }}>
                            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "140px" }}>{m.teamA}</span>
                            <strong style={{ background: "#F8FAFC", padding: "0.1rem 0.4rem", borderRadius: "4px", border: "1px solid #E2E8F0" }}>{isFinished ? m.scoreA : "-"}</strong>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontWeight: winB ? "900" : "600", color: winB ? palette.dark : "#0F172A", fontSize: "0.82rem" }}>
                            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "140px" }}>{m.teamB}</span>
                            <strong style={{ background: "#F8FAFC", padding: "0.1rem 0.4rem", borderRadius: "4px", border: "1px solid #E2E8F0" }}>{isFinished ? m.scoreB : "-"}</strong>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Column 2: Semi Finals (4 Teams) */}
                  <div style={{ flex: 1, minWidth: "220px", display: "flex", flexDirection: "column", gap: "1.4rem", justifyContent: "space-around" }}>
                    <div style={{ textAlign: "center", color: "#0284C7", fontWeight: "bold", fontSize: "0.8rem", background: "#E0F2FE", padding: "0.3rem", borderRadius: "6px" }}>
                      🔥 รอบรองชนะเลิศ (2 คู่)
                    </div>
                    {sfMatches.map((m: any) => {
                      const isFinished = m.status === "จบการแข่งขัน" || m.status === "finished";
                      const winA = isFinished && Number(m.scoreA) > Number(m.scoreB);
                      const winB = isFinished && Number(m.scoreB) > Number(m.scoreA);
                      return (
                        <div
                          key={m.id || m.matchNo}
                          onClick={() => setSelectedMatch(m)}
                          className="hover-scale"
                          style={{
                            background: "#FFFFFF",
                            borderRadius: "10px",
                            padding: "0.75rem 0.85rem",
                            border: "1px solid #BAE6FD",
                            borderLeft: "4px solid #0284C7",
                            boxShadow: "0 2px 8px rgba(2, 132, 199, 0.08)",
                            cursor: "pointer",
                            display: "flex",
                            flexDirection: "column",
                            gap: "0.4rem",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.72rem", color: "#0284C7", fontWeight: "bold" }}>
                            <span>คู่ที่ {m.matchNo} (รอบรองฯ)</span>
                            <span>🗓️ {m.date}</span>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontWeight: winA ? "900" : "600", color: winA ? "#0284C7" : "#0F172A", fontSize: "0.84rem" }}>
                            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "140px" }}>{m.teamA}</span>
                            <strong style={{ background: "#F0F9FF", padding: "0.1rem 0.45rem", borderRadius: "4px", border: "1px solid #BAE6FD" }}>{isFinished ? m.scoreA : "-"}</strong>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontWeight: winB ? "900" : "600", color: winB ? "#0284C7" : "#0F172A", fontSize: "0.84rem" }}>
                            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "140px" }}>{m.teamB}</span>
                            <strong style={{ background: "#F0F9FF", padding: "0.1rem 0.45rem", borderRadius: "4px", border: "1px solid #BAE6FD" }}>{isFinished ? m.scoreB : "-"}</strong>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Column 3: Final (Championship) */}
                  <div style={{ flex: 1, minWidth: "240px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                    <div style={{ textAlign: "center", color: "#B45309", fontWeight: "900", fontSize: "0.85rem", marginBottom: "0.4rem" }}>
                      👑 รอบชิงชนะเลิศ
                    </div>
                    {finalMatch && (() => {
                      const isFinished = finalMatch.status === "จบการแข่งขัน" || finalMatch.status === "finished";
                      const winA = isFinished && Number(finalMatch.scoreA) > Number(finalMatch.scoreB);
                      const winB = isFinished && Number(finalMatch.scoreB) > Number(finalMatch.scoreA);
                      return (
                        <div
                          onClick={() => setSelectedMatch(finalMatch)}
                          className="hover-glow"
                          style={{
                            background: "linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%)",
                            borderRadius: "14px",
                            padding: "1rem",
                            border: "2px solid #F59E0B",
                            boxShadow: "0 8px 24px rgba(245, 158, 11, 0.2)",
                            cursor: "pointer",
                            display: "flex",
                            flexDirection: "column",
                            gap: "0.6rem",
                          }}
                        >
                          <div style={{ textAlign: "center", color: "#B45309", fontWeight: "900", fontSize: "0.88rem", display: "flex", alignItems: "center", justifyContent: "center", gap: "0.3rem" }}>
                            <span>🏆 ชิงชนะเลิศอันดับ 1</span>
                          </div>
                          <div style={{ textAlign: "center", fontSize: "0.74rem", color: "#92400E" }}>
                            คู่ที่ {finalMatch.matchNo} • 🗓️ {finalMatch.date} • ⏰ {finalMatch.time}
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontWeight: winA ? "900" : "700", color: winA ? "#B45309" : "#0F172A", fontSize: "0.92rem", borderBottom: "1px solid #FDE68A", paddingBottom: "0.35rem" }}>
                            <span>{winA ? "👑 " : ""}{finalMatch.teamA}</span>
                            <strong style={{ fontSize: "1.1rem", color: winA ? "#B45309" : "#0F172A" }}>{isFinished ? finalMatch.scoreA : "-"}</strong>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontWeight: winB ? "900" : "700", color: winB ? "#B45309" : "#0F172A", fontSize: "0.92rem" }}>
                            <span>{winB ? "👑 " : ""}{finalMatch.teamB}</span>
                            <strong style={{ fontSize: "1.1rem", color: winB ? "#B45309" : "#0F172A" }}>{isFinished ? finalMatch.scoreB : "-"}</strong>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>
            );
          } else {
            // ถ้วย ข (2 สาย -> Top 2 เข้ารอบรองฯ 4 ทีม สู่ชิงชนะเลิศ)
            const sfMatches = koFixtures.filter((m: any) => m.matchNo >= 31 && m.matchNo <= 32);
            const finalMatch = koFixtures.find((m: any) => m.matchNo === 33);

            return (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
                  <div>
                    <h2 style={{ margin: 0, color: "#0F172A", fontSize: "1.15rem", fontWeight: "800", display: "flex", alignItems: "center", gap: "0.4rem" }}>
                      <span>🏆 ผังสายรอบน็อคเอาท์</span>
                      <span style={{ fontSize: "0.78rem", color: palette.dark, fontWeight: "bold" }}>
                        • ถ้วย ข รุ่น {ageGroup === "U14" ? "14 ปี" : ageGroup === "U16" ? "16 ปี" : "18 ปี"} (4 ทีมสุดท้าย)
                      </span>
                    </h2>
                  </div>
                </div>

                <div style={{ display: "flex", gap: "1.2rem", overflowX: "auto", paddingBottom: "0.6rem" }}>
                  {/* Column 1: Semi Finals (4 Teams) */}
                  <div style={{ flex: 1, minWidth: "260px", display: "flex", flexDirection: "column", gap: "0.8rem" }}>
                    <div style={{ textAlign: "center", color: "#0284C7", fontWeight: "bold", fontSize: "0.82rem", background: "#E0F2FE", padding: "0.35rem", borderRadius: "6px" }}>
                      🔥 รอบรองชนะเลิศ (2 คู่)
                    </div>
                    {sfMatches.map((m: any) => {
                      const isFinished = m.status === "จบการแข่งขัน" || m.status === "finished";
                      const winA = isFinished && Number(m.scoreA) > Number(m.scoreB);
                      const winB = isFinished && Number(m.scoreB) > Number(m.scoreA);
                      return (
                        <div
                          key={m.id || m.matchNo}
                          onClick={() => setSelectedMatch(m)}
                          className="hover-scale"
                          style={{
                            background: "#FFFFFF",
                            borderRadius: "12px",
                            padding: "0.85rem 1rem",
                            border: "1.5px solid #BAE6FD",
                            borderLeft: "5px solid #0284C7",
                            boxShadow: "0 2px 8px rgba(2, 132, 199, 0.08)",
                            cursor: "pointer",
                            display: "flex",
                            flexDirection: "column",
                            gap: "0.45rem",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.74rem", color: "#0284C7", fontWeight: "bold" }}>
                            <span>คู่ที่ {m.matchNo} ({m.group || "รอบรองฯ"})</span>
                            <span>🗓️ {m.date} {m.time}</span>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontWeight: winA ? "900" : "600", color: winA ? "#0284C7" : "#0F172A", fontSize: "0.88rem" }}>
                            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "160px" }}>{m.teamA}</span>
                            <strong style={{ background: "#F0F9FF", padding: "0.15rem 0.55rem", borderRadius: "4px", border: "1px solid #BAE6FD" }}>{isFinished ? m.scoreA : "-"}</strong>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontWeight: winB ? "900" : "600", color: winB ? "#0284C7" : "#0F172A", fontSize: "0.88rem" }}>
                            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "160px" }}>{m.teamB}</span>
                            <strong style={{ background: "#F0F9FF", padding: "0.15rem 0.55rem", borderRadius: "4px", border: "1px solid #BAE6FD" }}>{isFinished ? m.scoreB : "-"}</strong>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Column 2: Final (Championship) */}
                  <div style={{ flex: 1, minWidth: "280px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                    <div style={{ textAlign: "center", color: "#B45309", fontWeight: "900", fontSize: "0.88rem", marginBottom: "0.4rem" }}>
                      👑 รอบชิงชนะเลิศ
                    </div>
                    {finalMatch && (() => {
                      const isFinished = finalMatch.status === "จบการแข่งขัน" || finalMatch.status === "finished";
                      const winA = isFinished && Number(finalMatch.scoreA) > Number(finalMatch.scoreB);
                      const winB = isFinished && Number(finalMatch.scoreB) > Number(finalMatch.scoreA);
                      return (
                        <div
                          onClick={() => setSelectedMatch(finalMatch)}
                          className="hover-glow"
                          style={{
                            background: "linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%)",
                            borderRadius: "16px",
                            padding: "1.1rem",
                            border: "2px solid #F59E0B",
                            boxShadow: "0 8px 24px rgba(245, 158, 11, 0.2)",
                            cursor: "pointer",
                            display: "flex",
                            flexDirection: "column",
                            gap: "0.65rem",
                          }}
                        >
                          <div style={{ textAlign: "center", color: "#B45309", fontWeight: "900", fontSize: "0.95rem", display: "flex", alignItems: "center", justifyContent: "center", gap: "0.35rem" }}>
                            <span>🏆 ชิงชนะเลิศอันดับ 1</span>
                          </div>
                          <div style={{ textAlign: "center", fontSize: "0.76rem", color: "#92400E" }}>
                            คู่ที่ {finalMatch.matchNo} • 🗓️ {finalMatch.date} • ⏰ {finalMatch.time}
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontWeight: winA ? "900" : "700", color: winA ? "#B45309" : "#0F172A", fontSize: "0.95rem", borderBottom: "1px solid #FDE68A", paddingBottom: "0.4rem" }}>
                            <span>{winA ? "👑 " : ""}{finalMatch.teamA}</span>
                            <strong style={{ fontSize: "1.2rem", color: winA ? "#B45309" : "#0F172A" }}>{isFinished ? finalMatch.scoreA : "-"}</strong>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontWeight: winB ? "900" : "700", color: winB ? "#B45309" : "#0F172A", fontSize: "0.95rem" }}>
                            <span>{winB ? "👑 " : ""}{finalMatch.teamB}</span>
                            <strong style={{ fontSize: "1.2rem", color: winB ? "#B45309" : "#0F172A" }}>{isFinished ? finalMatch.scoreB : "-"}</strong>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>
            );
          }
        })()}

        {/* ======================================================== */}
        {/* 4. STATS TAB (Top 8 ดาวซัลโว & สถิติ - Clean White)      */}
        {/* ======================================================== */}
        {activeTab === "stats" && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "0.8rem" }}>
            
            {/* Left Column: Dynamic Goal Stats */}
            <div style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>
              <div className="hover-scale" style={{ background: "#FFFFFF", padding: "0.85rem", borderRadius: "10px", borderLeft: `4px solid ${palette.dark}`, border: "1px solid #E2E8F0", borderLeftWidth: "4px", boxShadow: "0 2px 6px rgba(0,0,0,0.02)" }}>
                <div style={{ color: "#64748B", fontSize: "0.72rem", marginBottom: "0.15rem" }}>⚽ ทีมที่ทำประตูได้มากที่สุด</div>
                <div style={{ fontSize: "1.05rem", fontWeight: "bold", color: "#0F172A" }}>
                  {mostGoalsTeam && mostGoalsTeam.gf > 0 ? mostGoalsTeam.name : "-"}
                </div>
                <div style={{ fontSize: "1.4rem", fontWeight: "900", color: palette.dark, marginTop: "0.15rem" }}>
                  {mostGoalsTeam && mostGoalsTeam.gf > 0 ? `${mostGoalsTeam.gf}` : "0"} <span style={{ fontSize: "0.72rem", color: "#64748B", fontWeight: "normal" }}>ประตู</span>
                </div>
              </div>

              <div className="hover-scale" style={{ background: "#FFFFFF", padding: "0.85rem", borderRadius: "10px", borderLeft: "4px solid #0284C7", border: "1px solid #E2E8F0", borderLeftWidth: "4px", boxShadow: "0 2px 6px rgba(0,0,0,0.02)" }}>
                <div style={{ color: "#64748B", fontSize: "0.72rem", marginBottom: "0.15rem" }}>🛡️ ทีมที่เสียประตูน้อยที่สุด</div>
                <div style={{ fontSize: "1.05rem", fontWeight: "bold", color: "#0F172A" }}>
                  {leastGoalsTeam && leastGoalsTeam.played > 0 ? leastGoalsTeam.name : "-"}
                </div>
                <div style={{ fontSize: "1.4rem", fontWeight: "900", color: "#0284C7", marginTop: "0.15rem" }}>
                  {leastGoalsTeam && leastGoalsTeam.played > 0 ? `${leastGoalsTeam.ga}` : "0"} <span style={{ fontSize: "0.72rem", color: "#64748B", fontWeight: "normal" }}>ประตู</span>
                </div>
              </div>
            </div>

            {/* Right Column: Top 8 Scorers */}
            <div style={{ background: "#FFFFFF", borderRadius: "10px", border: `1px solid ${palette.border}`, padding: "0.8rem", boxShadow: "0 2px 6px rgba(0,0,0,0.02)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
                <h3 style={{ margin: 0, color: "#0F172A", fontSize: "0.88rem", fontWeight: "800" }}>
                  🎯 อันดับดาวซัลโวสูงสุด (Top 8)
                </h3>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "0.2rem" }}>
                {topScorers.length === 0 ? (
                  <div style={{ padding: "1.8rem 0.5rem", textAlign: "center", color: "#94A3B8", fontSize: "0.84rem" }}>
                    <div style={{ fontSize: "1.6rem", marginBottom: "0.4rem" }}>⚽</div>
                    <div style={{ fontWeight: "bold", color: "#64748B" }}>ยังไม่มีข้อมูลดาวซัลโว</div>
                    <div style={{ fontSize: "0.72rem", color: "#94A3B8", marginTop: "0.2rem" }}>
                      (ระบบจะคำนวณและแสดงผลอัตโนมัติเมื่อเริ่มการแข่งขันและมีการทำประตู)
                    </div>
                  </div>
                ) : (
                  topScorers.map((player, idx) => (
                    <div
                      key={player.id}
                      className="hover-scale"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "0.35rem 0.6rem",
                        borderRadius: "6px",
                        background: idx < 3 ? palette.bgHeader : "transparent",
                        borderBottom: "1px solid #F1F5F9",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                        <span
                          style={{
                            width: "20px",
                            height: "20px",
                            borderRadius: "50%",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontWeight: "900",
                            fontSize: "0.7rem",
                            background: idx === 0 ? "#F59E0B" : idx === 1 ? "#94A3B8" : idx === 2 ? "#D97706" : "#E2E8F0",
                            color: idx < 3 ? "#FFFFFF" : "#475569",
                          }}
                        >
                          {idx + 1}
                        </span>
                        <div>
                          <div style={{ fontWeight: "bold", fontSize: "0.8rem", color: "#0F172A" }}>{player.name}</div>
                          <div style={{ fontSize: "0.65rem", color: "#64748B" }}>{player.team}</div>
                        </div>
                      </div>

                      <div style={{ display: "flex", alignItems: "baseline", gap: "0.2rem" }}>
                        <span style={{ fontSize: "1rem", fontWeight: "900", color: palette.dark }}>{player.goals}</span>
                        <span style={{ fontSize: "0.65rem", color: "#64748B" }}>ประตู</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

          </div>
        )}

      </div>

      {/* ========================================================================= */}
      {/* FIREBASE ADMIN AUTH MODAL (Email & Password Login / Register)              */}
      {/* ========================================================================= */}
      {isAuthModalOpen && (
        <div
          onClick={() => setIsAuthModalOpen(false)}
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(15, 23, 42, 0.8)",
            zIndex: 100000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
            backdropFilter: "blur(6px)",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "420px",
              background: "#FFFFFF",
              borderRadius: "16px",
              padding: "1.8rem",
              boxShadow: "0 20px 50px rgba(0,0,0,0.3)",
              border: "1px solid #E2E8F0",
              display: "flex",
              flexDirection: "column",
              gap: "1.1rem",
            }}
          >
            {/* Modal Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <div style={{ width: "36px", height: "36px", borderRadius: "8px", background: "#EFF6FF", color: "#2563EB", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "1.2rem", fontWeight: "900" }}>
                  👤
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: "1.1rem", fontWeight: "900", color: "#0F172A" }}>
                    {currentUser ? "บัญชีผู้ดูแลระบบ (Admin)" : authMode === "login" ? "เข้าสู่ระบบ Admin" : "สร้างบัญชี Admin ใหม่"}
                  </h3>
                  <span style={{ fontSize: "0.72rem", color: "#64748B" }}>
                    Firebase Authentication • futsal-dpe2569.com
                  </span>
                </div>
              </div>
              <button onClick={() => setIsAuthModalOpen(false)} style={{ background: "none", border: "none", fontSize: "1.4rem", color: "#94A3B8", cursor: "pointer" }}>&times;</button>
            </div>

            {/* If Logged in: Show Account Status & Admin Tools & Logout */}
            {currentUser || isAdmin ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.8rem" }}>
                <div style={{ background: "#F8FAFC", padding: "0.8rem 1rem", borderRadius: "10px", border: "1px solid #E2E8F0", display: "flex", flexDirection: "column", gap: "0.25rem" }}>
                  <div style={{ fontSize: "0.75rem", color: "#64748B" }}>สถานะผู้ดูแลระบบ:</div>
                  <div style={{ fontSize: "0.92rem", fontWeight: "900", color: "#0F172A" }}>{currentUser ? currentUser.email : "Admin Session Active"}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", marginTop: "0.2rem" }}>
                    <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#10B981" }} />
                    <span style={{ fontSize: "0.72rem", color: "#10B981", fontWeight: "bold" }}>{cloudSyncStatus}</span>
                  </div>
                </div>

                {/* Admin Quick Tools */}
                <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                  {/* Canva Studio */}
                  <button
                    onClick={() => {
                      setIsAuthModalOpen(false);
                      syncMatchesFromSchedule();
                      setIsGraphicStudioOpen(true);
                    }}
                    className="hover-scale"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.5rem",
                      padding: "0.6rem 0.9rem",
                      borderRadius: "8px",
                      background: "linear-gradient(135deg, #7C3AED, #4F46E5)",
                      color: "#FFFFFF",
                      fontWeight: "900",
                      fontSize: "0.85rem",
                      border: "none",
                      cursor: "pointer",
                    }}
                  >
                    <span>✨</span>
                    <span>Canva Pattern Studio (สร้างภาพ Infographic)</span>
                  </button>

                  {/* Save to Cloud */}
                  <button
                    onClick={() => {
                      handleSaveResults();
                      setIsAuthModalOpen(false);
                    }}
                    className="hover-scale"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.5rem",
                      padding: "0.6rem 0.9rem",
                      borderRadius: "8px",
                      background: "linear-gradient(135deg, #10B981, #059669)",
                      color: "#FFFFFF",
                      fontWeight: "900",
                      fontSize: "0.85rem",
                      border: "none",
                      cursor: "pointer",
                    }}
                  >
                    <span>💾</span>
                    <span>บันทึกผลการแข่งขันขึ้น Cloud</span>
                  </button>

                  {/* Backup JSON */}
                  <button
                    onClick={() => {
                      handleExportBackup();
                      setIsAuthModalOpen(false);
                    }}
                    className="hover-scale"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.5rem",
                      padding: "0.55rem 0.9rem",
                      borderRadius: "8px",
                      background: "#F1F5F9",
                      color: "#334155",
                      fontWeight: "bold",
                      fontSize: "0.82rem",
                      border: "1px solid #CBD5E1",
                      cursor: "pointer",
                    }}
                  >
                    <span>📥</span>
                    <span>สำรองไฟล์ข้อมูล JSON</span>
                  </button>

                  {/* Reset */}
                  <button
                    onClick={() => {
                      setIsAuthModalOpen(false);
                      handleResetData();
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.5rem",
                      padding: "0.45rem 0.9rem",
                      borderRadius: "8px",
                      background: "transparent",
                      color: "#94A3B8",
                      fontSize: "0.75rem",
                      border: "1px dashed #CBD5E1",
                      cursor: "pointer",
                    }}
                  >
                    <span>🔄</span>
                    <span>คืนค่าข้อมูลเริ่มต้นจาก Excel</span>
                  </button>
                </div>

                {/* Logout Button */}
                <button
                  onClick={() => {
                    handleFirebaseLogout();
                    setIsAuthModalOpen(false);
                  }}
                  className="hover-scale"
                  style={{
                    padding: "0.6rem",
                    borderRadius: "8px",
                    background: "#DC2626",
                    color: "#FFFFFF",
                    border: "none",
                    fontWeight: "900",
                    fontSize: "0.85rem",
                    cursor: "pointer",
                    marginTop: "0.4rem",
                  }}
                >
                  🚪 ออกจากระบบ Admin
                </button>
              </div>
            ) : (
              <>
                {/* Error Message */}
                {authError && (
                  <div style={{ padding: "0.6rem 0.8rem", background: "#FEF2F2", border: "1px solid #FCA5A5", borderRadius: "8px", color: "#DC2626", fontSize: "0.78rem", fontWeight: "bold" }}>
                    ⚠️ {authError}
                  </div>
                )}

                {/* Auth Form */}
                <form onSubmit={handleFirebaseLogin} style={{ display: "flex", flexDirection: "column", gap: "0.8rem" }}>
                  <div>
                    <label style={{ fontSize: "0.78rem", fontWeight: "bold", color: "#334155", display: "block", marginBottom: "0.25rem" }}>
                      อีเมล Admin (Email)
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="admin@dpefutsal.com"
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      style={{ width: "100%", padding: "0.55rem 0.8rem", borderRadius: "8px", border: "1.5px solid #CBD5E1", fontSize: "0.85rem", color: "#0F172A", outline: "none" }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: "0.78rem", fontWeight: "bold", color: "#334155", display: "block", marginBottom: "0.25rem" }}>
                      รหัสผ่าน (Password)
                    </label>
                    <input
                      type="password"
                      required
                      placeholder="••••••••"
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      style={{ width: "100%", padding: "0.55rem 0.8rem", borderRadius: "8px", border: "1.5px solid #CBD5E1", fontSize: "0.85rem", color: "#0F172A", outline: "none" }}
                    />
                  </div>

                  {/* Submit Button */}
                  <button
                    type="submit"
                    disabled={authLoading}
                    className="hover-scale"
                    style={{
                      marginTop: "0.4rem",
                      padding: "0.65rem",
                      borderRadius: "8px",
                      background: "linear-gradient(135deg, #2563EB, #1D4ED8)",
                      color: "#FFFFFF",
                      border: "none",
                      fontWeight: "900",
                      fontSize: "0.9rem",
                      cursor: authLoading ? "not-allowed" : "pointer",
                      boxShadow: "0 4px 12px rgba(37, 99, 235, 0.3)",
                    }}
                  >
                    {authLoading ? "กำลังดำเนินการ..." : authMode === "login" ? "เข้าสู่ระบบ (Sign In)" : "สร้างบัญชี Admin (Register)"}
                  </button>

                  {/* Toggle Mode */}
                  <div style={{ textAlign: "center", marginTop: "0.2rem" }}>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthError("");
                        setAuthMode(authMode === "login" ? "register" : "login");
                      }}
                      style={{ background: "none", border: "none", color: "#2563EB", fontSize: "0.78rem", fontWeight: "bold", cursor: "pointer", textDecoration: "underline" }}
                    >
                      {authMode === "login" ? "ยังไม่มีบัญชี? คลิกสร้างบัญชี Admin ใหม่" : "มีบัญชีอยู่แล้ว? คลิกเข้าสู่ระบบ"}
                    </button>
                  </div>

                  {/* Quick Admin bypass */}
                  <div style={{ borderTop: "1px dashed #E2E8F0", paddingTop: "0.6rem", textAlign: "center" }}>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAdmin(true);
                        setIsAuthModalOpen(false);
                      }}
                      style={{ background: "none", border: "none", color: "#64748B", fontSize: "0.72rem", cursor: "pointer" }}
                    >
                      (เข้าสู่โหมด Admin ทันที)
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* CANVA-STYLE PATTERN GRAPHIC STUDIO MODAL (Auto-Proportion Layout)          */}
      {/* ========================================================================= */}
      {isGraphicStudioOpen && (
        <div
          onClick={() => setIsGraphicStudioOpen(false)}
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(15, 23, 42, 0.85)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "0.6rem",
            backdropFilter: "blur(8px)",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "1350px",
              height: "94vh",
              background: "#0F172A",
              borderRadius: "16px",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              boxShadow: "0 25px 60px rgba(0,0,0,0.5)",
              border: "1px solid rgba(255,255,255,0.1)",
            }}
          >
            {/* Canva Top Bar */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0.65rem 1.2rem", background: "#1E293B", borderBottom: "1px solid rgba(255,255,255,0.1)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.8rem" }}>
                <div style={{ background: "linear-gradient(135deg, #7C3AED, #4F46E5)", width: "34px", height: "34px", borderRadius: "8px", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontWeight: "900", fontSize: "1.1rem" }}>
                  ✨
                </div>
                <div>
                  <h2 style={{ margin: 0, fontSize: "1.05rem", color: "#F8FAFC", fontWeight: "900" }}>
                    Canva Pattern Studio • สัดส่วนลงตัว 100%
                  </h2>
                  <span style={{ fontSize: "0.72rem", color: "#94A3B8" }}>
                    เลือกจำนวนคู่ (1-8 คู่) ปรับทีมและสกอร์ ระบบจะคำนวณสัดส่วนให้อัตโนมัติ ไม่แหว่ง ไม่ล้น
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                <button
                  onClick={syncMatchesFromSchedule}
                  style={{
                    padding: "0.45rem 0.8rem",
                    borderRadius: "6px",
                    background: "rgba(255,255,255,0.08)",
                    color: "#E2E8F0",
                    border: "1px solid rgba(255,255,255,0.15)",
                    fontSize: "0.78rem",
                    fontWeight: "bold",
                    cursor: "pointer",
                  }}
                  title="ดึงคู่แข่งขันจากตารางจริงของวันแข่งขันนี้"
                >
                  🔄 ดึงข้อมูลวันแข่ง
                </button>
                <button
                  id="download-canva-poster-btn"
                  onClick={downloadCanvaPoster}
                  className="hover-scale"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.45rem",
                    padding: "0.5rem 1.4rem",
                    background: "linear-gradient(135deg, #10B981, #059669)",
                    color: "#FFFFFF",
                    borderRadius: "8px",
                    fontWeight: "900",
                    fontSize: "0.86rem",
                    border: "none",
                    cursor: "pointer",
                    boxShadow: "0 4px 12px rgba(16, 185, 129, 0.3)",
                  }}
                >
                  <span>📥</span>
                  <span>บันทึกภาพ HD ({patternMatchCount} คู่)</span>
                </button>
                <button
                  onClick={() => setIsGraphicStudioOpen(false)}
                  style={{ color: "#94A3B8", fontSize: "1.6rem", background: "none", border: "none", cursor: "pointer", padding: "0 0.4rem" }}
                >
                  &times;
                </button>
              </div>
            </div>

            {/* Canva Main Body (2 Columns: Left Editor + Right Canvas Live Preview) */}
            <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
              
              {/* Left Control Panel (Canva Sidebar - 440px) */}
              <div style={{ width: "440px", background: "#1E293B", borderRight: "1px solid rgba(255,255,255,0.08)", display: "flex", flexDirection: "column", overflowY: "auto" }}>
                
                {/* Canva Nav Tabs */}
                <div style={{ display: "flex", borderBottom: "1px solid rgba(255,255,255,0.08)", background: "#0F172A" }}>
                  {[
                    { id: "pattern", label: "📐 เลือกกี่คู่ (Pattern)" },
                    { id: "editor", label: "⚽ จัดการทีม & สกอร์" },
                    { id: "template", label: "🎨 สไตล์สี" },
                    { id: "text", label: "✏️ ข้อความ" },
                  ].map(tab => (
                    <button
                      key={tab.id}
                      onClick={() => setStudioActiveTab(tab.id as any)}
                      style={{
                        flex: 1,
                        padding: "0.6rem 0.2rem",
                        fontSize: "0.74rem",
                        fontWeight: studioActiveTab === tab.id ? "900" : "600",
                        color: studioActiveTab === tab.id ? "#38BDF8" : "#94A3B8",
                        borderBottom: studioActiveTab === tab.id ? "2.5px solid #38BDF8" : "2.5px solid transparent",
                        background: studioActiveTab === tab.id ? "rgba(56, 189, 248, 0.1)" : "transparent",
                        cursor: "pointer",
                      }}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Tab 1: Pattern Count Selection */}
                {studioActiveTab === "pattern" && (
                  <div style={{ padding: "1rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
                    <div>
                      <div style={{ fontSize: "0.85rem", fontWeight: "900", color: "#F8FAFC", marginBottom: "0.2rem" }}>
                        1. เลือกจำนวนคู่แข่งขันในแผ่นภาพ:
                      </div>
                      <span style={{ fontSize: "0.72rem", color: "#94A3B8" }}>
                        ระบบจะปรับขนาดฟอนต์ ช่องว่าง และความสูงให้ลงตัวกับจำนวนคู่ทันที
                      </span>
                    </div>

                    {/* Pattern Presets Grid */}
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.6rem" }}>
                      {[
                        { count: 1, label: "🥇 1 คู่ (คู่เอก / ชิงชนะเลิศ)", desc: "ขยายใหญ่พิเศษ เด่นสะกดสายตา" },
                        { count: 2, label: "🥈 2 คู่ (รอบรอง / บิ๊กแมตช์)", desc: "การ์ดใหญ่ 2 คู่ โดดเด่นชัดเจน" },
                        { count: 4, label: "🥉 4 คู่ (รอบก่อนรอง / 4 นัด)", desc: "แบ่งสัดส่วน 4 ช่องสบายตา" },
                        { count: 6, label: "⚽ 6 คู่ (โปรแกรมประจำวัน)", desc: "ยอดนิยมสำหรับรอบแบ่งกลุ่ม" },
                        { count: 8, label: "🏆 8 คู่ (โปรแกรมเต็มวัน)", desc: "แสดงครบ 8 คู่ จบในแผ่นเดียว" },
                      ].map((p) => (
                        <button
                          key={p.count}
                          onClick={() => setPatternMatchCount(p.count)}
                          className="hover-scale"
                          style={{
                            padding: "0.8rem",
                            borderRadius: "10px",
                            background: patternMatchCount === p.count ? "linear-gradient(135deg, rgba(56, 189, 248, 0.25), rgba(79, 70, 229, 0.25))" : "#0F172A",
                            border: patternMatchCount === p.count ? "2px solid #38BDF8" : "1px solid rgba(255,255,255,0.08)",
                            cursor: "pointer",
                            textAlign: "left",
                            display: "flex",
                            flexDirection: "column",
                            gap: "0.2rem",
                          }}
                        >
                          <span style={{ fontWeight: "900", fontSize: "0.85rem", color: patternMatchCount === p.count ? "#38BDF8" : "#F8FAFC" }}>
                            {p.label}
                          </span>
                          <span style={{ fontSize: "0.68rem", color: "#94A3B8" }}>
                            {p.desc}
                          </span>
                        </button>
                      ))}
                    </div>

                    {/* Aspect Ratio Options */}
                    <div style={{ marginTop: "0.4rem" }}>
                      <div style={{ fontSize: "0.85rem", fontWeight: "900", color: "#F8FAFC", marginBottom: "0.4rem" }}>
                        2. เลือกสัดส่วนแผ่นภาพ:
                      </div>
                      <div style={{ display: "flex", gap: "0.4rem" }}>
                        {[
                          { id: "portrait", label: "📱 แนวตั้ง Feed (4:5)" },
                          { id: "story", label: "📱 สตอรี่ / Reels (9:16)" },
                          { id: "landscape", label: "🖥️ แนวนอน (16:9)" },
                        ].map(ratio => (
                          <button
                            key={ratio.id}
                            onClick={() => setPosterAspect(ratio.id as any)}
                            style={{
                              flex: 1,
                              padding: "0.5rem 0.3rem",
                              borderRadius: "8px",
                              background: posterAspect === ratio.id ? "#38BDF8" : "#0F172A",
                              color: posterAspect === ratio.id ? "#000000" : "#E2E8F0",
                              fontWeight: "900",
                              fontSize: "0.74rem",
                              border: `1px solid ${posterAspect === ratio.id ? "#38BDF8" : "rgba(255,255,255,0.1)"}`,
                              cursor: "pointer",
                            }}
                          >
                            {ratio.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Quick Button to go to Match Editor */}
                    <button
                      onClick={() => setStudioActiveTab("editor")}
                      style={{
                        padding: "0.6rem",
                        borderRadius: "8px",
                        background: "linear-gradient(135deg, #4F46E5, #7C3AED)",
                        color: "#FFFFFF",
                        fontWeight: "900",
                        fontSize: "0.84rem",
                        border: "none",
                        cursor: "pointer",
                        marginTop: "0.4rem",
                        textAlign: "center",
                      }}
                    >
                      ⚽ ถัดไป: ปรับชื่อทีม & สกอร์ของ {patternMatchCount} คู่นี้ ➔
                    </button>
                  </div>
                )}

                {/* Tab 2: Match & Score Editor */}
                {studioActiveTab === "editor" && (
                  <div style={{ padding: "0.8rem", display: "flex", flexDirection: "column", gap: "0.8rem" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: "0.82rem", fontWeight: "900", color: "#F8FAFC" }}>
                        กรอกข้อมูล {patternMatchCount} คู่แข่งขัน:
                      </span>
                      <span style={{ fontSize: "0.7rem", color: "#38BDF8" }}>
                        แก้ไขที่นี่ พรีวิวสดด้านขวาทันที
                      </span>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
                      {customStudioMatches.slice(0, patternMatchCount).map((match, idx) => (
                        <div
                          key={match.id || idx}
                          style={{
                            background: "#0F172A",
                            borderRadius: "8px",
                            padding: "0.6rem",
                            border: "1px solid rgba(255,255,255,0.1)",
                            display: "flex",
                            flexDirection: "column",
                            gap: "0.4rem",
                          }}
                        >
                          {/* Slot Header */}
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                              <span style={{ background: "#38BDF8", color: "#000", padding: "0.05rem 0.4rem", borderRadius: "4px", fontWeight: "900", fontSize: "0.7rem" }}>
                                คู่ที่ {idx + 1}
                              </span>
                              <input
                                type="text"
                                placeholder="เวลา เช่น 10:00"
                                value={match.time}
                                onChange={(e) => updateStudioMatchField(idx, "time", e.target.value)}
                                style={{ width: "65px", padding: "0.15rem 0.3rem", background: "#1E293B", border: "1px solid rgba(255,255,255,0.1)", borderRadius: "4px", color: "#F8FAFC", fontSize: "0.72rem" }}
                              />
                              <input
                                type="text"
                                placeholder="สาย A"
                                value={match.group}
                                onChange={(e) => updateStudioMatchField(idx, "group", e.target.value)}
                                style={{ width: "50px", padding: "0.15rem 0.3rem", background: "#1E293B", border: "1px solid rgba(255,255,255,0.1)", borderRadius: "4px", color: "#F8FAFC", fontSize: "0.72rem" }}
                              />
                            </div>

                            {/* Quick Status */}
                            <select
                              value={match.status}
                              onChange={(e) => updateStudioMatchField(idx, "status", e.target.value)}
                              style={{ padding: "0.15rem 0.3rem", background: "#1E293B", border: "1px solid rgba(255,255,255,0.1)", borderRadius: "4px", color: "#38BDF8", fontSize: "0.68rem" }}
                            >
                              <option value="ยังไม่แข่งขัน">⏳ ยังไม่แข่ง</option>
                              <option value="จบการแข่งขัน">✅ จบเกม</option>
                              <option value="กำลังแข่งขัน (Live)">🔴 Live</option>
                            </select>
                          </div>

                          {/* Team A vs Team B & Score Steppers */}
                          <div style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
                            {/* Team A */}
                            <input
                              type="text"
                              placeholder="ทีม A"
                              value={match.teamA}
                              onChange={(e) => updateStudioMatchField(idx, "teamA", e.target.value)}
                              style={{ flex: 1, padding: "0.25rem 0.4rem", background: "#1E293B", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "4px", color: "#F8FAFC", fontSize: "0.75rem", fontWeight: "bold" }}
                            />

                            {/* Stepper Score A */}
                            <div style={{ display: "flex", alignItems: "center" }}>
                              <button onClick={() => adjustStudioMatchScore(idx, "scoreA", -1)} style={{ width: "20px", height: "22px", background: "rgba(255,255,255,0.1)", color: "#fff", borderRadius: "3px 0 0 3px", fontSize: "0.75rem", fontWeight: "bold" }}>-</button>
                              <input
                                type="number"
                                value={match.scoreA}
                                onChange={(e) => updateStudioMatchField(idx, "scoreA", Number(e.target.value))}
                                style={{ width: "26px", height: "22px", textAlign: "center", background: "#000", color: "#38BDF8", border: "none", fontWeight: "900", fontSize: "0.82rem" }}
                              />
                              <button onClick={() => adjustStudioMatchScore(idx, "scoreA", 1)} style={{ width: "20px", height: "22px", background: "rgba(255,255,255,0.1)", color: "#fff", borderRadius: "0 3px 3px 0", fontSize: "0.75rem", fontWeight: "bold" }}>+</button>
                            </div>

                            <span style={{ fontSize: "0.75rem", fontWeight: "bold", color: "#94A3B8" }}>:</span>

                            {/* Stepper Score B */}
                            <div style={{ display: "flex", alignItems: "center" }}>
                              <button onClick={() => adjustStudioMatchScore(idx, "scoreB", -1)} style={{ width: "20px", height: "22px", background: "rgba(255,255,255,0.1)", color: "#fff", borderRadius: "3px 0 0 3px", fontSize: "0.75rem", fontWeight: "bold" }}>-</button>
                              <input
                                type="number"
                                value={match.scoreB}
                                onChange={(e) => updateStudioMatchField(idx, "scoreB", Number(e.target.value))}
                                style={{ width: "26px", height: "22px", textAlign: "center", background: "#000", color: "#38BDF8", border: "none", fontWeight: "900", fontSize: "0.82rem" }}
                              />
                              <button onClick={() => adjustStudioMatchScore(idx, "scoreB", 1)} style={{ width: "20px", height: "22px", background: "rgba(255,255,255,0.1)", color: "#fff", borderRadius: "0 3px 3px 0", fontSize: "0.75rem", fontWeight: "bold" }}>+</button>
                            </div>

                            {/* Team B */}
                            <input
                              type="text"
                              placeholder="ทีม B"
                              value={match.teamB}
                              onChange={(e) => updateStudioMatchField(idx, "teamB", e.target.value)}
                              style={{ flex: 1, padding: "0.25rem 0.4rem", background: "#1E293B", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "4px", color: "#F8FAFC", fontSize: "0.75rem", fontWeight: "bold" }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Tab 3: Template Styles */}
                {studioActiveTab === "template" && (
                  <div style={{ padding: "1rem", display: "flex", flexDirection: "column", gap: "0.8rem" }}>
                    <div style={{ fontSize: "0.82rem", fontWeight: "bold", color: "#F8FAFC" }}>
                      เลือกชุดโทนสีเทมเพลต:
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
                      {STUDIO_TEMPLATES.map((tmpl) => (
                        <div
                          key={tmpl.id}
                          onClick={() => setSelectedTemplateId(tmpl.id)}
                          className="hover-scale"
                          style={{
                            padding: "0.75rem",
                            borderRadius: "10px",
                            background: selectedTemplateId === tmpl.id ? "rgba(56, 189, 248, 0.15)" : "#0F172A",
                            border: selectedTemplateId === tmpl.id ? "2px solid #38BDF8" : "1px solid rgba(255,255,255,0.08)",
                            cursor: "pointer",
                            display: "flex",
                            flexDirection: "column",
                            gap: "0.2rem",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span style={{ fontWeight: "800", color: "#F8FAFC", fontSize: "0.85rem" }}>
                              {tmpl.name}
                            </span>
                            {selectedTemplateId === tmpl.id && <span style={{ color: "#38BDF8", fontSize: "0.8rem", fontWeight: "bold" }}>✓ ใช้งานอยู่</span>}
                          </div>
                          <span style={{ fontSize: "0.7rem", color: "#94A3B8" }}>
                            {tmpl.desc}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Tab 4: Text Details */}
                {studioActiveTab === "text" && (
                  <div style={{ padding: "1rem", display: "flex", flexDirection: "column", gap: "0.8rem" }}>
                    <div style={{ fontSize: "0.82rem", fontWeight: "bold", color: "#F8FAFC" }}>
                      ปรับแต่งข้อความส่วนหัวและท้าย:
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
                      <div>
                        <label style={{ fontSize: "0.72rem", color: "#94A3B8", fontWeight: "bold" }}>ป้าย Tag ด้านบน</label>
                        <input
                          type="text"
                          value={infoBadge}
                          onChange={(e) => setInfoBadge(e.target.value)}
                          style={{ width: "100%", padding: "0.4rem 0.6rem", background: "#0F172A", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "6px", color: "#F8FAFC", marginTop: "0.2rem", fontSize: "0.8rem" }}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: "0.72rem", color: "#94A3B8", fontWeight: "bold" }}>หัวข้อหลัก</label>
                        <input
                          type="text"
                          value={infoTitle}
                          onChange={(e) => setInfoTitle(e.target.value)}
                          style={{ width: "100%", padding: "0.4rem 0.6rem", background: "#0F172A", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "6px", color: "#F8FAFC", marginTop: "0.2rem", fontSize: "0.8rem" }}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: "0.72rem", color: "#94A3B8", fontWeight: "bold" }}>หัวข้อย่อย</label>
                        <input
                          type="text"
                          value={infoSubtitle}
                          onChange={(e) => setInfoSubtitle(e.target.value)}
                          style={{ width: "100%", padding: "0.4rem 0.6rem", background: "#0F172A", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "6px", color: "#F8FAFC", marginTop: "0.2rem", fontSize: "0.8rem" }}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: "0.72rem", color: "#94A3B8", fontWeight: "bold" }}>วันที่</label>
                        <input
                          type="text"
                          value={infoCustomDate}
                          onChange={(e) => setInfoCustomDate(e.target.value)}
                          style={{ width: "100%", padding: "0.4rem 0.6rem", background: "#0F172A", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "6px", color: "#F8FAFC", marginTop: "0.2rem", fontSize: "0.8rem" }}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: "0.72rem", color: "#94A3B8", fontWeight: "bold" }}>สถานที่แข่งขัน</label>
                        <input
                          type="text"
                          value={infoVenue}
                          onChange={(e) => setInfoVenue(e.target.value)}
                          style={{ width: "100%", padding: "0.4rem 0.6rem", background: "#0F172A", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "6px", color: "#F8FAFC", marginTop: "0.2rem", fontSize: "0.8rem" }}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: "0.72rem", color: "#94A3B8", fontWeight: "bold" }}>เครดิต Footer</label>
                        <input
                          type="text"
                          value={infoFooter}
                          onChange={(e) => setInfoFooter(e.target.value)}
                          style={{ width: "100%", padding: "0.4rem 0.6rem", background: "#0F172A", border: "1px solid rgba(255,255,255,0.15)", borderRadius: "6px", color: "#F8FAFC", marginTop: "0.2rem", fontSize: "0.8rem" }}
                        />
                      </div>
                    </div>
                  </div>
                )}

              </div>

              {/* Right Canvas Area (Canva Live WYSIWYG Artboard) */}
              <div style={{ flex: 1, background: "#0B1120", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "1.5rem", overflowY: "auto", position: "relative" }}>
                
                {/* Live Preview Scaling Wrapper */}
                <div
                  style={{
                    transform: posterAspect === "story" ? "scale(0.38)" : posterAspect === "landscape" ? "scale(0.52)" : "scale(0.46)",
                    transformOrigin: "center center",
                    boxShadow: "0 25px 60px rgba(0,0,0,0.6)",
                    borderRadius: "16px",
                  }}
                >
                  {/* The Actual Realtime Poster Node */}
                  <div
                    ref={canvaLivePosterRef}
                    style={{
                      width: posterAspect === "landscape" ? "1600px" : "1080px",
                      height: posterAspect === "story" ? "1920px" : posterAspect === "landscape" ? "900px" : "1440px",
                      background: currentTemplate.bg,
                      padding: posterAspect === "landscape" ? "2.5rem 3.5rem" : "3.5rem 3.5rem",
                      boxSizing: "border-box",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      color: currentTemplate.secondary,
                      position: "relative",
                      overflow: "hidden",
                    }}
                  >
                    {/* Header: Proportional */}
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.8rem", borderBottom: `2.5px solid ${currentTemplate.cardBorder}`, paddingBottom: "1.2rem" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "1.2rem" }}>
                          <div style={{ width: "75px", height: "75px", borderRadius: "16px", background: currentTemplate.headerBg, border: `2px solid ${currentTemplate.primary}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: "2.6rem" }}>
                            ⚽
                          </div>
                          <div>
                            <div style={{ display: "inline-block", background: currentTemplate.badgeBg, color: currentTemplate.badgeText, padding: "0.2rem 0.8rem", borderRadius: "20px", fontWeight: "900", fontSize: "0.9rem", marginBottom: "0.3rem" }}>
                              {infoBadge}
                            </div>
                            <h1 style={{ margin: 0, fontSize: "2.2rem", fontWeight: "900", color: currentTemplate.primary }}>
                              {infoTitle}
                            </h1>
                            <p style={{ margin: "0.2rem 0 0 0", fontSize: "1.15rem", color: currentTemplate.subtext }}>
                              {infoSubtitle}
                            </p>
                          </div>
                        </div>

                        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.4rem" }}>
                          <div style={{ background: currentTemplate.primary, color: currentTemplate.badgeText, padding: "0.45rem 1.6rem", borderRadius: "30px", fontWeight: "900", fontSize: "1.3rem" }}>
                            ถ้วย {division} • {ageGroup === "U14" ? "14 ปี" : ageGroup === "U16" ? "16 ปี" : "18 ปี"}
                          </div>
                          <div style={{ fontSize: "1.1rem", color: currentTemplate.secondary, background: currentTemplate.headerBg, padding: "0.25rem 0.9rem", borderRadius: "8px", border: `1px solid ${currentTemplate.cardBorder}`, fontWeight: "bold" }}>
                            📅 {infoCustomDate || selectedDate || "ประจำวัน"}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "1.1rem", color: currentTemplate.subtext, fontWeight: "600" }}>
                        <div>📍 {infoVenue || "ณ อาคารกีฬานิมิบุตร สนามกีฬาแห่งชาติ"}</div>
                        <div>🏆 กีฬาระหว่างโรงเรียน กรมพลศึกษา ({patternMatchCount} คู่การแข่งขัน)</div>
                      </div>
                    </div>

                    {/* Middle: Matches Container (Proportional) */}
                    <div
                      style={{
                        flex: 1,
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-around",
                        gap: layoutProportions.gap,
                        margin: "1.2rem 0",
                      }}
                    >
                      {activePosterMatches.map((match: any, i: number) => {
                        const isFinished = match.status === "จบการแข่งขัน";
                        const isLive = match.status.includes("Live") || match.status.includes("กำลัง");

                        return (
                          <div
                            key={match.id || i}
                            style={{
                              flex: 1,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              padding: layoutProportions.cardPadding,
                              background: currentTemplate.cardBg,
                              borderRadius: "14px",
                              border: isLive ? "2px solid #DC2626" : `1.5px solid ${currentTemplate.cardBorder}`,
                              boxShadow: "0 2px 8px rgba(0,0,0,0.03)",
                            }}
                          >
                            {/* Left: Time & Group */}
                            <div style={{ minWidth: "120px" }}>
                              <div style={{ fontSize: "0.95rem", color: currentTemplate.primary, fontWeight: "900" }}>
                                {match.group ? `สาย ${match.group}` : `คู่ที่ ${match.matchNo || i + 1}`}
                              </div>
                              <div style={{ fontSize: "1.25rem", fontWeight: "900", color: currentTemplate.secondary }}>
                                {match.time}
                              </div>
                            </div>

                            {/* Team A */}
                            <div style={{ flex: 1, textAlign: "right", fontSize: layoutProportions.teamFontSize, fontWeight: "900", paddingRight: "1.2rem", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {match.teamA}
                            </div>

                            {/* Center Score / VS Box */}
                            <div
                              style={{
                                padding: layoutProportions.scorePadding,
                                background: isLive ? "#DC2626" : isFinished ? currentTemplate.scoreBg : currentTemplate.headerBg,
                                borderRadius: "12px",
                                fontSize: layoutProportions.scoreFontSize,
                                fontWeight: "900",
                                color: isLive ? "#FFFFFF" : isFinished ? currentTemplate.scoreText : currentTemplate.subtext,
                                border: `2px solid ${isLive ? "#DC2626" : currentTemplate.primary}`,
                                minWidth: patternMatchCount === 1 ? "140px" : "95px",
                                textAlign: "center",
                              }}
                            >
                              {isFinished || isLive ? `${match.scoreA} - ${match.scoreB}` : "VS"}
                            </div>

                            {/* Team B */}
                            <div style={{ flex: 1, textAlign: "left", fontSize: layoutProportions.teamFontSize, fontWeight: "900", paddingLeft: "1.2rem", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {match.teamB}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Footer: Proportional */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: `1.5px solid ${currentTemplate.cardBorder}`, paddingTop: "1rem", fontSize: "1rem", color: currentTemplate.subtext }}>
                      <div>{infoFooter}</div>
                      <div>DPE Official Matchday Infographic 2569</div>
                    </div>
                  </div>
                </div>

              </div>

            </div>

          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* DEDICATED OFF-SCREEN CANVAS 3: TABLE POSTER (1200 x 1400) - WHITE BASE    */}
      {/* ========================================================================= */}
      <div style={{ position: "fixed", top: 0, left: "-21000px", width: "1200px", height: "1400px", zIndex: -20, overflow: "hidden" }}>
        <div
          ref={tablePosterRef}
          style={{
            width: "1200px",
            height: "1400px",
            background: "#FFFFFF",
            padding: "3rem 3.5rem",
            boxSizing: "border-box",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            color: "#0F172A",
            position: "relative",
          }}
        >
          {/* Header */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: `3px solid ${palette.dark}`, paddingBottom: "1.5rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "1.2rem" }}>
              <div style={{ width: "70px", height: "70px", borderRadius: "14px", background: palette.bgHeader, border: `2px solid ${palette.dark}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: "2.4rem" }}>
                🏆
              </div>
              <div>
                <h1 style={{ margin: 0, fontSize: "2.2rem", fontWeight: "900", color: palette.dark }}>
                  ตารางคะแนนการแข่งขันฟุตซอล
                </h1>
                <p style={{ margin: "0.2rem 0 0 0", fontSize: "1.15rem", color: "#64748B" }}>
                  กีฬาระหว่างโรงเรียน กรมพลศึกษา ประจำปีการศึกษา 2569
                </p>
              </div>
            </div>

            <div style={{ background: palette.dark, color: "#FFFFFF", padding: "0.4rem 1.5rem", borderRadius: "30px", fontWeight: "900", fontSize: "1.3rem" }}>
              ถ้วย {division} • {ageGroup === "U14" ? "14 ปี" : ageGroup === "U16" ? "16 ปี" : "18 ปี"}
            </div>
          </div>

          {/* Groups Grid */}
          <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.2rem", margin: "1.5rem 0", alignContent: "center" }}>
            {calculatedGroups.map((group) => (
              <div key={group.name} style={{ background: palette.bgSubtle, borderRadius: "12px", border: `1.5px solid ${palette.border}`, padding: "1rem 1.2rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.6rem" }}>
                  <span style={{ fontWeight: "900", fontSize: "1.2rem", color: palette.dark }}>สาย {group.name}</span>
                </div>
                <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "center", fontSize: "0.85rem" }}>
                  <thead>
                    <tr style={{ color: "#64748B", background: "#FFFFFF", borderBottom: `1px solid ${palette.border}`, height: "28px" }}>
                      <th style={{ textAlign: "left", width: "24px", paddingLeft: "4px" }}>#</th>
                      <th style={{ textAlign: "left" }}>ทีม</th>
                      <th style={{ width: "32px" }}>P</th>
                      <th style={{ width: "28px" }}>W</th>
                      <th style={{ width: "28px" }}>GF</th>
                      <th style={{ width: "28px" }}>GA</th>
                      <th style={{ width: "32px" }}>GD</th>
                      <th style={{ width: "36px", color: palette.dark, fontWeight: "900" }}>PTS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.teams.map((team: any, idx: number) => (
                      <tr key={team.id} style={{ height: "32px", borderBottom: "1px solid #E2E8F0", background: idx < 2 ? palette.bgHeader : "transparent" }}>
                        <td style={{ textAlign: "left", paddingLeft: "4px", fontWeight: "bold", color: idx < 2 ? palette.dark : "inherit" }}>{idx + 1}</td>
                        <td style={{ textAlign: "left", fontWeight: "bold", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{team.name}</td>
                        <td>{team.played}</td>
                        <td>{team.won}</td>
                        <td>{team.gf}</td>
                        <td>{team.ga}</td>
                        <td style={{ color: team.gd > 0 ? palette.dark : team.gd < 0 ? "#DC2626" : "inherit", fontWeight: "bold" }}>{team.gd > 0 ? `+${team.gd}` : team.gd}</td>
                        <td style={{ fontWeight: "900", color: palette.dark, fontSize: "1.05rem" }}>{team.points}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>

          {/* Footer */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1.5px solid #E2E8F0", paddingTop: "1rem", fontSize: "0.95rem", color: "#64748B" }}>
            <div>กรมพลศึกษา กระทรวงการท่องเที่ยวและกีฬา (DPE)</div>
            <div>รายงานผลการแข่งขันสด • Futsal DPE Report 2569</div>
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* MATCH EVENT MODAL (Center Timeline)                      */}
      {/* ======================================================== */}
      {selectedMatch && (
        <div
          onClick={() => setSelectedMatch(null)}
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(15, 23, 42, 0.7)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
            backdropFilter: "blur(4px)",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "600px",
              background: "#FFFFFF",
              position: "relative",
              borderRadius: "14px",
              padding: "1.4rem",
              border: `1px solid ${palette.border}`,
              boxShadow: "0 10px 30px rgba(0,0,0,0.15)",
            }}
          >
            {/* Close Button */}
            <button
              onClick={() => setSelectedMatch(null)}
              style={{
                position: "absolute",
                top: "0.6rem",
                right: "0.6rem",
                color: "#64748B",
                fontSize: "1.5rem",
                background: "transparent",
                border: "none",
                cursor: "pointer",
              }}
            >
              &times;
            </button>

            {/* Modal Match Header */}
            <div style={{ textAlign: "center", marginBottom: "1.2rem" }}>
              <div style={{ color: palette.dark, fontSize: "0.78rem", fontWeight: "900", letterSpacing: "1px", marginBottom: "0.3rem" }}>
                {selectedMatch.status.toUpperCase()} • {selectedMatch.time} • {selectedMatch.date}
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "0.8rem" }}>
                <h3 style={{ flex: 1, textAlign: "right", fontSize: "1.15rem", margin: 0, color: "#0F172A" }}>
                  {selectedMatch.teamA}
                </h3>
                <div style={{ background: palette.bgHeader, padding: "0.35rem 1rem", borderRadius: "8px", fontSize: "1.4rem", fontWeight: "900", color: palette.dark, border: `1.5px solid ${palette.border}` }}>
                  {selectedMatch.status === "ยังไม่แข่งขัน" ? "VS" : `${selectedMatch.scoreA} - ${selectedMatch.scoreB}`}
                </div>
                <h3 style={{ flex: 1, textAlign: "left", fontSize: "1.15rem", margin: 0, color: "#0F172A" }}>
                  {selectedMatch.teamB}
                </h3>
              </div>
            </div>

            {/* Center Timeline */}
            <div style={{ position: "relative", padding: "0.4rem 0" }}>
              <div style={{ position: "absolute", top: 0, bottom: 0, left: "50%", width: "2px", background: "#E2E8F0", transform: "translateX(-50%)" }} />
              
              <div style={{ display: "flex", flexDirection: "column", gap: "0.8rem" }}>
                {(selectedMatch.events || []).map((ev: any, i: number) => {
                  const isTeamA = ev.team === "A";
                  return (
                    <div key={i} style={{ display: "flex", alignItems: "center", width: "100%" }}>
                      {/* Left: Team A event */}
                      <div style={{ flex: 1, textAlign: "right", paddingRight: "1rem" }}>
                        {isTeamA && <span style={{ fontSize: "0.84rem", fontWeight: "bold", color: "#0F172A" }}>{ev.player}</span>}
                      </div>

                      {/* Center: Badge */}
                      <div style={{ width: "50px", display: "flex", flexDirection: "column", alignItems: "center", zIndex: 2, background: "#FFFFFF", padding: "0.1rem 0" }}>
                        <div style={{ width: "22px", height: "22px", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", background: ev.type === "goal" ? palette.dark : "#F59E0B", color: "#FFFFFF", fontSize: "0.68rem", fontWeight: "bold" }}>
                          {ev.type === "goal" ? "⚽" : "🟨"}
                        </div>
                        <span style={{ fontSize: "0.68rem", color: palette.dark, fontWeight: "bold", marginTop: "0.1rem" }}>{ev.min}</span>
                      </div>

                      {/* Right: Team B event */}
                      <div style={{ flex: 1, textAlign: "left", paddingLeft: "1rem" }}>
                        {!isTeamA && <span style={{ fontSize: "0.84rem", fontWeight: "bold", color: "#0F172A" }}>{ev.player}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

          </div>
        </div>
      )}

      {/* ── 5. TEAM MATCH HISTORY POPUP MODAL ── */}
      {selectedTeamHistory && (
        <div
          id="team-history-modal"
          onClick={() => setSelectedTeamHistory(null)}
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(15, 23, 42, 0.75)",
            backdropFilter: "blur(6px)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-in"
            style={{
              background: "#FFFFFF",
              width: "100%",
              maxWidth: "620px",
              maxHeight: "88vh",
              borderRadius: "16px",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
              border: `1.5px solid ${palette.border}`,
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                background: `linear-gradient(135deg, ${palette.bgHeader} 0%, #FFFFFF 100%)`,
                padding: "1.2rem 1.4rem",
                borderBottom: `1px solid ${palette.border}`,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: "1rem",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.8rem" }}>
                <div
                  style={{
                    width: "46px",
                    height: "46px",
                    borderRadius: "12px",
                    background: palette.dark,
                    color: "#FFFFFF",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "1.4rem",
                    boxShadow: "0 4px 10px rgba(0,0,0,0.15)",
                    flexShrink: 0,
                  }}
                >
                  🛡️
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: "1.25rem", fontWeight: "900", color: "#0F172A" }}>
                    {selectedTeamHistory}
                  </h3>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", marginTop: "0.25rem", flexWrap: "wrap" }}>
                    <span style={{ fontSize: "0.78rem", fontWeight: "bold", color: palette.dark, background: "#FFFFFF", border: `1px solid ${palette.border}`, padding: "0.1rem 0.5rem", borderRadius: "999px" }}>
                      ถ้วย {division} • {ageGroup === "U14" ? "14 ปี" : ageGroup === "U16" ? "16 ปี" : "18 ปี"}
                    </span>
                    {selectedTeamStats?.groupName && (
                      <span style={{ fontSize: "0.78rem", fontWeight: "bold", color: "#475569", background: "#F1F5F9", padding: "0.1rem 0.5rem", borderRadius: "999px" }}>
                        สาย {selectedTeamStats.groupName}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedTeamHistory(null)}
                className="hover-scale"
                style={{
                  background: "#F1F5F9",
                  border: "none",
                  width: "34px",
                  height: "34px",
                  borderRadius: "50%",
                  cursor: "pointer",
                  fontWeight: "900",
                  color: "#64748B",
                  fontSize: "1rem",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  transition: "all 0.15s",
                }}
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: "1.2rem 1.4rem", overflowY: "auto", display: "flex", flexDirection: "column", gap: "1.1rem" }}>
              {/* Stat Pills Grid */}
              {selectedTeamStats && (
                <div>
                  <div style={{ fontSize: "0.8rem", fontWeight: "800", color: "#64748B", marginBottom: "0.45rem" }}>
                    📊 ผลงานในรอบแบ่งกลุ่ม
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(6, 1fr)",
                      gap: "0.4rem",
                      background: "#F8FAFC",
                      padding: "0.65rem",
                      borderRadius: "12px",
                      border: "1px solid #E2E8F0",
                      textAlign: "center",
                    }}
                  >
                    <div>
                      <div style={{ fontSize: "0.68rem", color: "#64748B" }}>แข่ง</div>
                      <div style={{ fontSize: "1.05rem", fontWeight: "800", color: "#0F172A" }}>{selectedTeamStats.played}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: "0.68rem", color: "#16A34A" }}>ชนะ</div>
                      <div style={{ fontSize: "1.05rem", fontWeight: "800", color: "#16A34A" }}>{selectedTeamStats.won}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: "0.68rem", color: "#CA8A04" }}>เสมอ</div>
                      <div style={{ fontSize: "1.05rem", fontWeight: "800", color: "#CA8A04" }}>{selectedTeamStats.drawn}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: "0.68rem", color: "#DC2626" }}>แพ้</div>
                      <div style={{ fontSize: "1.05rem", fontWeight: "800", color: "#DC2626" }}>{selectedTeamStats.lost}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: "0.68rem", color: "#64748B" }}>+/-</div>
                      <div style={{ fontSize: "1.05rem", fontWeight: "800", color: selectedTeamStats.gd > 0 ? "#16A34A" : selectedTeamStats.gd < 0 ? "#DC2626" : "#0F172A" }}>
                        {selectedTeamStats.gd > 0 ? `+${selectedTeamStats.gd}` : selectedTeamStats.gd}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontSize: "0.68rem", color: palette.dark, fontWeight: "bold" }}>แต้ม</div>
                      <div style={{ fontSize: "1.15rem", fontWeight: "900", color: palette.dark }}>{selectedTeamStats.points}</div>
                    </div>
                  </div>
                </div>
              )}

              {/* Match List */}
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.55rem" }}>
                  <div style={{ fontSize: "0.85rem", fontWeight: "800", color: "#0F172A" }}>
                    📜 โปรแกรมและประวัติการแข่งขัน ({selectedTeamMatches.length} นัด)
                  </div>
                </div>

                {selectedTeamMatches.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "2rem", color: "#94A3B8", background: "#F8FAFC", borderRadius: "10px", fontSize: "0.88rem" }}>
                    ยังไม่พบโปรแกรมการแข่งขันสำหรับทีมนี้
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
                    {selectedTeamMatches.map((match: any) => {
                      const isTeamA = match.teamA === selectedTeamHistory;
                      const myScore = isTeamA ? Number(match.scoreA) : Number(match.scoreB);
                      const opScore = isTeamA ? Number(match.scoreB) : Number(match.scoreA);
                      const opTeam = isTeamA ? match.teamB : match.teamA;
                      const isFinished = match.status === "จบการแข่งขัน" || match.status === "finished";
                      const isLive = match.status?.includes("Live") || match.status?.includes("กำลัง");

                      let resultBadge = null;
                      let matchBg = "#FFFFFF";

                      if (isFinished) {
                        if (myScore > opScore) {
                          resultBadge = <span style={{ background: "#DCFCE7", color: "#16A34A", padding: "0.15rem 0.55rem", borderRadius: "6px", fontSize: "0.74rem", fontWeight: "800" }}>ชนะ (+3)</span>;
                          matchBg = "#F0FDF4";
                        } else if (myScore === opScore) {
                          resultBadge = <span style={{ background: "#FEF9C3", color: "#CA8A04", padding: "0.15rem 0.55rem", borderRadius: "6px", fontSize: "0.74rem", fontWeight: "800" }}>เสมอ (+1)</span>;
                          matchBg = "#FEFCE8";
                        } else {
                          resultBadge = <span style={{ background: "#FEE2E2", color: "#DC2626", padding: "0.15rem 0.55rem", borderRadius: "6px", fontSize: "0.74rem", fontWeight: "800" }}>แพ้ (0)</span>;
                          matchBg = "#FEF2F2";
                        }
                      } else if (isLive) {
                        resultBadge = <span style={{ background: "#FEE2E2", color: "#EF4444", padding: "0.15rem 0.55rem", borderRadius: "6px", fontSize: "0.74rem", fontWeight: "800", animation: "pulse 1.5s infinite" }}>🔴 กำลังแข่ง</span>;
                        matchBg = "#FFF7ED";
                      } else {
                        resultBadge = <span style={{ background: "#F1F5F9", color: "#64748B", padding: "0.15rem 0.55rem", borderRadius: "6px", fontSize: "0.74rem", fontWeight: "700" }}>⏳ รอแข่ง</span>;
                      }

                      return (
                        <div
                          key={match.id || match.matchNo}
                          style={{
                            background: matchBg,
                            border: "1px solid #E2E8F0",
                            borderRadius: "10px",
                            padding: "0.75rem 0.9rem",
                            display: "flex",
                            flexDirection: "column",
                            gap: "0.45rem",
                            boxShadow: "0 1px 3px rgba(0,0,0,0.02)",
                          }}
                        >
                          {/* Match Info Header */}
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.74rem", color: "#64748B" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
                              <span style={{ fontWeight: "800", color: "#0F172A" }}>คู่ที่ {match.matchNo}</span>
                              <span>•</span>
                              <span>🗓️ {match.date}</span>
                              <span>•</span>
                              <span>⏰ {match.time}</span>
                              {match.group && (
                                <>
                                  <span>•</span>
                                  <span style={{ color: palette.dark, fontWeight: "bold" }}>
                                    {match.group.includes("รอบ") ? match.group : `สาย ${match.group}`}
                                  </span>
                                </>
                              )}
                            </div>
                            {resultBadge}
                          </div>

                          {/* Match Teams & Score Row */}
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem", padding: "0.25rem 0" }}>
                            {/* Team A (or Selected Team) */}
                            <div style={{ flex: 1, textAlign: "right", fontWeight: isTeamA ? "900" : "600", color: isTeamA ? palette.dark : "#0F172A", fontSize: "0.88rem" }}>
                              {match.teamA}
                              {isTeamA && <span style={{ marginLeft: "0.3rem", fontSize: "0.72rem", background: palette.bgHeader, color: palette.dark, padding: "0.1rem 0.35rem", borderRadius: "4px" }}>ทีมเรา</span>}
                            </div>

                            {/* Score / VS Box */}
                            <div
                              style={{
                                minWidth: "75px",
                                textAlign: "center",
                                padding: "0.25rem 0.6rem",
                                background: "#FFFFFF",
                                borderRadius: "8px",
                                border: "1px solid #CBD5E1",
                                fontWeight: "900",
                                fontSize: isFinished || isLive ? "1.05rem" : "0.85rem",
                                color: isFinished || isLive ? "#0F172A" : "#64748B",
                                boxShadow: "0 1px 2px rgba(0,0,0,0.05)",
                              }}
                            >
                              {isFinished || isLive ? `${match.scoreA} - ${match.scoreB}` : "VS"}
                            </div>

                            {/* Team B */}
                            <div style={{ flex: 1, textAlign: "left", fontWeight: !isTeamA ? "900" : "600", color: !isTeamA ? palette.dark : "#0F172A", fontSize: "0.88rem" }}>
                              {!isTeamA && <span style={{ marginRight: "0.3rem", fontSize: "0.72rem", background: palette.bgHeader, color: palette.dark, padding: "0.1rem 0.35rem", borderRadius: "4px" }}>ทีมเรา</span>}
                              {match.teamB}
                            </div>
                          </div>

                          {/* Events inside this match (if any) */}
                          {match.events && match.events.length > 0 && (
                            <div style={{ borderTop: "1px dashed #E2E8F0", paddingTop: "0.35rem", marginTop: "0.1rem", display: "flex", flexWrap: "wrap", gap: "0.35rem", fontSize: "0.72rem" }}>
                              {match.events.map((ev: any, evIdx: number) => {
                                const evIsMyTeam = (ev.team === "A" && isTeamA) || (ev.team === "B" && !isTeamA);
                                return (
                                  <span
                                    key={evIdx}
                                    style={{
                                      background: evIsMyTeam ? palette.bgHeader : "#F1F5F9",
                                      color: evIsMyTeam ? palette.dark : "#475569",
                                      padding: "0.1rem 0.4rem",
                                      borderRadius: "4px",
                                      fontWeight: evIsMyTeam ? "bold" : "normal",
                                    }}
                                  >
                                    {ev.type === "goal" ? "⚽" : ev.type === "yellow" ? "🟨" : "🟥"} {ev.player} ({ev.min})
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div style={{ padding: "0.8rem 1.4rem", background: "#F8FAFC", borderTop: "1px solid #E2E8F0", display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                onClick={() => setSelectedTeamHistory(null)}
                className="hover-scale"
                style={{
                  padding: "0.45rem 1.2rem",
                  borderRadius: "8px",
                  background: palette.dark,
                  color: "#FFFFFF",
                  border: "none",
                  fontWeight: "bold",
                  fontSize: "0.84rem",
                  cursor: "pointer",
                  boxShadow: "0 2px 6px rgba(0,0,0,0.1)",
                }}
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
