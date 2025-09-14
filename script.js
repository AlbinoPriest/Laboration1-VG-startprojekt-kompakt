
// ====== Grundinställningar ======
const DEFAULT_CITY = "Stockholm";
const DEFAULT_COORDS = { lat: 59.3293, lon: 18.0686 }; // Stockholm
const TIMEZONE = "Europe/Stockholm";
const CACHE_TTL_MIN = 30; // minuter

// ====== Hjälpfunktioner ======
const $ = (sel) => document.querySelector(sel);
const create = (t, cls) => {
  const el = document.createElement(t);
  if (cls) el.className = cls;
  return el;
};

function showSpinner(show = true) {
  const el = $("#spinner");
  if (!el) return;
  el.classList.toggle("show", show);
  el.setAttribute("aria-hidden", String(!show));
}

function toast(msg, timeout = 3000) {
  const t = $("#toast");
  if (!t) return;
  t.textContent = msg;
  t.hidden = false;
  setTimeout(() => (t.hidden = true), timeout);
}

function saveState(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}
function loadState(key, fallback) {
  try {
    const val = JSON.parse(localStorage.getItem(key));
    return val ?? fallback;
  } catch {
    return fallback;
  }
}

// ====== API ======
// Open-Meteo: gratis och kräver ingen nyckel
function buildUrl(coords) {
  const { lat, lon } = coords;
  const p = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    hourly: "temperature_2m,precipitation",
    daily: "weathercode,temperature_2m_max,temperature_2m_min",
    timezone: TIMEZONE
  });
  return `https://api.open-meteo.com/v1/forecast?${p.toString()}`;
}

async function fetchWeather(coords) {
  const now = Date.now();
  const cache = loadState("weatherCache", null);
  if (cache && (now - cache.timestamp) < CACHE_TTL_MIN * 60 * 1000) {
    return cache.data;
  }
  showSpinner(true);
  try {
    const res = await fetch(buildUrl(coords), { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    saveState("weatherCache", { data, timestamp: Date.now() });
    return data;
  } finally {
    showSpinner(false);
  }
}

// ====== Rendering ======
function formatDate(d) {
  return new Date(d).toLocaleDateString("sv-SE", { weekday: "long", month: "short", day: "numeric" });
}
function hourLabel(ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
}

function renderWeather(data, dayIndex = 0) {
  // dayIndex: 0 = idag, 1 = imorgon, etc.
  const details = $("#weatherDetails");
  const strip = $("#hourlyStrip");
  details.innerHTML = "";
  strip.innerHTML = "";

  const daily = data.daily;
  const dayLabel = formatDate(daily.time[dayIndex]);
  const max = daily.temperature_2m_max[dayIndex];
  const min = daily.temperature_2m_min[dayIndex];
  const code = daily.weathercode[dayIndex];

  // Översikt
  const items = [
    { label: "📅", value: dayLabel, title: "Dag" },
    { label: "⬆︎", value: `${Math.round(max)}°C`, title: "Max" },
    { label: "⬇︎", value: `${Math.round(min)}°C`, title: "Min" },
    { label: "#", value: code, title: "Väderkod" }
  ];
  for (const it of items) {
    const card = create("div", "weather-item");
    const l = create("div", "label"); l.textContent = it.label;
    const v = create("div", "value"); v.textContent = it.value;
    card.title = it.title || "";
    card.append(l, v);
    details.append(card);
  }

  // Timvis data för vald dag
  const startDate = new Date(daily.time[dayIndex]);
  const endDate = new Date(startDate);
  endDate.setDate(startDate.getDate() + 1);

  const hours = data.hourly.time.map((ts, i) => ({ ts, t: data.hourly.temperature_2m[i] }));
  const filtered = hours.filter(h => {
    const d = new Date(h.ts);
    return d >= startDate && d < endDate;
  });
  for (const h of filtered) {
    const card = create("div", "hour-card");
    const time = create("div"); time.textContent = hourLabel(h.ts);
    const temp = create("div"); temp.textContent = `${Math.round(h.t)}°`;
    card.append(time, temp);
    strip.append(card);
  }

  // Spara valt index så sidan ser likadan ut vid reload
  saveState("selectedDayIndex", dayIndex);
}

function renderSideMenu(data) {
  const box = $("#sideContent");
  box.innerHTML = "";
  const list = create("ul");
  for (let i = 0; i < Math.min(7, data.daily.time.length); i++) {
    const li = create("li");
    const a = create("a");
    a.href = "#";
    a.textContent = formatDate(data.daily.time[i]);
    a.addEventListener("click", (e) => {
      e.preventDefault();
      renderWeather(data, i);
      closeMenu();
    });
    li.append(a);
    list.append(li);
  }
  box.append(list);
}

// ====== Meny ======
function openMenu() {
  $("#sideMenu").classList.add("open");
  $("#menuToggle").setAttribute("aria-expanded", "true");
  saveState("menuOpen", true);
}
function closeMenu() {
  $("#sideMenu").classList.remove("open");
  $("#menuToggle").setAttribute("aria-expanded", "false");
  saveState("menuOpen", false);
}
function toggleMenu() {
  const isOpen = $("#menuToggle").getAttribute("aria-expanded") === "true";
  isOpen ? closeMenu() : openMenu();
}

// ====== Init ======
async function init() {
  $("#cityName").textContent = DEFAULT_CITY;

  $("#menuToggle").addEventListener("click", toggleMenu);
  $("#showToday").addEventListener("click", () => renderWeather(loadState("weatherCache", {data:null}).data, 0));
  $("#showTomorrow").addEventListener("click", () => renderWeather(loadState("weatherCache", {data:null}).data, 1));

  // Återställ state
  const wasOpen = loadState("menuOpen", false);
  if (wasOpen) openMenu();

  try {
    const data = await fetchWeather(DEFAULT_COORDS);
    renderSideMenu(data);
    const savedIndex = loadState("selectedDayIndex", 0);
    renderWeather(data, savedIndex);
  } catch (err) {
    console.error(err);
    toast("Kunde inte hämta väderdata. Försök igen senare.");
    // Visa enkel fallback så sidan ändå har innehåll
    const fallback = {
      daily: { time: [new Date().toISOString()], temperature_2m_max: [18], temperature_2m_min: [11], weathercode: [0] },
      hourly: { time: [], temperature_2m: [] }
    };
    renderSideMenu(fallback);
    renderWeather(fallback, 0);
  }
}

document.addEventListener("DOMContentLoaded", init);
