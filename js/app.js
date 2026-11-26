/* Vatavaran - real-time weather app
 * Data: Open-Meteo REST APIs (https://open-meteo.com) - free, no API key required.
 */
(() => {
  "use strict";

  const GEO_URL = "https://geocoding-api.open-meteo.com/v1/search";
  const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
  const REVERSE_URL = "https://api.bigdatacloud.net/data/reverse-geocode-client";
  const RECENT_KEY = "vatavaran:recent";
  const UNIT_KEY = "vatavaran:unit";
  const DEFAULT_CITY = { name: "New Delhi", admin1: "Delhi", country: "India", latitude: 28.6139, longitude: 77.209 };

  // WMO weather interpretation codes -> label, day icon, night icon, theme
  const WMO = {
    0: ["Clear sky", "☀️", "🌙", "clear"],
    1: ["Mainly clear", "🌤️", "🌙", "clear"],
    2: ["Partly cloudy", "⛅", "☁️", "cloudy"],
    3: ["Overcast", "☁️", "☁️", "cloudy"],
    45: ["Fog", "🌫️", "🌫️", "fog"],
    48: ["Depositing rime fog", "🌫️", "🌫️", "fog"],
    51: ["Light drizzle", "🌦️", "🌧️", "rain"],
    53: ["Moderate drizzle", "🌦️", "🌧️", "rain"],
    55: ["Dense drizzle", "🌧️", "🌧️", "rain"],
    56: ["Light freezing drizzle", "🌧️", "🌧️", "snow"],
    57: ["Dense freezing drizzle", "🌧️", "🌧️", "snow"],
    61: ["Slight rain", "🌦️", "🌧️", "rain"],
    63: ["Moderate rain", "🌧️", "🌧️", "rain"],
    65: ["Heavy rain", "🌧️", "🌧️", "rain"],
    66: ["Light freezing rain", "🌧️", "🌧️", "snow"],
    67: ["Heavy freezing rain", "🌧️", "🌧️", "snow"],
    71: ["Slight snowfall", "🌨️", "🌨️", "snow"],
    73: ["Moderate snowfall", "🌨️", "🌨️", "snow"],
    75: ["Heavy snowfall", "❄️", "❄️", "snow"],
    77: ["Snow grains", "🌨️", "🌨️", "snow"],
    80: ["Slight rain showers", "🌦️", "🌧️", "rain"],
    81: ["Moderate rain showers", "🌧️", "🌧️", "rain"],
    82: ["Violent rain showers", "⛈️", "⛈️", "storm"],
    85: ["Slight snow showers", "🌨️", "🌨️", "snow"],
    86: ["Heavy snow showers", "❄️", "❄️", "snow"],
    95: ["Thunderstorm", "⛈️", "⛈️", "storm"],
    96: ["Thunderstorm with slight hail", "⛈️", "⛈️", "storm"],
    99: ["Thunderstorm with heavy hail", "⛈️", "⛈️", "storm"],
  };

  // Full class strings so Tailwind can detect them at build time
  const THEMES = {
    clear: "from-sky-400 via-sky-300 to-sky-100",
    cloudy: "from-sky-500 via-sky-300 to-slate-200",
    fog: "from-slate-400 via-sky-200 to-slate-100",
    rain: "from-slate-600 via-sky-700 to-slate-400",
    snow: "from-sky-300 via-sky-200 to-white",
    storm: "from-slate-800 via-slate-600 to-sky-800",
    night: "from-indigo-950 via-blue-900 to-sky-800",
  };
  const ALL_THEME_CLASSES = [...new Set(Object.values(THEMES).join(" ").split(" "))];

  const $ = (id) => document.getElementById(id);
  const els = {
    body: $("app-body"),
    form: $("search-form"),
    input: $("city-input"),
    suggestions: $("suggestions"),
    recent: $("recent"),
    locate: $("locate-btn"),
    status: $("status"),
    loader: $("loader"),
    weather: $("weather"),
    unitC: $("unit-c"),
    unitF: $("unit-f"),
  };

  const state = {
    unit: safeGet(UNIT_KEY) === "F" ? "F" : "C",
    place: null,
    data: null,
    suggestTimer: null,
    suggestAbort: null,
    suggestResults: [],
    activeSuggestion: -1,
  };

  // ---------- helpers ----------
  function safeGet(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function safeSet(key, val) {
    try { localStorage.setItem(key, val); } catch { /* ignore */ }
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function show(el, display = "flex") {
    el.classList.remove("hidden");
    if (display) el.classList.add(display);
  }
  function hide(el) {
    el.classList.add("hidden");
    el.classList.remove("flex", "block");
  }
  function wmo(code) {
    return WMO[code] || ["Unknown", "🌡️", "🌡️", "cloudy"];
  }
  function temp(c) {
    const v = state.unit === "F" ? (c * 9) / 5 + 32 : c;
    return `${Math.round(v)}°`;
  }
  function wind(kmh) {
    return state.unit === "F" ? `${Math.round(kmh * 0.621371)} mph` : `${Math.round(kmh)} km/h`;
  }
  function compass(deg) {
    const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    return dirs[Math.round(deg / 22.5) % 16];
  }
  // Open-Meteo returns local times like "2026-11-27T14:00" when timezone=auto.
  // Parse them as-is (no browser timezone conversion).
  function parseLocal(iso) {
    const [d, t = "00:00"] = iso.split("T");
    const [y, m, day] = d.split("-").map(Number);
    const [hh, mm] = t.split(":").map(Number);
    return { y, m, day, hh, mm };
  }
  function fmtTime(iso) {
    const { hh, mm } = parseLocal(iso);
    const h12 = hh % 12 || 12;
    return `${h12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "AM" : "PM"}`;
  }
  function fmtHour(iso) {
    const { hh } = parseLocal(iso);
    return `${hh % 12 || 12} ${hh < 12 ? "AM" : "PM"}`;
  }
  function fmtDay(iso, i) {
    if (i === 0) return "Today";
    const { y, m, day } = parseLocal(iso);
    return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  }
  function placeLabel(p) {
    return [p.name, p.admin1 && p.admin1 !== p.name ? p.admin1 : null, p.country].filter(Boolean).join(", ");
  }

  async function getJSON(url, signal) {
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`Request failed (${res.status})`);
    return res.json();
  }

  function setStatus(msg, isError = false) {
    if (!msg) return hide(els.status);
    els.status.textContent = msg;
    els.status.classList.toggle("bg-red-500/30", isError);
    show(els.status, "block");
  }

  // ---------- API ----------
  async function searchCities(query, signal) {
    const url = `${GEO_URL}?name=${encodeURIComponent(query)}&count=6&language=en&format=json`;
    const data = await getJSON(url, signal);
    return data.results || [];
  }

  async function fetchWeather(lat, lon) {
    const params = new URLSearchParams({
      latitude: lat,
      longitude: lon,
      current: "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m",
      hourly: "temperature_2m,weather_code,precipitation_probability,is_day",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max",
      timezone: "auto",
      forecast_days: "7",
    });
    return getJSON(`${FORECAST_URL}?${params}`);
  }

  async function reverseGeocode(lat, lon) {
    try {
      const d = await getJSON(`${REVERSE_URL}?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
      return {
        name: d.city || d.locality || "Your location",
        admin1: d.principalSubdivision || "",
        country: d.countryName || "",
        latitude: lat,
        longitude: lon,
      };
    } catch {
      return { name: "Your location", admin1: "", country: "", latitude: lat, longitude: lon };
    }
  }

  // ---------- main flow ----------
  async function loadPlace(place) {
    hideSuggestions();
    setStatus("");
    hide(els.weather);
    show(els.loader);
    try {
      const data = await fetchWeather(place.latitude, place.longitude);
      state.place = place;
      state.data = data;
      saveRecent(place);
      render();
      show(els.weather);
    } catch (err) {
      console.error(err);
      setStatus("Could not load weather data. Please check your connection and try again.", true);
    } finally {
      hide(els.loader);
    }
  }

  async function searchAndLoad(query) {
    query = query.trim();
    if (!query) return setStatus("Please enter a city name.", true);
    // If the user picked from suggestions, use that exact match
    const picked = state.suggestResults[state.activeSuggestion];
    if (picked) return loadPlace(picked);
    show(els.loader);
    hide(els.weather);
    try {
      const results = await searchCities(query);
      if (!results.length) {
        hide(els.loader);
        return setStatus(`No city found for "${query}". Try a different spelling.`, true);
      }
      await loadPlace(results[0]);
    } catch (err) {
      console.error(err);
      hide(els.loader);
      setStatus("Search failed. Please check your connection and try again.", true);
    }
  }

  // ---------- rendering ----------
  function render() {
    const { place, data } = state;
    if (!place || !data) return;
    const c = data.current;
    const [label, dayIcon, nightIcon, theme] = wmo(c.weather_code);
    const isDay = c.is_day === 1;

    applyTheme(isDay ? theme : "night");

    $("loc-name").textContent = placeLabel(place);
    const { y, m, day } = parseLocal(c.time);
    const dateStr = new Date(Date.UTC(y, m - 1, day)).toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
    $("loc-meta").textContent = `${dateStr} · Local time ${fmtTime(c.time)} · ${data.timezone_abbreviation || data.timezone}`;
    $("cur-temp").textContent = temp(c.temperature_2m) + state.unit;
    $("cur-cond").textContent = label;
    $("cur-feels").textContent = `Feels like ${temp(c.apparent_temperature)}`;
    $("cur-icon").textContent = isDay ? dayIcon : nightIcon;
    $("cur-hilo").textContent = `H: ${temp(data.daily.temperature_2m_max[0])}  ·  L: ${temp(data.daily.temperature_2m_min[0])}`;

    $("st-humidity").textContent = `${c.relative_humidity_2m}%`;
    $("st-wind").textContent = wind(c.wind_speed_10m);
    $("st-wind-dir").textContent = `from ${compass(c.wind_direction_10m)} (${Math.round(c.wind_direction_10m)}°)`;
    $("st-pressure").textContent = `${Math.round(c.pressure_msl)} hPa`;
    $("st-cloud").textContent = `${c.cloud_cover}%`;
    $("st-sunrise").textContent = fmtTime(data.daily.sunrise[0]);
    $("st-sunset").textContent = fmtTime(data.daily.sunset[0]);

    renderHourly(data);
    renderDaily(data);
    document.title = `${temp(c.temperature_2m)} ${place.name} | Vatavaran`;
  }

  function renderHourly(data) {
    const h = data.hourly;
    const nowHour = data.current.time.slice(0, 13); // "YYYY-MM-DDTHH"
    let start = h.time.findIndex((t) => t.slice(0, 13) >= nowHour);
    if (start < 0) start = 0;
    const items = [];
    for (let i = start; i < Math.min(start + 24, h.time.length); i++) {
      const [lbl, d, n] = wmo(h.weather_code[i]);
      const pop = h.precipitation_probability?.[i];
      items.push(`
        <div class="shrink-0 w-20 flex flex-col items-center gap-1 rounded-2xl bg-white/10 py-3" title="${escapeHtml(lbl)}">
          <span class="text-xs text-white/75">${i === start ? "Now" : fmtHour(h.time[i])}</span>
          <span class="text-2xl" aria-hidden="true">${h.is_day[i] ? d : n}</span>
          <span class="font-semibold">${temp(h.temperature_2m[i])}</span>
          <span class="text-[11px] text-sky-100">${pop != null ? `💧${pop}%` : ""}</span>
        </div>`);
    }
    $("hourly").innerHTML = items.join("");
  }

  function renderDaily(data) {
    const d = data.daily;
    const weekMin = Math.min(...d.temperature_2m_min);
    const weekMax = Math.max(...d.temperature_2m_max);
    const span = Math.max(weekMax - weekMin, 1);
    $("daily").innerHTML = d.time
      .map((t, i) => {
        const [lbl, icon] = wmo(d.weather_code[i]);
        const left = ((d.temperature_2m_min[i] - weekMin) / span) * 100;
        const width = ((d.temperature_2m_max[i] - d.temperature_2m_min[i]) / span) * 100;
        const pop = d.precipitation_probability_max?.[i];
        return `
        <div class="grid grid-cols-[5.5rem_2.5rem_1fr] sm:grid-cols-[8rem_2.5rem_10rem_1fr] items-center gap-3 py-3">
          <span class="font-medium text-sm sm:text-base">${fmtDay(t, i)}</span>
          <span class="text-2xl text-center" title="${escapeHtml(lbl)}" aria-hidden="true">${icon}</span>
          <span class="hidden sm:block text-sm text-white/80 truncate">${escapeHtml(lbl)}${pop ? ` · 💧${pop}%` : ""}</span>
          <div class="flex items-center gap-3">
            <span class="w-10 text-right text-white/75 text-sm">${temp(d.temperature_2m_min[i])}</span>
            <div class="relative flex-1 h-2 rounded-full bg-white/20">
              <div class="absolute h-2 rounded-full bg-gradient-to-r from-cyan-300 via-yellow-300 to-orange-400" style="left:${left}%;width:${Math.max(width, 4)}%"></div>
            </div>
            <span class="w-10 font-semibold text-sm">${temp(d.temperature_2m_max[i])}</span>
          </div>
        </div>`;
      })
      .join("");
  }

  function applyTheme(theme) {
    els.body.classList.remove(...ALL_THEME_CLASSES);
    els.body.classList.add(...(THEMES[theme] || THEMES.clear).split(" "));
    els.body.dataset.scene = THEMES[theme] ? theme : "clear";
  }

  // ---------- units ----------
  function setUnit(unit) {
    state.unit = unit;
    safeSet(UNIT_KEY, unit);
    const on = "bg-white text-sky-700".split(" ");
    [els.unitC, els.unitF].forEach((b) => {
      const active = b.id === (unit === "C" ? "unit-c" : "unit-f");
      b.classList.remove(...on);
      if (active) b.classList.add(...on);
      b.setAttribute("aria-pressed", String(active));
    });
    render();
  }

  // ---------- recent searches ----------
  function getRecent() {
    try { return JSON.parse(safeGet(RECENT_KEY)) || []; } catch { return []; }
  }
  function saveRecent(place) {
    if (place.name === "Your location") return renderRecent();
    const key = (p) => `${p.name}|${p.country}`;
    const list = [place, ...getRecent().filter((p) => key(p) !== key(place))].slice(0, 5);
    safeSet(RECENT_KEY, JSON.stringify(list.map(({ name, admin1, country, latitude, longitude }) => ({ name, admin1, country, latitude, longitude }))));
    renderRecent();
  }
  function renderRecent() {
    const list = getRecent();
    els.recent.innerHTML = list
      .map((p, i) => `<button type="button" data-i="${i}" class="px-3 py-1 text-sm rounded-full bg-white/15 hover:bg-white/30 border border-white/20 transition">${escapeHtml(p.name)}</button>`)
      .join("");
  }

  // ---------- suggestions (autocomplete) ----------
  function hideSuggestions() {
    els.suggestions.classList.add("hidden");
    state.suggestResults = [];
    state.activeSuggestion = -1;
  }
  function renderSuggestions() {
    const list = state.suggestResults;
    if (!list.length) return els.suggestions.classList.add("hidden");
    els.suggestions.innerHTML = list
      .map((p, i) => `
        <li><button type="button" data-i="${i}" class="w-full text-left px-4 py-3 hover:bg-sky-50 ${i === state.activeSuggestion ? "bg-sky-100" : ""}">
          <span class="font-medium">${escapeHtml(p.name)}</span>
          <span class="text-sm text-slate-500">${escapeHtml([p.admin1, p.country].filter(Boolean).join(", "))}</span>
        </button></li>`)
      .join("");
    els.suggestions.classList.remove("hidden");
  }
  function onInput() {
    const q = els.input.value.trim();
    clearTimeout(state.suggestTimer);
    state.activeSuggestion = -1;
    if (q.length < 2) return hideSuggestions();
    state.suggestTimer = setTimeout(async () => {
      state.suggestAbort?.abort();
      state.suggestAbort = new AbortController();
      try {
        state.suggestResults = await searchCities(q, state.suggestAbort.signal);
        renderSuggestions();
      } catch (err) {
        if (err.name !== "AbortError") console.error(err);
      }
    }, 300);
  }
  function onKeyDown(e) {
    const n = state.suggestResults.length;
    if (!n || els.suggestions.classList.contains("hidden")) return;
    if (e.key === "ArrowDown") { e.preventDefault(); state.activeSuggestion = (state.activeSuggestion + 1) % n; renderSuggestions(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); state.activeSuggestion = (state.activeSuggestion - 1 + n) % n; renderSuggestions(); }
    else if (e.key === "Escape") hideSuggestions();
  }

  // ---------- geolocation ----------
  function useMyLocation() {
    if (!navigator.geolocation) return setStatus("Geolocation is not supported by your browser.", true);
    show(els.loader);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const place = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
        loadPlace(place);
      },
      () => {
        hide(els.loader);
        setStatus("Location access denied. Please search for a city instead.", true);
      },
      { timeout: 10000 }
    );
  }

  // ---------- events ----------
  els.form.addEventListener("submit", (e) => {
    e.preventDefault();
    searchAndLoad(els.input.value);
  });
  els.input.addEventListener("input", onInput);
  els.input.addEventListener("keydown", onKeyDown);
  els.suggestions.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-i]");
    if (!btn) return;
    const place = state.suggestResults[Number(btn.dataset.i)];
    els.input.value = place.name;
    loadPlace(place);
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#search-form") && !e.target.closest("#suggestions")) hideSuggestions();
  });
  els.recent.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-i]");
    if (btn) loadPlace(getRecent()[Number(btn.dataset.i)]);
  });
  els.locate.addEventListener("click", useMyLocation);
  els.unitC.addEventListener("click", () => setUnit("C"));
  els.unitF.addEventListener("click", () => setUnit("F"));

  // ---------- init ----------
  setUnit(state.unit);
  renderRecent();
  loadPlace(getRecent()[0] || DEFAULT_CITY);
})();
