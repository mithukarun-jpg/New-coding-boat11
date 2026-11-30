# ZipRide 🛵

A bike-taxi / auto / cab booking web app, inspired by ride-hailing apps popular in India.
It is a front-end prototype: every backend step (matching, driver movement, payments) is simulated in the browser.

## Run it

No build step. Serve the folder and open it on your phone or desktop:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

(Opening `index.html` directly also works. It needs internet access for the map library and map tiles.)

## Features

**Rider**
- Phone + OTP login (the demo OTP is shown on screen)
- Live map (Leaflet + OpenStreetMap) with nearby vehicles
- Search places or tap the map to set pickup / drop
- Choose **Bike, Auto, Cab or Parcel**, with fare estimates (base + per km + per min, plus peak-hour surge)
- Coupons (`ZIP50`, `FIRST`) and payment by Cash / UPI / Wallet
- Searching for a captain → captain assigned with name, rating, number plate and ride OTP
- Live tracking: the captain drives to the pickup, then the ride runs to the drop
- Call, share trip, SOS, cancel
- Receipt, star rating and tip
- Ride history, wallet top-up and safety info, all saved in `localStorage`

**Captain (driver) mode** (switch from the side menu)
- Go online / offline
- Incoming ride requests with a 15-second accept timer
- Navigate to pickup → start ride → complete ride → earnings and trip count for the day

## Files

| File | Purpose |
|------|---------|
| `index.html` | All screens and bottom sheets |
| `styles.css` | Mobile-first styling |
| `data.js` | Demo places (Bengaluru), vehicle pricing, captains, coupons |
| `app.js` | App logic: login, map, pricing, ride simulation, captain mode |

## Making it a real product

Swap the simulated parts for real services:
- Auth: SMS OTP (e.g. Firebase Auth or MSG91)
- Places and routes: Google Maps / Mapbox geocoding and directions APIs
- Matching and live location: a backend (Node or Go) with WebSockets and geo-indexing (Redis GEO / PostGIS)
- Payments: a UPI or card payment gateway
- Native apps: wrap in Capacitor, or rebuild in React Native / Flutter
