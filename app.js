/* Configure a URL da implantação do Apps Script em CONFIG.API_URL. */
const CONFIG = {
  API_URL: "https://script.google.com/macros/s/AKfycbx4tCtxTao2eJXH6uZhCyUzmR0Bnu6h2geMGNgNBeXzc_tKP-J92ghOgjBUoX6MHpPNlg/exec",
  REFRESH_MS: 10000
};

const state = { rows: [], filtered: [], charts: {}, busy: false };
const $ = (id) => document.getElementById(id);
const monthNames = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];

function norm(v){return String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9%]+/g," ").trim();}
function find(row, terms){const keys=Object.keys(row);for(const term of terms){const t=norm(term);const k=keys.find(x=>norm(x)===t)||keys.find(x=>norm(x).includes(t));if(k!==undefined)return row[k];}return null;}
function num(v){if(typeof v==="number")return v;if(v===null||v===undefined||v==="")return 0;let s=String(v).trim().replace(/[R$\s%]/g,"");if(s.includes(",")&&s.includes("."))s=s.replace(/\./g,"").replace(",",".");else if(s.includes(","))s=s.replace(",",".");const n=Number(s);return Number.isFinite(n)?n:0;}
function money(v){return new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL",maximumFractionDigits:0}).format(v||0);}
function pct(v){return (v||0).toLocaleString("pt-BR",{maximumFractionDigits:1})+"%";}
function dateParts(r){return {day:num(find(r,["Dia"])),month:num(find(r,["Mês","Mes"])),year:num(find(r,["Ano"]))};}
function dateLabel(r){const d=dateParts(r);return d.day&&d.month?String(d.day).padStart(2,"0")+"/"+String(d.month).padStart(2,"0"): "—";}
function val(r,terms){return num(find(r,terms));}
function setConnection(ok,msg){$("connectionDot").parentElement.classList.toggle("online",ok);$("connectionText").textContent=msg;}
function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2800);}

async function loadData(){
  if(state.busy)return;state.busy=true;$("refreshBtn").disabled=true;
  try{
    if(!CONFIG.API_URL.startsWith("https://script.google.com/"))throw new Error("Configure a URL da API no arquivo app.js.");
    const response=await fetch(CONFIG.API_URL+"?t="+Date.now(),{cache:"no-store"});
    if(!response.ok)throw new Error("A API respondeu com erro HTTP "+response.status);
    const payload=await response.json();
    if(!payload.ok)throw new Error(payload.error||"Não foi possível ler a planilha.");
    state.rows=payload.rows||[];
    populateFilters();applyFilters();
    $("lastUpdated").textContent=new Date().toLocaleTimeString("pt-BR");
    setConnection(true,"Google Sheets conectado");
  }catch(err){setConnection(false,"Falha na conexão");toast(err.message);console.error(err);}
  finally{state.busy=false;$("refreshBtn").disabled=false;}
}
function populateFilters(){
  const months=[...new Set(state.rows.map(r=>dateParts(r).month).filter(x=>x>=1&&x<=12))].sort((a,b)=>a-b);
  const years=[...new Set(state.rows.map(r=>dateParts(r).year).filter(Boolean))].sort((a,b)=>a-b);
  const weeks=[...new Set(state.rows.map(r=>String(find(r,["Semana"])??"")).filter(x=>x))].sort();
  fillSelect("monthFilter",months.map(m=>[m,monthNames[m-1]]),"Todos");
  fillSelect("yearFilter",years.map(y=>[y,String(y)]),"Todos");
  fillSelect("weekFilter",weeks.map(w=>[w,w]),"Todas");
}
function fillSelect(id,items,all){const el=$(id),old=el.value;el.innerHTML=`<option value="all">${all}</option>`+items.map(([v,l])=>`<option value="${String(v).replace(/"/g,"&quot;")}">${l}</option>`).join("");if([...el.options].some(o=>o.value===old))el.value=old;}
function applyFilters(){
  const m=$("monthFilter").value,y=$("yearFilter").value,w=$("weekFilter").value;
  state.filtered=state.rows.filter(r=>{const d=dateParts(r);return(m==="all"||d.month===Number(m))&&(y==="all"||d.year===Number(y))&&(w==="all"||String(find(r,["Semana"]))===w);});
  render();
}
function aggregate(){
  const rows=state.filtered;
  const sales=rows.reduce((a,r)=>a+val(r,["Realizado"]),0);
  const quota=rows.reduce((a,r)=>a+val(r,["Cota Prevista Diária","Cota de Vendas por Dia Atualizada"]),0);
  const max=rows.reduce((a,r)=>a+val(r,["Venda Maxcard","Venda MAXCARD"]),0);
  const maxQuota=rows.reduce((a,r)=>a+val(r,["Cota Maxcard"]),0);
  const maxPctValues=rows.map(r=>val(r,["MaxCard % Dia"])).filter(Boolean);
  const maxPct=maxPctValues.length?maxPctValues.reduce((a,b)=>a+b,0)/maxPctValues.length:0;
  const diff=rows.reduce((a,r)=>a+val(r,["Diferença Max Card no dia","Diferenca Max Card no dia"]),0);
  return {sales,quota,max,maxQuota,maxPct,diff,achievement:quota?sales/quota*100:0};
}
function render(){
  const a=aggregate();
  $("kpiSales").textContent=money(a.sales);$("kpiQuota").textContent=money(a.quota);
  $("kpiAchievement").textContent=pct(a.achievement);$("kpiMaxcard").textContent=money(a.max);
  $("achievementNote").textContent=a.achievement>=100?"Meta prevista alcançada ou superada":"Realizado sobre a cota prevista";
  $("maxSales").textContent=money(a.max);$("maxPercent").textContent=pct(a.maxPct);
  $("maxQuota").textContent=money(a.maxQuota);$("maxDifference").textContent=money(a.diff);
  $("recordCount").textContent=state.filtered.length+" registros";
  renderTable();renderCharts();
}
function renderTable(){
  const rows=[...state.filtered].sort((a,b)=>{const x=dateParts(a),y=dateParts(b);return x.year-y.year||x.month-y.month||x.day-y.day;});
  $("dailyTable").innerHTML=rows.length?rows.map(r=>{
    const realized=val(r,["Realizado"]),quota=val(r,["Cota Prevista Diária"]),diff=val(r,["Diferença Realizada no dia (R$)","Diferenca Realizada no dia"]),max=val(r,["Venda Maxcard","Venda MAXCARD"]),delivered=val(r,["% Entregue no Dia"]);
    return `<tr><td>${dateLabel(r)}</td><td>${find(r,["Semana"])??"—"}</td><td>${money(realized)}</td><td>${money(quota)}</td><td class="${diff>=0?"positive":"negative"}">${money(diff)}</td><td>${money(max)}</td><td>${pct(delivered)}</td></tr>`;
  }).join(""):`<tr><td colspan="7" class="empty-state">Nenhum registro encontrado para os filtros selecionados.</td></tr>`;
}
function chart(id,type,data,options){
  if(state.charts[id])state.charts[id].destroy();
  const ctx=$(id);if(!ctx||!window.Chart)return;
  state.charts[id]=new Chart(ctx,{type,data,options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:type==="doughnut",position:"bottom",labels:{usePointStyle:true,boxWidth:7,font:{size:10}}}},scales:type==="doughnut"?{}:{x:{grid:{display:false},ticks:{font:{size:9},color:"#8995a6"}},y:{grid:{color:"#eef1f5"},ticks:{font:{size:9},color:"#8995a6"}}},...options}});
}
function renderCharts(){
  const rows=[...state.filtered].sort((a,b)=>dateParts(a).day-dateParts(b).day);
  const labels=rows.map(dateLabel),sales=rows.map(r=>val(r,["Realizado"])),quota=rows.map(r=>val(r,["Cota Prevista Diária"]));
  chart("salesChart","bar",{labels,datasets:[{label:"Realizado",data:sales,backgroundColor:"#3978ed",borderRadius:4},{label:"Cota prevista",data:quota,backgroundColor:"#dce5f5",borderRadius:4}]},{});
  const a=aggregate(),other=Math.max(0,a.sales-a.max);
  chart("mixChart","doughnut",{labels:["Demais vendas","MAXCARD"],datasets:[{data:[other,a.max],backgroundColor:["#3978ed","#f39a38"],borderWidth:0,hoverOffset:5}]},{cutout:"73%"});
  let running=0;const accumulated=rows.map(r=>running+=val(r,["Realizado"]));
  chart("accumChart","line",{labels,datasets:[{label:"Acumulado",data:accumulated,borderColor:"#16a477",backgroundColor:"#16a47718",fill:true,tension:.3,pointRadius:2}]},{});
}
$("refreshBtn").addEventListener("click",loadData);
["monthFilter","yearFilter","weekFilter"].forEach(id=>$(id).addEventListener("change",applyFilters));
loadData();
setInterval(loadData,CONFIG.REFRESH_MS);
