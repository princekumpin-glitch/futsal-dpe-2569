const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');

const FILE_KOR = 'C:/Users/msi/Desktop/print/ปีงบ 69/web app รายงานผล/futsul/โปรแกรมฟุตซอล 14 ปี 16 ปี 18 ปี ประเภท ก พี่แขก.xlsx';
const FILE_KHOR = 'C:/Users/msi/Desktop/print/ปีงบ 69/web app รายงานผล/futsul/โปรแกรมฟุตซอล 14 ปี 16 ปี 18 ปี ประเภท  ข  ปี 2569.xlsx';
const DATA_JSON = 'src/data/tournament_data.json';

const THAI_MONTHS = {
  'Jan': 'ม.ค.', 'Feb': 'ก.พ.', 'Mar': 'มี.ค.', 'Apr': 'เม.ย.', 'May': 'พ.ค.', 'Jun': 'มิ.ย.',
  'Jul': 'ก.ค.', 'Aug': 'ส.ค.', 'Sep': 'ก.ย.', 'Oct': 'ต.ค.', 'Nov': 'พ.ย.', 'Dec': 'ธ.ค.'
};

function parseExcelDate(dateStr) {
  // Assuming dateStr like '24-Aug-69'
  if (!dateStr || typeof dateStr !== 'string') return null;
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const d = parseInt(parts[0], 10);
    const m = THAI_MONTHS[parts[1]] || parts[1];
    const y = parts[2];
    return `${d} ${m} ${y}`;
  }
  return dateStr;
}

function processSheet(workbook, sheetName) {
  const ws = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(ws, {header:1, raw:false, dateNF:'DD-MMM-YY'});
  
  let matches = [];
  let headerRowIdx = -1;
  
  // Find header row
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.includes('คู่ที่') && row.includes('เวลา')) {
      headerRowIdx = i;
      break;
    }
  }
  
  if (headerRowIdx === -1) return [];
  
  let currentDate = null;
  
  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;
    
    // Sometimes row[0] is empty. If it's a valid match row, it should have a match number or time.
    let matchNo = parseInt(row[0], 10);
    let rawDate = row[1];
    let time = row[2];
    let group = row[3] || "";
    let teamA = row[4];
    let teamB = row[6]; // usually row[5] is VS
    
    // In some sheets, the columns might be shifted if "คู่ที่" is not at index 0.
    // Let's rely on standard column structure based on previous dump: 
    // 0: คู่ที่, 1: วันแข่งขัน, 2: เวลา, 3: สาย, 4: คู่แข่งขัน (Team A), 5: (VS), 6: (Team B)
    
    if (isNaN(matchNo) && time) {
      // maybe not a match row, skip
      continue;
    }
    if (!isNaN(matchNo)) {
      if (rawDate && typeof rawDate === 'string' && rawDate.includes('-')) {
        currentDate = parseExcelDate(rawDate);
      }
      
      if (teamA && teamB) {
        matches.push({
          matchNo: matchNo,
          date: currentDate,
          time: time ? time.toString().trim() : "",
          group: group ? group.toString().trim() : "",
          teamA: teamA.toString().trim(),
          teamB: teamB.toString().trim()
        });
      }
    }
  }
  return matches;
}

function updateTournamentData() {
  const data = JSON.parse(fs.readFileSync(DATA_JSON, 'utf8'));
  
  const wbKor = XLSX.readFile(FILE_KOR, {cellDates:true});
  const wbKhor = XLSX.readFile(FILE_KHOR, {cellDates:true});
  
  const sheets = [
    { file: wbKor, sheet: 'ProgramU14ก', key: 'ก_U14' },
    { file: wbKor, sheet: 'ProgramU16ก', key: 'ก_U16' },
    { file: wbKor, sheet: 'ProgramU18ก', key: 'ก_U18' },
    { file: wbKhor, sheet: 'ProgramU14ข', key: 'ข_U14' },
    { file: wbKhor, sheet: 'ProgramU16ข', key: 'ข_U16' },
    { file: wbKhor, sheet: 'ProgramU18ข', key: 'ข_U18' }
  ];
  
  sheets.forEach(config => {
    console.log(`Processing ${config.sheet}...`);
    const excelMatches = processSheet(config.file, config.sheet);
    console.log(`  Found ${excelMatches.length} matches in Excel`);
    
    if (data.fixtures[config.key]) {
      let updatedCount = 0;
      data.fixtures[config.key].forEach(match => {
        const exMatch = excelMatches.find(m => m.matchNo === match.matchNo);
        if (exMatch) {
          match.date = exMatch.date || match.date;
          match.time = exMatch.time || match.time;
          match.teamA = exMatch.teamA;
          match.teamB = exMatch.teamB;
          
          // Only update group if the JSON group is empty, or keep the existing logical group.
          // Because in Excel, knockout groups are often empty.
          if (exMatch.group && !exMatch.group.startsWith('ที่ 1')) {
            match.group = exMatch.group;
          }
          updatedCount++;
        }
      });
      console.log(`  Updated ${updatedCount} matches in JSON for ${config.key}`);
    }
  });
  
  fs.writeFileSync(DATA_JSON, JSON.stringify(data, null, 2));
  console.log("Successfully updated tournament_data.json with exact data from Excel!");
}

updateTournamentData();
