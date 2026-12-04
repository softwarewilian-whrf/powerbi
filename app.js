/* Visão Comercial v2.0 — comparativos independentes de dia, mês e ano. */
const CONFIG = {
  API_URL: "https://script.google.com/macros/s/AKfycbx4tCtxTao2eJXH6uZhCyUzmR0Bnu6h2geMGNgNBeXzc_tKP-J92ghOgjBUoX6MHpPNlg/exec",
  REFRESH_MS: 60000
};
const state = { rows: [], filtered: [], charts: {}, busy: false, mode: "date" };
const $ = id => document.getElementById(id);
const monthNames = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const fmtMoney = new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL",maximumFractionDigits:2});
const fmtNumber = new Intl.NumberFormat("pt-BR",{maximumFractionDigits:1});
const norm = v => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9%]+/g," ").trim();
function find(row, terms) {
  const keys = Object.keys(row || {});
  for (const term of terms) {
    const t = norm(term);
    const key = keys.find(k => norm(k) === t) || keys.find(k => norm(k).includes(t));
    if (key !== undefined) return row[key];
  }
  return null;
}
function num(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (v == null || v === "") return 0;
  let s = String(v).trim().replace(/[R$\s%]/g,"");
  if (s.includes(",") && s.includes(".")) s = s.replace(/\./g,"").replace(",",".");
  else if (s.includes(",")) s = s.replace(",",".");
  const n = Number(s); return Number.isFinite(n) ? n : 0;
}
function money(v) { return fmtMoney.format(Number.isFinite(v) ? v : 0); }
function pct(v) { return fmtNumber.format(Number.isFinite(v) ? v : 0) + "%"; }
function exactField(r, terms) {
  const keys = Object.keys(r || {});
  for (const term of terms) {
    const t = norm(term);
    const key = keys.find(k => norm(k) === t);
    if (key !== undefined && String(r[key] ?? "").trim() !== "") return r[key];
  }
  return null;
}
function parseDay(v) { const n = Math.trunc(num(v)); return n >= 1 && n <= 31 ? n : 0; }
function parseMonthValue(v) {
  const n = Math.trunc(num(v));
  if (n >= 1 && n <= 12) return n;
  const t = norm(v);
  if (!t) return 0;
  const i = monthNames.findIndex(m => { const nm = norm(m); return t === nm || t === nm.slice(0,3) || t.startsWith(nm + " "); });
  return i >= 0 ? i + 1 : 0;
}
function parseYearValue(v) {
  let n = Math.trunc(num(v));
  if (n >= 0 && n < 100 && String(v ?? "").trim() !== "") n += 2000;
  return n >= 1900 && n <= 2100 ? n : 0;
}
function dateParts(r) {
  let day = parseDay(exactField(r,["Dia"])), month = parseMonthValue(exactField(r,["Mês","Mes"])), year = parseYearValue(exactField(r,["Ano"]));
  if (!day || !month || !year) {
    const raw = find(r,["Data","Data do registro","Data venda"]);
    if (raw) {
      const s = String(raw).trim();
      let m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})(?!\d)/);
      if (m) { day ||= +m[1]; month ||= +m[2]; year ||= (m[3].length===2 ? 2000+ +m[3] : +m[3]); }
      else if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) { year ||= +m[1]; month ||= +m[2]; day ||= +m[3]; }
    }
  }
  return {day,month,year};
}
function validDate(d) { const x = new Date(d.year,d.month-1,d.day); return d.year>0 && d.month>=1 && d.month<=12 && d.day>=1 && x.getFullYear()===d.year && x.getMonth()===d.month-1 && x.getDate()===d.day; }
function dateKey(d) { return `${d.year}-${String(d.month).padStart(2,"0")}-${String(d.day).padStart(2,"0")}`; }
function dateLabel(r) { const d = dateParts(r); return validDate(d) ? `${String(d.day).padStart(2,"0")}/${String(d.month).padStart(2,"0")}/${d.year}` : "—"; }
function val(r, terms) { return num(find(r,terms)); }
function quotaOf(r) { return val(r,["Cota Prevista Diária","Cota de Vendas por Dia Atualizada","Cota Prevista","Cota Diária"]); }
function salesOf(r) { return val(r,["Realizado","Vendas Realizadas","Venda Realizada"]); }
function maxOf(r) { return val(r,["Venda Maxcard","Venda MAXCARD","MAXCARD"]); }
function maxQuotaOf(r) { return val(r,["Cota Maxcard","Cota MAXCARD"]); }
function setConnection(ok,msg) { $("connectionDot").parentElement.classList.toggle("online",ok); $("connectionText").textContent=msg; }
function toast(msg) { const t=$("toast"); t.textContent=msg; t.classList.add("show"); setTimeout(()=>t.classList.remove("show"),3000); }
async function loadData() {
  if (state.busy) return; state.busy=true; $("refreshBtn").disabled=true;
  try {
    if (!CONFIG.API_URL.startsWith("https://script.google.com/")) throw new Error("Configure a URL da API no arquivo app.js.");
    const response=await fetch(CONFIG.API_URL+"?t="+Date.now(),{cache:"no-store"});
    if (!response.ok) throw new Error("A API respondeu com erro HTTP "+response.status);
    const payload=await response.json();
    if (!payload.ok) throw new Error(payload.error||"Não foi possível ler a planilha.");
    if (!Array.isArray(payload.rows)) throw new Error("A API não retornou uma lista de registros válida.");
    state.rows=payload.rows;
    populateFilters(); applyFilters(); populateComparisonControls(); renderYearChart();
    $("lastUpdated").textContent=new Date().toLocaleTimeString("pt-BR");
    setConnection(true,"Google Sheets conectado");
  } catch(err) { setConnection(false,"Falha na conexão"); toast(err.message); console.error(err); }
  finally { state.busy=false; $("refreshBtn").disabled=false; }
}
function fillSelect(id,items,allLabel) {
  const el=$(id); if(!el) return true;
  const sig=JSON.stringify(items);
  if(el.dataset.sig===sig) return true;
  const old=el.value;
  el.innerHTML=(allLabel?`<option value="all">${allLabel}</option>`:"")+items.map(([v,l])=>`<option value="${String(v).replace(/&/g,"&amp;").replace(/"/g,"&quot;")}">${l}</option>`).join("");
  el.dataset.sig=sig;
  const kept=[...el.options].some(o=>o.value===old);
  if(kept) el.value=old;
  return kept;
}
function availableYears() { return [...new Set(state.rows.map(r=>dateParts(r).year).filter(y=>y>0))].sort((a,b)=>a-b); }
function populateFilters() {
  const months=[...new Set(state.rows.map(r=>dateParts(r).month).filter(m=>m>=1&&m<=12))].sort((a,b)=>a-b);
  const years=availableYears();
  const weeks=[...new Set(state.rows.map(r=>String(find(r,["Semana"])??"")).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt-BR",{numeric:true}));
  fillSelect("monthFilter",months.map(m=>[m,monthNames[m-1]]),"Todos");
  fillSelect("yearFilter",years.map(y=>[y,String(y)]),"Todos");
  fillSelect("weekFilter",weeks.map(w=>[w,w]),"Todas");
  const keptA=fillSelect("trendYearA",years.map(y=>[y,String(y)]));
  const keptB=fillSelect("trendYearB",years.map(y=>[y,String(y)]));
  if(years.length){
    if(!keptA||!$("trendYearA").dataset.init){ $("trendYearA").value=String(years[Math.max(0,years.length-2)]); $("trendYearA").dataset.init="1"; }
    if(!keptB||!$("trendYearB").dataset.init){ $("trendYearB").value=String(years[years.length-1]); $("trendYearB").dataset.init="1"; }
  }
  if(state.rows.length&&!months.length){ console.warn("Nenhum mês identificado. Cabeçalhos recebidos:",Object.keys(state.rows[0]||{})); toast("Não foi possível identificar o mês nos registros. Verifique as colunas Data, Mês e Ano."); }
}
function applyFilters() {
  const m=$("monthFilter").value,y=$("yearFilter").value,w=$("weekFilter").value;
  state.filtered=state.rows.filter(r=>{const d=dateParts(r);return(m==="all"||d.month===+m)&&(y==="all"||d.year===+y)&&(w==="all"||String(find(r,["Semana"]))===w);});
  renderOverview();
}
function aggregate(rows) {
  const sales=rows.reduce((a,r)=>a+salesOf(r),0), quota=rows.reduce((a,r)=>a+quotaOf(r),0);
  const max=rows.reduce((a,r)=>a+maxOf(r),0), maxQuota=rows.reduce((a,r)=>a+maxQuotaOf(r),0);
  const maxPctValues=rows.map(r=>val(r,["MaxCard % Dia","MAXCARD % Dia"])).filter(v=>Number.isFinite(v)&&v!==0);
  const diff=rows.reduce((a,r)=>a+val(r,["Diferença Max Card no dia","Diferenca Max Card no dia"]),0);
  return {sales,quota,max,maxQuota,maxPct:maxPctValues.length?maxPctValues.reduce((a,b)=>a+b,0)/maxPctValues.length:0,diff,achievement:quota?sales/quota*100:0};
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
  const sorted=[...rows].sort((a,b)=>dateKey(dateParts(a)).localeCompare(dateKey(dateParts(b))));
  $("dailyTable").innerHTML=sorted.length?sorted.map(r=>{
    const realized=salesOf(r),quota=quotaOf(r),diff=realized-quota,max=maxOf(r),delivered=quota?realized/quota*100:0;
    return `<tr><td>${dateLabel(r)}</td><td>${escapeHtml(find(r,["Semana"])??"—")}</td><td>${money(realized)}</td><td>${money(quota)}</td><td class="${diff>=0?"positive":"negative"}">${money(diff)}</td><td>${money(max)}</td><td>${pct(delivered)}</td></tr>`;
  }).join(""):`<tr><td colspan="7" class="empty-state">Nenhum registro encontrado para os filtros selecionados.</td></tr>`;
}
function escapeHtml(v) { return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function chart(id,type,data,options={}) {
  if(state.charts[id]) state.charts[id].destroy();
  const ctx=$(id); if(!ctx||!window.Chart) return;
  state.charts[id]=new Chart(ctx,{type,data,options:{responsive:true,maintainAspectRatio:false,interaction:{mode:"index",intersect:false},plugins:{legend:{display:type==="doughnut"||data.datasets.length>1,position:"bottom",labels:{usePointStyle:true,boxWidth:8,padding:18,font:{family:"DM Sans",size:11}}}},scales:type==="doughnut"?{}:{x:{grid:{display:false},ticks:{font:{family:"DM Sans",size:10},color:"#8995a6"}},y:{beginAtZero:true,grid:{color:"#eef1f5"},ticks:{font:{family:"DM Sans",size:10},color:"#8995a6"}}},...options}});
}
function renderOverviewCharts(rows) {
  const sorted=[...rows].sort((a,b)=>dateKey(dateParts(a)).localeCompare(dateKey(dateParts(b))));
  chart("salesChart","bar",{labels:sorted.map(r=>dateLabel(r)),datasets:[{label:"Realizado",data:sorted.map(salesOf),backgroundColor:"#3978ed",borderRadius:4},{label:"Cota prevista",data:sorted.map(quotaOf),backgroundColor:"#dce5f5",borderRadius:4}]});
  const a=aggregate(rows),other=Math.max(0,a.sales-a.max);
  chart("mixChart","doughnut",{labels:["Demais vendas","MAXCARD"],datasets:[{data:[other,a.max],backgroundColor:["#3978ed","#f39a38"],borderWidth:0,hoverOffset:5}]},{cutout:"72%"});
  let running=0; const accumulated=sorted.map(r=>running+=salesOf(r));
  chart("accumChart","line",{labels:sorted.map(r=>dateLabel(r)),datasets:[{label:"Realizado acumulado",data:accumulated,borderColor:"#16a477",backgroundColor:"#16a47718",fill:true,tension:.3,pointRadius:2}]});
}

function populateComparisonControls() {
  const years=availableYears(); if(!years.length)return;
  const sig=state.mode+"|"+years.join(",");
  if(state.cmpSig===sig) return;
  state.cmpSig=sig;
  const latest=years[years.length-1], previous=years.length>1?years[years.length-2]:latest;
  renderPeriodControls("A",state.mode,previous); renderPeriodControls("B",state.mode,latest);
}
function renderPeriodControls(which,mode,defaultYear) {
  const host=$("period"+which+"Controls"); const years=availableYears();
  if(mode==="date") host.innerHTML=`<label>Data</label><input id="period${which}Date" type="date" value="${defaultYear}-12-03">`;
  else if(mode==="month") host.innerHTML=`<label>Mês</label><select id="period${which}Month">${monthNames.map((m,i)=>`<option value="${i+1}" ${i===11?"selected":""}>${m}</option>`).join("")}</select><label>Ano</label><select id="period${which}Year">${years.map(y=>`<option value="${y}" ${y===defaultYear?"selected":""}>${y}</option>`).join("")}</select>`;
  else host.innerHTML=`<label>Ano</label><select id="period${which}Year">${years.map(y=>`<option value="${y}" ${y===defaultYear?"selected":""}>${y}</option>`).join("")}</select>`;
}
function rowsForPeriod(which,mode) {
  let year,month,day;
  if(mode==="date") {
    const raw=$("period"+which+"Date").value; if(!raw) return [];
    [year,month,day]=raw.split("-").map(Number);
  } else {
    year=Number($("period"+which+"Year").value);
    if(mode==="month") month=Number($("period"+which+"Month").value);
  }
  return state.rows.filter(r=>{const d=dateParts(r);return d.year===year&&(mode!=="month"||d.month===month)&&(mode!=="date"||(d.month===month&&d.day===day));});
}
function periodTitle(which,mode) {
  if(mode==="date"){const v=$("period"+which+"Date").value;return v?v.split("-").reverse().join("/"):"Data não selecionada";}
  const y=$("period"+which+"Year").value;
  return mode==="month"?`${monthNames[Number($("period"+which+"Month").value)-1]}/${y}`:y;
}
function deltaText(a,b) {
  const delta=b-a, change=a===0?(b===0?0:null):(delta/Math.abs(a))*100;
  const direction=delta>0?"alta":delta<0?"queda":"estável";
  return {delta,change,direction};
}
function metricCompare(label,a,b,formatter) {
  const d=deltaText(a,b),change=d.change===null?"—":pct(d.change);
  return `<div class="compare-metric"><span>${label}</span><div class="metric-values"><strong>${formatter(a)}</strong><b>${formatter(b)}</b></div><small class="${d.delta>0?"positive":d.delta<0?"negative":""}">${money(d.delta)} · ${d.direction} (${change})</small></div>`;
}
function renderComparison() {
  const mode=state.mode, rowsA=rowsForPeriod("A",mode),rowsB=rowsForPeriod("B",mode);
  const a=aggregate(rowsA),b=aggregate(rowsB);
  const titleA=periodTitle("A",mode),titleB=periodTitle("B",mode);
  const hasA=rowsA.length>0,hasB=rowsB.length>0;
  $("compareResults").innerHTML=`
    <div class="compare-summary"><div><span>PERÍODO A</span><strong>${escapeHtml(titleA)}</strong><small>${rowsA.length} registro(s)</small></div><div class="summary-vs">VS</div><div><span>PERÍODO B</span><strong>${escapeHtml(titleB)}</strong><small>${rowsB.length} registro(s)</small></div></div>
    ${!hasA||!hasB?`<p class="data-warning">${!hasA?`Não há registros para ${escapeHtml(titleA)}.`:""} ${!hasB?`Não há registros para ${escapeHtml(titleB)}.`:""} Confira as datas e os dados disponíveis na planilha.</p>`:""}
    <div class="compare-metrics">
      ${metricCompare("Vendas realizadas",a.sales,b.sales,money)}
      ${metricCompare("Cota prevista",a.quota,b.quota,money)}
      ${metricCompare("Atingimento da cota",a.achievement,b.achievement,pct)}
      ${metricCompare("Vendas MAXCARD",a.max,b.max,money)}
      ${metricCompare("Cota MAXCARD",a.maxQuota,b.maxQuota,money)}
      ${metricCompare("Diferença realizado − cota",a.sales-a.quota,b.sales-b.quota,money)}
    </div>
    <div class="compare-chart-wrap"><canvas id="compareChart"></canvas></div>`;
  chart("compareChart","bar",{labels:["Realizado","Cota prevista","MAXCARD"],datasets:[{label:titleA,data:[a.sales,a.quota,a.max],backgroundColor:"#9bb8f3",borderRadius:5},{label:titleB,data:[b.sales,b.quota,b.max],backgroundColor:"#3978ed",borderRadius:5}]});
}
function renderYearChart() {
  const yA=Number($("trendYearA").value),yB=Number($("trendYearB").value);
  const rowsA=state.rows.filter(r=>dateParts(r).year===yA),rowsB=state.rows.filter(r=>dateParts(r).year===yB);
  const sumMonth=(rows,m,fn)=>rows.filter(r=>dateParts(r).month===m).reduce((s,r)=>s+fn(r),0);
  const labels=monthNames.map(m=>m.slice(0,3));
  chart("yearChart","line",{labels,datasets:[
    {label:`Realizado ${yA}`,data:monthNames.map((_,i)=>sumMonth(rowsA,i+1,salesOf)),borderColor:"#3978ed",backgroundColor:"#3978ed18",tension:.3,fill:false},
    {label:`Cota ${yA}`,data:monthNames.map((_,i)=>sumMonth(rowsA,i+1,quotaOf)),borderColor:"#9bb8f3",borderDash:[5,4],tension:.3,fill:false},
    {label:`Realizado ${yB}`,data:monthNames.map((_,i)=>sumMonth(rowsB,i+1,salesOf)),borderColor:"#16a477",backgroundColor:"#16a47718",tension:.3,fill:false},
    {label:`Cota ${yB}`,data:monthNames.map((_,i)=>sumMonth(rowsB,i+1,quotaOf)),borderColor:"#8bd4bd",borderDash:[5,4],tension:.3,fill:false}
  ]});
}
function setMode(mode) {
  state.mode=mode;
  document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.mode===mode));
  const years=availableYears();if(!years.length)return;
  const latest=years[years.length-1],previous=years.length>1?years[years.length-2]:latest;
  renderPeriodControls("A",mode,previous);renderPeriodControls("B",mode,latest);
  state.cmpSig=mode+"|"+years.join(",");
  $("compareResults").innerHTML='<div class="compare-empty">Selecione os períodos e clique em <strong>Comparar períodos</strong>.</div>';
}
$("refreshBtn").addEventListener("click",loadData);
["monthFilter","yearFilter","weekFilter"].forEach(id=>$(id).addEventListener("change",applyFilters));
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>setMode(b.dataset.mode)));
$("compareBtn").addEventListener("click",renderComparison);
$("trendYearA").addEventListener("change",renderYearChart);
$("trendYearB").addEventListener("change",renderYearChart);
document.querySelectorAll(".nav-link").forEach(link=>link.addEventListener("click",()=>{document.querySelectorAll(".nav-link").forEach(x=>x.classList.remove("active"));link.classList.add("active");}));
loadData();
setInterval(loadData,CONFIG.REFRESH_MS);
