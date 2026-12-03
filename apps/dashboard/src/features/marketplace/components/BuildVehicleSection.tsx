import { assetUrl } from "@/shared/lib/assetUrl";
import { useEffect, useMemo, useState } from "react";
import { autopass, notifyAutopass } from "@/features/marketplace/autopass/useAutopass";
import { TradeInFields, tradeInText, EMPTY_TRADE, type TradeIn } from "@/features/marketplace/autopass/ui/TradeInFields";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import { C } from "@/shared/constants/theme";
import { fmt } from "@/shared/lib/format";
import { useViewport } from "@/shared/hooks/useViewport";
import { CUSTOMER } from "@/features/marketplace/constants";
import { fmtW } from "@/features/marketplace/utils";
import model3Image from "@/assets/img/vehicles/tesla_model3.png";
import modelYImage from "@/assets/img/vehicles/tesla_model_y.webp";
import mazdaImage from "@/assets/img/vehicles/mazda_cx60.jpeg";
import hyundaiImage from "@/assets/img/vehicles/hyundai_tucson.jpeg";
import teslaLogo from "@/assets/img/vehicleLogos/tesla.png";
import toyotaLogo from "@/assets/img/vehicleLogos/toyota.png";
import kiaLogo from "@/assets/img/vehicleLogos/kia.png";
import mazdaLogo from "@/assets/img/vehicleLogos/mazda.png";
import hyundaiLogo from "@/assets/img/vehicleLogos/hyundai.png";
import lexusLogo from "@/assets/img/vehicleLogos/lexus.svg";
import geelyLogo from "@/assets/img/vehicleLogos/geely.svg";
import bydLogo from "@/assets/img/vehicleLogos/byd.svg";

type Step = "home" | "models" | "configure" | "finance" | "review" | "submitted";
type CarModel = {
  id: string; brand: string; name: string; body: string; powertrain: string;
  drive: string; transmission: string; seats: string; efficiency: string;
  from: number; range: string; delivery: string; badge: string; image?: string;
  logo?: string; minDeposit: number; pickup: string;
  variants: { name: string; extra: number; note: string }[];
};
type BuildOrder = { id: string; brand: string; model: string; variant: string; colour: string; total: number; weekly: number; delivery: string; status: string; pickup: string; minDeposit: number };

const MODELS: CarModel[] = [
  { id: "model-3", brand: "Tesla", name: "Model 3", body: "Electric sedan", powertrain: "Electric", drive: "Rear wheel drive", transmission: "Single speed", seats: "5 seats", efficiency: "Up to 513 km range*", from: 61900, range: "Up to 513 km", delivery: "8 to 14 weeks*", badge: "Popular choice", image: assetUrl(model3Image), logo: assetUrl(teslaLogo), minDeposit: 2000, pickup: "Sydney, NSW. Confirm collection location with the dealer.", variants: [{ name: "Rear wheel drive", extra: 0, note: "Everyday range" }, { name: "Long range, all wheel drive", extra: 9500, note: "Dual motor, extended range" }, { name: "Performance, all wheel drive", extra: 17000, note: "Dual motor, performance" }] },
  { id: "model-y", brand: "Tesla", name: "Model Y", body: "Electric SUV", powertrain: "Electric", drive: "Rear or all wheel drive", transmission: "Single speed", seats: "5 seats", efficiency: "Up to 533 km range*", from: 65400, range: "Up to 533 km", delivery: "8 to 14 weeks*", badge: "Popular choice", image: assetUrl(modelYImage), logo: assetUrl(teslaLogo), minDeposit: 2000, pickup: "Sydney, NSW. Confirm collection location with the dealer.", variants: [{ name: "Rear wheel drive", extra: 0, note: "Everyday range" }, { name: "Long range, all wheel drive", extra: 9500, note: "Dual motor, extended range" }, { name: "Performance, all wheel drive", extra: 17000, note: "Dual motor, performance" }] },
  { id: "lexus-nx", brand: "Lexus", name: "NX 350h", body: "Hybrid luxury SUV", powertrain: "Hybrid petrol", drive: "All wheel drive", transmission: "e-CVT automatic", seats: "5 seats", efficiency: "Approx. 5.0 L/100 km*", from: 69700, range: "Hybrid efficiency varies by grade", delivery: "Dealer stock · confirm", badge: "Luxury hybrid", logo: assetUrl(lexusLogo), minDeposit: 2000, pickup: "Nearest pickup · Sydney NSW · confirm with dealer", variants: [{ name: "Luxury", extra: 0, note: "Hybrid grade" }, { name: "Sports Luxury", extra: 11500, note: "Additional comfort features" }] },
  { id: "toyota-rav4", brand: "Toyota", name: "RAV4 Hybrid", body: "Hybrid mid-size SUV", powertrain: "Petrol hybrid", drive: "2WD / AWD by grade", transmission: "e-CVT automatic", seats: "5 seats", efficiency: "Fuel use varies by grade*", from: 45840, range: "Hybrid efficiency varies by grade", delivery: "Stock and wait time vary", badge: "Family favourite", logo: assetUrl(toyotaLogo), minDeposit: 2000, pickup: "Nearest pickup · Sydney NSW · confirm with dealer", variants: [{ name: "GX Hybrid 2WD", extra: 0, note: "Entry grade" }, { name: "GXL Hybrid AWD", extra: 8000, note: "All wheel drive" }, { name: "Cruiser Hybrid AWD", extra: 14500, note: "Premium grade" }] },
  { id: "kia-ev5", brand: "Kia", name: "EV5", body: "Electric mid-size SUV", powertrain: "Electric", drive: "Front / all wheel drive by grade", transmission: "Single speed", seats: "5 seats", efficiency: "Up to 555 km range*", from: 56990, range: "Range varies by battery and grade", delivery: "Stock and wait time vary", badge: "Electric SUV", logo: assetUrl(kiaLogo), minDeposit: 2000, pickup: "Nearest pickup · Sydney NSW · confirm with dealer", variants: [{ name: "Air", extra: 0, note: "Front wheel drive" }, { name: "Earth", extra: 8000, note: "Additional equipment" }, { name: "GT-Line AWD", extra: 17500, note: "Dual motor all wheel drive" }] },
  { id: "geely-ex5", brand: "Geely", name: "EX5", body: "Electric mid-size SUV", powertrain: "Electric", drive: "Front wheel drive", transmission: "Single speed", seats: "5 seats", efficiency: "Up to 430 km range*", from: 40990, range: "Range varies by grade", delivery: "Stock and wait time vary", badge: "New electric", logo: assetUrl(geelyLogo), minDeposit: 2000, pickup: "Nearest pickup · Sydney NSW · confirm with dealer", variants: [{ name: "Complete", extra: 0, note: "Standard grade" }, { name: "Inspire", extra: 6500, note: "Additional equipment" }] },
  { id: "byd-sealion-7", brand: "BYD", name: "SEALION 7", body: "Electric mid-size SUV", powertrain: "Electric", drive: "Rear / all wheel drive by grade", transmission: "Single speed", seats: "5 seats", efficiency: "Up to 482 km range*", from: 54990, range: "Range varies by grade and test cycle", delivery: "Stock and wait time vary", badge: "Electric SUV", logo: assetUrl(bydLogo), minDeposit: 2000, pickup: "Nearest pickup · Sydney NSW · confirm with dealer", variants: [{ name: "Premium RWD", extra: 0, note: "Rear wheel drive" }, { name: "Performance AWD", extra: 9000, note: "Dual motor all wheel drive" }] },
  { id: "mazda-cx60", brand: "Mazda", name: "CX-60 PHEV", body: "Plug-in hybrid SUV", powertrain: "Petrol plug-in hybrid", drive: "All wheel drive", transmission: "8-speed automatic", seats: "5 seats", efficiency: "Electric range depends on grade*", from: 75800, range: "Plug-in range varies by grade", delivery: "Stock and wait time vary", badge: "Plug-in hybrid", image: assetUrl(mazdaImage), logo: assetUrl(mazdaLogo), minDeposit: 2000, pickup: "Nearest pickup · Sydney NSW · confirm with dealer", variants: [{ name: "GT PHEV", extra: 0, note: "Plug-in hybrid" }, { name: "Azami PHEV", extra: 10000, note: "Premium grade" }] },
  { id: "hyundai-tucson", brand: "Hyundai", name: "TUCSON Hybrid", body: "Hybrid mid-size SUV", powertrain: "Turbo petrol hybrid", drive: "All wheel drive", transmission: "6-speed automatic", seats: "5 seats", efficiency: "As low as 5.3 L/100 km*", from: 45900, range: "Fuel use varies by grade", delivery: "Stock and wait time vary", badge: "Hybrid SUV", image: assetUrl(hyundaiImage), logo: assetUrl(hyundaiLogo), minDeposit: 2000, pickup: "Nearest pickup · Sydney NSW · confirm with dealer", variants: [{ name: "Hybrid Elite", extra: 0, note: "Hybrid grade" }, { name: "Hybrid Highlander", extra: 9000, note: "Premium grade" }] },
];
const COLOURS = [
  { name: "Pearl White", color: "#F4F3EF", extra: 0 }, { name: "Solid Black", color: "#272932", extra: 1500 }, { name: "Deep Blue", color: "#344A70", extra: 1500 }, { name: "Ultra Red", color: "#B63E42", extra: 2000 }, { name: "Stealth Grey", color: "#777B80", extra: 1500 },
];
const WHEELS = [{ name: "18 inch Aero", extra: 0 }, { name: "19 inch Sport", extra: 1800 }, { name: "20 inch Performance", extra: 3200 }];
const INTERIORS = [{ name: "Black interior", extra: 0 }, { name: "Black and white interior", extra: 1500 }];
const EXTRAS = [
  { id: "tint", name: "Window tint", description: "Heat and glare reduction", price: 690, icon: "ti-sunglasses" },
  { id: "protection", name: "Paint and interior protection", description: "Dealer applied protection pack", price: 1290, icon: "ti-shield-check" },
  { id: "mats", name: "All-weather floor mats", description: "Front and rear cabin set", price: 320, icon: "ti-layout-grid" },
  { id: "dashcam", name: "Dash camera", description: "Front and rear recording", price: 590, icon: "ti-device-camera" },
  { id: "tow", name: "Tow package", description: "Tow bar and wiring, where compatible", price: 1500, icon: "ti-truck" },
];
const STEPS: { id: Step; title: string; short: string }[] = [
  { id: "models", title: "Choose a model", short: "Model" }, { id: "configure", title: "Make it yours", short: "Build" }, { id: "finance", title: "Explore finance", short: "Finance" }, { id: "review", title: "Review your build", short: "Review" },
];

export interface FindPrefill { make: string; model: string; variant: string; budget: number; notes: string }

export default function BuildVehicleSection({ onFindVehicle, onOpenDeal }: { onFindVehicle?: (prefill?: FindPrefill) => void; onOpenDeal?: (dealId: string) => void } = {}) {
  const { isMobile } = useViewport();
  const [step, setStep] = useState<Step>("home");
  const [selectedModel, setSelectedModel] = useState<CarModel | null>(null);
  const [variant, setVariant] = useState(MODELS[0].variants[0].name);
  const [makeFilter, setMakeFilter] = useState("All makes");
  const [colour, setColour] = useState(COLOURS[0].name);
  const [wheels, setWheels] = useState(WHEELS[1].name);
  const [interior, setInterior] = useState(INTERIORS[0].name);
  const [extras, setExtras] = useState<string[]>(["tint", "mats"]);
  const [deposit, setDeposit] = useState(10000);
  const [term, setTerm] = useState(60);
  const [balloon, setBalloon] = useState(20);
  const [deliveryLocation, setDeliveryLocation] = useState("Nearest pickup · Sydney NSW · confirm with dealer");
  const [activeOrders, setActiveOrders] = useState<BuildOrder[]>([]);
  const [requestOpen, setRequestOpen] = useState(false);
  const [request, setRequest] = useState({ make: "", model: "", series: "", year: "", spec: "", budget: "", location: "Sydney, NSW" });
  const [requestSent, setRequestSent] = useState(false);
  const [toast, setToast] = useState("");
  const [dealers, setDealers] = useState<{ id: string; name: string }[]>([]);
  const [dealerId, setDealerId] = useState("");
  const [trade, setTrade] = useState<TradeIn>(EMPTY_TRADE);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<{ dealId: string; dealer: string } | null>(null);
  useEffect(() => {
    autopass.organisations().then((o) => setDealers(o.organisations.filter((x) => x.kind === "dealer"))).catch(() => setDealers([]));
  }, []);

  const selectedVariant = selectedModel?.variants.find((item) => item.name === variant) || selectedModel?.variants[0] || { name: "Standard", extra: 0, note: "" };
  const selectedColour = COLOURS.find((item) => item.name === colour) || COLOURS[0];
  const selectedWheels = WHEELS.find((item) => item.name === wheels) || WHEELS[0];
  const selectedInterior = INTERIORS.find((item) => item.name === interior) || INTERIORS[0];
  const extrasTotal = EXTRAS.filter((item) => extras.includes(item.id)).reduce((sum, item) => sum + item.price, 0);
  const totalPrice = (selectedModel?.from || 0) + selectedVariant.extra + selectedColour.extra + selectedWheels.extra + selectedInterior.extra + extrasTotal;
  const financeAmount = Math.max(0, totalPrice - deposit);
  const monthlyRate = 0.0749 / 12;
  const finalBalloon = totalPrice * (balloon / 100);
  const balloonPresentValue = finalBalloon / Math.pow(1 + monthlyRate, term);
  const amortisedAmount = Math.max(0, financeAmount - balloonPresentValue);
  const monthlyRepayment = monthlyRate === 0 ? amortisedAmount / term : amortisedAmount * monthlyRate / (1 - Math.pow(1 + monthlyRate, -term));
  const weekly = Math.round(monthlyRepayment * 12 / 52);
  const withinApproval = totalPrice <= CUSTOMER.approvedAmount;
  const withinBudget = weekly <= CUSTOMER.weeklyBudget;
  const stepIndex = STEPS.findIndex((item) => item.id === step);
  const brands = [...new Set(MODELS.map((model) => model.brand))];
  const visibleModels = makeFilter === "All makes" ? MODELS : MODELS.filter((model) => model.brand === makeFilter);

  const baseCard: CSSProperties = { background: "#fff", border: "1px solid #E7E9F1", borderRadius: 19, boxShadow: "0 8px 26px rgba(28,36,73,.055)" };
  const primaryButton: CSSProperties = { border: 0, borderRadius: 11, padding: "11px 16px", background: "linear-gradient(135deg,#6648E7,#8750E9)", color: "#fff", fontSize: 11, fontWeight: 800, cursor: "pointer", boxShadow: "0 7px 18px rgba(102,72,231,.22)" };
  const quietButton: CSSProperties = { border: "1px solid #E1E4EE", borderRadius: 11, padding: "10px 13px", background: "#fff", color: "#4D5670", fontSize: 10, fontWeight: 750, cursor: "pointer" };
  const price = (value: number) => value.toLocaleString("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 });
  const notify = (message: string) => { setToast(message); window.setTimeout(() => setToast(""), 3000); };

  const startBuild = (model: CarModel) => {
    setSelectedModel(model);
    setVariant(model.variants[0].name);
    setDeposit(Math.max(model.minDeposit, 10000));
    setDeliveryLocation(model.pickup);
    setStep("configure");
  };
  // AutoPass dealers that sell this brand, Brisbane first.
  const brandDealers = selectedModel ? dealers.filter((d) => d.name.toLowerCase().includes(selectedModel.brand.toLowerCase())).sort((a, b) => Number(/brisbane|qld/i.test(b.name)) - Number(/brisbane|qld/i.test(a.name))) : [];
  const chosenDealer = brandDealers.find((d) => d.id === dealerId) ?? brandDealers[0];
  const createOrder = async () => {
    if (!selectedModel) return;
    if (deposit < selectedModel.minDeposit) {
      notify(`Set a deposit of at least ${price(selectedModel.minDeposit)} to continue. The dealer confirms the final amount.`);
      return;
    }
    if (!chosenDealer) {
      onFindVehicle?.({ make: selectedModel.brand, model: selectedModel.name, variant, budget: totalPrice, notes: `${colour}, ${wheels}, ${interior}${extras.length ? ", " + EXTRAS.filter((x) => extras.includes(x.id)).map((x) => x.name).join(", ") : ""}` });
      return;
    }
    setSending(true);
    try {
      const options = [wheels, interior, ...EXTRAS.filter((x) => extras.includes(x.id)).map((x) => x.name)];
      const { id } = await autopass.request({
        dealer_org: chosenDealer.id, order_type: "factory", trade_in: tradeInText(trade),
        brief: `Factory order request: ${selectedModel.brand} ${selectedModel.name} ${variant} in ${colour}. Indicative build price ${price(totalPrice)}. Preferred pickup: ${deliveryLocation}. Planned deposit ${price(deposit)}, finance ${term} months with ${balloon}% balloon (through my Lumio broker).`,
        spec: { make: selectedModel.brand, model: selectedModel.name, variant, colour, options, max_price_cents: totalPrice * 100 },
      });
      setSentTo({ dealId: id, dealer: chosenDealer.name });
      notifyAutopass();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not send the order request.");
      setSending(false);
      return;
    }
    setSending(false);
    setActiveOrders((current) => [{ id: `BUILD-${String(current.length + 1).padStart(3, "0")}`, brand: selectedModel.brand, model: selectedModel.name, variant, colour, total: totalPrice, weekly, delivery: selectedModel.delivery, status: "Dealer confirmation pending", pickup: deliveryLocation, minDeposit: selectedModel.minDeposit }, ...current]);
    setStep("submitted");
  };
  const submitRequest = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setRequestSent(true);
    setRequestOpen(false);
    notify("Your vehicle search request has been sent to the Lumio team.");
  };

  const choiceButton = (active: boolean): CSSProperties => ({ border: `1px solid ${active ? "#7459EB" : "#E4E6EE"}`, background: active ? "#F4F1FF" : "#fff", borderRadius: 12, color: active ? "#6247D6" : "#4E5770", padding: "10px 11px", textAlign: "left", cursor: "pointer", font: "inherit" });
  const estimator = <div style={{ ...baseCard, padding: 17, position: "sticky", top: 12 }}>
    <div style={{ display: "flex", gap: 10, alignItems: "center" }}><span style={{ width: 37, height: 37, borderRadius: 12, background: "linear-gradient(145deg,#7658EA,#5179E8)", color: "white", display: "grid", placeItems: "center" }}><i className="ti ti-sparkles" /></span><div><b style={{ display: "block", fontSize: 11, color: "#232B49" }}>Anika build estimate</b><span style={{ fontSize: 8, color: "#838BA0" }}>Updates as you configure</span></div></div>
    <div style={{ borderBottom: "1px solid #ECEEF4", padding: "14px 0 11px" }}><div style={{ color: "#8990A3", fontSize: 8 }}>VEHICLE AND SELECTED OPTIONS</div><strong style={{ display: "block", color: "#252D4A", fontSize: 19, marginTop: 3 }}>{price(totalPrice)}</strong><span style={{ color: "#7D859A", fontSize: 8 }}>Indicative build price · confirm with seller</span></div>
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, padding: "11px 0" }}><Summary label="Est. weekly repayment" value={fmtW(weekly)} /><Summary label="Illustrative rate" value="7.49% p.a." /><Summary label="Selected term" value={`${term} months · ${balloon}% balloon`} /><Summary label="Estimated delivery" value={selectedModel?.delivery || "Confirm with seller"} /><Summary label="Minimum order deposit" value={selectedModel ? price(selectedModel.minDeposit) : "Confirm with seller"} /><Summary label="Nearest pickup" value={deliveryLocation.split(" · ")[0] || "Choose a location"} /></div>
    <div style={{ padding: 11, borderRadius: 12, background: withinApproval && withinBudget ? "#EFF9F4" : "#FFF7E9", color: withinApproval && withinBudget ? "#147553" : "#9A5B11", fontSize: 9, lineHeight: 1.45 }}><div style={{ display: "flex", gap: 6, alignItems: "center", fontWeight: 850 }}><i className={`ti ${withinApproval && withinBudget ? "ti-circle-check" : "ti-alert-triangle"}`} />{withinApproval ? (withinBudget ? "Within displayed approval and weekly estimate" : "Within approval ceiling · weekly budget check needed") : "Updated finance assessment may be needed"}</div><div style={{ marginTop: 4, opacity: .9 }}>{withinApproval ? `${price(totalPrice)} estimated total against a displayed approval ceiling of ${price(CUSTOMER.approvedAmount)}.` : `The estimated total is above the displayed ceiling of ${price(CUSTOMER.approvedAmount)}. Ask Lumio to reassess before placing an order.`}</div></div>
    <p style={{ color: "#8990A3", fontSize: 8, lineHeight: 1.45, margin: "10px 0 0" }}>Preview only. Price, specifications, minimum deposit, collection point, wait time and finance are confirmed by the dealer and lender. No payment is taken in this preview.</p>
  </div>;

  return <div style={{ display: "grid", gap: 16 }}>
    <style>{`.build-section h2,.build-section h3,.build-section p{margin-block-start:0}.build-section button{font-family:inherit}.build-choice:hover{border-color:#967FF1!important;box-shadow:0 4px 14px #6247d618}.build-model:hover{transform:translateY(-2px);box-shadow:0 14px 32px rgba(28,36,73,.11)!important}@media(max-width:720px){.build-main-grid{grid-template-columns:1fr!important}.build-model-grid{grid-template-columns:1fr!important}.build-facts{grid-template-columns:1fr 1fr!important}.build-header{align-items:flex-start!important;flex-direction:column!important}.build-stepper{grid-template-columns:repeat(4,minmax(0,1fr))!important}.build-stepper span{font-size:8px!important}.build-sticky{position:sticky;bottom:0;z-index:15}}`}</style>

    {step !== "home" && step !== "submitted" && <>
      <div className="build-stepper" style={{ ...baseCard, display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 5, padding: 7 }}>{STEPS.map((item, index) => <div key={item.id} style={{ display: "flex", gap: 7, alignItems: "center", padding: "8px 9px", borderRadius: 10, background: index <= stepIndex ? "#F2EFFF" : "#fff", color: index <= stepIndex ? "#6247D6" : "#989EAF" }}><span style={{ width: 22, height: 22, display: "grid", placeItems: "center", borderRadius: 99, background: index < stepIndex ? "#684BE4" : index === stepIndex ? "#fff" : "#F0F1F5", color: index < stepIndex ? "#fff" : "#6750CF", fontSize: 9, fontWeight: 850 }}>{index < stepIndex ? <i className="ti ti-check" /> : index + 1}</span><span style={{ fontSize: 9, fontWeight: 800 }}>{item.short}</span></div>)}</div>
    </>}

    {step === "home" && <>
      <section className="build-header" style={{ position: "relative", overflow: "hidden", minHeight: 206, borderRadius: 22, padding: isMobile ? 20 : 26, color: "white", background: "radial-gradient(circle at 87% 12%,rgba(168,149,255,.45),transparent 26%),linear-gradient(118deg,#171D43 0%,#292862 55%,#6746CA 100%)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 20, boxShadow: "0 16px 35px rgba(40,40,99,.18)" }}>
        <div style={{ position: "relative", zIndex: 1, maxWidth: 580 }}><span style={{ color: "#D2C9FF", fontSize: 9, fontWeight: 850, letterSpacing: ".13em", textTransform: "uppercase" }}>Lumio virtual showroom</span><h2 style={{ fontSize: isMobile ? 25 : 31, lineHeight: 1.13, letterSpacing: "-.045em", color: "white", margin: "8px 0" }}>Build the vehicle<br />that fits your next move.</h2><p style={{ fontSize: 11, color: "rgba(255,255,255,.74)", lineHeight: 1.55, maxWidth: 460, margin: 0 }}>Choose a model, personalise the details, add accessories and review an Anika estimate before you send a build request.</p><div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 17 }}><button onClick={() => setStep("models")} style={{ ...primaryButton, background: "#fff", color: "#5B41CE", boxShadow: "none" }}>Start your build <i className="ti ti-arrow-right" style={{ marginLeft: 6 }} /></button><button onClick={() => (onFindVehicle ? onFindVehicle() : setRequestOpen(true))} style={{ border: "1px solid rgba(255,255,255,.3)", background: "rgba(255,255,255,.1)", color: "#fff", borderRadius: 11, padding: "10px 13px", cursor: "pointer", fontSize: 10, fontWeight: 750 }}>Can't find your vehicle? Request it</button></div></div>
        {!isMobile && <div style={{ width: 255, padding: 16, borderRadius: 18, background: "rgba(255,255,255,.11)", border: "1px solid rgba(255,255,255,.18)", backdropFilter: "blur(12px)" }}><div style={{ color: "#D6CFFF", fontSize: 8, fontWeight: 850, letterSpacing: ".1em", textTransform: "uppercase" }}>Your build journey</div>{["Choose make and model", "Configure the details", "Check finance estimate", "Send your order request"].map((text, i) => <div key={text} style={{ display: "flex", gap: 9, alignItems: "center", marginTop: 12 }}><span style={{ width: 23, height: 23, borderRadius: 8, display: "grid", placeItems: "center", background: "rgba(255,255,255,.16)", fontSize: 9, fontWeight: 850 }}>{i + 1}</span><span style={{ fontSize: 9, color: "rgba(255,255,255,.88)" }}>{text}</span></div>)}</div>}
      </section>

      <section style={{ ...baseCard, display: "flex", alignItems: "center", gap: 12, padding: "12px 15px", flexWrap: "wrap" }}><span style={{ width: 34, height: 34, borderRadius: 11, display: "grid", placeItems: "center", color: "#684BE4", background: "#F1EEFF" }}><i className="ti ti-sparkles" style={{ fontSize: 17 }} /></span><div style={{ flex: 1, minWidth: 190 }}><b style={{ fontSize: 10, color: "#303956" }}>Anika finance guide</b><div style={{ fontSize: 9, color: "#747D94", marginTop: 3 }}>Displayed approval ceiling {fmt(CUSTOMER.approvedAmount)} · Weekly budget {fmtW(CUSTOMER.weeklyBudget)}</div></div><span style={{ display: "inline-flex", gap: 5, alignItems: "center", borderRadius: 99, background: "#EAF8F2", color: "#147553", padding: "6px 9px", fontSize: 8, fontWeight: 850 }}><i className="ti ti-circle-check" />Indicative only</span></section>

      {activeOrders.length > 0 ? <section><SectionHeading title="Your build requests" subtitle="Check the latest status and delivery estimate." />{activeOrders.map((order) => <OrderCard key={order.id} order={order} />)}</section> : <section style={{ ...baseCard, padding: "12px 15px", display: "flex", alignItems: "center", gap: 10 }}><span style={{ width: 32, height: 32, borderRadius: 10, display: "grid", placeItems: "center", background: "#F5F6FA", color: "#7D8499" }}><i className="ti ti-car-garage" /></span><span style={{ flex: 1 }}><b style={{ display: "block", color: "#39425E", fontSize: 9 }}>No saved builds yet</b><span style={{ color: "#858DA1", fontSize: 8 }}>Your requests and delivery updates will appear here.</span></span><button onClick={() => setStep("models")} style={{ border: 0, color: "#6548E8", background: "transparent", fontSize: 9, fontWeight: 850, cursor: "pointer" }}>Start a build <i className="ti ti-arrow-right" /></button></section>}

      <section><SectionHeading title="Choose your vehicle" subtitle="Browse Tesla, Lexus, Toyota, Kia, Geely, BYD, Mazda and Hyundai. Compare key specifications, pickup area and the indicative order deposit." /><BrandFilters brands={brands} active={makeFilter} onChange={setMakeFilter} /><div className="build-model-grid" style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 12, marginTop: 12 }}>
        {visibleModels.map((model) => <ModelTile key={model.id} model={model} isMobile={isMobile} onSelect={() => startBuild(model)} cardStyle={baseCard} />)}
        <button onClick={() => (onFindVehicle ? onFindVehicle() : setRequestOpen(true))} className="build-model" style={{ ...baseCard, minHeight: 178, padding: 18, borderStyle: "dashed", background: "linear-gradient(135deg,#FBFAFF,#F7FAFF)", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "flex-start", textAlign: "left", cursor: "pointer", transition: "all .2s" }}><span style={{ width: 40, height: 40, display: "grid", placeItems: "center", background: "#EFEAFF", color: "#694BE0", borderRadius: 13 }}><i className="ti ti-search" style={{ fontSize: 19 }} /></span><b style={{ color: "#2B3451", fontSize: 12, marginTop: 12 }}>Find another make or model</b><span style={{ color: "#747D94", fontSize: 9, lineHeight: 1.5, marginTop: 4 }}>Request the make, series, year and specifications you want. Lumio can help source a match.</span><span style={{ color: "#6548E8", fontSize: 9, fontWeight: 850, marginTop: 10 }}>Create a vehicle request <i className="ti ti-arrow-right" /></span></button>
      </div></section>

      <p style={{ margin: 0, color: "#8A91A4", fontSize: 8, lineHeight: 1.5 }}>Vehicle specifications, prices, ranges, minimum deposit and delivery estimates are examples only. Confirm the grade, on road price, stock, collection location, wait time and order conditions with the dealer before paying a deposit.</p>
    </>}

    {step === "models" && <>
      <StepHeader eyebrow="Build journey · 1 of 4" title="Choose your model" subtitle="Compare starting prices, range and estimated delivery before customising your vehicle." onBack={() => setStep("home")} />
      <BrandFilters brands={brands} active={makeFilter} onChange={setMakeFilter} />
      <div className="build-model-grid" style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 12 }}>{visibleModels.map((model) => <ModelTile key={model.id} model={model} isMobile={isMobile} onSelect={() => startBuild(model)} cardStyle={baseCard} />)}
        <button onClick={() => (onFindVehicle ? onFindVehicle() : setRequestOpen(true))} style={{ ...baseCard, minHeight: 120, borderStyle: "dashed", padding: 16, display: "flex", gap: 12, alignItems: "center", textAlign: "left", cursor: "pointer" }}><span style={{ width: 39, height: 39, display: "grid", placeItems: "center", color: "#684BE4", background: "#F1EEFF", borderRadius: 12 }}><i className="ti ti-search" /></span><span><b style={{ color: "#2B3451", fontSize: 11 }}>Looking for another vehicle?</b><span style={{ display: "block", color: "#7C8498", fontSize: 9, marginTop: 4 }}>Request its make, model, series, year and specifications.</span></span><i className="ti ti-arrow-right" style={{ marginLeft: "auto", color: "#684BE4" }} /></button>
      </div>
    </>}

    {step === "configure" && selectedModel && <>
      <StepHeader eyebrow="Build journey · 2 of 4" title={`Make your ${selectedModel.name} yours`} subtitle="Choose the trim, exterior, interior and accessories. Anika updates your estimate as you go." onBack={() => setStep("models")} />
      <div className="build-main-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0,1.45fr) minmax(270px,.75fr)", alignItems: "start", gap: 14 }}>
        <div style={{ display: "grid", gap: 12 }}>
          <section style={{ ...baseCard, overflow: "hidden" }}><div style={{ padding: isMobile ? 13 : 17, background: "linear-gradient(145deg,#F7F5FF,#EDF4FA)", minHeight: isMobile ? 175 : 230, display: "grid", placeItems: "center", position: "relative" }}><span style={{ position: "absolute", left: 14, top: 14, background: "rgba(255,255,255,.88)", color: "#5F48D0", padding: "6px 9px", borderRadius: 99, fontSize: 8, fontWeight: 850 }}>{selectedModel.body}</span>{selectedModel.image ? <img src={selectedModel.image} alt={`${selectedModel.brand} ${selectedModel.name}`} style={{ width: "min(90%,560px)", maxHeight: isMobile ? 150 : 190, objectFit: "contain", mixBlendMode: "multiply" }} /> : <div style={{ textAlign: "center", color: "#6B58C7" }}><span style={{ width: 66, height: 66, margin: "0 auto 8px", display: "grid", placeItems: "center", borderRadius: 20, background: "rgba(255,255,255,.82)", boxShadow: "0 8px 24px rgba(54,56,105,.08)" }}>{selectedModel.logo ? <img src={selectedModel.logo} alt={`${selectedModel.brand} mark`} style={{ width: 42, height: 42, objectFit: "contain" }} /> : <i className="ti ti-car-suv" style={{ fontSize: 34 }} />}</span><b style={{ fontSize: 13 }}>{selectedModel.brand}</b><div style={{ color: "#78819A", fontSize: 9, marginTop: 3 }}>{selectedModel.name}</div></div>}</div><div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", padding: "12px 16px" }}><div><b style={{ color: "#222A47", fontSize: 14 }}>{selectedModel.brand} {selectedModel.name}</b><span style={{ display: "block", color: "#7D8599", fontSize: 9, marginTop: 3 }}>{selectedModel.range} · Delivery estimate {selectedModel.delivery}</span></div><button onClick={() => setStep("models")} style={{ ...quietButton, padding: "7px 9px" }}>Change model</button></div></section>

          <section style={{ ...baseCard, padding: isMobile ? 14 : 18 }}><ChoiceGroup title="Choose your grade" subtitle="Grade and drivetrain options change price and features. Confirm current availability with the dealer." options={selectedModel.variants} value={variant} onChange={setVariant} choiceStyle={choiceButton} price={price} /></section>
          <section style={{ ...baseCard, padding: isMobile ? 14 : 18 }}><ChoiceGroup title="Exterior colour" options={COLOURS.map((item) => ({ name: item.name, extra: item.extra, swatch: item.color }))} value={colour} onChange={setColour} choiceStyle={choiceButton} price={price} /></section>
          <section style={{ ...baseCard, padding: isMobile ? 14 : 18 }}><ChoiceGroup title="Wheels" options={WHEELS.map((item) => ({ name: item.name, extra: item.extra }))} value={wheels} onChange={setWheels} choiceStyle={choiceButton} price={price} /></section>
          <section style={{ ...baseCard, padding: isMobile ? 14 : 18 }}><ChoiceGroup title="Interior" options={INTERIORS.map((item) => ({ name: item.name, extra: item.extra }))} value={interior} onChange={setInterior} choiceStyle={choiceButton} price={price} /></section>
          <section style={{ ...baseCard, padding: isMobile ? 14 : 18 }}><h3 style={{ color: "#252D4A", fontSize: 12, margin: 0 }}>Accessories and aftermarket</h3><p style={{ color: "#7F879B", fontSize: 9, margin: "4px 0 11px" }}>Add practical dealer fitted extras to your build estimate.</p><div style={{ display: "grid", gap: 7 }}>{EXTRAS.map((extra) => <label key={extra.id} style={{ display: "flex", alignItems: "center", gap: 9, padding: 10, border: "1px solid #ECEEF4", borderRadius: 12, cursor: "pointer" }}><input type="checkbox" checked={extras.includes(extra.id)} onChange={() => setExtras((current) => current.includes(extra.id) ? current.filter((id) => id !== extra.id) : [...current, extra.id])} /><span style={{ color: "#755CE0", fontSize: 16 }}><i className={`ti ${extra.icon}`} /></span><span style={{ flex: 1 }}><b style={{ display: "block", color: "#37405B", fontSize: 9 }}>{extra.name}</b><span style={{ color: "#8A91A4", fontSize: 8 }}>{extra.description}</span></span><b style={{ color: "#505A75", fontSize: 9 }}>+{price(extra.price)}</b></label>)}</div></section>
        </div>
        <div>{estimator}<div className="build-sticky" style={{ ...baseCard, marginTop: 10, padding: 12, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}><button onClick={() => setStep("models")} style={quietButton}>Back</button><button onClick={() => setStep("finance")} style={primaryButton}>Continue to finance <i className="ti ti-arrow-right" /></button></div></div>
      </div>
    </>}

    {step === "finance" && selectedModel && <>
      <StepHeader eyebrow="Build journey · 3 of 4" title="Explore a finance estimate" subtitle="Adjust the deposit and term to see an indicative repayment for this configured vehicle." onBack={() => setStep("configure")} />
      <div className="build-main-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0,1.35fr) minmax(280px,.8fr)", gap: 14, alignItems: "start" }}>
        <section style={{ ...baseCard, padding: isMobile ? 15 : 20 }}><div style={{ display: "flex", gap: 12, alignItems: "center", paddingBottom: 15, borderBottom: "1px solid #ECEEF4" }}>{selectedModel.image ? <img src={selectedModel.image} alt={`${selectedModel.brand} ${selectedModel.name}`} style={{ width: 90, height: 58, objectFit: "contain", mixBlendMode: "multiply", background: "#F5F5FA", borderRadius: 12 }} /> : <span style={{ width: 58, height: 58, display: "grid", placeItems: "center", borderRadius: 12, background: "#F3F0FF", color: "#6648E7" }}>{selectedModel.logo ? <img src={selectedModel.logo} alt={`${selectedModel.brand} logo`} style={{ width: 42, height: 42, objectFit: "contain" }} /> : <i className="ti ti-car-suv" style={{ fontSize: 28 }} />}</span>}<div><span style={{ color: "#6548E8", fontSize: 8, fontWeight: 850, textTransform: "uppercase" }}>Your configuration</span><b style={{ display: "block", color: "#252D4A", fontSize: 12, marginTop: 3 }}>{selectedModel.brand} {selectedModel.name} · {variant}</b><span style={{ color: "#81899D", fontSize: 8 }}>{colour} · {wheels} · {interior}</span></div></div>
          <label style={{ display: "grid", gap: 6, marginTop: 16, color: "#58617A", fontSize: 9, fontWeight: 800 }}>Order deposit · minimum {price(selectedModel.minDeposit)}<span style={{ color: "#7F879B", fontSize: 8, fontWeight: 500 }}>Indicative minimum only. The dealer confirms the final amount; no payment is taken in this preview.</span><input type="number" min={selectedModel.minDeposit} step={500} value={deposit} onChange={(event) => setDeposit(Math.max(selectedModel.minDeposit, Number(event.target.value)))} style={inputStyle} /></label>
          <div style={{ marginTop: 15 }}><ChoiceGroup title="Loan term" options={[36,48,60,72].map((month) => ({ name: `${month} months`, extra: 0 }))} value={`${term} months`} onChange={(value) => setTerm(Number(value.split(" ")[0]))} choiceStyle={choiceButton} price={() => ""} /></div>
          <div style={{ marginTop: 15 }}><ChoiceGroup title="Balloon amount" subtitle="A balloon is a larger final payment at the end of the term." options={[0,10,20,30].map((value) => ({ name: `${value}%`, extra: 0 }))} value={`${balloon}%`} onChange={(value) => setBalloon(Number(value.replace("%", "")))} choiceStyle={choiceButton} price={() => ""} /></div>
          <label style={{ display: "grid", gap: 6, marginTop: 16, color: "#58617A", fontSize: 9, fontWeight: 800 }}>Preferred pickup or delivery<select value={deliveryLocation} onChange={(event) => setDeliveryLocation(event.target.value)} style={inputStyle}><option>Nearest pickup · Sydney NSW · confirm with dealer</option><option>Dealer collection · Sydney NSW · address after match</option><option>Home delivery · cost and eligibility to confirm</option></select><span style={{ color: "#7F879B", fontSize: 8, fontWeight: 500 }}>We’ll show the matched dealer’s exact address and map after the seller confirms availability.</span></label>
        </section>
        <div>{estimator}<div className="build-sticky" style={{ ...baseCard, marginTop: 10, padding: 12, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}><button onClick={() => setStep("configure")} style={quietButton}>Back</button><button onClick={() => setStep("review")} style={primaryButton}>Review build <i className="ti ti-arrow-right" /></button></div></div>
      </div>
    </>}

    {step === "review" && selectedModel && <>
      <StepHeader eyebrow="Build journey · 4 of 4" title="Review your vehicle build" subtitle="Check the vehicle, accessories, estimate and delivery preference before you send your order request." onBack={() => setStep("finance")} />
      <div className="build-main-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0,1.25fr) minmax(280px,.75fr)", gap: 14, alignItems: "start" }}><section style={{ ...baseCard, padding: isMobile ? 15 : 20 }}><div style={{ display: "flex", gap: 13, alignItems: "center", paddingBottom: 15, borderBottom: "1px solid #ECEEF4" }}>{selectedModel.image ? <img src={selectedModel.image} alt={`${selectedModel.brand} ${selectedModel.name}`} style={{ width: 115, height: 72, objectFit: "contain", mixBlendMode: "multiply", background: "#F5F5FA", borderRadius: 13 }} /> : <span style={{ width: 60, height: 60, display: "grid", placeItems: "center", borderRadius: 13, background: "#F3F0FF", color: "#6648E7" }}>{selectedModel.logo ? <img src={selectedModel.logo} alt={`${selectedModel.brand} logo`} style={{ width: 44, height: 44, objectFit: "contain" }} /> : <i className="ti ti-car-suv" style={{ fontSize: 30 }} />}</span>}<div><h3 style={{ fontSize: 14, margin: 0, color: "#222A47" }}>{selectedModel.brand} {selectedModel.name}</h3><span style={{ color: "#7D8599", fontSize: 9 }}>{variant} · {colour}</span></div></div><ReviewLine label="Body style" value={selectedModel.body} /><ReviewLine label="Powertrain" value={selectedModel.powertrain} /><ReviewLine label="Drivetrain" value={selectedModel.drive} /><ReviewLine label="Transmission" value={selectedModel.transmission} /><ReviewLine label="Seating" value={selectedModel.seats} /><ReviewLine label="Range / efficiency" value={selectedModel.efficiency} /><ReviewLine label="Wheels" value={wheels} /><ReviewLine label="Interior" value={interior} /><ReviewLine label="Accessories" value={EXTRAS.filter((extra) => extras.includes(extra.id)).map((extra) => extra.name).join(", ") || "None selected"} /><ReviewLine label="Indicative vehicle price" value={price(totalPrice)} strong /><ReviewLine label="Minimum order deposit" value={`${price(selectedModel.minDeposit)} · indicative`} /><ReviewLine label="Deposit selected" value={price(deposit)} /><ReviewLine label="Estimated weekly repayment" value={fmtW(weekly)} strong /><ReviewLine label="Delivery estimate" value={selectedModel.delivery} /><ReviewLine label="Preferred pickup" value={deliveryLocation} /><div className="hub-tip" style={{ marginTop: 14 }}>This is an order request. The dealer confirms the exact grade, vehicle specifications, on road price, stock, minimum deposit, pickup address and delivery timing before you pay or sign a contract. Your lender may need to reassess finance if the final price exceeds your approval.</div><div style={{ marginTop: 14, padding: 13, borderRadius: 13, border: "1px solid #E7E9F1", background: "#FBFBFE" }}>
        <b style={{ display: "flex", gap: 7, alignItems: "center", color: "#303956", fontSize: 10 }}><i className="ti ti-building-store" style={{ color: "#6648E7" }} />Send to an AutoPass dealer</b>
        {brandDealers.length ? <select aria-label="Dealer" value={chosenDealer?.id} onChange={(e) => setDealerId(e.target.value)} style={{ ...inputStyle, marginTop: 8 }}>{brandDealers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          : <p style={{ color: "#9A5B11", fontSize: 9, lineHeight: 1.5, margin: "7px 0 0" }}>No {selectedModel.brand} dealer is on AutoPass yet. Continue to send this build as a "Find me a vehicle" request to the dealers who are.</p>}
        <div style={{ marginTop: 10 }}><TradeInFields value={trade} onChange={setTrade} compact /></div>
      </div>
      <button onClick={() => void createOrder()} disabled={sending} style={{ ...primaryButton, marginTop: 16, width: "100%", padding: 13, opacity: sending ? 0.6 : 1 }}>{sending ? "Sending to the dealer…" : brandDealers.length ? <>Send order request to {chosenDealer?.name}. No payment taken <i className="ti ti-arrow-right" /></> : <>Continue to Find me a vehicle <i className="ti ti-arrow-right" /></>}</button></section><div>{estimator}</div></div>
    </>}

    {step === "submitted" && selectedModel && <section style={{ ...baseCard, maxWidth: 820, margin: "10px auto", padding: isMobile ? 19 : 26 }}><div style={{ display: "flex", gap: 13, alignItems: "center", paddingBottom: 17, borderBottom: "1px solid #ECEEF4" }}><span style={{ width: 48, height: 48, flexShrink: 0, display: "grid", placeItems: "center", borderRadius: 16, background: "#EAF8F2", color: "#0B8060", fontSize: 23 }}><i className="ti ti-circle-check" /></span><div><span style={{ color: "#0B8060", fontWeight: 850, fontSize: 8, textTransform: "uppercase", letterSpacing: ".1em" }}>{sentTo ? `Sent through AutoPass to ${sentTo.dealer}` : "Request saved"}</span><h2 style={{ color: "#202846", fontSize: 20, margin: "4px 0" }}>{selectedModel.brand} {selectedModel.name} order request</h2><p style={{ color: "#707A92", fontSize: 9, margin: 0 }}>Reference {activeOrders[0]?.id} · The dealer replies with an offer in My deals</p>{sentTo && onOpenDeal && <button onClick={() => onOpenDeal(sentTo.dealId)} style={{ ...primaryButton, marginTop: 9, padding: "8px 12px" }}>Track offers in My deals <i className="ti ti-arrow-right" /></button>}</div></div><div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 10, marginTop: 16 }}><div style={{ padding: 13, borderRadius: 13, background: "#F8F9FC", border: "1px solid #ECEEF4" }}><b style={{ display: "flex", gap: 7, alignItems: "center", color: "#303956", fontSize: 10 }}><i className="ti ti-map-pin" style={{ color: "#6648E7" }} /> Pickup and collection</b><p style={{ color: "#6F7890", fontSize: 9, lineHeight: 1.5, margin: "7px 0 0" }}>{deliveryLocation}. The exact dealership address, collection time and map will appear after the dealer confirms the vehicle.</p></div><div style={{ padding: 13, borderRadius: 13, background: "#F8F9FC", border: "1px solid #ECEEF4" }}><b style={{ display: "flex", gap: 7, alignItems: "center", color: "#303956", fontSize: 10 }}><i className="ti ti-user-circle" style={{ color: "#6648E7" }} /> Dealership contact</b><p style={{ color: "#6F7890", fontSize: 9, lineHeight: 1.5, margin: "7px 0 0" }}>A named sales contact, dealership phone and email will be added here when a partner accepts the request. Message the Lumio team through your dashboard for help in the meantime.</p></div></div><div style={{ marginTop: 11, padding: 12, borderRadius: 12, background: "#F3F0FF", color: "#595071", fontSize: 9, lineHeight: 1.5 }}><b style={{ color: "#4D3CB0" }}>Deposit and order status:</b> Your indicative minimum deposit is {price(selectedModel.minDeposit)}. No payment or binding order has been made in this preview. The dealer must confirm the deposit, final vehicle specifications, price and order terms before payment or contract signing.</div><div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 17 }}><button onClick={() => setStep("home")} style={quietButton}>View build requests</button><button onClick={() => { setMakeFilter("All makes"); setStep("models"); }} style={primaryButton}>Build another vehicle</button></div></section>}

    {requestSent && <section style={{ ...baseCard, padding: 14, display: "flex", gap: 10, alignItems: "center", background: "#F3F0FF", borderColor: "#E4DEFF" }}><i className="ti ti-circle-check" style={{ color: "#6548E8", fontSize: 18 }} /><span style={{ flex: 1, color: "#3E4864", fontSize: 9 }}><b>Your vehicle search request has been added.</b> The full service will show dealer and broker responses here.</span><button style={{ ...quietButton, padding: "6px 9px" }} onClick={() => setRequestSent(false)}>Dismiss</button></section>}

    {requestOpen && <div role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setRequestOpen(false); }} style={{ position: "fixed", inset: 0, zIndex: 250, background: "rgba(18,24,47,.52)", display: "grid", placeItems: "center", padding: 14 }}><form onSubmit={submitRequest} style={{ width: "min(580px,100%)", maxHeight: "90vh", overflow: "auto", background: "#fff", borderRadius: 20, padding: isMobile ? 17 : 22, boxShadow: "0 28px 80px #12183140" }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}><div><span style={{ color: "#6548E8", fontSize: 8, fontWeight: 850, textTransform: "uppercase", letterSpacing: ".1em" }}>Vehicle sourcing request</span><h2 style={{ color: "#202846", fontSize: 19, margin: "5px 0" }}>Tell us exactly what you want</h2><p style={{ color: "#737C93", fontSize: 9, lineHeight: 1.5, margin: 0 }}>Dealers and Lumio brokers can use these details to find suitable vehicles for you.</p></div><button type="button" onClick={() => setRequestOpen(false)} style={quietButton}><i className="ti ti-x" /></button></div><div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 10, marginTop: 15 }}>
      <Field label="Make" required><input required value={request.make} onChange={(e) => setRequest({ ...request, make: e.target.value })} placeholder="Toyota" /></Field><Field label="Model" required><input required value={request.model} onChange={(e) => setRequest({ ...request, model: e.target.value })} placeholder="RAV4" /></Field><Field label="Series or grade"><input value={request.series} onChange={(e) => setRequest({ ...request, series: e.target.value })} placeholder="Cruiser Hybrid" /></Field><Field label="Year"><input value={request.year} onChange={(e) => setRequest({ ...request, year: e.target.value })} placeholder="2025 or newer" /></Field><Field label="Key specifications" wide><input value={request.spec} onChange={(e) => setRequest({ ...request, spec: e.target.value })} placeholder="Hybrid, AWD, colour, interior, options, body style" /></Field><Field label="Budget"><input value={request.budget} onChange={(e) => setRequest({ ...request, budget: e.target.value })} placeholder="Maximum on road price" /></Field><Field label="Preferred location"><input value={request.location} onChange={(e) => setRequest({ ...request, location: e.target.value })} /></Field></div><div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 15 }}><button type="button" onClick={() => setRequestOpen(false)} style={quietButton}>Cancel</button><button type="submit" style={primaryButton}>Send vehicle request <i className="ti ti-arrow-right" /></button></div></form></div>}
    {toast && <div role="status" style={{ position: "fixed", right: 20, bottom: 20, zIndex: 300, padding: "12px 15px", borderRadius: 12, background: "#202846", color: "white", boxShadow: "0 12px 30px #12183140", fontSize: 10 }}>{toast}</div>}
  </div>;
}

function SectionHeading({ title, subtitle, small }: { title: string; subtitle: string; small?: boolean }) {
  return <div style={{ marginBottom: small ? 6 : 11 }}><h3 style={{ margin: 0, color: "#222A47", fontSize: small ? 12 : 15, letterSpacing: "-.02em" }}>{title}</h3><p style={{ color: "#7B8398", fontSize: 9, lineHeight: 1.5, margin: "4px 0 0" }}>{subtitle}</p></div>;
}

function StepHeader({ eyebrow, title, subtitle, onBack }: { eyebrow: string; title: string; subtitle: string; onBack: () => void }) {
  return <div style={{ display: "flex", gap: 12, alignItems: "flex-start", justifyContent: "space-between" }}><div><span style={{ color: "#684BE4", fontSize: 8, fontWeight: 850, textTransform: "uppercase", letterSpacing: ".1em" }}>{eyebrow}</span><h2 style={{ color: "#202846", fontSize: 21, letterSpacing: "-.035em", margin: "4px 0" }}>{title}</h2><p style={{ color: "#727B92", fontSize: 10, lineHeight: 1.5, margin: 0 }}>{subtitle}</p></div><button onClick={onBack} style={{ border: "1px solid #E1E4EE", background: "#fff", color: "#58617A", borderRadius: 10, padding: "8px 10px", fontSize: 9, fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap" }}><i className="ti ti-arrow-left" /> Back</button></div>;
}

function BrandFilters({ brands, active, onChange }: { brands: string[]; active: string; onChange: (brand: string) => void }) {
  return <div aria-label="Filter by vehicle make" style={{ display: "flex", gap: 7, overflowX: "auto", padding: "2px 1px 5px", scrollbarWidth: "thin" }}>
    {["All makes", ...brands].map((brand) => <button key={brand} type="button" aria-pressed={active === brand} onClick={() => onChange(brand)} style={{ flexShrink: 0, border: `1px solid ${active === brand ? "#7459EB" : "#E4E6EE"}`, background: active === brand ? "#F1EEFF" : "#fff", color: active === brand ? "#6247D6" : "#616B83", borderRadius: 999, padding: "7px 11px", fontSize: 9, fontWeight: 800, cursor: "pointer" }}>{brand}</button>)}
  </div>;
}

function ModelTile({ model, isMobile, onSelect, cardStyle }: { model: CarModel; isMobile: boolean; onSelect: () => void; cardStyle: CSSProperties }) {
  return <article className="build-model" style={{ ...cardStyle, overflow: "hidden", transition: "all .2s" }}>
    <div style={{ minHeight: isMobile ? 112 : 126, background: "linear-gradient(145deg,#F7F5FF,#EDF4FA)", display: "grid", placeItems: "center", padding: 12, position: "relative" }}>
      <span style={{ position: "absolute", left: 11, top: 10, borderRadius: 99, padding: "5px 8px", background: "rgba(255,255,255,.9)", color: "#6247D6", fontSize: 8, fontWeight: 850 }}>{model.badge}</span>
      {model.image ? <img src={model.image} alt={`${model.brand} ${model.name}`} style={{ width: "90%", height: isMobile ? 94 : 108, objectFit: "contain", mixBlendMode: "multiply" }} /> : <div style={{ textAlign: "center", color: "#614EC8" }}>{model.logo ? <img src={model.logo} alt={`${model.brand} logo`} style={{ width: 55, height: 45, objectFit: "contain", display: "block", margin: "0 auto 3px" }} /> : <i className="ti ti-car-suv" aria-hidden="true" style={{ display: "block", fontSize: 39, marginBottom: 2 }} />}<b style={{ fontSize: 12 }}>{model.brand}</b></div>}
    </div>
    <div style={{ padding: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 7 }}><div><span style={{ color: "#778198", fontSize: 8, fontWeight: 800 }}>{model.brand}</span><h3 style={{ color: "#202846", fontSize: 13, margin: "2px 0 0" }}>{model.name}</h3></div><span style={{ color: "#4F5B76", fontSize: 11, fontWeight: 850, textAlign: "right" }}>From {model.from.toLocaleString("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 })}<small style={{ display: "block", color: "#8A91A4", fontSize: 7, fontWeight: 500 }}>indicative price</small></span></div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "7px 9px", marginTop: 11, padding: "10px 0", borderTop: "1px solid #EEF0F4", borderBottom: "1px solid #EEF0F4" }}>
        {[ ["ti-car-suv", model.body], ["ti-bolt", model.powertrain], ["ti-steering-wheel", model.drive], ["ti-settings", model.transmission], ["ti-users", model.seats], ["ti-gauge", model.efficiency] ].map(([icon, value]) => <span key={value} style={{ display: "flex", alignItems: "flex-start", gap: 5, color: "#6E7890", fontSize: 8, lineHeight: 1.35 }}><i className={`ti ${icon}`} aria-hidden="true" style={{ color: "#725AE0", fontSize: 11, flexShrink: 0 }} />{value}</span>)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7, marginTop: 9 }}><div><span style={{ color: "#9097A8", fontSize: 7, textTransform: "uppercase", fontWeight: 800 }}>Minimum order deposit</span><b style={{ display: "block", color: "#3E4965", fontSize: 9, marginTop: 3 }}>${model.minDeposit.toLocaleString("en-AU")}<small style={{ color: "#9097A8", fontWeight: 500 }}> · indicative</small></b></div><div><span style={{ color: "#9097A8", fontSize: 7, textTransform: "uppercase", fontWeight: 800 }}>Nearest pickup</span><b style={{ display: "block", color: "#3E4965", fontSize: 8, marginTop: 3, lineHeight: 1.35 }}>{model.pickup}</b></div></div>
      <div style={{ display: "flex", gap: 9, color: "#80889C", fontSize: 8, marginTop: 8, flexWrap: "wrap" }}><span><i className="ti ti-clock" aria-hidden="true" /> {model.delivery}</span><span><i className="ti ti-users" aria-hidden="true" /> {model.seats}</span></div>
      <button onClick={onSelect} style={{ width: "100%", border: 0, borderRadius: 10, marginTop: 12, padding: 10, background: "#F1EEFF", color: "#6247D6", fontSize: 10, fontWeight: 850, cursor: "pointer" }}>Build this vehicle <i className="ti ti-arrow-right" /></button>
    </div>
  </article>;
}

function ChoiceGroup({ title, subtitle, options, value, onChange, choiceStyle, price }: { title: string; subtitle?: string; options: { name: string; extra: number; note?: string; swatch?: string }[]; value: string; onChange: (value: string) => void; choiceStyle: (active: boolean) => CSSProperties; price: (value: number) => string }) {
  return <div><h3 style={{ color: "#252D4A", fontSize: 12, margin: 0 }}>{title}</h3>{subtitle && <p style={{ color: "#80889C", fontSize: 8, margin: "4px 0 9px" }}>{subtitle}</p>}<div className="build-facts" style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 7, marginTop: 9 }}>{options.map((option) => { const active = value === option.name; return <button className="build-choice" key={option.name} onClick={() => onChange(option.name)} style={choiceStyle(active)}><span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 5 }}><b style={{ fontSize: 9 }}>{option.swatch && <i style={{ display: "inline-block", width: 11, height: 11, borderRadius: 99, verticalAlign: "-2px", marginRight: 5, background: option.swatch, border: "1px solid #CCD0DA" }} />}{option.name}</b>{active && <i className="ti ti-circle-check" style={{ color: "#684BE4" }} />}</span><span style={{ display: "block", color: "#858DA1", fontSize: 8, marginTop: 5 }}>{option.extra > 0 ? `+${price(option.extra)}` : "Included"}{option.note ? ` · ${option.note}` : ""}</span></button>; })}</div></div>;
}

function Summary({ label, value }: { label: string; value: string }) {
  return <div style={{ padding: 8, borderRadius: 10, background: "#F8F9FB" }}><span style={{ display: "block", color: "#8A91A4", fontSize: 7, textTransform: "uppercase", letterSpacing: ".05em" }}>{label}</span><b style={{ display: "block", color: "#333D5A", fontSize: 9, marginTop: 3 }}>{value}</b></div>;
}

function ReviewLine({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div style={{ display: "flex", justifyContent: "space-between", gap: 9, borderBottom: "1px solid #EEF0F4", padding: "9px 0", color: strong ? "#252D4A" : "#737C93", fontSize: 9, fontWeight: strong ? 850 : 500 }}><span>{label}</span><span style={{ textAlign: "right", maxWidth: "65%" }}>{value}</span></div>;
}

function OrderCard({ order }: { order: BuildOrder }) {
  return <div style={{ marginTop: 8, padding: 13, border: "1px solid #E7E9F1", borderRadius: 14, background: "#fff" }}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}><span><b style={{ display: "block", color: "#303956", fontSize: 10 }}>{order.brand} {order.model} · {order.variant}</b><span style={{ color: "#8790A4", fontSize: 8 }}>{order.id} · {order.status} · {order.delivery}</span></span><span style={{ color: "#694BE0", background: "#F1EEFF", borderRadius: 99, padding: "5px 8px", fontSize: 8, fontWeight: 850 }}>Dealer matching</span></div><div style={{ display: "flex", gap: 15, flexWrap: "wrap", marginTop: 10, paddingTop: 9, borderTop: "1px solid #EEF0F4", color: "#68728A", fontSize: 8 }}><span><i className="ti ti-cash" style={{ color: "#694BE0" }} /> Est. {order.total.toLocaleString("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 })} · {fmtW(order.weekly)}</span><span><i className="ti ti-map-pin" style={{ color: "#694BE0" }} /> {order.pickup}</span><span><i className="ti ti-wallet" style={{ color: "#694BE0" }} /> Indicative minimum deposit ${order.minDeposit.toLocaleString("en-AU")}</span><span><i className="ti ti-user-circle" style={{ color: "#694BE0" }} /> Dealer contact details after acceptance</span></div></div>;
}

function Field({ label, children, required, wide }: { label: string; children: ReactNode; required?: boolean; wide?: boolean }) {
  return <label style={{ display: "grid", gap: 5, gridColumn: wide ? "1 / -1" : undefined, color: "#58617A", fontSize: 9, fontWeight: 800 }}>{label}{required ? " *" : ""}{children}</label>;
}

const inputStyle: CSSProperties = { width: "100%", boxSizing: "border-box", border: "1px solid #DFE3EE", borderRadius: 10, padding: "10px 11px", background: "#fff", color: "#222B48", font: "inherit", fontWeight: 500, fontSize: 10, outlineColor: "#7659EA" };
