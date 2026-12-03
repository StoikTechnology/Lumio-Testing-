const assumedEnergyCost = { ev: 0.06, phev: 0.11, combustion: 0.16, "": 0.14 };
const annualFixedCosts = { registration: 850, insurance: 1200 };
const maintenancePerKm = 0.05;

export function validAnnualKilometres(value) {
  const km = Number(String(value ?? "").replaceAll(",", ""));
  return Number.isInteger(km) && km >= 1 && km <= 100000;
}

export function estimateAnnualRunningCosts(value, powertrain) {
  if (!validAnnualKilometres(value)) return null;
  const energyRate = assumedEnergyCost[powertrain] ?? assumedEnergyCost[""];
  const fuel = Math.round(Number(String(value ?? "").replaceAll(",", "")) * energyRate);
  const maintenance = Math.round(Number(String(value ?? "").replaceAll(",", "")) * maintenancePerKm);
  return {
    fuel, maintenance, energyRate, maintenancePerKm, ...annualFixedCosts,
    total: fuel + maintenance + annualFixedCosts.registration + annualFixedCosts.insurance,
  };
}
