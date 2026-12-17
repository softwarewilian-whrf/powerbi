/**
 * MAX SHOP | API de leitura da Central de Inteligência Comercial v3.0
 * Publicar como Aplicativo da Web: executar como proprietário; acesso conforme
 * a política de segurança da empresa. Não compartilhar o ID da planilha.
 * Parâmetros: ?meta=1 (somente índice de datas), ?start=AAAA-MM-DD&end=AAAA-MM-DD.
 * Sem parâmetros de período, retorna somente o dia atual no fuso da planilha.
 */
const SPREADSHEET_ID = "1zd5DsPk4oUEBWhFexn1SzICojVNlCVaci4RTCaF9E6w";
const SHEET_NAME = ""; // vazio = primeira aba; ou informe o nome exato.

function doGet(e) {
  try {
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    const sheet = SHEET_NAME ? ss.getSheetByName(SHEET_NAME) : ss.getSheets()[0];
    if (!sheet) throw new Error("A aba configurada não foi encontrada.");
    const tz = ss.getSpreadsheetTimeZone();
    const lastRow = sheet.getLastRow();
    const lastCol = sheet.getLastColumn();
    if (lastRow < 2 || lastCol < 1) return json({ok:true,rows:[],dates:[],count:0,updatedAt:new Date().toISOString()});

    // Uma única leitura em lote reduz chamadas ao serviço de planilhas.
    const range = sheet.getRange(1,1,lastRow,lastCol);
    const display = range.getDisplayValues();
    const raw = range.getValues();
    const headers = display[0].map(h => String(h).trim());
    const dateColumn = findDateColumn(headers);
    const dates = [];
    const normalizedDates = new Array(lastRow);
    for (let i=1;i<lastRow;i++) {
      const date = getRowDate(raw[i],display[i],headers,dateColumn,tz);
      normalizedDates[i] = date;
      if (date) dates.push(date);
    }
    const uniqueDates = [...new Set(dates)].sort();

    const params = (e && e.parameter) || {};
    if (params.meta === "1") return json({ok:true,dates:uniqueDates,count:uniqueDates.length,today:Utilities.formatDate(new Date(),tz,"yyyy-MM-dd"),updatedAt:new Date().toISOString()});

    const today = Utilities.formatDate(new Date(),tz,"yyyy-MM-dd");
    const start = params.start || today;
    const end = params.end || start;
    if (!isIsoDate(start) || !isIsoDate(end) || start > end) throw new Error("Intervalo de datas inválido. Use AAAA-MM-DD.");

    const rows = [];
    for (let i=1;i<lastRow;i++) {
      if (!display[i].some(cell => String(cell).trim() !== "")) continue;
      const rowDate = normalizedDates[i];
      if (!rowDate || rowDate < start || rowDate > end) continue;
      const obj = {};
      headers.forEach((header,j) => {
        const name = header || ("coluna_" + (j+1));
        obj[name] = display[i][j] == null ? "" : display[i][j];
      });
      if (dateColumn >= 0) obj["_iso_" + (headers[dateColumn] || ("coluna_"+(dateColumn+1)))] = rowDate;
      rows.push(obj);
    }
    return json({ok:true,rows,count:rows.length,start,end,updatedAt:new Date().toISOString(),timezone:tz});
  } catch (err) {
    return json({ok:false,error:String(err && err.message ? err.message : err)});
  }
}

function findDateColumn(headers) {
  const exact = ["data","data do registro","data venda"];
  for (let i=0;i<headers.length;i++) {
    const h=normalizeHeader(headers[i]);
    if (exact.indexOf(h)>=0) return i;
  }
  return headers.findIndex(h => normalizeHeader(h).split(" ").indexOf("data")>=0);
}
function normalizeHeader(value) {
  return String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
}
function getRowDate(rawRow,displayRow,headers,dateColumn,tz) {
  if (dateColumn>=0) {
    const value=rawRow[dateColumn];
    if (value instanceof Date && !isNaN(value.getTime())) return Utilities.formatDate(value,tz,"yyyy-MM-dd");
    const parsed=parseDate(displayRow[dateColumn]);
    if (parsed) return parsed;
  }
  const dayIndex=headers.findIndex(h=>normalizeHeader(h)==="dia");
  const monthIndex=headers.findIndex(h=>["mes","mês"].indexOf(String(h).toLowerCase())>=0 || normalizeHeader(h)==="mes");
  const yearIndex=headers.findIndex(h=>normalizeHeader(h)==="ano");
  if(dayIndex>=0&&monthIndex>=0&&yearIndex>=0){
    const d=Number(displayRow[dayIndex]),m=parseMonth(displayRow[monthIndex]),y=Number(displayRow[yearIndex]);
    if(validParts(y,m,d))return [y,pad(m),pad(d)].join("-");
  }
  return "";
}
function parseDate(value) {
  const s=String(value||"").trim(); let m;
  if((m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) {const y=+m[1],mo=+m[2],d=+m[3];return validParts(y,mo,d)?[y,pad(mo),pad(d)].join("-"):"";}
  if((m=s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$/))) {let y=+m[3];if(y<100)y+=2000;const d=+m[1],mo=+m[2];return validParts(y,mo,d)?[y,pad(mo),pad(d)].join("-"):"";}
  return "";
}
function parseMonth(value) {
  const s=normalizeHeader(value);const n=Number(s);if(n>=1&&n<=12)return n;
  const months={janeiro:1,jan:1,fevereiro:2,fev:2,marco:3,mar:3,abril:4,abr:4,maio:5,mai:5,junho:6,jun:6,julho:7,jul:7,agosto:8,ago:8,setembro:9,set:9,outubro:10,out:10,novembro:11,nov:11,dezembro:12,dez:12};
  return months[s]||months[s.slice(0,3)]||0;
}
function validParts(y,m,d) {
  if(!Number.isInteger(y)||!Number.isInteger(m)||!Number.isInteger(d)||y<1990||y>2100||m<1||m>12||d<1)return false;
  const dt=new Date(Date.UTC(y,m-1,d));return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d;
}
function isIsoDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s)) && validParts(+s.slice(0,4),+s.slice(5,7),+s.slice(8,10)); }
function pad(n) { return String(n).padStart(2,"0"); }
function json(data) { return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON); }
