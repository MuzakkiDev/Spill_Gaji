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

    const jamLemburDisplay = pay.isPresent
      ? `${Math.min(MAX_OVERTIME_HOURS, Math.max(0, Number(row.jam_lembur) || 0))} jam`
      : "0 jam";
    tr.appendChild(
      createCell(jamLemburDisplay, "px-4 py-3 whitespace-nowrap text-slate-700 tabular-nums"),
    );
    tr.appendChild(
      createCell(
        formatRupiah(pay.upahLembur),
        "px-4 py-3 whitespace-nowrap text-right tabular-nums",
      ),
    );
    tr.appendChild(
      createCell(
        formatRupiah(pay.totalGaji),
        "px-4 py-3 whitespace-nowrap text-right font-semibold text-slate-900 tabular-nums",
      ),
    );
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
