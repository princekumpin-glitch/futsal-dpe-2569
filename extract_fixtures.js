const xlsx = require('xlsx');
const fs = require('fs');

const filePaths = [
    "C:\\Users\\msi\\Desktop\\print\\ปีงบ 69\\web app รายงานผล\\futsul\\โปรแกรมฟุตซอล 14 ปี 16 ปี 18 ปี ประเภท  ข  ปี 2569.xlsx",
    "C:\\Users\\msi\\Desktop\\print\\ปีงบ 69\\web app รายงานผล\\futsul\\โปรแกรมฟุตซอล 14 ปี 16 ปี 18 ปี ประเภท ก พี่แขก.xlsx"
];

const fixtures = {};

function cleanTeamName(name) {
    if (!name) return "";
    return name.toString().trim().replace(/  +/g, ' ');
}

function parseExcelDate(value) {
    if (!value) return "ไม่ระบุวันที่";
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'number') {
        // Excel serial date (e.g. 46253)
        // If it's extremely large like 244585, they might have typed something weird like a string without spaces
        if (value > 100000) return value.toString(); 
        const date = new Date(Math.round((value - 25569) * 86400 * 1000));
        return date.toLocaleDateString('th-TH', { year: '2-digit', month: 'short', day: 'numeric' });
    }
    return String(value);
}

let globalId = 1;

for (const fp of filePaths) {
    try {
        const workbook = xlsx.readFile(fp);
        for (const sheetName of workbook.SheetNames) {
            if (sheetName === 'ใช้ชุดนี้' || sheetName === 'Sheet1') continue;

            const isCatA = sheetName.includes('ก');
            const division = isCatA ? 'ก' : 'ข';
            let ageGroup = 'U14';
            if (sheetName.includes('16')) ageGroup = 'U16';
            if (sheetName.includes('18')) ageGroup = 'U18';

            const key = `${division}_${ageGroup}`;
            if (!fixtures[key]) fixtures[key] = [];

            const worksheet = workbook.Sheets[sheetName];
            const json = xlsx.utils.sheet_to_json(worksheet, { header: 1 });
            
            let currentDate = "ไม่ระบุวันที่";

            for (let i = 0; i < json.length; i++) {
                const row = json[i];
                if (!row || row.length < 5) continue;
                
                const isMatchRow = row.some(cell => typeof cell === 'string' && cell.trim().toUpperCase() === 'VS');
                
                if (isMatchRow) {
                    if (row[1] !== undefined && row[1] !== null && String(row[1]).trim() !== '') {
                        currentDate = parseExcelDate(row[1]);
                    }
                    
                    const time = (row[2] && String(row[2]).trim() !== '') ? String(row[2]).trim() : "00.00 น.";
                    
                    const vsIndex = row.findIndex(cell => typeof cell === 'string' && cell.trim().toUpperCase() === 'VS');
                    if (vsIndex !== -1 && vsIndex > 0 && vsIndex < row.length - 1) {
                        const teamA = cleanTeamName(row[vsIndex - 1]);
                        let teamB = cleanTeamName(row[vsIndex + 1]);
                        if (!teamB && vsIndex + 2 < row.length) {
                            teamB = cleanTeamName(row[vsIndex + 2]);
                        }
                        
                        if (teamA && teamB) {
                            fixtures[key].push({
                                id: globalId++,
                                date: currentDate,
                                time: time,
                                teamA: teamA,
                                teamB: teamB,
                                scoreA: 0,
                                scoreB: 0,
                                status: 'ยังไม่แข่งขัน'
                            });
                        }
                    }
                }
            }
        }
    } catch (e) {
        console.error("Error reading file:", e.message);
    }
}

const dataDir = './src/data';
if (!fs.existsSync(dataDir)){
    fs.mkdirSync(dataDir, { recursive: true });
}

fs.writeFileSync(`${dataDir}/fixtures.json`, JSON.stringify(fixtures, null, 2));
console.log('Successfully generated src/data/fixtures.json');
