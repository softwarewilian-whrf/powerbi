/* MAX SHOP | Central de Inteligência Comercial v3.0 */
const CONFIG = {
  API_URL: "https://script.google.com/macros/s/AKfycbx4tCtxTao2eJXH6uZhCyUzmR0Bnu6h2geMGNgNBeXzc_tKP-J92ghOgjBUoX6MHpPNlg/exec",
  REFRESH_MS: 60000
};
const $ = id => document.getElementById(id);
const monthNames = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const moneyFmt = new Intl.NumberFormat("pt-BR", {style:"currency",currency:"BRL"});
const numberFmt = new Intl.NumberFormat("pt-BR", {maximumFractionDigits:1});
const pad = n => String(n).padStart(2,"0");
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };
const money = n => moneyFmt.format(Number.isFinite(n) ? n : 0);
const pct = n => `${numberFmt.format(Number.isFinite(n) ? n : 0)}%`;
const norm = v => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9%]+/g," ").trim();
const escapeHtml = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const state = {today:[], todayDate:"", cache:new Map(), dates:[], years:[], charts:{}, mode:"date", busy:false, compared:false, controlsReady:false, metaLoadedAt:0, lastUpdated:null, chartWarned:false};

function keys(row){ return Object.keys(row||{}).filter(k=>!k.startsWith("_iso_")); }
function find(row, terms){
  const all=keys(row); const exact=new Map(all.map(k=>[norm(k),k]));
  for(const t of terms){const k=exact.get(norm(t)); if(k!==undefined)return row[k];}
  for(const t of terms){const n=norm(t); const k=all.find(x=>norm(x).includes(n)); if(k!==undefined)return row[k];}
  return null;
}
function num(v){
  if(typeof v==="number")return Number.isFinite(v)?v:0;
  if(v==null)return 0; let s=String(v).trim(); if(!s||s==="-"||s==="—")return 0;
  const negative=/^\s*\(/.test(s)||/^[^\d]*-/.test(s); s=s.replace(/[^\d.,]/g,""); if(!s)return 0;
  const comma=s.lastIndexOf(","), dot=s.lastIndexOf(".");
  if(comma>-1&&dot>-1)s=comma>dot?s.replace(/\./g,"").replace(",","."):s.replace(/,/g,"");
  else if(comma>-1)s=s.replace(",","."); else if(/^\d{1,3}(\.\d{3})+$/.test(s))s=s.replace(/\./g,"");
  const n=Number(s); return Number.isFinite(n)?(negative?-n:n):0;
}
function dateOf(r){
  const isoKey=Object.keys(r||{}).find(k=>k.startsWith("_iso_"));
  let s=isoKey?r[isoKey]:find(r,["Data","Data do registro","Data venda"]);
  if(s instanceof Date&&!isNaN(s))return `${s.getFullYear()}-${pad(s.getMonth()+1)}-${pad(s.getDate())}`;
  s=String(s??"").trim(); let m;
  if((m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)))return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  if((m=s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$/))){let y=+m[3];if(y<100)y+=2000;return `${y}-${pad(+m[2])}-${pad(+m[1])}`;}
  const d=num(find(r,["Dia"])), mo=num(find(r,["Mês","Mes"])), y=num(find(r,["Ano"]));
  if(d>=1&&d<=31&&mo>=1&&mo<=12&&y>=1990&&y<=2100)return `${y}-${pad(mo)}-${pad(d)}`;
  return "";
}
function record(r){
  const sales=num(find(r,["Realizado","Vendas Realizadas","Venda Realizada"]));
  const quota=num(find(r,["Cota Prevista Diária","Cota de Vendas por Dia Atualizada","Cota Prevista","Cota Diária"]));
  const max=num(find(r,["Venda Maxcard","Venda MAXCARD","MAXCARD"]));
  const maxQuota=num(find(r,["Cota Maxcard","Cota MAXCARD"]));
  const week=String(find(r,["Semana"])??"").trim();
  return {date:dateOf(r),sales,quota,max,maxQuota,week};
}
function aggregate(rows){
  const a=rows.reduce((s,r)=>{const x=record(r);s.sales+=x.sales;s.quota+=x.quota;s.max+=x.max;s.maxQuota+=x.maxQuota;s.count++;return s;},{sales:0,quota:0,max:0,maxQuota:0,count:0});
  a.diff=a.sales-a.quota; a.achievement=a.quota?a.sales/a.quota*100:0; a.maxShare=a.sales?a.max/a.sales*100:0; a.other=a.sales-a.max; return a;
}
function setConnection(ok,msg){$("connectionDot").parentElement.classList.toggle("online",ok);$("connectionText").textContent=msg;}
function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),3600);}
async function api(params={}){
  const url=new URL(CONFIG.API_URL); Object.entries({...params,t:Date.now()}).forEach(([k,v])=>url.searchParams.set(k,v));
  const res=await fetch(url.toString(),{cache:"no-store"}); if(!res.ok)throw new Error(`Falha HTTP ${res.status} ao consultar a planilha.`);
  const data=await res.json(); if(!data.ok)throw new Error(data.error||"A API não conseguiu consultar a planilha.");
  if(!Array.isArray(data.rows||[]) && !Array.isArray(data.dates||[]))throw new Error("Resposta inválida da API."); return data;
}
function replaceRowsInRange(start,end,rows){
  for(const key of [...state.cache.keys()])if(key>=start&&key<=end)state.cache.delete(key);
  const grouped=new Map();
  for(const row of rows){const date=record(row).date;if(!date)continue;if(!grouped.has(date))grouped.set(date,[]);grouped.get(date).push(row);}
  for(const [date,items] of grouped)state.cache.set(date,items);
}
function cachedRows(start,end){return [...state.cache.entries()].filter(([d])=>d>=start&&d<=end).flatMap(([,items])=>items);}
async function ensureRange(start,end){
  if(!start||!end||start>end)throw new Error("Informe um intervalo de datas válido.");
  const data=await api({start,end});replaceRowsInRange(start,end,data.rows||[]);return cachedRows(start,end);
}
async function loadToday(showToast=false){
  if(state.busy)return;state.busy=true;$("refreshBtn").disabled=true;
  try{
    if(!state.metaLoadedAt || Date.now()-state.metaLoadedAt>10*60*1000){
      const meta=await api({meta:"1"});
      state.todayDate=meta.today||todayKey();
      state.dates=(meta.dates||[]).slice().sort(); state.years=[...new Set(state.dates.map(d=>+d.slice(0,4)))].sort((a,b)=>a-b);
      state.metaLoadedAt=Date.now();populateYearPickers();
    } else { state.todayDate=state.todayDate||todayKey(); }
    const day=await api({start:state.todayDate,end:state.todayDate});
    // Defesa no cliente: só registros cuja data normalizada seja exatamente hoje entram nos KPIs.
    // Isso evita somar o ano inteiro caso uma implantação antiga da API ignore start/end.
    state.today=(day.rows||[]).filter(row=>record(row).date===state.todayDate);
    replaceRowsInRange(state.todayDate,state.todayDate,state.today);renderToday();
    if(state.compared)await renderComparison();
    $("lastUpdated").textContent=new Date().toLocaleTimeString("pt-BR");setConnection(true,"Google Sheets conectado");
    if(showToast)toast("Indicadores atualizados.");
  }catch(e){console.error(e);setConnection(false,"Falha na conexão");toast(e.message);}
  finally{state.busy=false;$("refreshBtn").disabled=false;}
}
function renderToday(){
  const a=aggregate(state.today); const d=(state.todayDate||todayKey()).split("-").reverse().join("/");
  $("viewDate").textContent=d;
  $("kpiSales").textContent=money(a.sales);$("kpiQuota").textContent=money(a.quota);$("kpiDiff").textContent=money(a.diff);$("kpiAchievement").textContent=pct(a.achievement);$("kpiMaxcard").textContent=money(a.max);$("kpiMaxShare").textContent=pct(a.maxShare);
  $("kpiDiff").classList.toggle("negative-text",a.diff<0);$("kpiDiff").classList.toggle("positive-text",a.diff>=0);
  $("todayStatus").textContent=state.today.length?`${a.count} registro(s) do dia`:`Ainda não há registros de venda para hoje.`;
  $("maxOther").textContent=money(a.other);$("maxShareDetail").textContent=pct(a.maxShare);
  const rows=state.today.map(record).filter(x=>x.date).sort((a,b)=>a.date.localeCompare(b.date));
  $("dailyTable").innerHTML=rows.length?rows.map(x=>`<tr><td>${x.date.split("-").reverse().join("/")}</td><td>${escapeHtml(x.week||"—")}</td><td>${money(x.sales)}</td><td>${money(x.quota)}</td><td class="${x.sales-x.quota>=0?"positive-text":"negative-text"}">${money(x.sales-x.quota)}</td><td>${money(x.max)}</td><td>${pct(x.quota?x.sales/x.quota*100:0)}</td></tr>`).join(""):`<tr><td colspan="7" class="empty-state">Nenhum registro de hoje encontrado.</td></tr>`;
  $("recordCount").textContent=`${rows.length} registro(s) de hoje`;
  chart("salesChart","bar",{labels:[d],datasets:[{label:"Realizado",data:[a.sales],backgroundColor:"#3978ed",borderRadius:6},{label:"Cota prevista",data:[a.quota],backgroundColor:"#dce5f5",borderRadius:6}]});
  chart("mixChart","doughnut",{labels:["Demais vendas","MAXCARD"],datasets:[{data:[Math.max(0,a.other),Math.max(0,a.max)],backgroundColor:["#3978ed","#f39a38"],borderWidth:0,hoverOffset:5}]},{cutout:"72%"});
}
function chart(id,type,data,extra={}){
  if(state.charts[id]){state.charts[id].destroy();delete state.charts[id];}
  const el=$(id);if(!el)return;if(!window.Chart){if(!state.chartWarned){state.chartWarned=true;toast("Biblioteca de gráficos indisponível. Confira a conexão.");}return;}
  state.charts[id]=new Chart(el,{type,data,options:{responsive:true,maintainAspectRatio:false,interaction:{mode:"index",intersect:false},plugins:{legend:{display:type==="doughnut"||data.datasets.length>1,position:"bottom",labels:{usePointStyle:true,boxWidth:8,padding:16,font:{family:"DM Sans",size:11}}}},scales:type==="doughnut"?{}:{x:{grid:{display:false},ticks:{color:"#8995a6",font:{family:"DM Sans",size:10}}},y:{beginAtZero:true,grid:{color:"#eef1f5"},ticks:{color:"#8995a6",font:{family:"DM Sans",size:10}}}},...extra}});
}
function yearOptions(){const ys=state.years.length?state.years:[new Date().getFullYear()];return ys;}
function fillYearSelect(id,preferred){const el=$(id),ys=yearOptions();el.innerHTML=ys.map(y=>`<option value="${y}">${y}</option>`).join("");el.value=String(ys.includes(preferred)?preferred:ys[ys.length-1]);}
function populateYearPickers(){const ys=yearOptions(),now=new Date().getFullYear();
  const preserve=(id,preferred)=>{const old=$(id).value;fillYearSelect(id,old?Number(old):preferred);};
  preserve("trendYearA",ys.includes(now-1)?now-1:ys[0]);preserve("trendYearB",ys.includes(now)?now:ys[ys.length-1]);
  if(!state.controlsReady){buildPeriodControls();state.controlsReady=true;}
}
function buildPeriodControls(){
  const mode=state.mode;for(const side of ["A","B"]){const host=$("period"+side+"Controls");
    if(mode==="date")host.innerHTML=`<label>Data</label><input id="period${side}Date" type="date" value="${side==="A"?shiftYear(todayKey(),-1):todayKey()}">`;
    else if(mode==="month"){const currentMonth=new Date().getMonth()+1,currentYear=new Date().getFullYear(),defaultYear=side==="A"?currentYear-1:currentYear;host.innerHTML=`<label>Mês</label><select id="period${side}Month">${monthNames.map((m,i)=>`<option value="${i+1}" ${i+1===currentMonth?"selected":""}>${m}</option>`).join("")}</select><label>Ano</label><select id="period${side}Year">${yearOptions().map(y=>`<option value="${y}" ${y===defaultYear?"selected":""}>${y}</option>`).join("")}</select>`;}
    else if(mode==="year"){const ys=yearOptions(),latest=ys[ys.length-1],defaultYear=side==="A"?(ys.includes(latest-1)?latest-1:ys[0]):latest;host.innerHTML=`<label>Ano</label><select id="period${side}Year">${ys.map(y=>`<option value="${y}" ${y===defaultYear?"selected":""}>${y}</option>`).join("")}</select>`;}
    else host.innerHTML=`<label>Data inicial</label><input id="period${side}Start" type="date" value="${side==="A"?`${new Date().getFullYear()-1}-${pad(new Date().getMonth()+1)}-01`:`${new Date().getFullYear()}-${pad(new Date().getMonth()+1)}-01`}"><label>Data final</label><input id="period${side}End" type="date" value="${side==="A"?shiftYear(todayKey(),-1):todayKey()}">`;
  }
}
function shiftYear(date,delta){const [y,m,d]=date.split("-").map(Number);const day=Math.min(d,new Date(y+delta,m,0).getDate());return `${y+delta}-${pad(m)}-${pad(day)}`;}
function periodRange(side){const mode=state.mode;if(mode==="date"){const d=$("period"+side+"Date").value;return [d,d];}if(mode==="month"){const y=+$("period"+side+"Year").value,m=+$("period"+side+"Month").value;return [`${y}-${pad(m)}-01`,`${y}-${pad(m)}-${pad(new Date(y,m,0).getDate())}`];}if(mode==="year"){const y=+$("period"+side+"Year").value;return [`${y}-01-01`,`${y}-12-31`];}return [$("period"+side+"Start").value,$("period"+side+"End").value];}
function periodLabel(side){const [s,e]=periodRange(side);if(state.mode==="date")return s.split("-").reverse().join("/");if(state.mode==="month")return `${monthNames[+s.slice(5,7)-1]}/${s.slice(0,4)}`;if(state.mode==="year")return s.slice(0,4);return `${s.split("-").reverse().join("/")} a ${e.split("-").reverse().join("/")}`;}
function periodMonthCaption(side){
  const [s,e]=periodRange(side);
  const monthText=d=>`${monthNames[+d.slice(5,7)-1].toUpperCase()}/${d.slice(0,4)}`;
  if(state.mode==="date")return monthText(s);
  if(state.mode==="month")return "MÊS COMPLETO ANALISADO";
  if(state.mode==="year")return "ANO COMPLETO ANALISADO";
  return monthText(s)===monthText(e)?monthText(s):`${monthText(s)} ATÉ ${monthText(e)}`;
}
function delta(a,b){const d=b-a;return {d,change:a===0?(b===0?0:null):d/Math.abs(a)*100};}
function metric(label,a,b,formatter,isPercent=false){const x=delta(a,b),cls=x.d>0?"positive-text":x.d<0?"negative-text":"";const changeText=isPercent?`${x.d>0?"+":""}${numberFmt.format(x.d)} p.p.`:`${money(x.d)} · ${x.change===null?"sem base":pct(x.change)}`;return `<div class="compare-metric"><span>${label}</span><div class="metric-values"><strong>${formatter(a)}</strong><b>${formatter(b)}</b></div><small class="${cls}">${changeText} · ${x.d>0?"alta":x.d<0?"queda":"sem variação"}</small></div>`;}
async function renderComparison(){
  const [a0,a1]=periodRange("A"),[b0,b1]=periodRange("B");if(!a0||!a1||!b0||!b1||a0>a1||b0>b1){toast("Confira as datas inicial e final dos dois períodos.");return;}
  const host=$("compareResults");host.innerHTML='<div class="compare-empty">Consultando os períodos selecionados…</div>';
  try{
    const [rowsA,rowsB]=await Promise.all([ensureRange(a0,a1),ensureRange(b0,b1)]);const a=aggregate(rowsA),b=aggregate(rowsB);state.compared=true;
    host.innerHTML=`<div class="compare-summary"><div><span>PERÍODO A</span><strong>${escapeHtml(periodLabel("A"))}</strong><small class="period-month-caption">${escapeHtml(periodMonthCaption("A"))}</small><small>${a.count} registro(s)</small></div><div class="summary-vs">VS</div><div><span>PERÍODO B</span><strong>${escapeHtml(periodLabel("B"))}</strong><small class="period-month-caption">${escapeHtml(periodMonthCaption("B"))}</small><small>${b.count} registro(s)</small></div></div>${(!a.count||!b.count)?'<p class="data-warning">Um ou ambos os períodos não possuem registros. Confira a disponibilidade dos dados na planilha.</p>':''}<div class="compare-metrics">${metric("Faturamento realizado",a.sales,b.sales,money)}${metric("Cota prevista",a.quota,b.quota,money)}${metric("Diferença realizado − cota",a.diff,b.diff,money)}${metric("Atingimento da cota",a.achievement,b.achievement,pct,true)}${metric("Venda MAXCARD",a.max,b.max,money)}${metric("Participação MAXCARD",a.maxShare,b.maxShare,pct,true)}</div><div class="compare-chart-wrap"><canvas id="compareChart"></canvas></div>`;
    chart("compareChart","bar",{labels:["Faturamento","Cota","Diferença","MAXCARD"],datasets:[{label:periodLabel("A"),data:[a.sales,a.quota,a.diff,a.max],backgroundColor:"#a9c1f2",borderRadius:5},{label:periodLabel("B"),data:[b.sales,b.quota,b.diff,b.max],backgroundColor:"#3978ed",borderRadius:5}]});
  }catch(e){host.innerHTML=`<p class="data-warning">${escapeHtml(e.message)}</p>`;console.error(e);}
}
async function renderYearChart(){
  const ya=+$("trendYearA").value,yb=+$("trendYearB").value;if(!ya||!yb)return;
  try{const [ra,rb]=await Promise.all([ensureRange(`${ya}-01-01`,`${ya}-12-31`),ensureRange(`${yb}-01-01`,`${yb}-12-31`)]);
    const sum=(rows,m,field)=>rows.reduce((s,r)=>{const x=record(r);return +x.date.slice(5,7)===m?s+x[field]:s;},0);
    chart("yearChart","line",{labels:monthNames.map(x=>x.slice(0,3)),datasets:[{label:`Realizado ${ya}`,data:monthNames.map((_,i)=>sum(ra,i+1,"sales")),borderColor:"#3978ed",tension:.3},{label:`Realizado ${yb}`,data:monthNames.map((_,i)=>sum(rb,i+1,"sales")),borderColor:"#16a477",tension:.3},{label:`MAXCARD ${ya}`,data:monthNames.map((_,i)=>sum(ra,i+1,"max")),borderColor:"#e99a42",borderDash:[5,4],tension:.3},{label:`MAXCARD ${yb}`,data:monthNames.map((_,i)=>sum(rb,i+1,"max")),borderColor:"#b9792b",borderDash:[5,4],tension:.3}]});
  }catch(e){toast("Não foi possível montar a evolução anual: "+e.message);}
}
function setMode(mode){state.mode=mode;document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.mode===mode));buildPeriodControls();if(state.compared)renderComparison();}

$("refreshBtn").addEventListener("click",()=>loadToday(true));
$("compareBtn").addEventListener("click",renderComparison);
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>setMode(b.dataset.mode)));
$("periodAControls").addEventListener("change",()=>{if(state.compared)renderComparison();});$("periodBControls").addEventListener("change",()=>{if(state.compared)renderComparison();});
$("trendYearA").addEventListener("change",renderYearChart);$("trendYearB").addEventListener("change",renderYearChart);
$("yearChartBtn").addEventListener("click",renderYearChart);
loadToday();setInterval(()=>loadToday(false),CONFIG.REFRESH_MS);
