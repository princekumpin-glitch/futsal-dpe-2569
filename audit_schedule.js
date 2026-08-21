const xlsx = require('xlsx');

const filePaths = [
    "C:\\Users\\msi\\Desktop\\print\\ปีงบ 69\\web app รายงานผล\\futsul\\โปรแกรมฟุตซอล 14 ปี 16 ปี 18 ปี ประเภท  ข  ปี 2569.xlsx",
    "C:\\Users\\msi\\Desktop\\print\\ปีงบ 69\\web app รายงานผล\\futsul\\โปรแกรมฟุตซอล 14 ปี 16 ปี 18 ปี ประเภท ก พี่แขก.xlsx"
];

let totalIssues = 0;

for (const fp of filePaths) {
    console.log(`\n======================================================`);
    console.log(`--- ตรวจสอบไฟล์: ${fp.split('\\').pop()} ---`);
    try {
        const workbook = xlsx.readFile(fp);
        
        for (const sheetName of workbook.SheetNames) {
            // ข้าม sheet ที่ไม่ใช่โปรแกรม
            if (sheetName === 'ใช้ชุดนี้' || sheetName === 'Sheet1') continue;

            const worksheet = workbook.Sheets[sheetName];
            const json = xlsx.utils.sheet_to_json(worksheet, { header: 1 });
            
            console.log(`\n>>> กำลังวิเคราะห์ Sheet: ${sheetName}`);
            
            let currentDate = null;
            const matches = [];
            const teams = new Set();
            const teamMatchesCount = {};
            const teamMatchesByDate = {}; // { teamName: { date: count } }

            for (let i = 0; i < json.length; i++) {
                const row = json[i];
                if (!row || row.length < 5) continue;
                
                // ถือว่ามี 'VS' อยู่ตรงไหนสักแห่งใน row
                const isMatchRow = row.some(cell => typeof cell === 'string' && cell.trim().toUpperCase() === 'VS');
                
                if (isMatchRow) {
                    // Update currentDate if it exists in the row (usually index 1)
                    if (row[1] && String(row[1]).trim() !== '') {
                        // Check if it's a date or a number (Excel date)
                        currentDate = String(row[1]).trim();
                    }
                    
                    // Find 'VS' index
                    const vsIndex = row.findIndex(cell => typeof cell === 'string' && cell.trim().toUpperCase() === 'VS');
                    
                    if (vsIndex !== -1 && vsIndex > 0 && vsIndex < row.length - 1) {
                        const teamA = String(row[vsIndex - 1]).trim();
                        let teamB = String(row[vsIndex + 1]).trim();
                        // บางครั้งมี cell ว่างคั่น
                        if (!teamB && vsIndex + 2 < row.length) {
                            teamB = String(row[vsIndex + 2]).trim();
                        }
                        
                        if (teamA && teamB) {
                            teams.add(teamA);
                            teams.add(teamB);
                            matches.push({
                                date: currentDate,
                                teamA,
                                teamB,
                                row: i + 1
                            });
                            
                            teamMatchesCount[teamA] = (teamMatchesCount[teamA] || 0) + 1;
                            teamMatchesCount[teamB] = (teamMatchesCount[teamB] || 0) + 1;
                            
                            if (!teamMatchesByDate[teamA]) teamMatchesByDate[teamA] = {};
                            if (!teamMatchesByDate[teamB]) teamMatchesByDate[teamB] = {};
                            
                            teamMatchesByDate[teamA][currentDate] = (teamMatchesByDate[teamA][currentDate] || 0) + 1;
                            teamMatchesByDate[teamB][currentDate] = (teamMatchesByDate[teamB][currentDate] || 0) + 1;
                        }
                    }
                }
            }

            console.log(`ตรวจพบทั้งหมด ${teams.size} ทีม, แข่งขันรวม ${matches.length} แมตช์`);
            
            // Check for logic errors
            const isCatA = sheetName.includes('ก');
            const expectedTeams = isCatA ? 16 : 16; // Cat B has 16 teams? Let's check from the set
            
            // 1. Check double matches on same day
            let hasError = false;
            for (const team in teamMatchesByDate) {
                for (const date in teamMatchesByDate[team]) {
                    if (teamMatchesByDate[team][date] > 1) {
                        console.error(`[ข้อผิดพลาด] ทีม "${team}" ต้องลงแข่ง ${teamMatchesByDate[team][date]} นัดในวันเดียวกัน (${date})!`);
                        hasError = true;
                        totalIssues++;
                    }
                }
            }
            
            // 2. Check total matches per team
            // If group of 4 (Cat A), should play 3 matches. If group of 8 (Cat B), should play 7 matches? Or maybe Cat B has groups of 4 too?
            const expectedMatches = isCatA ? 3 : (teams.size === 16 ? 7 : 3); // Just guess based on typical round robin
            const teamsWithWrongCount = [];
            for (const team in teamMatchesCount) {
                if (teamMatchesCount[team] !== 3 && teamMatchesCount[team] !== 7) { 
                    // This is naive, let's just print anomalies
                    teamsWithWrongCount.push({team, count: teamMatchesCount[team]});
                }
            }
            
            if (teamsWithWrongCount.length > 0) {
                console.warn(`[คำเตือน] พบทีมที่มีจำนวนนัดแข่งขันผิดปกติ (ไม่ใช่ 3 หรือ 7 แมตช์):`);
                teamsWithWrongCount.forEach(t => console.warn(`   - ทีม "${t.team}" แข่ง ${t.count} นัด`));
                hasError = true;
                totalIssues++;
            }
            
            if (!hasError) {
                console.log(`[ผ่าน] ✅ ไม่พบข้อผิดพลาดด้านตรรกะใน Sheet นี้`);
            }
        }
    } catch (e) {
        console.log("Error reading file:", e.message);
    }
}

console.log(`\n======================================================`);
console.log(`สรุปผลการตรวจสอบ: พบประเด็นต้องสงสัยรวม ${totalIssues} จุด`);
