const XLSX = require('xlsx');

function readExcelDates(filePath) {
  try {
    const workbook = XLSX.readFile(filePath);
    const sheetName = workbook.SheetNames[0]; // Assuming U14 is first sheet
    const worksheet = workbook.Sheets[sheetName];
    
    console.log(`\n--- File: ${filePath} ---`);
    console.log(`Sheet: ${sheetName}`);
    
    // Just dump the first 50 rows, looking for anything that looks like a date
    const json = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
    let dateCount = 0;
    for (let i = 0; i < json.length && dateCount < 5; i++) {
      const row = json[i];
      for (let j = 0; j < row.length; j++) {
        const cell = row[j];
        if (typeof cell === 'string' && (cell.includes('ส.ค.') || cell.includes('ก.ย.'))) {
          console.log(`Row ${i+1}: ${cell}`);
          dateCount++;
        }
      }
    }
  } catch (err) {
    console.error("Error reading file:", err.message);
  }
}

readExcelDates('C:\\Users\\msi\\Desktop\\print\\ปีงบ 69\\web app รายงานผล\\futsul\\โปรแกรมฟุตซอล 14 ปี 16 ปี 18 ปี ประเภท ก พี่แขก.xlsx');
readExcelDates('C:\\Users\\msi\\Desktop\\print\\ปีงบ 69\\web app รายงานผล\\futsul\\โปรแกรมฟุตซอล 14 ปี 16 ปี 18 ปี ประเภท  ข  ปี 2569.xlsx');
