const xlsx = require('xlsx');
const fs = require('fs');

const filePaths = [
    {
        path: "C:\\Users\\msi\\Desktop\\print\\ปีงบ 69\\web app รายงานผล\\futsul\\โปรแกรมฟุตซอล 14 ปี 16 ปี 18 ปี ประเภท ก พี่แขก.xlsx",
        division: "ก"
    },
    {
        path: "C:\\Users\\msi\\Desktop\\print\\ปีงบ 69\\web app รายงานผล\\futsul\\โปรแกรมฟุตซอล 14 ปี 16 ปี 18 ปี ประเภท  ข  ปี 2569.xlsx",
        division: "ข"
    }
];

function cleanName(name) {
    if (!name) return "";
    return name.toString().trim()
        .replace(/  +/g, ' ')
        .replace(/\"/g, '')
        .replace(/๖/g, '6'); // Normalize Thai numeral 6 to 6
}

function formatDate(val) {
    if (!val) return "";
    if (val instanceof Date) {
        const d = new Date(val.getTime() + 7 * 3600 * 1000);
        const day = d.getUTCDate();
        const monthNames = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
        const month = monthNames[d.getUTCMonth()];
        return `${day} ${month} 69`;
    }
    let s = String(val).trim();
    s = s.replace(/๑/g, '1').replace(/๒/g, '2').replace(/๓/g, '3').replace(/๔/g, '4')
         .replace(/๕/g, '5').replace(/๖/g, '6').replace(/๗/g, '7').replace(/๘/g, '8')
         .replace(/๙/g, '9').replace(/๐/g, '0');
    s = s.replace(/2569/g, '69').replace(/ 12$/g, ' 69');
    return s;
}

const allData = {
    groups: {},
    fixtures: {}
};

let globalId = 1;

for (const item of filePaths) {
    const workbook = xlsx.readFile(item.path, { cellDates: true });
    for (const sheetName of workbook.SheetNames) {
        if (sheetName === 'ใช้ชุดนี้' || sheetName === 'Sheet1') continue;

        let ageGroup = 'U14';
        if (sheetName.includes('16')) ageGroup = 'U16';
        if (sheetName.includes('18')) ageGroup = 'U18';

        const key = `${item.division}_${ageGroup}`;
        allData.groups[key] = [];
        allData.fixtures[key] = [];

        const worksheet = workbook.Sheets[sheetName];
        const json = xlsx.utils.sheet_to_json(worksheet, { header: 1 });

        // 1. Extract Group Teams from header
        if (item.division === 'ก') {
            // 4 groups: A, B, C, D
            const groupsMap = { 'A': [], 'B': [], 'C': [], 'D': [] };
            for (let r = 6; r <= 11; r++) {
                const row = json[r];
                if (!row) continue;
                // row might have [1, "TeamA", null, 2, "TeamB", 3, "TeamC", 4, "TeamD"] or similar
                // Let's find team names in row
                const rowFiltered = row.filter(c => c !== null && c !== undefined && String(c).trim() !== '');
                // Inspect cell by cell
                for (let c = 0; c < row.length; c++) {
                    const cell = cleanName(row[c]);
                    if (!cell || !isNaN(cell) || cell.startsWith('สาย')) continue;
                    if (c <= 2 && !groupsMap['A'].includes(cell)) groupsMap['A'].push(cell);
                    else if (c <= 4 && !groupsMap['B'].includes(cell)) groupsMap['B'].push(cell);
                    else if (c <= 6 && !groupsMap['C'].includes(cell)) groupsMap['C'].push(cell);
                    else if (c <= 8 && !groupsMap['D'].includes(cell)) groupsMap['D'].push(cell);
                }
            }
            allData.groups[key] = Object.keys(groupsMap).map(gName => ({
                name: gName,
                teams: groupsMap[gName]
            }));
        } else {
            // Division ข: 2 groups: A, B
            const groupsMap = { 'A': [], 'B': [] };
            for (let r = 6; r <= 13; r++) {
                const row = json[r];
                if (!row) continue;
                for (let c = 0; c < row.length; c++) {
                    const cell = cleanName(row[c]);
                    if (!cell || !isNaN(cell) || cell.startsWith('สาย')) continue;
                    if (c <= 4 && !groupsMap['A'].includes(cell)) groupsMap['A'].push(cell);
                    else if (c > 4 && !groupsMap['B'].includes(cell)) groupsMap['B'].push(cell);
                }
            }
            allData.groups[key] = Object.keys(groupsMap).map(gName => ({
                name: gName,
                teams: groupsMap[gName]
            }));
        }

        // 2. Extract Matches
        let currentDate = "";
        for (let i = 10; i < json.length; i++) {
            const row = json[i];
            if (!row || row.length < 5) continue;

            const vsIndex = row.findIndex(c => typeof c === 'string' && c.trim().toUpperCase() === 'VS');
            if (vsIndex !== -1 && vsIndex > 0 && vsIndex < row.length - 1) {
                // Date column is typically column 1
                if (row[1] !== undefined && row[1] !== null && String(row[1]).trim() !== '') {
                    currentDate = formatDate(row[1]);
                }

                const time = (row[2] && String(row[2]).trim() !== '') ? String(row[2]).trim() : "10.00 น.";
                const groupOrRound = row[3] ? String(row[3]).trim() : "";
                const teamA = cleanName(row[vsIndex - 1]);
                let teamB = cleanName(row[vsIndex + 1]);
                if (!teamB && vsIndex + 2 < row.length) {
                    teamB = cleanName(row[vsIndex + 2]);
                }
                const round = row[row.length - 2] ? String(row[row.length - 2]).trim() : (row[vsIndex + 2] ? String(row[vsIndex + 2]).trim() : "รอบแรก");

                if (teamA && teamB) {
                    allData.fixtures[key].push({
                        id: globalId++,
                        matchNo: typeof row[0] === 'number' ? row[0] : allData.fixtures[key].length + 1,
                        date: currentDate || "ไม่ระบุวันที่",
                        time: time,
                        group: groupOrRound,
                        round: round,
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

fs.writeFileSync('./src/data/tournament_data.json', JSON.stringify(allData, null, 2));
console.log('Successfully generated src/data/tournament_data.json');
