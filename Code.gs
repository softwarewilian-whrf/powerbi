/**
 * API de leitura para o Dashboard (v2.1).
 * 1) Cole este código em script.google.com.
 * 2) Informe o ID da planilha em SPREADSHEET_ID.
 * 3) Implante como Aplicativo da Web, executar como você, acesso: qualquer pessoa.
 *    Ao atualizar o código: Implantar > Gerenciar implantações > editar > Nova versão.
 *
 * Novidade: para cada célula formatada como data, a API envia também o campo
 * "_iso_<cabeçalho>" (aaaa-mm-dd). Assim o painel sempre reconhece a data,
 * mesmo que a planilha mostre apenas "03/12" ou "qua, 3 dez".
 */
const SPREADSHEET_ID = "1zd5DsPk4oUEBWhFexn1SzICojVNlCVaci4RTCaF9E6w";
const SHEET_NAME = ""; // vazio = primeira aba; ou informe o nome exato da guia.

function doGet() {
  try {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const sheet = SHEET_NAME ? ss.getSheetByName(SHEET_NAME) : ss.getSheets()[0];
    if (!sheet) throw new Error("A aba configurada não foi encontrada.");
    const range = sheet.getDataRange();
    const display = range.getDisplayValues();
    const raw = range.getValues();
    if (display.length < 2) return json({ok:true, rows:[], updatedAt:new Date().toISOString(), count:0});
    const tz = ss.getSpreadsheetTimeZone();
    const headers = display[0].map(h => String(h).trim());
    const rows = [];
    for (let i = 1; i < display.length; i++) {
      if (!display[i].some(cell => String(cell).trim() !== "")) continue;
      const obj = {};
      headers.forEach((header, j) => {
        const name = header || ("coluna_" + (j + 1));
        obj[name] = display[i][j] ?? "";
        const v = raw[i][j];
        if (v instanceof Date && !isNaN(v) && v.getFullYear() > 1950) {
          obj["_iso_" + name] = Utilities.formatDate(v, tz, "yyyy-MM-dd");
        }
      });
      rows.push(obj);
    }
    return json({ok:true, rows, updatedAt:new Date().toISOString(), count:rows.length});
  } catch (error) {
    return json({ok:false, error:String(error.message || error)});
  }
}
function json(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
