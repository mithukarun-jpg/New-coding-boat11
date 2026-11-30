// Copy Leaflet from node_modules into www/vendor so the app works without a CDN
// (needed inside the Android app, and makes the web build load faster).
const fs = require("fs");
const path = require("path");

const src = path.join(__dirname, "..", "node_modules", "leaflet", "dist");
const dest = path.join(__dirname, "..", "www", "vendor", "leaflet");

fs.mkdirSync(path.join(dest, "images"), { recursive: true });
for (const f of ["leaflet.js", "leaflet.css"]) fs.copyFileSync(path.join(src, f), path.join(dest, f));
for (const f of fs.readdirSync(path.join(src, "images"))) {
  fs.copyFileSync(path.join(src, "images", f), path.join(dest, "images", f));
}
console.log("Leaflet copied to www/vendor/leaflet");
