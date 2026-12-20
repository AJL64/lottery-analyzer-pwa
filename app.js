const MIN_DATE = makeDate(5, 3, 2011);
let currentRows = [];

const el = id => document.getElementById(id);
const isBrowser = typeof window !== "undefined" && typeof document !== "undefined";
if (isBrowser) {

el("csvFile").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;

  try {
    const buffer = await file.arrayBuffer();
    const decoded = decodeCsvBuffer(buffer);
    currentRows = decoded.rows;
    localStorage.setItem("lotteryLastCsvName", file.name);
    el("status").textContent = `Loaded ${file.name} using ${decoded.encoding}. Press Analyze.`;
  } catch (err) {
    currentRows = [];
    el("status").textContent = `Error loading CSV: ${err.message}`;
    alert(err.message);
  }
});

el("analyzeBtn").addEventListener("click", () => {
  try {
    if (!currentRows.length) throw new Error("Please load a CSV file first.");
    const data = normalizeRows(currentRows).filter(row => row.date >= MIN_DATE);
    if (!data.length) {
      const normalized = normalizeRows(currentRows);
      const sampleDates = normalized.slice(0, 5).map(r => r.date instanceof Date && !isNaN(r.date) ? formatDate(r.date) : "Invalid").join(", ");
      throw new Error(`No current-format rows found from 05/03/2011 onward. Sample parsed dates: ${sampleDates}`);
    }

    const result = analyze(data);
    render(result);
    el("status").textContent = "Analysis complete.";
  } catch (err) {
    el("status").textContent = `Error: ${err.message}`;
    alert(err.message);
  }
});

el("clearBtn").addEventListener("click", () => {
  currentRows = [];
  el("csvFile").value = "";
  localStorage.removeItem("lotteryLastCsvName");
  resetScreen();
  el("status").textContent = "Cleared. Load a CSV file to begin.";
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    let hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if(hadController) location.reload(); hadController=true; });
    const registration = await navigator.serviceWorker.register("service-worker.js", {updateViaCache:"none"});
    registration.update().catch(()=>{});
  });
}

}

function decodeCsvBuffer(buffer) {
  // Israeli lottery CSV files are often saved as Hebrew Windows encoding (cp1255),
  // while browser File.text() assumes UTF-8. Try several encodings and keep
  // the first one whose headers are recognized.
  const encodings = ["windows-1255", "iso-8859-8", "utf-8", "windows-1252"];

  let lastError = null;

  for (const encoding of encodings) {
    try {
      const decoder = new TextDecoder(encoding, {fatal: false});
      const text = decoder.decode(buffer);
      const rows = parseCsv(text);

      if (!rows.length) continue;

      const keys = Object.keys(rows[0] || {}).map(k => cleanHeader(k));
      const hasDraw = findAlias(keys, DRAW_ID_ALIASES);
      const hasDate = findAlias(keys, DATE_ALIASES);
      const hasExtra = findAlias(keys, EXTRA_ALIASES);

      // Accept either recognized headers OR at least 9 columns.
      // The 9-column positional layout is:
      // draw id, date, n1, n2, n3, n4, n5, n6, extra.
      if ((hasDraw && hasDate && hasExtra) || keys.length >= 9) {
        return {encoding, rows};
      }

      lastError = new Error(`encoding ${encoding} decoded, but headers were not recognized: ${keys.join(" | ")}`);
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(`CSV structure not recognized. Could not identify draw id, date and extra columns. Last error: ${lastError ? lastError.message : "unknown"}`);
}

function detectDelimiter(headerLine) {
  const candidates = [",", ";", "\t"];
  let best = ",";
  let bestCount = -1;
  for (const delimiter of candidates) {
    const count = parseCsvLine(headerLine, delimiter).length;
    if (count > bestCount) {
      best = delimiter;
      bestCount = count;
    }
  }
  return best;
}

function parseCsv(text) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(line => line.trim().length);
  const delimiter = detectDelimiter(lines[0]);
  const rows = lines.map(line => parseCsvLine(line, delimiter));
  const header = rows[0].map(x => cleanHeader(x));
  return rows.slice(1).map(values => {
    const obj = {};
    header.forEach((h, i) => obj[h] = (values[i] ?? "").trim());
    return obj;
  });
}

function parseCsvLine(line, delimiter = ',') {
  const result = [];
  let value = "";
  let insideQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const next = line[i + 1];

    if (ch === '"' && insideQuotes && next === '"') {
      value += '"';
      i++;
    } else if (ch === '"') {
      insideQuotes = !insideQuotes;
    } else if (ch === delimiter && !insideQuotes) {
      result.push(value);
      value = "";
    } else {
      value += ch;
    }
  }

  result.push(value);
  return result;
}

const DRAW_ID_ALIASES = ["הגרלה", "מספר הגרלה", "מס' הגרלה", "מספר", "draw", "drawid", "draw id", "lottery", "lottery number", "a"];
const DATE_ALIASES = ["תאריך", "תאריך הגרלה", "date", "draw date", "lottery date", "ב", "b"];
const EXTRA_ALIASES = ["המספר החזק/נוסף", "המספר החזק", "מספר חזק", "חזק", "נוסף", "extra", "extra number", "strong", "i"];

function cleanHeader(value) {
  return String(value ?? "")
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function findAlias(keys, aliases) {
  const cleanedAliases = aliases.map(cleanHeader);
  return keys.find(k => cleanedAliases.includes(k));
}

function normalizeRows(rows) {
  const sample = rows[0] || {};
  const originalKeys = Object.keys(sample);
  const keys = originalKeys.map(cleanHeader);
  const keyMap = new Map(originalKeys.map(k => [cleanHeader(k), k]));

  const findKey = aliases => {
    const found = findAlias(keys, aliases);
    return found ? keyMap.get(found) : null;
  };

  const cols = {
    drawId: findKey(DRAW_ID_ALIASES),
    date: findKey(DATE_ALIASES),
    n1: findKey(["1", "number 1", "num 1", "c"]),
    n2: findKey(["2", "number 2", "num 2", "d"]),
    n3: findKey(["3", "number 3", "num 3", "e"]),
    n4: findKey(["4", "number 4", "num 4", "f"]),
    n5: findKey(["5", "number 5", "num 5", "g"]),
    n6: findKey(["6", "number 6", "num 6", "h"]),
    extra: findKey(EXTRA_ALIASES)
  };

  const missing = Object.entries(cols).filter(([, v]) => !v).map(([k]) => k);

  // Strong fallback for your lottery file:
  // If headers are not recognized because of browser/encoding issues,
  // use the first 9 CSV columns by their fixed position:
  // 0=draw id, 1=date, 2-7=regular numbers, 8=extra.
  if (missing.length) {
    const originalKeysByPosition = Object.keys(sample);
    if (originalKeysByPosition.length >= 9) {
      cols.drawId = originalKeysByPosition[0];
      cols.date = originalKeysByPosition[1];
      cols.n1 = originalKeysByPosition[2];
      cols.n2 = originalKeysByPosition[3];
      cols.n3 = originalKeysByPosition[4];
      cols.n4 = originalKeysByPosition[5];
      cols.n5 = originalKeysByPosition[6];
      cols.n6 = originalKeysByPosition[7];
      cols.extra = originalKeysByPosition[8];
    } else {
      throw new Error(`CSV structure not recognized. Missing: ${missing.join(", ")}`);
    }
  }

  return rows.map(row => ({
    drawId: Number(row[cols.drawId]),
    date: parseDate(row[cols.date]),
    n1: Number(row[cols.n1]),
    n2: Number(row[cols.n2]),
    n3: Number(row[cols.n3]),
    n4: Number(row[cols.n4]),
    n5: Number(row[cols.n5]),
    n6: Number(row[cols.n6]),
    extra: Number(row[cols.extra])
  })).filter(row =>
    row.date instanceof Date && !isNaN(row.date) &&
    [row.n1,row.n2,row.n3,row.n4,row.n5,row.n6,row.extra].every(Number.isFinite)
  ).sort((a,b) => a.date - b.date);
}

function makeDate(day, month, year) {
  return new Date(Number(year), Number(month) - 1, Number(day));
}

function parseDate(value) {
  const s = String(value ?? "").trim();

  // Main lottery CSV format: DD/MM/YYYY
  let match = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
  if (match) {
    let day = Number(match[1]);
    let month = Number(match[2]);
    let year = Number(match[3]);
    if (year < 100) year += year > 50 ? 1900 : 2000;
    return makeDate(day, month, year);
  }

  // Fallback: extract first three numeric parts from messy strings
  const parts = s.match(/\d+/g);
  if (parts && parts.length >= 3) {
    let day = Number(parts[0]);
    let month = Number(parts[1]);
    let year = Number(parts[2]);
    if (year < 100) year += year > 50 ? 1900 : 2000;
    return makeDate(day, month, year);
  }

  // Final fallback for ISO-like browser-readable formats
  return new Date(s);
}

function analyze(data) {
  const latest = data[data.length - 1].date;
  const latestIndex = data.length;
  const regularEntries = [];
  const extraEntries = [];

  data.forEach((row, idx) => {
    const drawIndex = idx + 1;
    [row.n1,row.n2,row.n3,row.n4,row.n5,row.n6].forEach(n => {
      regularEntries.push({number:n, date:row.date, drawIndex});
    });
    extraEntries.push({number: row.extra, date: row.date, drawIndex});
  });

  const regularStats = makeStats(regularEntries, latest, latestIndex);
  const extraStats = makeStats(extraEntries, latest, latestIndex);

  const hot = [...regularStats].sort((a,b) => b.frequency - a.frequency || a.daysOverdue - b.daysOverdue);
  const cold = [...regularStats].sort((a,b) => b.daysOverdue - a.daysOverdue || b.frequency - a.frequency);
  const extraRank = [...extraStats].sort((a,b) => b.frequency - a.frequency || b.daysOverdue - a.daysOverdue);
  const gapRank = [...regularStats].sort((a,b) => b.gapRatio - a.gapRatio || b.currentGap - a.currentGap || b.frequency - a.frequency);
  const extraGapRank = [...extraStats].sort((a,b) => b.gapRatio - a.gapRatio || b.currentGap - a.currentGap || b.frequency - a.frequency);

  const popular = {
    regular: hot.slice(0, 6).map(x => x.number).sort((a,b) => a-b),
    extra: extraRank[0].number
  };

  const overdue = {
    regular: cold.slice(0, 6).map(x => x.number).sort((a,b) => a-b),
    extra: [...extraStats].sort((a,b) => b.daysOverdue - a.daysOverdue || b.frequency - a.frequency)[0].number
  };

  const balancedRegular = balancedRank(regularStats).slice(0, 6).map(x => x.number).sort((a,b) => a-b);
  const balancedExtra = balancedRank(extraStats)[0].number;

  return {
    formRankings: [
      {algorithm: "Most Popular", regular: hot, extra: extraRank},
      {algorithm: "Longest Overdue", regular: cold, extra: [...extraStats].sort((a,b) => b.daysOverdue - a.daysOverdue || b.frequency - a.frequency)},
      {algorithm: "Balanced", regular: balancedRank(regularStats), extra: balancedRank(extraStats)},
      {algorithm: "Gap Ratio", regular: gapRank, extra: extraGapRank}
    ],
    count: data.length,
    latest,
    lastDraw: data[data.length - 1],
    popular,
    overdue,
    balanced: {regular: balancedRegular, extra: balancedExtra},
    gap: {
      regular: gapRank.slice(0, 6).map(x => x.number).sort((a,b) => a-b),
      extra: extraGapRank[0].number
    },
    hot: hot.slice(0, 10),
    cold: cold.slice(0, 10),
    gapStats: gapRank.slice(0, 10),
    probability: gapRank,
    extra: extraGapRank
  };
}

function makeStats(entries, latest, latestIndex) {
  const map = new Map();

  entries.forEach(({number, date, drawIndex}) => {
    if (!map.has(number)) map.set(number, {number, frequency: 0, lastSeen: date, appearances: []});
    const item = map.get(number);
    item.frequency++;
    item.appearances.push(drawIndex);
    if (date > item.lastSeen) item.lastSeen = date;
  });

  return [...map.values()].map(x => {
    const gaps = [];
    for (let i = 1; i < x.appearances.length; i++) gaps.push(x.appearances[i] - x.appearances[i - 1]);
    const avgGap = gaps.length ? avg(gaps) : latestIndex;
    const currentGap = latestIndex - x.appearances[x.appearances.length - 1];
    const gapRatio = avgGap > 0 ? currentGap / avgGap : 0;

    return {
      ...x,
      daysOverdue: Math.floor((latest - x.lastSeen) / (1000 * 60 * 60 * 24)),
      avgGap,
      currentGap,
      gapRatio
    };
  });
}

function balancedRank(stats) {
  const maxFreq = Math.max(...stats.map(x => x.frequency));
  const maxOverdue = Math.max(...stats.map(x => x.daysOverdue));
  return stats.map(x => ({
    ...x,
    score: ((x.frequency / maxFreq) * 0.55) + ((x.daysOverdue / maxOverdue) * 0.45)
  })).sort((a,b) => b.score - a.score || b.frequency - a.frequency || b.daysOverdue - a.daysOverdue);
}

function avg(values) {
  return values.reduce((a,b) => a+b, 0) / values.length;
}

function render(result) {
  updateFormSource(result);
  el("drawCount").textContent = result.count;
  el("latestDate").textContent = formatDate(result.latest);
  el("lastExtra").textContent = two(result.lastDraw.extra);

  renderProposal("popularBalls", "popularExtra", result.popular);
  renderProposal("overdueBalls", "overdueExtra", result.overdue);
  renderProposal("balancedBalls", "balancedExtra", result.balanced);
  renderProposal("gapBalls", "gapExtra", result.gap);

  renderBalls("lastDrawBalls", [result.lastDraw.n1,result.lastDraw.n2,result.lastDraw.n3,result.lastDraw.n4,result.lastDraw.n5,result.lastDraw.n6]);
  el("lastDrawExtra").innerHTML = `Extra ${ball(result.lastDraw.extra)}`;
  el("lastDrawText").textContent = `Draw #${result.lastDraw.drawId} on ${formatDate(result.lastDraw.date)}`;

  fillSimpleTable("hotTable", result.hot);
  fillSimpleTable("coldTable", result.cold);
  fillGapTable("gapTable", result.gapStats);
  fillGapTable("probabilityTable", result.probability);
  fillGapTable("extraTable", result.extra);
}

function renderProposal(ballId, extraId, proposal) {
  renderBalls(ballId, proposal.regular);
  el(extraId).innerHTML = `Extra ${ball(proposal.extra)}`;
}

function renderBalls(id, numbers) {
  el(id).innerHTML = numbers.map(ball).join("");
}

function ball(n) {
  return `<span class="ball">${two(n)}</span>`;
}

function fillSimpleTable(id, rows) {
  el(id).innerHTML = rows.map(row => `
    <tr>
      <td>${two(row.number)}</td>
      <td>${row.frequency}</td>
      <td>${formatDate(row.lastSeen)}</td>
      <td>${row.daysOverdue}</td>
    </tr>
  `).join("");
}

function fillGapTable(id, rows) {
  el(id).innerHTML = rows.map(row => `
    <tr>
      <td>${two(row.number)}</td>
      <td>${row.frequency}</td>
      <td>${formatDate(row.lastSeen)}</td>
      <td>${row.daysOverdue}</td>
      <td>${row.avgGap.toFixed(2)}</td>
      <td>${row.currentGap}</td>
      <td>${row.gapRatio.toFixed(2)}</td>
    </tr>
  `).join("");
}

function resetScreen() {
  updateFormSource(null);
  ["drawCount", "latestDate", "lastExtra"].forEach(id => el(id).textContent = "-");
  ["popularBalls", "popularExtra", "overdueBalls", "overdueExtra", "balancedBalls", "balancedExtra", "gapBalls", "gapExtra", "lastDrawBalls", "lastDrawExtra", "hotTable", "coldTable", "gapTable", "probabilityTable", "extraTable"].forEach(id => el(id).innerHTML = "");
  el("lastDrawText").textContent = "";
}

function two(n) {
  return String(Number(n)).padStart(2, "0");
}

function formatDate(date) {
  return new Intl.DateTimeFormat("en-GB").format(date);
}

let manualMode = false;
if (isBrowser) el("csvFile").addEventListener("change", () => { manualMode = true; });
async function syncOnline() {
  if (manualMode) return;
  try {
    const response = await fetch("lottery_history.csv", {cache:"no-store"});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const decoded = decodeCsvBuffer(await response.arrayBuffer());
    if (manualMode) return;
    const data = normalizeRows(decoded.rows).filter(r => r.date >= MIN_DATE);
    if (!data.length) throw new Error("No valid draws");
    currentRows = decoded.rows;
    render(analyze(data));
    el("status").textContent = `Online history loaded. Latest draw: ${formatDate(data[data.length-1].date)}. Checked ${new Date().toLocaleString()}.`;
  } catch(e) { el("status").textContent = `Online update failed: ${e.message}. You can load a CSV manually.`; }
}
if (isBrowser) {
  el("syncBtn").addEventListener("click", () => { manualMode=false; syncOnline(); });
  syncOnline();
  setInterval(syncOnline, 300000);
}


// v1.2.0 development: mixed full-form engine (no persistence yet).
function generateFullForm(result, rng = Math.random) {
  const blocks = [], used = new Set();
  const counts = Array(38).fill(0), strongCounts = Array(8).fill(0);
  const key = nums => [...nums].sort((a,b) => a-b).join(",");
  const valid = (n,max) => Number.isInteger(n) && n >= 1 && n <= max;
  function add(algorithm, nums, extra) {
    if (nums.length !== 6 || new Set(nums).size !== 6 || !nums.every(n=>valid(n,37)) || !valid(extra,7) || used.has(key(nums))) throw new Error("Invalid or duplicate block");
    used.add(key(nums));
    nums.forEach(n=>counts[n]++); strongCounts[extra]++;
    blocks.push({block:blocks.length+1, algorithm, regular:[...nums].sort((a,b)=>a-b), extra});
  }
  function rankedNumbers(stats,max) {
    const nums = [...new Set(stats.map(x=>x.number).filter(n=>valid(n,max)))];
    for(let n=1;n<=max;n++) if(!nums.includes(n)) nums.push(n);
    return nums;
  }
  // Choose ranked blocks with a hard overlap limit; prefer unused numbers.
  function diversified(rank, random=false) {
    let best=null, bestScore=Infinity;
    const masks=blocks.map(b=>new Set(b.regular));
    // Greedy randomized search, with a bounded number of attempts.
    for(let attempt=0;attempt<600;attempt++) {
      const chosen=[], overlaps=masks.map(()=>0);
      let score=0;
      for(let j=0;j<6;j++) {
        const options=rank.map((n,i)=>({n,i,cost:(random?0:i*0.65)+counts[n]*18+rng()* (attempt===0?0:18)}))
          .filter(x=>!chosen.includes(x.n)&&masks.every((m,k)=>!m.has(x.n)||overlaps[k]<3))
          .sort((a,b)=>a.cost-b.cost);
        if(!options.length) break;
        const x=options[0]; chosen.push(x.n); score+=(random?0:x.i*0.65)+counts[x.n]*18;
        masks.forEach((m,k)=>{if(m.has(x.n)) overlaps[k]++;});
      }
      if(chosen.length===6 && score<bestScore) {best=chosen;bestScore=score;}
      if(best && attempt>=39) break;
    }
    if(!best) throw new Error("Unable to construct block with overlap <= 3");
    return best;
  }
  function chooseStrong(rank) {
    return [...rank].sort((a,b)=>strongCounts[a]-strongCounts[b]||rank.indexOf(a)-rank.indexOf(b))[0];
  }
  for(const ranking of result.formRankings) {
    const rank=rankedNumbers(ranking.regular,37), extra=rankedNumbers(ranking.extra,7);
    for(let i=0;i<2;i++) add(ranking.algorithm,diversified(rank),chooseStrong(extra));
  }
  for(let i=0;i<2;i++) {
    const pool=Array.from({length:37},(_,j)=>j+1);
    const extras=Array.from({length:7},(_,j)=>j+1);
    // Randomize tie-breaking among equally desirable regular numbers.
    for(let j=pool.length-1;j>0;j--) {const k=Math.floor(rng()*(j+1)); [pool[j],pool[k]]=[pool[k],pool[j]];}
    for(let j=extras.length-1;j>0;j--) {const k=Math.floor(rng()*(j+1)); [extras[j],extras[k]]=[extras[k],extras[j]];}
    add("Random",diversified(pool,true),chooseStrong(extras));
  }
  let maxOverlap=0;
  blocks.forEach((a,i)=>blocks.slice(i+1).forEach(b=>{maxOverlap=Math.max(maxOverlap,a.regular.filter(n=>b.regular.includes(n)).length);}));
  return {basedOnDraw:result.lastDraw.drawId, blocks, coverage:{regular:counts.filter(Boolean).length,strong:strongCounts.filter(Boolean).length,maxOverlap,regularCounts:counts.slice(1),strongCounts:strongCounts.slice(1)}};
}

// Temporary development test, callable from Chrome DevTools.
if (isBrowser) window.testFullForm = function() {
  const data=normalizeRows(currentRows).filter(r=>r.date>=MIN_DATE);
  if(!data.length) throw new Error("Load lottery history first");
  const form=generateFullForm(analyze(data));
  console.table(form.blocks.map(b=>({...b,regular:b.regular.join(", ")})));
  console.log("Based on draw:",form.basedOnDraw,"Coverage:",form.coverage);
  return form;
};

let formSource = null;
let displayedForm = null;
function updateFormSource(result) {
  formSource = result;
  el("generateFormBtn").disabled = !result;
  if (!result || (displayedForm && displayedForm.basedOnDraw !== result.lastDraw.drawId)) {
    displayedForm = null;
    el("formBlocks").replaceChildren();
    el("formSummary").textContent = result ? "New draw loaded. Generate a new preview." : "Load and analyze lottery history first.";
  } else if (!displayedForm) {
    el("formSummary").textContent = "Ready to generate. Based on draw #" + result.lastDraw.drawId;
  }
}
if (isBrowser) {
el("csvFile").addEventListener("change", () => updateFormSource(null));
el("generateFormBtn").addEventListener("click", () => {
  if (!formSource) return;
  try {
    const form = generateFullForm(formSource);
    displayedForm = form;
    el("formBlocks").innerHTML = form.blocks.map(b => `<div class="form-row"><div class="form-label"><strong>${two(b.block)}</strong> ${b.algorithm}</div><div class="form-numbers">${b.regular.map(ball).join("")}<span class="form-strong" aria-label="Strong number ${b.extra}">${ball(b.extra)}</span></div></div>`).join("");
    const c = form.coverage;
    el("formSummary").textContent = `Based on draw #${form.basedOnDraw} | Regular coverage: ${c.regular}/37 | Strong coverage: ${c.strong}/7 | Max overlap: ${c.maxOverlap}/6`;
  } catch (err) { el("formSummary").textContent = err.message; }
});

}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {decodeCsvBuffer, normalizeRows, analyze, generateFullForm, MIN_DATE};
}
