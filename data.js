// Static demo data: places, vehicle types, captains.
window.ZIP_DATA = {
  city: { name: "Bengaluru", center: [12.9716, 77.5946] },

  places: [
    { name: "MG Road Metro", area: "MG Road", lat: 12.9755, lng: 77.6066 },
    { name: "Koramangala 5th Block", area: "Koramangala", lat: 12.9352, lng: 77.6245 },
    { name: "Indiranagar 100ft Road", area: "Indiranagar", lat: 12.9719, lng: 77.6412 },
    { name: "Majestic Bus Stand", area: "Gandhi Nagar", lat: 12.9767, lng: 77.5713 },
    { name: "Bangalore City Railway Station", area: "Majestic", lat: 12.9781, lng: 77.5695 },
    { name: "Cubbon Park", area: "Sampangi Rama Nagar", lat: 12.9763, lng: 77.5929 },
    { name: "Lalbagh Botanical Garden", area: "Mavalli", lat: 12.9507, lng: 77.5848 },
    { name: "HSR Layout Sector 1", area: "HSR Layout", lat: 12.9121, lng: 77.6446 },
    { name: "Electronic City Phase 1", area: "Electronic City", lat: 12.8452, lng: 77.6602 },
    { name: "Whitefield ITPL", area: "Whitefield", lat: 12.9857, lng: 77.7366 },
    { name: "Jayanagar 4th Block", area: "Jayanagar", lat: 12.9250, lng: 77.5838 },
    { name: "Malleshwaram 8th Cross", area: "Malleshwaram", lat: 13.0031, lng: 77.5643 },
    { name: "Hebbal Flyover", area: "Hebbal", lat: 13.0358, lng: 77.5970 },
    { name: "Marathahalli Bridge", area: "Marathahalli", lat: 12.9569, lng: 77.7011 },
    { name: "BTM Layout 2nd Stage", area: "BTM Layout", lat: 12.9166, lng: 77.6101 },
    { name: "Banashankari Temple", area: "Banashankari", lat: 12.9255, lng: 77.5468 },
    { name: "Yeshwanthpur Junction", area: "Yeshwanthpur", lat: 13.0237, lng: 77.5503 },
    { name: "Bellandur Lake", area: "Bellandur", lat: 12.9304, lng: 77.6784 },
  ],

  vehicles: [
    { id: "bike", name: "Bike", icon: "🛵", seats: 1, base: 20, perKm: 6, perMin: 0.5, speed: 28, desc: "Fastest in traffic" },
    { id: "auto", name: "Auto", icon: "🛺", seats: 3, base: 30, perKm: 12, perMin: 1, speed: 22, desc: "Affordable for 3" },
    { id: "cab", name: "Cab Economy", icon: "🚗", seats: 4, base: 50, perKm: 16, perMin: 1.5, speed: 20, desc: "AC comfort ride" },
    { id: "parcel", name: "Parcel", icon: "📦", seats: 0, base: 25, perKm: 7, perMin: 0.5, speed: 26, desc: "Send packages up to 10kg" },
  ],

  captains: [
    { name: "Ravi Kumar", rating: 4.8, trips: 2310, plate: "KA 01 EK 4821", model: "Honda Activa" },
    { name: "Suresh Gowda", rating: 4.9, trips: 3402, plate: "KA 05 HQ 1190", model: "TVS Jupiter" },
    { name: "Imran Pasha", rating: 4.7, trips: 1288, plate: "KA 03 JM 7765", model: "Bajaj Pulsar" },
    { name: "Manjunath S", rating: 4.6, trips: 980, plate: "KA 51 AB 3302", model: "Hero Splendor" },
    { name: "Arjun Reddy", rating: 4.9, trips: 4120, plate: "KA 04 MN 5567", model: "Suzuki Access" },
  ],

  coupons: {
    ZIP50: { type: "pct", value: 50, max: 50, label: "50% off up to ₹50" },
    FIRST: { type: "flat", value: 30, label: "₹30 off your ride" },
  },
};
