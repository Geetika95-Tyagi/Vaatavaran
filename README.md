# Vatavaran (वातावरण) — Weather Forecast Web App

A responsive web app that shows **real-time weather for any city worldwide** by integrating a third-party weather REST API. Built with **JavaScript, HTML and Tailwind CSS**.

🔗 **Live demo:** https://geetika95-tyagi.github.io/Vaatavaran/

## Features

- 🔍 Search any city in the world, with live autocomplete suggestions (keyboard navigable)
- 🌡️ Current temperature, "feels like", and conditions
- 💧 Humidity, 🌬️ wind speed & direction, 🧭 pressure, ☁️ cloud cover, 🌅 sunrise / sunset
- ⏱️ Hourly forecast for the next 24 hours with rain probability
- 📅 7-day forecast with min/max temperature range bars
- 📍 "Use my location" (browser geolocation)
- 🔁 °C / °F toggle and recent searches (saved in localStorage)
- 🏔️ Animated sky-blue scenery (sun, drifting clouds, snow-capped mountains) that changes with the weather: rain, snow, storms, fog, and moon and stars at night
- 📱 Fully responsive, from mobile to desktop

## Tech Stack

| Layer | Tech |
| --- | --- |
| Markup | HTML5 |
| Styling | Tailwind CSS v3 (compiled with the Tailwind CLI) and custom CSS animations |
| Logic | Vanilla JavaScript (ES2020, Fetch API, async/await) |
| Data | [Open-Meteo](https://open-meteo.com/) Forecast and Geocoding REST APIs (free, no API key) |
| Hosting | GitHub Pages |

## Run locally

```bash
npm install        # installs Tailwind CLI
npm run build      # compiles src/input.css -> css/style.css
# then open index.html in your browser, or serve the folder:
npx http-server .
```

Use `npm run dev` to rebuild the CSS automatically while you edit.

## Project structure

```
index.html          # page markup and scenery SVGs
js/app.js           # API calls, rendering, search, units, geolocation
src/input.css       # Tailwind source and scenery animations
css/style.css       # compiled CSS (committed so GitHub Pages can serve it)
favicon.svg
```

## Author

**Geetika Tyagi** · [GitHub](https://github.com/Geetika95-Tyagi)
