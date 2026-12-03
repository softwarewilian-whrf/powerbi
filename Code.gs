/**
 * API de leitura para o Dashboard.
 * 1) Cole este código em script.google.com.
 * 2) Informe o ID da planilha em SPREADSHEET_ID.
 * 3) Implante como Aplicativo da Web, executar como você, acesso: qualquer pessoa.
 */
const SPREADSHEET_ID = "1zd5DsPk4oUEBWhFexn1SzICojVNlCVaci4RTCaF9E6w";
const SHEET_NAME = ""; // vazio = primeira aba; ou informe o nome exato da guia.

function doGet() {
  try {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const sheet = SHEET_NAME ? ss.getSheetByName(SHEET_NAME) : ss.getSheets()[0];
    if (!sheet) throw new Error("A aba configurada não foi encontrada.");
    const values = sheet.getDataRange().getDisplayValues();
    if (values.length < 2) return json({ok:true, rows:[], updatedAt:new Date().toISOString()});
    const headers = values.shift().map(h => String(h).trim());
    const rows = values.filter(row => row.some(cell => String(cell).trim() !== "")).map(row => {
      const obj = {};
      headers.forEach((header, i) => { obj[header || ("coluna_" + (i+1))] = row[i] ?? ""; });
      return obj;
    });
    return json({ok:true, rows, updatedAt:new Date().toISOString(), count:rows.length});
  } catch (error) {
    return json({ok:false, error:String(error.message || error)});
  }
}
function json(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
