import { s as jsxRuntime } from "./shield-check-BdBqE7n9.js";
const { jsx, jsxs } = jsxRuntime();

const tradeInReference = {
  "2024|Mitsubishi|Triton|GLX|MV|Automatic|4x4|Dual Cab Utility": {
    low: 19650, high: 26550,
    url: "https://www.redbook.com.au/cars/details/2024-mitsubishi-triton-glx-mv-auto-4x4-my24-double-cab/SPOT-ITM-630488/",
  },
  "2021|Mazda|CX-5|Maxx|KF|Automatic|AWD": {
    low: 15800, high: 20350,
    url: "https://www.redbook.com.au/cars/details/2021-mazda-cx-5-maxx-kf-series-auto-i-activ-awd/SPOT-ITM-559389/",
  },
  "2022|Kia|Sportage|S|NQ5|Automatic|FWD": {
    low: 14000, high: 18450,
    url: "https://www.redbook.com.au/cars/details/2022-kia-sportage-s-auto-fwd-my22/SPOT-ITM-580603/",
  },
};

export function referenceFor(vehicle) {
  if (!vehicle) return null;
  const { year, make, model, badge, series, transmission, drive, body } = vehicle;
  const key = [year, make, model, badge, series, transmission, drive].join("|");
  return tradeInReference[`${key}|${body}`] ?? tradeInReference[key] ?? null;
}

export function VehicleReference({ vehicle }) {
  const title = [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(" ");
  const photo = {
    "Mazda|CX-5|KF": [new URL("./mazda-cx5-reference.webp", import.meta.url).href, "CarExpert"],
    "Mitsubishi|Triton|MV": [new URL("./triton-mv-reference.webp", import.meta.url).href, "Kent Distributors"],
  }[[vehicle.make, vehicle.model, vehicle.series].join("|")];
  return jsxs("div", { className: "vehicle-reference", children: [
    jsxs("figure", { children: [
      photo ? jsx("img", { src: photo[0], alt: `Reference photo of a ${vehicle.make} ${vehicle.model}`, loading: "lazy" }) :
        jsx("div", { className: "vehicle-photo-slot", children: "Vehicle photo unavailable" }),
      photo && jsx("figcaption", { children: `Model reference photo · ${photo[1]}` }),
    ] }),
    jsxs("div", { className: "vehicle-reference-info", children: [
      jsx("span", { className: "vehicle-reference-source", children: "Sample vehicle lookup" }),
      jsx("h3", { children: title }),
      jsx("p", { children: [vehicle.badge, vehicle.series === "—" ? "" : vehicle.series, vehicle.body].filter(Boolean).join(" · ") }),
      jsxs("p", { className: "vehicle-reference-key", children: [vehicle.plate || "VIN lookup", vehicle.regoStatus ? ` · Rego ${vehicle.regoStatus.toLowerCase()}` : ""] }),
    ] }),
  ] });
}
