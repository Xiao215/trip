// Public runtime settings for the travel planner. No secrets or trip catalog here:
// each itinerary is opened directly via its own link (`?trip=<slug>#all`) and unlocked
// with its own dedicated access code on the backend, so visitors never see other trips.
window.TRIP_CONFIG = {
  // Multi-trip backend root (Tailscale Funnel or custom domain).
  // Opening `?trip=<slug>` automatically routes API calls to `<apiRoot>/t/<slug>/api/...`.
  apiRoot: "https://pi.tail3d8516.ts.net/nordic",

  // Keep empty ("") so bare `/` shows only a neutral trip-ID prompt with zero trip names exposed.
  // (Set a slug here only if you want bare `/` to open one default trip automatically.)
  defaultTrip: "",

  // Optional Google Maps JavaScript API key (empty uses Leaflet + hybrid tiles).
  googleMapsKey: "",
  googleMapId: "",

  // Optional serverless static trips (`apiBase: ""` reads static JSON directly without a backend):
  // staticTrips: {
  //   "sample-archive": { planUrl: "static/sample-archive/trip.json", i18nUrl: "static/sample-archive/en.json" }
  // }
  staticTrips: {}
};

(function resolveActiveTrip(cfg) {
  var sp = new URLSearchParams(window.location.search);
  var rawSlug = (sp.get("trip") || sp.get("t") || "").trim().toLowerCase();
  var slug = /^[a-z0-9][a-z0-9_-]{0,39}$/.test(rawSlug) ? rawSlug : "";
  var hasPlanParam = !!sp.get("plan");

  if (!slug && !hasPlanParam && cfg.defaultTrip && /^[a-z0-9][a-z0-9_-]{0,39}$/.test(cfg.defaultTrip)) {
    slug = cfg.defaultTrip.toLowerCase();
  }

  if (slug) {
    var root = (cfg.apiRoot || cfg.apiBase || "").replace(/\/t\/[^/]+\/?$/, "").replace(/\/$/, "");
    var st = cfg.staticTrips && cfg.staticTrips[slug];
    cfg.mode = "trip";
    cfg.activeSlug = slug;
    cfg.storagePrefix = "trip-" + slug + "-";
    if (st) {
      cfg.apiBase = "";
      cfg.planUrl = st.planUrl || ("static/" + slug + "/trip.json");
      cfg.i18nUrl = st.i18nUrl || ("static/" + slug + "/en.json");
      Object.keys(st).forEach(function (k) { cfg[k] = st[k]; });
    } else {
      cfg.apiBase = root ? (root + "/t/" + slug) : "";
      cfg.planUrl = "trips/" + slug + "/trip.json";
      cfg.i18nUrl = "trips/" + slug + "/i18n/en.json";
    }
    return;
  }

  if (hasPlanParam) {
    cfg.mode = "trip";
    cfg.activeSlug = "preview";
    cfg.apiBase = "";
    cfg.storagePrefix = "preview-";
    return;
  }

  cfg.mode = "gate";
  cfg.activeSlug = "";
  cfg.apiBase = "";
})(window.TRIP_CONFIG);
