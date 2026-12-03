// shortcut: hardcoded public anon config for static HTML; replace with auth + env config when deploying publicly.
const SUPABASE_URL = "https://imzoqibhlncstklviofq.supabase.co";
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imltem9xaWJobG5jc3RrbHZpb2ZxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwNzM5MjQsImV4cCI6MjExMTY0OTkyNH0.M5_-rOmMcLJ0zJqyzd80dEF8_UqyhfRW7aCEIB5Ztvo";

const MAX_OVERTIME_HOURS = 2;

const sb =
  typeof window !== "undefined" && window.supabase
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null;

let loadedRows = [];
let realtimeChannel = null;

const formatRupiah = (amount) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);

function formatDateDisplay(isoDate) {
  if (!isoDate || typeof isoDate !== "string") return "-";
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function getCurrentMonthRange(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const lastDay = String(new Date(year, now.getMonth() + 1, 0).getDate()).padStart(2, "0");
  return {
    startDate: `${year}-${month}-01`,
    endDate: `${year}-${month}-${lastDay}`,
  };
}

function calculateDailyPay(row) {
  const karyawan = row.karyawan || {};
  const isPresent = Boolean(
    row.jam_masuk && String(row.jam_masuk).trim() !== "",
  );
  if (!isPresent) {
    return { isPresent: false, gajiPokok: 0, upahLembur: 0, totalGaji: 0 };
  }

  const gajiPokok = Number(karyawan.gaji_pokok_harian) || 0;
  const tarifLembur = Number(karyawan.tarif_lembur_per_jam) || 0;
  const jamLembur = Math.min(
    MAX_OVERTIME_HOURS,
    Math.max(0, Number(row.jam_lembur) || 0),
  );
  const upahLembur = Math.round(jamLembur * tarifLembur * 100) / 100;
  const totalGaji = Math.round((gajiPokok + upahLembur) * 100) / 100;

  return { isPresent: true, gajiPokok, upahLembur, totalGaji };
}

function filterRows(rows, { startDate = "", endDate = "", search = "" } = {}) {
  const query = search.trim().toLowerCase();
  return rows.filter((row) => {
    if (startDate && row.tanggal < startDate) return false;
    if (endDate && row.tanggal > endDate) return false;
    if (query) {
      const nik = String(row.nik || "").toLowerCase();
      const nama = String(row.karyawan?.nama_lengkap || "").toLowerCase();
      if (!nik.includes(query) && !nama.includes(query)) return false;
    }
    return true;
  });
}

function computeSummary(rows) {
  let totalHadir = 0;
  let totalTidakHadir = 0;
  let totalGaji = 0;

  for (const row of rows) {
    const pay = calculateDailyPay(row);
    if (pay.isPresent) {
      totalHadir += 1;
      totalGaji += pay.totalGaji;
    } else {
      totalTidakHadir += 1;
    }
  }

  return {
    totalHadir,
    totalTidakHadir,
    totalGaji: Math.round(totalGaji * 100) / 100,
  };
}

function setStatus(message, type = "info") {
  const box = document.getElementById("status-box");
  if (!box) return;
  if (!message) {
    box.className = "hidden rounded-lg border px-4 py-3 text-sm";
    box.textContent = "";
    return;
  }

  const styles = {
    info: "bg-slate-100 border-slate-300 text-slate-700",
    success: "bg-emerald-50 border-emerald-300 text-emerald-800",
    error: "bg-rose-50 border-rose-300 text-rose-800",
  };
  box.className = `rounded-lg border px-4 py-3 text-sm ${styles[type] || styles.info}`;
  box.textContent = message;
}

function createCell(text, className = "px-4 py-3 whitespace-nowrap") {
  const td = document.createElement("td");
  td.className = className;
  td.textContent = text;
  return td;
}

function updateSummaryCards(rows) {
  const summary = computeSummary(rows);
  document.getElementById("summary-hadir").textContent = String(summary.totalHadir);
  document.getElementById("summary-tidak-hadir").textContent = String(summary.totalTidakHadir);
  document.getElementById("summary-total-gaji").textContent = formatRupiah(summary.totalGaji);
}

function getActiveFilters() {
  return {
    startDate: document.getElementById("filter-start-date")?.value || "",
    endDate: document.getElementById("filter-end-date")?.value || "",
    search: document.getElementById("filter-search")?.value || "",
  };
}

function setSaveButtonState(button, state) {
  const base = "rounded-md px-3 py-1 text-xs font-medium text-white disabled:cursor-not-allowed";
  if (state === "saving") {
    button.textContent = "Menyimpan...";
    button.className = `${base} bg-slate-500`;
    return;
  }
  if (state === "saved") {
    button.textContent = "Tersimpan";
    button.className = `${base} bg-emerald-600`;
    setTimeout(() => {
      button.textContent = "Simpan";
      button.className = `${base} bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-300`;
    }, 1500);
    return;
  }
  if (state === "error") {
    button.textContent = "Gagal";
    button.className = `${base} bg-rose-600`;
    setTimeout(() => {
      button.textContent = "Simpan";
      button.className = `${base} bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-300`;
    }, 1800);
    return;
  }
  button.textContent = "Simpan";
  button.className = `${base} bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-300`;
}

async function saveOvertime(row, inputEl, saveBtn, errorEl, upahCell, totalCell) {
  errorEl.textContent = "";
  errorEl.classList.add("hidden");

  if (!row.jam_masuk) {
    errorEl.textContent = "Tidak hadir; lembur tidak berlaku.";
    errorEl.classList.remove("hidden");
    return;
  }

  const rawValue = inputEl.value.trim();
  const parsed = Number(rawValue);
  if (rawValue === "" || !Number.isFinite(parsed) || parsed < 0 || parsed > MAX_OVERTIME_HOURS) {
    errorEl.textContent = `Isi angka 0 s/d ${MAX_OVERTIME_HOURS} jam.`;
    errorEl.classList.remove("hidden");
    inputEl.focus();
    return;
  }

  const jamLembur = Math.round(parsed * 100) / 100;
  inputEl.disabled = true;
  saveBtn.disabled = true;
  setSaveButtonState(saveBtn, "saving");

  const { data, error } = await sb
    .from("absensi_harian")
    .update({ jam_lembur: jamLembur })
    .eq("id", row.id)
    .select("id, jam_lembur")
    .single();

  inputEl.disabled = false;
  saveBtn.disabled = false;

  if (error) {
    setSaveButtonState(saveBtn, "error");
    errorEl.textContent = error.message;
    errorEl.classList.remove("hidden");
    setStatus(`Gagal menyimpan lembur: ${error.message}`, "error");
    return;
  }

  row.jam_lembur = data.jam_lembur;
  inputEl.value = String(data.jam_lembur);
  const pay = calculateDailyPay(row);
  upahCell.textContent = formatRupiah(pay.upahLembur);
  totalCell.textContent = formatRupiah(pay.totalGaji);

  setSaveButtonState(saveBtn, "saved");
  updateSummaryCards(filterRows(loadedRows, getActiveFilters()));
  setStatus(
    `Jam lembur ${row.karyawan?.nama_lengkap || row.nik} (${formatDateDisplay(row.tanggal)}) diperbarui.`,
    "success",
  );
}

function renderFilteredView() {
  const filtered = filterRows(loadedRows, getActiveFilters());
  updateSummaryCards(filtered);
  renderRows(filtered);
}

function renderRows(rows) {
  const tbody = document.getElementById("attendance-body");
  tbody.replaceChildren();

  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = createCell(
      "Tidak ada data absensi pada filter ini. Coba klik 'Semua Tanggal' atau ubah pencarian.",
      "px-4 py-8 text-center text-slate-500",
    );
    td.colSpan = 8;
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  for (const row of rows) {
    const pay = calculateDailyPay(row);
    const nama = row.karyawan?.nama_lengkap || "-";

    const tr = document.createElement("tr");
    tr.className = pay.isPresent
      ? "hover:bg-slate-50"
      : "bg-rose-50/40 hover:bg-rose-50/70";

    tr.appendChild(
      createCell(formatDateDisplay(row.tanggal), "px-4 py-3 whitespace-nowrap text-slate-700"),
    );
    tr.appendChild(
      createCell(row.nik, "px-4 py-3 whitespace-nowrap font-mono text-xs text-slate-700"),
    );
    tr.appendChild(
      createCell(nama, "px-4 py-3 whitespace-nowrap font-medium text-slate-900"),
    );

    const jamMasukCell = document.createElement("td");
    jamMasukCell.className = "px-4 py-3 whitespace-nowrap";
    const badge = document.createElement("span");
    badge.className = pay.isPresent
      ? "inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800"
      : "inline-flex items-center rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-medium text-rose-800";
    badge.textContent = pay.isPresent ? `Hadir · ${row.jam_masuk}` : "Tidak Hadir";
    jamMasukCell.appendChild(badge);
    tr.appendChild(jamMasukCell);

    tr.appendChild(
      createCell(
        formatRupiah(pay.gajiPokok),
        "px-4 py-3 whitespace-nowrap text-right tabular-nums",
      ),
    );

    const lemburCell = document.createElement("td");
    lemburCell.className = "px-4 py-3 whitespace-nowrap";
    const editor = document.createElement("div");
    editor.className = "flex items-center gap-2";

    const input = document.createElement("input");
    input.type = "number";
    input.min = "0";
    input.max = String(MAX_OVERTIME_HOURS);
    input.step = "0.5";
    input.value = pay.isPresent ? String(row.jam_lembur ?? 0) : "0";
    input.disabled = !pay.isPresent;
    input.setAttribute(
      "aria-label",
      `Jam lembur ${nama} tanggal ${formatDateDisplay(row.tanggal)}`,
    );
    input.className =
      "w-20 rounded-md border border-slate-300 px-2 py-1 text-sm tabular-nums focus:border-indigo-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400";

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.disabled = !pay.isPresent;
    setSaveButtonState(saveBtn, "idle");

    const errorEl = document.createElement("p");
    errorEl.className = "hidden mt-1 text-xs text-rose-600";

    const upahCell = createCell(
      formatRupiah(pay.upahLembur),
      "px-4 py-3 whitespace-nowrap text-right tabular-nums",
    );
    const totalCell = createCell(
      formatRupiah(pay.totalGaji),
      "px-4 py-3 whitespace-nowrap text-right font-semibold text-slate-900 tabular-nums",
    );

    saveBtn.addEventListener("click", () =>
      saveOvertime(row, input, saveBtn, errorEl, upahCell, totalCell),
    );
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") saveBtn.click();
    });

    editor.append(input, saveBtn);
    lemburCell.append(editor, errorEl);
    tr.appendChild(lemburCell);
    tr.appendChild(upahCell);
    tr.appendChild(totalCell);
    tbody.appendChild(tr);
  }
}

async function loadAttendance() {
  if (!sb) {
    setStatus("Supabase JS client gagal dimuat.", "error");
    return;
  }

  const refreshBtn = document.getElementById("refresh-btn");
  if (refreshBtn) refreshBtn.disabled = true;

  const { startDate, endDate } = getActiveFilters();
  let query = sb
    .from("absensi_harian")
    .select(
      "id, nik, tanggal, jam_masuk, jam_lembur, karyawan(nama_lengkap, gaji_pokok_harian, tarif_lembur_per_jam)",
    )
    .order("tanggal", { ascending: false })
    .order("nik", { ascending: true });

  if (startDate) query = query.gte("tanggal", startDate);
  if (endDate) query = query.lte("tanggal", endDate);

  const { data, error } = await query;
  if (refreshBtn) refreshBtn.disabled = false;

  if (error) {
    setStatus(`Gagal memuat data: ${error.message}`, "error");
    return;
  }

  loadedRows = data || [];
  setStatus("");
  renderFilteredView();
}

function subscribeRealtime() {
  if (!sb || realtimeChannel) return;
  realtimeChannel = sb
    .channel("absensi-harian-changes")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "absensi_harian" },
      () => loadAttendance(),
    )
    .subscribe();
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", () => {
    const startInput = document.getElementById("filter-start-date");
    const endInput = document.getElementById("filter-end-date");
    const searchInput = document.getElementById("filter-search");
    const allDatesBtn = document.getElementById("all-dates-btn");
    const refreshBtn = document.getElementById("refresh-btn");

    const { startDate, endDate } = getCurrentMonthRange();
    startInput.value = startDate;
    endInput.value = endDate;

    startInput.addEventListener("change", loadAttendance);
    endInput.addEventListener("change", loadAttendance);
    searchInput.addEventListener("input", renderFilteredView);
    allDatesBtn.addEventListener("click", () => {
      startInput.value = "";
      endInput.value = "";
      searchInput.value = "";
      loadAttendance();
    });
    refreshBtn.addEventListener("click", loadAttendance);

    loadAttendance();
    subscribeRealtime();
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    calculateDailyPay,
    computeSummary,
    filterRows,
    formatDateDisplay,
    formatRupiah,
    getCurrentMonthRange,
  };
}
