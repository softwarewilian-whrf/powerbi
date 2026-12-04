/* Configure a URL da implantação do Apps Script em CONFIG.API_URL. */
const CONFIG = {
  API_URL: "https://script.google.com/macros/s/AKfycbx4tCtxTao2eJXH6uZhCyUzmR0Bnu6h2geMGNgNBeXzc_tKP-J92ghOgjBUoX6MHpPNlg/exec",
  REFRESH_MS: 10000
};

const state = {
  rows: [],
  filtered: [],
  compareRows: [],
  charts: {},
  busy: false
};

const $ = (id) => document.getElementById(id);
const monthNames = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
];

const monthLookup = {
  "1": 1, "01": 1, "jan": 1, "janeiro": 1,
  "2": 2, "02": 2, "fev": 2, "fevereiro": 2,
  "3": 3, "03": 3, "mar": 3, "marco": 3, "março": 3,
  "4": 4, "04": 4, "abr": 4, "abril": 4,
  "5": 5, "05": 5, "mai": 5, "maio": 5,
  "6": 6, "06": 6, "jun": 6, "junho": 6,
  "7": 7, "07": 7, "jul": 7, "julho": 7,
  "8": 8, "08": 8, "ago": 8, "agosto": 8,
  "9": 9, "09": 9, "set": 9, "setembro": 9,
  "10": 10, "out": 10, "outubro": 10,
  "11": 11, "nov": 11, "novembro": 11,
  "12": 12, "dez": 12, "dezembro": 12
};

function norm(v) {
  return String(v ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, " ")
    .trim();
}

function find(row, terms) {
  const keys = Object.keys(row || {});
  for (const term of terms) {
    const t = norm(term);
    const exact = keys.find((x) => norm(x) === t);
    if (exact !== undefined) return row[exact];
  }
  for (const term of terms) {
    const t = norm(term);
    const partial = keys.find((x) => norm(x).includes(t));
    if (partial !== undefined) return row[partial];
  }
  return null;
}

function num(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (v === null || v === undefined || v === "") return 0;
  let s = String(v).trim().replace(/[R$\s%]/g, "");
  if (s.includes(",") && s.includes(".")) s = s.replace(/\./g, "").replace(",", ".");
  else if (s.includes(",")) s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

function parseMonth(raw) {
  if (raw === null || raw === undefined || raw === "") return 0;
  if (typeof raw === "number") return raw >= 1 && raw <= 12 ? Math.floor(raw) : 0;
  const key = norm(raw);
  if (monthLookup[key]) return monthLookup[key];
  const n = Number(key);
  return n >= 1 && n <= 12 ? Math.floor(n) : 0;
}

function money(v) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0
  }).format(v || 0);
}

function pct(v) {
  return (v || 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
}

function dateParts(r) {
  let day = Math.floor(num(find(r, ["Dia", "Day"])));
  let month = parseMonth(find(r, ["Mês", "Mes", "Month"]));
  let year = Math.floor(num(find(r, ["Ano", "Year"])));
  const rawDate = find(r, ["Data", "Date", "Data Venda"]);

  if ((!day || !month || !year) && rawDate !== null && rawDate !== undefined) {
    const str = String(rawDate).trim();
    const brMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
    const isoMatch = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
    if (brMatch) {
      day = day || Number(brMatch[1]);
      month = month || Number(brMatch[2]);
      const y = Number(brMatch[3]);
      year = year || (y < 100 ? 2000 + y : y);
    } else if (isoMatch) {
      year = year || Number(isoMatch[1]);
      month = month || Number(isoMatch[2]);
      day = day || Number(isoMatch[3]);
    }
  }

  return {
    day: day >= 1 && day <= 31 ? day : 0,
    month: month >= 1 && month <= 12 ? month : 0,
    year: year >= 1900 ? year : 0
  };
}

function toIsoDate(r) {
  const { day, month, year } = dateParts(r);
  if (!year || !month || !day) return "";
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function dateLabel(r) {
  const d = dateParts(r);
  return d.day && d.month
    ? `${String(d.day).padStart(2, "0")}/${String(d.month).padStart(2, "0")}`
    : "—";
}

function val(r, terms) {
  return num(find(r, terms));
}

function setConnection(ok, msg) {
  const dot = $("connectionDot");
  if (dot && dot.parentElement) dot.parentElement.classList.toggle("online", ok);
  if ($("connectionText")) $("connectionText").textContent = msg;
}

function toast(msg) {
  const t = $("toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  setTimeout(() => t.classList.remove("show"), 2800);
}

async function loadData() {
  if (state.busy) return;
  state.busy = true;
  if ($("refreshBtn")) $("refreshBtn").disabled = true;

  try {
    if (!CONFIG.API_URL.startsWith("https://script.google.com/")) {
      throw new Error("Configure a URL da API no arquivo app.js.");
    }
    const response = await fetch(`${CONFIG.API_URL}?t=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`A API respondeu com erro HTTP ${response.status}`);
    const payload = await response.json();
    if (!payload.ok) throw new Error(payload.error || "Não foi possível ler a planilha.");

    state.rows = payload.rows || [];
    populateFilters();
    applyFilters();

    if ($("lastUpdated")) $("lastUpdated").textContent = new Date().toLocaleTimeString("pt-BR");
    setConnection(true, "Google Sheets conectado");
  } catch (err) {
    setConnection(false, "Falha na conexão");
    toast(err.message);
    console.error(err);
  } finally {
    state.busy = false;
    if ($("refreshBtn")) $("refreshBtn").disabled = false;
  }
}

function populateFilters() {
  const detectedMonths = [...new Set(state.rows.map((r) => dateParts(r).month).filter((x) => x >= 1 && x <= 12))].sort((a, b) => a - b);
  const months = detectedMonths.length ? detectedMonths : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const years = [...new Set(state.rows.map((r) => dateParts(r).year).filter(Boolean))].sort((a, b) => a - b);
  const weeks = [...new Set(state.rows.map((r) => String(find(r, ["Semana"]) ?? "").trim()).filter(Boolean))].sort();

  const monthItems = months.map((m) => [m, monthNames[m - 1]]);
  const yearItems = years.map((y) => [y, String(y)]);
  const weekItems = weeks.map((w) => [w, w]);

  fillSelect("monthFilter", monthItems, "Todos");
  fillSelect("yearFilter", yearItems, "Todos");
  fillSelect("weekFilter", weekItems, "Todas");
  fillSelect("compareMonthFilter", monthItems, "Mês Anterior (Auto)");
  fillSelect("compareYearFilter", yearItems, "Ano Anterior (Auto)");
}

function fillSelect(id, items, allLabel) {
  const el = $(id);
  if (!el) return;
  const old = el.value;
  el.innerHTML = `<option value="all">${allLabel}</option>` + items
    .map(([v, l]) => `<option value="${String(v).replace(/"/g, "&quot;")}">${l}</option>`)
    .join("");
  if ([...el.options].some((o) => o.value === old)) el.value = old;
}

function filterByCriteria(rows, { month = "all", year = "all", week = "all", startDate = "", endDate = "" }) {
  return rows.filter((r) => {
    const d = dateParts(r);
    const iso = toIsoDate(r);

    if (startDate && (!iso || iso < startDate)) return false;
    if (endDate && (!iso || iso > endDate)) return false;

    const matchMonth = month === "all" || d.month === Number(month);
    const matchYear = year === "all" || d.year === Number(year);
    const matchWeek = week === "all" || String(find(r, ["Semana"]) ?? "").trim() === week;
    return matchMonth && matchYear && matchWeek;
  });
}

function getCompareMode() {
  return $("compareMode") ? $("compareMode").value : "single";
}

function updateFilterVisibility() {
  const mode = getCompareMode();
  const isCustom = mode === "custom";
  const isCompare = mode !== "single";

  $("groupMonthA").classList.toggle("hidden", isCustom);
  $("groupYearA").classList.toggle("hidden", isCustom);
  $("groupDateA").classList.toggle("hidden", !isCustom);

  $("groupMonthB").classList.toggle("hidden", mode !== "mom");
  $("groupYearB").classList.toggle("hidden", mode !== "mom" && mode !== "yoy");
  $("groupDateB").classList.toggle("hidden", !isCustom);
  $("groupWeek").classList.toggle("hidden", isCompare);

  if (mode === "yoy") {
    $("monthFilterLabel").textContent = "Mês Específico";
    $("yearFilterLabel").textContent = "Ano Principal (A)";
    $("compareYearFilter").previousElementSibling.textContent = "Comparar com Ano (B)";
  } else {
    $("monthFilterLabel").textContent = "Mês";
    $("yearFilterLabel").textContent = "Ano";
    $("compareYearFilter").previousElementSibling.textContent = "Comparar com Ano";
  }
}

function applyFilters() {
  updateFilterVisibility();

  const mode = getCompareMode();
  const m = $("monthFilter").value;
  const y = $("yearFilter").value;
  const w = $("weekFilter").value;

  let labelA = "Período A";
  let labelB = "Período B";

  if (mode === "custom") {
    const startA = $("startDateA").value;
    const endA = $("endDateA").value;
    const startB = $("startDateB").value;
    const endB = $("endDateB").value;

    state.filtered = filterByCriteria(state.rows, { startDate: startA, endDate: endA });
    state.compareRows = (startB || endB)
      ? filterByCriteria(state.rows, { startDate: startB, endDate: endB })
      : [];
    labelA = startA && endA ? `${startA} a ${endA}` : "Período A";
    labelB = startB && endB ? `${startB} a ${endB}` : "Período B";
  } else if (mode === "yoy") {
    const targetYearA = y !== "all" ? Number(y) : Math.max(...state.rows.map((r) => dateParts(r).year).filter(Boolean));
    const rawCompY = $("compareYearFilter").value;
    const targetYearB = rawCompY !== "all" ? Number(rawCompY) : (Number.isFinite(targetYearA) ? targetYearA - 1 : "all");

    state.filtered = filterByCriteria(state.rows, { month: m, year: targetYearA || "all", week: "all" });
    state.compareRows = targetYearB !== "all"
      ? filterByCriteria(state.rows, { month: m, year: targetYearB, week: "all" })
      : [];

    const mText = m !== "all" ? monthNames[Number(m) - 1] : "Ano Completo";
    labelA = `${mText} / ${targetYearA || "—"}`;
    labelB = `${mText} / ${targetYearB || "—"}`;
  } else if (mode === "mom") {
    state.filtered = filterByCriteria(state.rows, { month: m, year: y, week: "all" });
    let compMonth = $("compareMonthFilter").value;
    let compYear = $("compareYearFilter").value;

    if (compMonth === "all" && m !== "all") {
      const curM = Number(m);
      const curY = y !== "all" ? Number(y) : null;
      if (curM === 1) {
        compMonth = "12";
        if (compYear === "all" && curY) compYear = String(curY - 1);
      } else {
        compMonth = String(curM - 1);
        if (compYear === "all") compYear = y;
      }
    } else if (compYear === "all") {
      compYear = y;
    }

    state.compareRows = (compMonth !== "all" || compYear !== "all")
      ? filterByCriteria(state.rows, { month: compMonth, year: compYear, week: "all" })
      : [];

    labelA = `${m !== "all" ? monthNames[Number(m) - 1] : "Todos"} ${y !== "all" ? y : ""}`.trim();
    labelB = `${compMonth !== "all" ? monthNames[Number(compMonth) - 1] : "Todos"} ${compYear !== "all" ? compYear : ""}`.trim();
  } else {
    state.filtered = filterByCriteria(state.rows, { month: m, year: y, week: w });
    state.compareRows = [];
  }

  const hasCompare = mode !== "single" && state.compareRows.length > 0;
  $("compareSummaryNote").textContent = hasCompare
    ? `Comparando: ${labelA} (Base) vs. ${labelB}`
    : mode === "yoy"
      ? "Selecione o Mês Específico e os Anos A e B para comparar."
      : "Os filtros atualizam todos os indicadores e gráficos.";

  render(labelA, labelB, hasCompare);
}

function aggregate(rows = state.filtered) {
  const sales = rows.reduce((a, r) => a + val(r, ["Realizado"]), 0);
  const quota = rows.reduce((a, r) => a + val(r, ["Cota Prevista Diária", "Cota de Vendas por Dia Atualizada"]), 0);
  const max = rows.reduce((a, r) => a + val(r, ["Venda Maxcard", "Venda MAXCARD"]), 0);
  const maxQuota = rows.reduce((a, r) => a + val(r, ["Cota Maxcard"]), 0);
  const maxPctValues = rows.map((r) => val(r, ["MaxCard % Dia"])).filter(Boolean);
  const maxPct = maxPctValues.length ? maxPctValues.reduce((a, b) => a + b, 0) / maxPctValues.length : 0;
  const diff = rows.reduce((a, r) => a + val(r, ["Diferença Max Card no dia", "Diferenca Max Card no dia"]), 0);

  return {
    sales,
    quota,
    max,
    maxQuota,
    maxPct,
    diff,
    achievement: quota ? (sales / quota) * 100 : 0
  };
}

function renderDelta(elId, currentVal, baseVal, active) {
  const el = $(elId);
  if (!el) return;
  if (!active || !baseVal) {
    el.textContent = "";
    el.className = "kpi-delta hidden";
    return;
  }
  const delta = ((currentVal - baseVal) / baseVal) * 100;
  const sign = delta >= 0 ? "+" : "";
  el.textContent = `${sign}${delta.toFixed(1)}%`;
  el.className = `kpi-delta ${delta >= 0 ? "positive" : "negative"}`;
}

function render(labelA = "Período A", labelB = "Período B", hasCompare = false) {
  const a = aggregate(state.filtered);
  const b = hasCompare ? aggregate(state.compareRows) : null;

  $("kpiSales").textContent = money(a.sales);
  $("kpiQuota").textContent = money(a.quota);
  $("kpiAchievement").textContent = pct(a.achievement);
  $("kpiMaxcard").textContent = money(a.max);

  renderDelta("deltaSales", a.sales, b?.sales, hasCompare);
  renderDelta("deltaQuota", a.quota, b?.quota, hasCompare);
  renderDelta("deltaAchievement", a.achievement, b?.achievement, hasCompare);
  renderDelta("deltaMaxcard", a.max, b?.max, hasCompare);

  $("achievementNote").textContent = a.achievement >= 100
    ? "Meta prevista alcançada ou superada"
    : "Realizado sobre a cota prevista";

  $("maxSales").textContent = money(a.max);
  $("maxPercent").textContent = pct(a.maxPct);
  $("maxQuota").textContent = money(a.maxQuota);
  $("maxDifference").textContent = money(a.diff);
  $("recordCount").textContent = `${state.filtered.length} registros`;

  renderTable();
  renderCharts(a, hasCompare, labelA, labelB);
}

function renderTable() {
  const rows = [...state.filtered].sort((a, b) => {
    const x = dateParts(a), y = dateParts(b);
    return x.year - y.year || x.month - y.month || x.day - y.day;
  });

  $("dailyTable").innerHTML = rows.length
    ? rows.map((r) => {
        const realized = val(r, ["Realizado"]);
        const quota = val(r, ["Cota Prevista Diária"]);
        const diff = val(r, ["Diferença Realizada no dia (R$)", "Diferenca Realizada no dia"]);
        const max = val(r, ["Venda Maxcard", "Venda MAXCARD"]);
        const delivered = val(r, ["% Entregue no Dia"]);
        return `<tr>
          <td>${dateLabel(r)}</td>
          <td>${find(r, ["Semana"]) ?? "—"}</td>
          <td>${money(realized)}</td>
          <td>${money(quota)}</td>
          <td class="${diff >= 0 ? "positive" : "negative"}">${money(diff)}</td>
          <td>${money(max)}</td>
          <td>${pct(delivered)}</td>
        </tr>`;
      }).join("")
    : `<tr><td colspan="7" class="empty-state">Nenhum registro encontrado para os filtros selecionados.</td></tr>`;
}

function chart(id, type, data, options) {
  if (state.charts[id]) state.charts[id].destroy();
  const ctx = $(id);
  if (!ctx || !window.Chart) return;
  state.charts[id] = new Chart(ctx, {
    type,
    data,
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: type === "doughnut" || data.datasets.length > 2,
          position: "bottom",
          labels: { usePointStyle: true, boxWidth: 7, font: { size: 10 } }
        }
      },
      scales: type === "doughnut"
        ? {}
        : {
            x: { grid: { display: false }, ticks: { font: { size: 9 }, color: "#8995a6" } },
            y: { grid: { color: "#eef1f5" }, ticks: { font: { size: 9 }, color: "#8995a6" } }
          },
      ...options
    }
  });
}

function mapByDayOfMonth(rows) {
  const byDay = new Map();
  rows.forEach((r) => {
    const d = dateParts(r).day;
    if (d >= 1 && d <= 31) {
      byDay.set(d, (byDay.get(d) || 0) + val(r, ["Realizado"]));
    }
  });
  return byDay;
}

function renderCharts(a, hasCompare, labelA, labelB) {
  const rowsA = [...state.filtered].sort((x, y) => {
    const dx = dateParts(x), dy = dateParts(y);
    return dx.year - dy.year || dx.month - dy.month || dx.day - dy.day;
  });

  if (hasCompare) {
    $("salesChartTitle").textContent = `${labelA} vs ${labelB}`;
    $("salesChartSubtitle").textContent = "Evolução diária comparada (Dia 1 a 31)";

    const mapA = mapByDayOfMonth(rowsA);
    const mapB = mapByDayOfMonth(state.compareRows);
    const compLabels = Array.from({ length: 31 }, (_, i) => `Dia ${i + 1}`);
    const salesA = compLabels.map((_, i) => mapA.get(i + 1) ?? null);
    const salesB = compLabels.map((_, i) => mapB.get(i + 1) ?? null);

    chart("salesChart", "line", {
      labels: compLabels,
      datasets: [
        { label: labelA, data: salesA, borderColor: "#3978ed", backgroundColor: "#3978ed20", tension: 0.3, pointRadius: 2, spanGaps: true },
        { label: labelB, data: salesB, borderColor: "#f39a38", borderDash: [5, 5], tension: 0.3, pointRadius: 2, spanGaps: true }
      ]
    }, { plugins: { legend: { display: true, position: "bottom", labels: { usePointStyle: true, boxWidth: 7, font: { size: 10 } } } } });
  } else {
    $("salesChartTitle").textContent = "Realizado x cota prevista";
    $("salesChartSubtitle").textContent = "Comparativo diário de desempenho";

    const labels = rowsA.map(dateLabel);
    const sales = rowsA.map((r) => val(r, ["Realizado"]));
    const quota = rowsA.map((r) => val(r, ["Cota Prevista Diária"]));

    chart("salesChart", "bar", {
      labels,
      datasets: [
        { label: "Realizado", data: sales, backgroundColor: "#3978ed", borderRadius: 4 },
        { label: "Cota prevista", data: quota, backgroundColor: "#dce5f5", borderRadius: 4 }
      ]
    }, {});
  }

  const other = Math.max(0, a.sales - a.max);
  chart("mixChart", "doughnut", {
    labels: ["Demais vendas", "MAXCARD"],
    datasets: [{ data: [other, a.max], backgroundColor: ["#3978ed", "#f39a38"], borderWidth: 0, hoverOffset: 5 }]
  }, { cutout: "73%" });

  const labels = rowsA.map(dateLabel);
  let running = 0;
  const accumulated = rowsA.map((r) => (running += val(r, ["Realizado"])));

  chart("accumChart", "line", {
    labels,
    datasets: [{
      label: "Acumulado",
      data: accumulated,
      borderColor: "#16a477",
      backgroundColor: "#16a47718",
      fill: true,
      tension: 0.3,
      pointRadius: 2
    }]
  }, {});
}

if ($("refreshBtn")) $("refreshBtn").addEventListener("click", loadData);

[
  "compareMode",
  "monthFilter",
  "yearFilter",
  "weekFilter",
  "compareMonthFilter",
  "compareYearFilter",
  "startDateA",
  "endDateA",
  "startDateB",
  "endDateB"
].forEach((id) => {
  const el = $(id);
  if (el) el.addEventListener("change", applyFilters);
});

loadData();
setInterval(loadData, CONFIG.REFRESH_MS);
