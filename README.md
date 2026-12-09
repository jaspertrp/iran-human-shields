# Iran: civilians as shields

A map of reported cases, from May 2025 to December 2026, of Iran's armed and security forces placing themselves, their weapons or prisoners among civilians: forces moved into schools, hospitals, mosques and sports halls, launchers kept among homes, children at checkpoints, and civilians, often children, gathered by the state at sites it said were threatened. Every case has a place, a date, its sources and a rating of how strong the evidence is.

Site: https://jaspertrp.github.io/iran-human-shields/

Map and data: Jasper Roest, The Right Place.

## What the site does

- **Map**: one dot per case, coloured by the kind of place. Bigger dots have stronger evidence; a white ring means the case has footage or photos. A click opens the whole case: what happened, who was put at risk, the evidence and why it is rated so, the caveats and what the other side says, the law, the footage and every source.
- **List**: all cases in a table that can be sorted, with a download of the cases you have filtered.
- **Footage**: every case with video, photos or audio that can be watched on the site.
- **What repeats**: which kinds of place forces used in each period, the towns reported in more than one period, and the few sites reported more than once.
- **About**: what is counted, how evidence is rated, what the map does not show, and the full data.
- Each case has its own link (`#HS-130`), so a single case can be shared.
- Filters: period, evidence, who was put at risk, children, with footage, and the kinds of place in the legend.

## Privacy

Nothing is loaded from another website until the visitor asks for it. The map draws its own borders. Two things load from elsewhere only after a click: the street map (tiles from Esri) and each post or video (from Telegram, X, Instagram, YouTube's no-cookie player or Wikimedia Commons). A visitor can choose to show posts at once on their own device. The page's content security policy allows only those.

## Evidence

- **Strong**: five or more independent outlets, or confirmed by geolocation, satellite imagery or an official statement.
- **Moderate**: two to four independent outlets.
- **Limited**: one outlet, usually an eyewitness message to a news channel. These are claims, not established facts.

Outlets are counted by the organisation that first reported, so a reprint counts once.

## Posts and footage

Every source that is a post on Telegram, X or Instagram, or a video on YouTube or Wikimedia Commons, can be opened inside its case, the same way as on the protests map: a card per post with "Show the post" or "Play the video", the post's own height once it has loaded, and a switch "Show posts right away on this device" (kept in the browser) that loads the first three at once. Videos picked for a case come first, with an English caption (`videos.py` in the project).

Posts are not copied; they load from their own site. The photos and videos in the cited posts were checked. Posts listed under `noembed` in `data/embed_rules.json` are only linked, with the reason; posts under `warn` show a note before the button. The photos and the Ilam and Sina hospital videos in `media/` are free-licensed copies from Wikimedia Commons; their credits are in `MEDIA_CREDITS.md`.

## Files

| File | What it is |
| --- | --- |
| `index.html`, `assets/style.css`, `assets/app.js` | The site. Plain HTML, CSS and JavaScript; there is no build step. |
| `assets/leaflet/` | Leaflet 1.9.4, the map library, with its licence. |
| `data/records.json` | The cases, as the site reads them. |
| `data/basemap.json` | Province and border outlines and town names. |
| `data/embed_rules.json` | Posts that are only linked, and posts shown with a warning. |
| `downloads/` | The full dataset as CSV, GeoJSON and GeoPackage. |
| `media/` | Free-licensed photos and videos from Wikimedia Commons. |
| `tools/build_records.py` | Makes `data/records.json` from the project's export. |
| `og.png`, `favicon.svg` | Preview image for shared links, and the site icon. |

To look at the site on your own computer, serve the folder (`python3 -m http.server`) and open http://localhost:8000/.

## Updating the data

1. In the project folder, rebuild the dataset and run `make_site_data.py`, which writes `site/data.json`.
2. Run `python3 tools/build_records.py <project>/site/data.json data/records.json <date of the data>`.
3. Copy the new `iran_human_shields.csv`, `.geojson` and `.gpkg` into `downloads/`.
4. Commit and push. GitHub Pages shows the new data a minute or two later.

## The form for additions

Put the public link of a form in `FORM_URL` at the top of `assets/app.js`. Each case then shows a button to send a source or a correction. While `FORM_URL` is empty, the button is not shown.
