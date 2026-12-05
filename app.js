/* Visão Comercial v2.1 — comparativos independentes de dia, mês e ano (versão corrigida). */
const CONFIG = {
  API_URL: "https://script.google.com/macros/s/AKfycbx4tCtxTao2eJXH6uZhCyUzmR0Bnu6h2geMGNgNBeXzc_tKP-J92ghOgjBUoX6MHpPNlg/exec",
  REFRESH_MS: 60000
};
const state = { rows: [], filtered: [], dates: [], invalid: 0, headers: [], charts: {}, busy: false, mode: "date", compared: false, cmpSig: "", chartWarned: false };
const $ = id => document.getElementById(id);
const monthNames = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const MONTH_LOOKUP = {janeiro:1,jan:1,fevereiro:2,fev:2,marco:3,mar:3,abril:4,abr:4,maio:5,mai:5,junho:6,jun:6,julho:7,jul:7,agosto:8,ago:8,setembro:9,set:9,outubro:10,out:10,novembro:11,nov:11,dezembro:12,dez:12};
const fmtMoney = new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL",maximumFractionDigits:2});
const fmtNumber = new Intl.NumberFormat("pt-BR",{maximumFractionDigits:1});
const pad = n => String(n).padStart(2,"0");
const norm = v => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9%]+/g," ").trim();

/* ---------- Leitura de colunas ---------- */
const keyList = row => Object.keys(row || {}).filter(k => !k.startsWith("_iso_"));
function findKeyExact(row, terms) {
  const keys = keyList(row);
  for (const term of terms) { const t = norm(term); const k = keys.find(k => norm(k) === t); if (k !== undefined) return k; }
  return undefined;
}
function findExact(row, terms) { const k = findKeyExact(row, terms); return k === undefined ? null : row[k]; }
/* Procura correspondência exata em todos os termos primeiro; só depois aceita nomes parciais. */
function find(row, terms) {
  const k = findKeyExact(row, terms); if (k !== undefined) return row[k];
  const keys = keyList(row);
  for (const term of terms) {
    const t = norm(term); if (!t) continue;
    const key = keys.find(k => norm(k).includes(t));
    if (key !== undefined) return row[key];
  }
  return null;
}
function num(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (v == null) return 0;
  let s = String(v).trim(); if (!s || s === "-" || s === "—") return 0;
  const neg = /^\(/.test(s) || /^[^\d]*-/.test(s);
  s = s.replace(/[^\d.,]/g, ""); if (!s) return 0;
  const lc = s.lastIndexOf(","), ld = s.lastIndexOf(".");
  if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g,"").replace(",",".") : s.replace(/,/g,"");
  else if (lc > -1) s = s.replace(",",".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g,"");
  const n = Number(s); return Number.isFinite(n) ? (neg ? -n : n) : 0;
}
function money(v) { return fmtMoney.format(Number.isFinite(v) ? v : 0); }
function pct(v) { return fmtNumber.format(Number.isFinite(v) ? v : 0) + "%"; }
function escapeHtml(v) { return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }

/* ---------- Datas ---------- */
function validDate(d) {
  if (!d || d.year < 1990 || d.year > 2100 || d.month < 1 || d.month > 12 || d.day < 1) return false;
  const x = new Date(d.year, d.month - 1, d.day);
  return x.getFullYear() === d.year && x.getMonth() === d.month - 1 && x.getDate() === d.day;
}
const dateKey = d => `${d.year}-${pad(d.month)}-${pad(d.day)}`;
const fullYear = y => (y > 0 && y < 100 ? 2000 + y : y);
function parseDateString(raw) {
  const out = { day: 0, month: 0, year: 0 };
  if (raw == null) return out;
  if (raw instanceof Date && !isNaN(raw)) return { day: raw.getDate(), month: raw.getMonth() + 1, year: raw.getFullYear() };
  const s = String(raw).trim(); if (!s) return out;
  let m;
  if (/^\d{5}(\.\d+)?$/.test(s)) { const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 864e5); return { day: d.getUTCDate(), month: d.getUTCMonth() + 1, year: d.getUTCFullYear() }; }
  if ((m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/))) return { year: +m[1], month: +m[2], day: +m[3] };
  if ((m = s.match(/(?<!\d)(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{4}|\d{2}))?(?!\d)/))) return { day: +m[1], month: +m[2], year: m[3] ? fullYear(+m[3]) : 0 };
  if ((m = norm(s).match(/(\d{1,2}) (?:de )?([a-z]+)(?: (?:de )?(\d{4}))?/)) && MONTH_LOOKUP[m[2]]) return { day: +m[1], month: MONTH_LOOKUP[m[2]], year: m[3] ? +m[3] : 0 };
  return out;
}
function monthFromAny(v) {
  const s = norm(v); if (!s) return 0;
  const n = Number(s); if (Number.isInteger(n) && n >= 1 && n <= 12) return n;
  return MONTH_LOOKUP[s] || MONTH_LOOKUP[s.slice(0,3)] || 0;
}
function dataKey(r) {
  let k = findKeyExact(r, ["Data","Data do registro","Data venda"]);
  if (k === undefined) k = keyList(r).find(x => norm(x).split(" ").includes("data"));
  return k;
}
function parseRowDate(r) {
  const p = { day: 0, month: 0, year: 0 };
  const fill = o => { p.day ||= o.day; p.month ||= o.month; p.year ||= o.year; };
  const done = () => validDate(p);
  const dk = dataKey(r);
  if (dk !== undefined && r["_iso_" + dk]) fill(parseDateString(r["_iso_" + dk]));
  else Object.keys(r).filter(k => k.startsWith("_iso_")).slice(0,1).forEach(k => fill(parseDateString(r[k])));
  if (!done() && dk !== undefined) fill(parseDateString(r[dk]));
  if (!done()) {
    const d = Math.trunc(num(findExact(r,["Dia"]))); if (d >= 1 && d <= 31) p.day ||= d;
    p.month ||= monthFromAny(findExact(r,["Mês","Mes"]));
    p.year ||= fullYear(Math.trunc(num(findExact(r,["Ano"]))));
  }
  p.valid = done();
  return p;
}

/* ---------- Registro normalizado (calculado uma única vez por linha) ---------- */
const CACHE = new WeakMap();
const val = (r, terms) => num(find(r, terms));
function rec(r) {
  let c = CACHE.get(r);
  if (!c) {
    const d = parseRowDate(r);
    c = { d, key: d.valid ? dateKey(d) : "",
      sales: val(r,["Realizado","Vendas Realizadas","Venda Realizada"]),
      quota: val(r,["Cota Prevista Diária","Cota de Vendas por Dia Atualizada","Cota Prevista","Cota Diária"]),
      max: val(r,["Venda Maxcard","Venda MAXCARD","MAXCARD"]),
      maxQuota: val(r,["Cota Maxcard","Cota MAXCARD"]),
      maxPct: val(r,["MaxCard % Dia","MAXCARD % Dia"]),
      diff: val(r,["Diferença Max Card no dia","Diferenca Max Card no dia"]),
      week: String(find(r,["Semana"]) ?? "").trim() };
    CACHE.set(r, c);
  }
  return c;
}
const dateParts = r => rec(r).d;
const salesOf = r => rec(r).sales, quotaOf = r => rec(r).quota, maxOf = r => rec(r).max, maxQuotaOf = r => rec(r).maxQuota;
const fmtKey = k => k ? k.split("-").reverse().join("/") : "—";
const dateLabel = r => fmtKey(rec(r).key);
const byDate = (a, b) => (rec(a).key || "~").localeCompare(rec(b).key || "~");

/* ---------- Interface geral ---------- */
function setConnection(ok,msg) { $("connectionDot").parentElement.classList.toggle("online",ok); $("connectionText").textContent=msg; }
function toast(msg) { const t=$("toast"); t.textContent=msg; t.classList.add("show"); setTimeout(()=>t.classList.remove("show"),3500); }
function safe(fn) { try { fn(); } catch (e) { console.error(e); toast("Erro ao exibir dados: " + e.message); } }
function updateAlert() {
  const el = $("dataAlert"); if (!el) return;
  let msg = "";
  if (!state.rows.length) msg = "A planilha não retornou nenhum registro. Confira se a primeira linha contém os títulos das colunas e se há dados abaixo dela.";
  else if (state.invalid === state.rows.length) msg = `Nenhuma data foi reconhecida nos ${state.rows.length} registros, então filtros por período e comparativos não funcionam. Cabeçalhos recebidos: ${state.headers.join(", ")}. A planilha precisa ter uma coluna "Data" (dd/mm/aaaa) ou colunas "Dia", "Mês" e "Ano".`;
  else if (state.invalid > 0) msg = `${state.invalid} de ${state.rows.length} registros estão sem data reconhecível e ficam fora dos comparativos e dos filtros de período.`;
  el.textContent = msg; el.hidden = !msg;
}
async function loadData() {
  if (state.busy) return; state.busy=true; $("refreshBtn").disabled=true;
  let payload;
  try {
    if (!CONFIG.API_URL.startsWith("https://script.google.com/")) throw new Error("Configure a URL da API no arquivo app.js.");
    const response=await fetch(CONFIG.API_URL+"?t="+Date.now(),{cache:"no-store"});
    if (!response.ok) throw new Error("A API respondeu com erro HTTP "+response.status);
    payload=await response.json();
    if (!payload.ok) throw new Error(payload.error||"Não foi possível ler a planilha.");
    if (!Array.isArray(payload.rows)) throw new Error("A API não retornou uma lista de registros válida.");
  } catch(err) {
    setConnection(false,"Falha na conexão"); toast(err.message); console.error(err);
    state.busy=false; $("refreshBtn").disabled=false; return;
  }
  state.rows=payload.rows;
  state.dates=[...new Set(state.rows.filter(r=>rec(r).d.valid).map(r=>rec(r).key))].sort();
  state.invalid=state.rows.filter(r=>!rec(r).d.valid).length;
  state.headers=state.rows.length?keyList(state.rows[0]):[];
  safe(populateFilters); safe(applyFilters); safe(populateComparisonControls); safe(renderYearChart); safe(updateAlert);
  if (state.compared) safe(renderComparison);
  $("lastUpdated").textContent=new Date().toLocaleTimeString("pt-BR");
  setConnection(true,"Google Sheets conectado");
  state.busy=false; $("refreshBtn").disabled=false;
}
function fillSelect(id,items,allLabel) {
  const el=$(id); if(!el) return; const old=el.value;
  el.innerHTML=(allLabel?`<option value="all">${allLabel}</option>`:"")+items.map(([v,l])=>`<option value="${escapeHtml(v)}">${escapeHtml(l)}</option>`).join("");
  if([...el.options].some(o=>o.value===old)) el.value=old;
}
function availableYears() { return [...new Set(state.rows.map(r=>rec(r).d).filter(d=>d.valid).map(d=>d.year))].sort((a,b)=>a-b); }
function yearsRange() {
  const y=availableYears(); if(!y.length) return [new Date().getFullYear()];
  const out=[]; for(let i=y[0];i<=y[y.length-1];i++) out.push(i); return out;
}
function populateFilters() {
  const valid=state.rows.map(r=>rec(r).d).filter(d=>d.valid);
  const months=[...new Set(valid.map(d=>d.month))].sort((a,b)=>a-b);
  const years=availableYears();
  const weeks=[...new Set(state.rows.map(r=>rec(r).week).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt-BR",{numeric:true}));
  fillSelect("monthFilter",months.map(m=>[m,monthNames[m-1]]),"Todos");
  fillSelect("yearFilter",years.map(y=>[y,String(y)]),"Todos");
  fillSelect("weekFilter",weeks.map(w=>[w,w]),"Todas");
  const a=$("trendYearA"),b=$("trendYearB"),oa=a.value,ob=b.value;
  fillSelect("trendYearA",years.map(y=>[y,String(y)])); fillSelect("trendYearB",years.map(y=>[y,String(y)]));
  if(years.length){
    const hasA=[...a.options].some(o=>o.value===oa), hasB=[...b.options].some(o=>o.value===ob);
    if(!hasA) a.value=String(years[Math.max(0,years.length-2)]);
    if(!hasB) b.value=String(years[years.length-1]);
  }
}
function applyFilters() {
  const m=$("monthFilter").value,y=$("yearFilter").value,w=$("weekFilter").value;
  state.filtered=state.rows.filter(r=>{const c=rec(r),d=c.d;return(m==="all"||d.month===+m)&&(y==="all"||d.year===+y)&&(w==="all"||c.week===w);});
  renderOverview();
}
function aggregate(rows) {
  const cs=rows.map(rec);
  const sum=k=>cs.reduce((a,c)=>a+c[k],0);
  const sales=sum("sales"),quota=sum("quota"),max=sum("max"),maxQuota=sum("maxQuota"),diff=sum("diff");
  const pv=cs.map(c=>c.maxPct).filter(v=>Number.isFinite(v)&&v!==0);
  return {sales,quota,max,maxQuota,diff,maxPct:pv.length?pv.reduce((a,b)=>a+b,0)/pv.length:0,achievement:quota?sales/quota*100:0};
}
function renderOverview() {
  const a=aggregate(state.filtered);
  $("kpiSales").textContent=money(a.sales); $("kpiQuota").textContent=money(a.quota);
  $("kpiAchievement").textContent=pct(a.achievement); $("kpiMaxcard").textContent=money(a.max);
  $("achievementNote").textContent=a.achievement>=100?"Cota alcançada ou superada":"Realizado dividido pela cota prevista";
  $("maxSales").textContent=money(a.max); $("maxPercent").textContent=pct(a.maxPct);
  $("maxQuota").textContent=money(a.maxQuota); $("maxDifference").textContent=money(a.diff);
  $("recordCount").textContent=state.filtered.length+" registros";
  renderTable(state.filtered); renderOverviewCharts(state.filtered);
}
function renderTable(rows) {
  const sorted=[...rows].sort(byDate);
  $("dailyTable").innerHTML=sorted.length?sorted.map(r=>{
    const c=rec(r),diff=c.sales-c.quota,delivered=c.quota?c.sales/c.quota*100:0;
    return `<tr><td>${dateLabel(r)}</td><td>${escapeHtml(c.week||"—")}</td><td>${money(c.sales)}</td><td>${money(c.quota)}</td><td class="${diff>=0?"positive":"negative"}">${money(diff)}</td><td>${money(c.max)}</td><td>${pct(delivered)}</td></tr>`;
  }).join(""):`<tr><td colspan="7" class="empty-state">Nenhum registro encontrado para os filtros selecionados.</td></tr>`;
}
function chart(id,type,data,options={}) {
  if(state.charts[id]) { state.charts[id].destroy(); delete state.charts[id]; }
  const ctx=$(id); if(!ctx) return;
  if(!window.Chart){ if(!state.chartWarned){state.chartWarned=true;toast("Não foi possível carregar a biblioteca de gráficos (Chart.js). Verifique a conexão.");} return; }
  state.charts[id]=new Chart(ctx,{type,data,options:{responsive:true,maintainAspectRatio:false,interaction:{mode:"index",intersect:false},plugins:{legend:{display:type==="doughnut"||data.datasets.length>1,position:"bottom",labels:{usePointStyle:true,boxWidth:8,padding:18,font:{family:"DM Sans",size:11}}}},scales:type==="doughnut"?{}:{x:{grid:{display:false},ticks:{font:{family:"DM Sans",size:10},color:"#8995a6"}},y:{beginAtZero:true,grid:{color:"#eef1f5"},ticks:{font:{family:"DM Sans",size:10},color:"#8995a6"}}},...options}});
}
function renderOverviewCharts(rows) {
  const sorted=[...rows].sort(byDate);
  chart("salesChart","bar",{labels:sorted.map(dateLabel),datasets:[{label:"Realizado",data:sorted.map(salesOf),backgroundColor:"#3978ed",borderRadius:4},{label:"Cota prevista",data:sorted.map(quotaOf),backgroundColor:"#dce5f5",borderRadius:4}]});
  const a=aggregate(rows),other=Math.max(0,a.sales-a.max);
  chart("mixChart","doughnut",{labels:["Demais vendas","MAXCARD"],datasets:[{data:[other,a.max],backgroundColor:["#3978ed","#f39a38"],borderWidth:0,hoverOffset:5}]},{cutout:"72%"});
  let running=0; const accumulated=sorted.map(r=>running+=salesOf(r));
  chart("accumChart","line",{labels:sorted.map(dateLabel),datasets:[{label:"Realizado acumulado",data:accumulated,borderColor:"#16a477",backgroundColor:"#16a47718",fill:true,tension:.3,pointRadius:2}]});
}

/* ---------- Comparativos ---------- */
function defaultPeriods() {
  const dates=state.dates, years=yearsRange();
  const latest=dates.length?dates[dates.length-1]:`${years[years.length-1]}-${pad(new Date().getMonth()+1)}-${pad(new Date().getDate())}`;
  const [ly,lm,ld]=latest.split("-").map(Number);
  const lastYear=`${ly-1}-${pad(lm)}-${pad(ld)}`;
  const prevDate=dates.includes(lastYear)?lastYear:(dates.length>1?dates[dates.length-2]:latest);
  const prevMonth=lm>1?{m:lm-1,y:ly}:{m:12,y:ly-1};
  const pm=years.includes(prevMonth.y)?prevMonth:{m:lm,y:ly};
  return {
    date:{A:prevDate,B:latest},
    month:{A:pm,B:{m:lm,y:ly}},
    year:{A:years.includes(ly-1)?ly-1:ly,B:ly}
  };
}
function controlsHTML(which,mode,defs) {
  const years=yearsRange();
  const yearSel=(sel)=>`<select id="period${which}Year">${years.map(y=>`<option value="${y}"${y===sel?" selected":""}>${y}</option>`).join("")}</select>`;
  if(mode==="date") return `<div class="period-controls single"><label for="period${which}Date">Data</label><input id="period${which}Date" type="date" value="${defs.date[which]}"></div>`;
  if(mode==="month") { const d=defs.month[which]; return `<div class="period-controls"><label for="period${which}Month">Mês</label><label for="period${which}Year">Ano</label><select id="period${which}Month">${monthNames.map((m,i)=>`<option value="${i+1}"${i+1===d.m?" selected":""}>${m}</option>`).join("")}</select>${yearSel(d.y)}</div>`; }
  return `<div class="period-controls single"><label for="period${which}Year">Ano</label>${yearSel(defs.year[which])}</div>`;
}
function buildControls(preserve) {
  const saved={};
  if(preserve) document.querySelectorAll("#periodAControls [id], #periodBControls [id]").forEach(el=>{saved[el.id]=el.value;});
  const defs=defaultPeriods();
  for(const w of ["A","B"]) {
    const host=$("period"+w+"Controls"); host.innerHTML=controlsHTML(w,state.mode,defs);
    host.querySelectorAll("[id]").forEach(el=>{
      const v=saved[el.id]; if(v===undefined||v==="") return;
      if(el.tagName==="SELECT"&&![...el.options].some(o=>o.value===v)) return;
      el.value=v;
    });
  }
}
function populateComparisonControls() {
  const sig=state.mode+"|"+yearsRange().join(",")+"|"+state.dates.length;
  const first=!state.cmpSig;
  if(first||sig!==state.cmpSig){ buildControls(!first); state.cmpSig=sig; if(first&&state.dates.length) renderComparison(); }
}
function rowsForPeriod(which,mode) {
  if(mode==="date") {
    const el=$("period"+which+"Date"); if(!el||!el.value) return null;
    return state.rows.filter(r=>rec(r).key===el.value);
  }
  const ye=$("period"+which+"Year"); if(!ye) return null;
  const y=Number(ye.value);
  if(mode==="month") {
    const me=$("period"+which+"Month"); if(!me) return null;
    const m=Number(me.value);
    return state.rows.filter(r=>{const d=rec(r).d;return d.valid&&d.year===y&&d.month===m;});
  }
  return state.rows.filter(r=>{const d=rec(r).d;return d.valid&&d.year===y;});
}
function periodTitle(which,mode) {
  if(mode==="date") return fmtKey($("period"+which+"Date").value);
  const y=$("period"+which+"Year").value;
  return mode==="month"?`${monthNames[Number($("period"+which+"Month").value)-1]}/${y}`:y;
}
function deltaText(a,b) {
  const delta=b-a, change=a===0?(b===0?0:null):(delta/Math.abs(a))*100;
  return {delta,change,direction:delta>0?"alta":delta<0?"queda":"estável"};
}
function metricCompare(label,a,b,formatter,isPct) {
  const d=deltaText(a,b), cls=d.delta>0?"positive":d.delta<0?"negative":"";
  const text=isPct?`${d.delta>0?"+":""}${fmtNumber.format(d.delta)} p.p. · ${d.direction}`:`${money(d.delta)} · ${d.direction} (${d.change===null?"—":pct(d.change)})`;
  return `<div class="compare-metric"><span>${label}</span><div class="metric-values"><strong>${formatter(a)}</strong><b>${formatter(b)}</b></div><small class="${cls}">${text}</small></div>`;
}
function renderComparison() {
  const mode=state.mode, host=$("compareResults");
  if(!state.dates.length){ host.innerHTML=`<p class="data-warning">Nenhuma data válida foi encontrada nos dados recebidos, por isso não é possível comparar períodos. Veja o aviso no topo da página.</p>`; return; }
  const rowsA=rowsForPeriod("A",mode), rowsB=rowsForPeriod("B",mode);
  if(!rowsA||!rowsB){ host.innerHTML=`<p class="data-warning">Selecione os dois períodos para comparar.</p>`; return; }
  state.compared=true;
  const a=aggregate(rowsA),b=aggregate(rowsB);
  const titleA=periodTitle("A",mode),titleB=periodTitle("B",mode);
  const missing=[!rowsA.length?titleA:null,!rowsB.length?titleB:null].filter(Boolean);
  const range=`${fmtKey(state.dates[0])} a ${fmtKey(state.dates[state.dates.length-1])}`;
  host.innerHTML=`
    <div class="compare-summary"><div><span>PERÍODO A</span><strong>${escapeHtml(titleA)}</strong><small>${rowsA.length} registro(s)</small></div><div class="summary-vs">VS</div><div><span>PERÍODO B</span><strong>${escapeHtml(titleB)}</strong><small>${rowsB.length} registro(s)</small></div></div>
    ${missing.length?`<p class="data-warning">Não há registros para ${missing.map(escapeHtml).join(" nem para ")}. Os dados disponíveis vão de ${range}.</p>`:""}
    <div class="compare-metrics">
      ${metricCompare("Vendas realizadas",a.sales,b.sales,money)}
      ${metricCompare("Cota prevista",a.quota,b.quota,money)}
      ${metricCompare("Atingimento da cota",a.achievement,b.achievement,pct,true)}
      ${metricCompare("Vendas MAXCARD",a.max,b.max,money)}
      ${metricCompare("Cota MAXCARD",a.maxQuota,b.maxQuota,money)}
      ${metricCompare("Diferença realizado − cota",a.sales-a.quota,b.sales-b.quota,money)}
    </div>
    <div class="compare-chart-wrap"><canvas id="compareChart"></canvas></div>`;
  chart("compareChart","bar",{labels:["Realizado","Cota prevista","MAXCARD"],datasets:[{label:titleA,data:[a.sales,a.quota,a.max],backgroundColor:"#9bb8f3",borderRadius:5},{label:titleB,data:[b.sales,b.quota,b.max],backgroundColor:"#3978ed",borderRadius:5}]});
}
function renderYearChart() {
  const yA=Number($("trendYearA").value),yB=Number($("trendYearB").value);
  const rowsA=state.rows.filter(r=>rec(r).d.year===yA),rowsB=state.rows.filter(r=>rec(r).d.year===yB);
  const sumMonth=(rows,m,fn)=>rows.filter(r=>rec(r).d.month===m).reduce((s,r)=>s+fn(r),0);
  chart("yearChart","line",{labels:monthNames.map(m=>m.slice(0,3)),datasets:[
    {label:`Realizado ${yA}`,data:monthNames.map((_,i)=>sumMonth(rowsA,i+1,salesOf)),borderColor:"#3978ed",tension:.3,fill:false},
    {label:`Cota ${yA}`,data:monthNames.map((_,i)=>sumMonth(rowsA,i+1,quotaOf)),borderColor:"#9bb8f3",borderDash:[5,4],tension:.3,fill:false},
    {label:`Realizado ${yB}`,data:monthNames.map((_,i)=>sumMonth(rowsB,i+1,salesOf)),borderColor:"#16a477",tension:.3,fill:false},
    {label:`Cota ${yB}`,data:monthNames.map((_,i)=>sumMonth(rowsB,i+1,quotaOf)),borderColor:"#8bd4bd",borderDash:[5,4],tension:.3,fill:false}
  ]});
}
function setMode(mode) {
  state.mode=mode; state.compared=false;
  document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.mode===mode));
  buildControls(false); state.cmpSig=mode+"|"+yearsRange().join(",")+"|"+state.dates.length;
  if(state.dates.length) renderComparison();
  else $("compareResults").innerHTML='<div class="compare-empty">Aguardando dados válidos para comparar.</div>';
}
function updateNav() {
  let current="inicio";
  for(const id of ["comparativos","evolucao","historico"]){ const el=$(id); if(el&&el.getBoundingClientRect().top<=140) current=id; }
  document.querySelectorAll(".nav-link").forEach(l=>l.classList.toggle("active",l.getAttribute("href")==="#"+current));
}

/* ---------- Eventos ---------- */
$("refreshBtn").addEventListener("click",loadData);
["monthFilter","yearFilter","weekFilter"].forEach(id=>$(id).addEventListener("change",applyFilters));
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>setMode(b.dataset.mode)));
$("compareBtn").addEventListener("click",()=>safe(renderComparison));
["periodAControls","periodBControls"].forEach(id=>$(id).addEventListener("change",()=>safe(renderComparison)));
$("trendYearA").addEventListener("change",renderYearChart);
$("trendYearB").addEventListener("change",renderYearChart);
window.addEventListener("scroll",updateNav,{passive:true});
buildControls(false);
loadData();
setInterval(loadData,CONFIG.REFRESH_MS);
