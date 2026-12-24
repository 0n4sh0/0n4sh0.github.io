# Hill weather

A weather app where one tree on one hill shows the real sky. Rain falls when it rains, the tree leans with the wind, and night comes at sunset. Switch between a cartoon and a realistic 3D scene.

![The realistic scene in sun, rain, sunset and snow](docs/skies.jpg)

## Run it

**Quickest:** open `hill-weather.html` in a browser. The whole app is in that one file.

**To edit it:** serve the folder and open `index.html`. The 3D scene can't load its pictures from a double-clicked `index.html`.

```
npx serve .
```

Live Server in VS Code works too.

## What it does

- Current weather, next 24 hours, 7 days, air quality and the usual climate by month
- Compares three weather sources and shows the middle temperature
- City search, optional use of your location, °C or °F
- Buttons to preview other skies: sunny, cloudy, windy, rain, storm, mist, snow, and day, sunset or night
- Lowers the 3D detail by itself on slower devices

## Where the data comes from

No API keys are needed. Answers are kept in the browser, and each source is asked again only when its answer is old. **Refresh weather** asks sooner for everything except the climate averages.

| Source | Used for | Asked again after |
|---|---|---|
| [Open-Meteo](https://open-meteo.com/) | Current weather and forecast | 15 minutes |
| [wttr.in](https://github.com/chubin/wttr.in) | Current weather | 20 minutes |
| [MET Norway](https://www.met.no/en) | Current weather, backup forecast | 30 minutes |
| Copernicus CAMS, through Open-Meteo | Air quality (US AQI) | 1 hour |
| [NASA POWER](https://power.larc.nasa.gov/) | Climate averages | 30 days |

City search uses Open-Meteo. The name of your own location comes from BigDataCloud.

These services set their own limits and terms, so check them before using the app commercially. Forecasts can be wrong; follow local warnings in severe weather.

## Files

| Path | What it is |
|---|---|
| `index.html` | The page, the weather code and the cartoon scene |
| `real.js` | The realistic 3D scene |
| `lib/` | three.js 0.185.0 |
| `tex/` | Ground, bark, snow and leaf textures |
| `fonts/` | Baloo 2 and Mukta |
| `build.mjs` | Packs everything into `hill-weather.html` |
| `hill-weather.html` | The packed app. Don't edit it by hand. |

After changing anything, rebuild the packed file with Node:

```
node build.mjs
```

## Credits

Licence files for the leaf texture, three.js and the fonts are in their folders.

- Ground, bark and snow materials: [Poly Haven](https://polyhaven.com/) (CC0)
- Oak leaves: made from a texture in [EZ-Tree](https://github.com/dgreenheck/ez-tree) by Dan Greenheck (MIT)
- 3D library: [three.js](https://threejs.org/) (MIT)
- Fonts: Baloo 2 and Mukta by Ek Type (SIL Open Font License 1.1)
- Weather data: Open-Meteo and MET Norway (CC BY 4.0)
