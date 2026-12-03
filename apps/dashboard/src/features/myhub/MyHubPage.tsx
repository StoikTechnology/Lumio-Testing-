import { useMemo, useState } from "react";
import { C } from "@/shared/constants/theme";
import { useMemberIdentity } from "@/shared/member/MemberContext";

type TabId = "overview" | "learn" | "news" | "media" | "anika" | "rewards" | "community";
type ContentItem = { kind: string; title: string; description: string; duration: string; icon: string; color: string; tag?: string; channel?: string; url?: string };

const learnItems: ContentItem[] = [
  { kind: "Guide", title: "How vehicle finance works", description: "Understand the journey from comparing options to settlement and your first repayment.", duration: "5 min read", icon: "ti-car", color: "#6D4AFF", tag: "Popular" },
  { kind: "Credit basics", title: "What shapes your credit score?", description: "Learn how credit enquiries, repayment history and credit limits can affect a score.", duration: "8 min read", icon: "ti-chart-bar", color: "#2878D0", tag: "Updated" },
  { kind: "Money skills", title: "Build a buffer that works for you", description: "A practical way to plan for bills, surprises and your next goal.", duration: "6 min read", icon: "ti-pig-money", color: "#0B8C70" },
  { kind: "First home", title: "Your first home buying checklist", description: "Key costs and questions to understand before you start comparing home loans.", duration: "12 min read", icon: "ti-home", color: "#B56C16", tag: "New" },
  { kind: "Anika explains", title: "A simple guide to borrowing power", description: "See how income, living costs and existing repayments can shape an estimate.", duration: "4 min watch", icon: "ti-player-play", color: "#D64B61", tag: "Video" },
  { kind: "News", title: "What to know before refinancing", description: "Questions to ask about fees, loan features and the total cost of switching.", duration: "5 min read", icon: "ti-news", color: "#7550B8" },
];

const newsItems: ContentItem[] = [
  { kind: "RBA update", title: "Cash rate rises to 4.85%", description: "The Reserve Bank raised the cash rate by 0.25 percentage points in November. Understand what a rate change may mean for repayments and borrowing costs.", duration: "3 Nov 2026", icon: "ti-building-bank", color: "#6246DA", tag: "Rates", channel: "Reserve Bank of Australia", url: "https://www.rba.gov.au/statistics/cash-rate/" },
  { kind: "Property insight", title: "Dwelling approvals lift in September", description: "Total dwelling approvals rose 5.1% to 17,948. House approvals moved differently, so the headline figure is only one part of the housing picture.", duration: "2 Nov 2026", icon: "ti-home-stats", color: "#0B8C70", tag: "Housing", channel: "Australian Bureau of Statistics", url: "https://www.abs.gov.au/media-centre/media-releases/total-dwelling-approvals-rise-51-september" },
  { kind: "Vehicle insight", title: "New vehicle sales grow in October", description: "The October market was 6.79% higher than a year earlier. Compare vehicle availability, running costs and finance options before choosing a car.", duration: "5 Nov 2026", icon: "ti-car", color: "#2878D0", tag: "Automotive", channel: "Australian Automotive Dealer Association", url: "https://www.aada.asn.au/october-2026-new-vehicle-sales/" },
  { kind: "Economic update", title: "Annual inflation reaches 4.3%", description: "CPI rose 4.3% in the year to September. Inflation can affect household budgets and monetary policy; it does not predict an individual loan rate.", duration: "28 Oct 2026", icon: "ti-chart-line", color: "#B56C16", tag: "Economy", channel: "Australian Bureau of Statistics", url: "https://www.abs.gov.au/statistics/economy/price-indexes-and-inflation/consumer-price-index-australia/latest-release" },
];

const shortItems: ContentItem[] = [
  { kind: "Lumio Short", title: "What a cash rate change can mean", description: "A quick guide to how lender rates, variable repayments and your household budget can be affected by a cash rate move.", duration: "60 sec", icon: "ti-building-bank", color: "#D9D0FF", tag: "Rates" },
  { kind: "Lumio Short", title: "Compare the whole loan cost", description: "Look beyond the headline rate. Check fees, repayment frequency, loan term and the total amount payable.", duration: "45 sec", icon: "ti-scale", color: "#B8F1DD", tag: "Borrowing" },
  { kind: "Lumio Short", title: "Make room for the unexpected", description: "A simple way to plan for regular bills and build a buffer before taking on a new commitment.", duration: "55 sec", icon: "ti-pig-money", color: "#FFE0B9", tag: "Money habits" },
  { kind: "Lumio Short", title: "Three checks before choosing a car", description: "Compare the vehicle price, running costs and finance terms together before making a decision.", duration: "50 sec", icon: "ti-car", color: "#C8E2FF", tag: "Vehicles" },
];

const strategyItems: ContentItem[] = [
  { kind: "Money strategy", title: "Plan a repayment buffer", description: "Map your regular income and commitments, then decide what amount you can set aside for unexpected costs.", duration: "Build your plan", icon: "ti-shield-dollar", color: "#0B8C70" },
  { kind: "Money strategy", title: "Compare the total cost", description: "Review rate, fees, term and repayment frequency together so you can compare like for like.", duration: "Use the checklist", icon: "ti-scale", color: "#6246DA" },
  { kind: "Money strategy", title: "Get application ready", description: "Check your details, income evidence and existing commitments before you submit an application.", duration: "View preparation guide", icon: "ti-clipboard-check", color: "#2878D0" },
];

const mediaItems: ContentItem[] = [
  { kind: "Podcast", title: "Lumio Money Talks", description: "Real conversations about borrowing, money habits and the choices behind a big purchase.", duration: "42 min · Episode 14", icon: "ti-microphone-2", color: "#6D4AFF", channel: "Spotify" },
  { kind: "Podcast", title: "Money, made clearer", description: "A short series on credit scores, loan terms and asking better questions.", duration: "18 min · Episode 3", icon: "ti-headphones", color: "#12805C", channel: "Apple Podcasts" },
  { kind: "Video blog", title: "Borrowing power, without the jargon", description: "Sarah walks through the numbers that can affect an estimate and what to check next.", duration: "11 min", icon: "ti-player-play", color: "#D74C5B", channel: "YouTube" },
  { kind: "Tips & tricks", title: "Three ways to make repayments easier to manage", description: "Simple steps to understand your repayment schedule and keep your budget on track.", duration: "3 min · Lumio tips", icon: "ti-bulb", color: "#C47A16", channel: "Lumio" },
];

const toolItems = [
  { title: "Borrowing power guide", description: "Explore how income, living costs and existing repayments influence an estimate.", icon: "ti-chart-dots-3", tone: "violet", action: "Explore my estimate" },
  { title: "Repayment planner", description: "Adjust an example amount, term and rate to compare repayment scenarios.", icon: "ti-calendar-dollar", tone: "blue", action: "Plan repayments" },
  { title: "Loan comparison checklist", description: "Compare fees, features and total cost alongside the rate.", icon: "ti-scale", tone: "mint", action: "Open checklist" },
];

const mediaProviders = [
  { name: "Spotify", icon: "ti-brand-spotify", color: "#1DB954" },
  { name: "Apple Podcasts", icon: "ti-brand-apple", color: "#A647D8" },
  { name: "YouTube", icon: "ti-brand-youtube", color: "#FF3333" },
  { name: "All media", icon: "ti-playlist", color: "#6D4AFF" },
];

const rewardExamples = [
  { name: "Woolworths gift card", points: "1,000 pts", value: "$10 example", icon: "ti-shopping-bag", color: "#178649" },
  { name: "Fuel credit", points: "2,500 pts", value: "$25 example", icon: "ti-gas-station", color: "#246CC8" },
  { name: "Movie night", points: "3,000 pts", value: "$30 example", icon: "ti-movie", color: "#AF5B28" },
];

const tabs: { id: TabId; label: string; icon: string }[] = [
  { id: "overview", label: "For you", icon: "ti-sparkles" },
  { id: "learn", label: "Learn", icon: "ti-book-2" },
  { id: "news", label: "News & insights", icon: "ti-news" },
  { id: "media", label: "Listen & watch", icon: "ti-player-play" },
  { id: "anika", label: "Anika & tools", icon: "ti-message-chatbot" },
  { id: "rewards", label: "Rewards", icon: "ti-gift" },
  { id: "community", label: "Community", icon: "ti-users" },
];

export default function MyHubPage() {
  const identity = useMemberIdentity();

  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [search, setSearch] = useState("");
  const [mediaFilter, setMediaFilter] = useState("All media");
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  const [toast, setToast] = useState("");
  const [detail, setDetail] = useState<ContentItem | null>(null);
  const [points, setPoints] = useState(1840);
  const filteredLearn = useMemo(() => learnItems.filter((item) => `${item.title} ${item.description} ${item.kind}`.toLowerCase().includes(search.toLowerCase())), [search]);
  const filteredNews = useMemo(() => newsItems.filter((item) => `${item.title} ${item.description} ${item.kind} ${item.channel}`.toLowerCase().includes(search.toLowerCase())), [search]);
  const filteredMedia = useMemo(() => mediaItems.filter((item) => (mediaFilter === "All media" || item.channel === mediaFilter) && `${item.title} ${item.description} ${item.kind}`.toLowerCase().includes(search.toLowerCase())), [mediaFilter, search]);

  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2800);
  };
  const askAnika = () => {
    const prompt = question.trim();
    if (!prompt) return;
    setAsked(prompt);
    setQuestion("");
  };
  const copyReferral = async () => {
    try {
      await navigator.clipboard.writeText(`https://lumiofinance.com.au/referral/${identity.memberId}`);
      notify("Your sample referral link has been copied.");
    } catch {
      notify(`Referral code: ${identity.memberId}`);
    }
  };

  const card: React.CSSProperties = { background: "#fff", border: "1px solid #E8EAF2", borderRadius: 19, boxShadow: "0 8px 24px rgba(28,36,73,.045)" };
  const button: React.CSSProperties = { border: "1px solid #E5E7EF", background: "#fff", borderRadius: 11, padding: "9px 12px", fontSize: 12, fontWeight: 700, color: "#3C4563", cursor: "pointer" };
  const primary: React.CSSProperties = { ...button, color: "#fff", borderColor: "#6548E8", background: "linear-gradient(135deg,#6B4BE8,#4D70E8)", boxShadow: "0 6px 16px rgba(101,72,232,.2)" };

  const contentCard = (item: ContentItem, compact = false) => <button className="hub-content-card" key={`${item.kind}-${item.title}`} onClick={() => setDetail(item)} style={{ ...card, width: "100%", textAlign: "left", padding: compact ? 16 : 19, cursor: "pointer", display: "flex", gap: 13, alignItems: "flex-start", transition: "transform .18s, box-shadow .18s" }}>
    <span style={{ width: 42, height: 42, borderRadius: 14, display: "grid", placeItems: "center", flexShrink: 0, background: `${item.color}12`, color: item.color }}><i className={`ti ${item.icon}`} style={{ fontSize: 20 }} /></span>
    <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><span className="hub-eyebrow" style={{ color: item.color }}>{item.kind}</span>{item.tag && <span className="hub-tag">{item.tag}</span>}</span><strong className="hub-card-title">{item.title}</strong><span className="hub-card-desc">{item.description}</span><span className="hub-meta"><i className="ti ti-clock" /> {item.duration}{item.channel ? ` · ${item.channel}` : ""}</span></span>
    <i className="ti ti-arrow-up-right hub-arrow" />
  </button>;

  const shortCard = (item: ContentItem, index: number) => {
    const palettes = ["linear-gradient(145deg,#151B45,#6246DA 68%,#9A75F5)", "linear-gradient(145deg,#092D46,#148C80 68%,#7BD7B9)", "linear-gradient(145deg,#482A5A,#B56C16 70%,#F0B35D)", "linear-gradient(145deg,#142C56,#2878D0 68%,#82C5F4)"];
    return <button key={item.title} onClick={() => setDetail(item)} className="hub-short-card" style={{ background: palettes[index % palettes.length] }} aria-label={`Open ${item.title}, ${item.duration}`}><span className="hub-short-orbit" /><span className="hub-short-top"><span>{item.tag}</span><span><i className="ti ti-player-play-filled" /> {item.duration}</span></span><span className="hub-short-icon"><i className={`ti ${item.icon}`} /></span><span className="hub-short-copy"><span className="hub-short-kicker">LUMIO IN A MINUTE</span><strong>{item.title}</strong><span className="hub-short-watch"><i className="ti ti-player-play-filled" /> Watch short</span></span></button>;
  };

  return <main className="myhub-page">
    <style>{`
      .myhub-page{--hub-ink:#19213D;--hub-muted:#68718B;--hub-line:#E8EAF2;--hub-purple:#6548E8;color:var(--hub-ink);display:grid;gap:18px;padding:4px 2px 30px;font-family:inherit}
      .hub-hero{position:relative;overflow:hidden;border-radius:24px;padding:26px 28px;color:white;background:radial-gradient(circle at 88% 18%,rgba(152,129,255,.42),transparent 28%),linear-gradient(118deg,#171D43 0%,#282B66 48%,#5946B3 100%);box-shadow:0 18px 44px rgba(40,43,102,.2)}
      .hub-hero:after{content:"";position:absolute;width:260px;height:260px;border:1px solid rgba(255,255,255,.1);border-radius:50%;right:18%;top:-180px;box-shadow:0 0 0 34px rgba(255,255,255,.035),0 0 0 70px rgba(255,255,255,.025)}
      .hub-kicker{font-size:10px;text-transform:uppercase;letter-spacing:.14em;color:#C9C1FF;font-weight:800}.hub-title{font-size:clamp(25px,3vw,36px);line-height:1.12;letter-spacing:-.045em;margin:8px 0 9px;color:#fff}.hub-lede{color:rgba(255,255,255,.76);font-size:13px;line-height:1.55;max-width:540px}
      .hub-stat{min-width:100px;padding:0 16px;border-left:1px solid rgba(255,255,255,.2)}.hub-stat:first-child{border-left:0}.hub-stat strong{display:block;font-size:18px;color:white}.hub-stat span{font-size:10px;color:rgba(255,255,255,.66)}
      .hub-nav{display:flex;gap:5px;padding:6px;background:white;border:1px solid var(--hub-line);border-radius:15px;overflow:auto;box-shadow:0 4px 14px rgba(28,36,73,.035)}.hub-nav button{display:inline-flex;align-items:center;justify-content:center;gap:7px;white-space:nowrap;flex:1;border:0;background:transparent;color:#626C87;border-radius:11px;padding:10px 13px;font:inherit;font-size:11px;font-weight:700;cursor:pointer}.hub-nav button.active{background:#F0EDFF;color:#5F43DA;box-shadow:inset 0 0 0 1px #DED7FF}.hub-section-head{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;margin:2px 0 11px}.hub-section-head h2{font-size:19px;letter-spacing:-.03em;margin:0;color:#202846}.hub-section-head p{margin:4px 0 0;color:var(--hub-muted);font-size:11px;line-height:1.5}.hub-eyebrow{display:block;font-size:9px;font-weight:800;letter-spacing:.1em;text-transform:uppercase}.hub-content-card{font:inherit;color:inherit}.hub-content-card:hover{transform:translateY(-2px);box-shadow:0 14px 32px rgba(28,36,73,.1)!important}.hub-card-title{display:block;margin-top:7px;font-size:13px;line-height:1.35;letter-spacing:-.01em}.hub-card-desc{display:block;margin-top:5px;color:var(--hub-muted);font-size:11px;line-height:1.5}.hub-meta{display:flex;align-items:center;gap:4px;margin-top:10px;color:#8990A5;font-size:9px}.hub-meta i{font-size:12px}.hub-tag{border-radius:99px;padding:3px 7px;background:#F1EEFF;color:#6548E8;font-size:8px;font-weight:800}.hub-arrow{color:#8B91A4;margin-top:3px}.hub-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:11px}.hub-promo{background:linear-gradient(120deg,#F0EDFF,#F5F8FF);border:1px solid #E2DCFF;border-radius:19px;padding:19px}.hub-pill{display:inline-flex;align-items:center;gap:6px;border-radius:99px;padding:6px 9px;background:#fff;color:#6246DA;font-size:9px;font-weight:800;border:1px solid #E5E0FF}.hub-provider{display:inline-flex;align-items:center;gap:7px;padding:9px 12px;border-radius:11px;background:#fff;border:1px solid #E6E8EF;color:#434B66;font-size:10px;font-weight:750;cursor:pointer}.hub-input{border:1px solid #DFE3EE;background:#fff;border-radius:11px;padding:11px 12px;font:inherit;font-size:12px;color:#202846;outline-color:#7862EE}.hub-tip{border-left:3px solid #7357EB;background:#F8F7FF;padding:12px 14px;border-radius:0 12px 12px 0;color:#535C77;font-size:11px;line-height:1.5}
      .hub-two-col{grid-template-columns:minmax(0,1.4fr) minmax(260px,.8fr)}
      .hub-short-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:11px}.hub-short-card{position:relative;isolation:isolate;display:flex;flex-direction:column;justify-content:space-between;min-height:230px;overflow:hidden;padding:15px;border:1px solid rgba(255,255,255,.34);border-radius:19px;color:white;text-align:left;box-shadow:0 12px 26px rgba(32,37,80,.14);cursor:pointer;transition:transform .18s,box-shadow .18s}.hub-short-card:hover{transform:translateY(-3px);box-shadow:0 18px 34px rgba(32,37,80,.2)}.hub-short-orbit{position:absolute;z-index:-1;width:165px;height:165px;right:-53px;top:34px;border:1px solid rgba(255,255,255,.24);border-radius:50%;box-shadow:0 0 0 18px rgba(255,255,255,.045),0 0 0 38px rgba(255,255,255,.035);animation:hubOrbit 8s linear infinite}.hub-short-top{display:flex;justify-content:space-between;gap:6px;font-size:8px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:rgba(255,255,255,.8)}.hub-short-top span:last-child{display:flex;align-items:center;gap:4px}.hub-short-icon{display:grid;place-items:center;width:54px;height:54px;border:1px solid rgba(255,255,255,.28);border-radius:18px;background:rgba(255,255,255,.13);color:white;font-size:26px;backdrop-filter:blur(10px);box-shadow:inset 0 1px rgba(255,255,255,.18)}.hub-short-copy{display:grid;gap:7px}.hub-short-kicker{font-size:7px;font-weight:800;letter-spacing:.12em;color:rgba(255,255,255,.68)}.hub-short-copy strong{max-width:220px;font-size:15px;line-height:1.22;letter-spacing:-.02em}.hub-short-watch{display:flex;align-items:center;gap:5px;font-size:9px;font-weight:750;color:#fff}.hub-news-layout{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);gap:11px}.hub-feature-news{position:relative;display:flex;justify-content:space-between;gap:14px;min-height:206px;overflow:hidden;padding:20px;border:1px solid #DED9F7;border-radius:19px;background:radial-gradient(circle at 88% 15%,rgba(141,111,255,.2),transparent 30%),linear-gradient(135deg,#F8F7FF,#fff 70%);color:var(--hub-ink);text-align:left;font:inherit;cursor:pointer}.hub-feature-news-copy{position:relative;z-index:1;max-width:390px}.hub-feature-news-stat{display:grid;place-items:center;width:98px;height:98px;flex:0 0 98px;margin:auto 4px auto 0;border:1px solid #D8D0FA;border-radius:28px;background:linear-gradient(145deg,#fff,#F1EDFF);color:#5F43DA;box-shadow:0 13px 28px rgba(79,58,168,.12);transform:rotate(3deg)}.hub-feature-news-stat strong{font:800 21px/1 'Sora',sans-serif;letter-spacing:-.04em}.hub-feature-news-stat span{font-size:8px;font-weight:800;letter-spacing:.08em;text-transform:uppercase}.hub-news-list{display:grid;gap:8px}.hub-strategy-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:11px}@keyframes hubOrbit{0%{transform:rotate(0deg)}100%{transform:rotate(360deg)}}
      @media(prefers-reduced-motion:reduce){.hub-short-orbit{animation:none}.hub-short-card{transition:none}.hub-short-card:hover{transform:none}}
      @media(max-width:950px){.hub-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.hub-two-col{grid-template-columns:repeat(2,minmax(0,1fr))}.hub-stat{min-width:auto;padding:0 10px}.hub-short-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.hub-news-layout{grid-template-columns:1fr}.hub-news-list{grid-template-columns:repeat(3,minmax(0,1fr))}.hub-strategy-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:640px){.myhub-page{gap:13px}.hub-hero{padding:21px 18px}.hub-hero-bottom{align-items:flex-start!important;flex-direction:column}.hub-stats{width:100%;justify-content:space-between}.hub-stat{padding:0 9px}.hub-stat:first-child{padding-left:0}.hub-stat strong{font-size:15px}.hub-grid{grid-template-columns:1fr}.hub-two-col{grid-template-columns:1fr}.hub-nav{gap:2px}.hub-nav button{padding:9px 10px}.hub-nav button span{display:none}.hub-section-head{align-items:flex-start;flex-direction:column}.hub-media-filter{overflow:auto;max-width:100%;padding-bottom:2px}.hub-short-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.hub-short-card{min-height:204px;padding:12px}.hub-short-copy strong{font-size:12px}.hub-news-list,.hub-strategy-grid{grid-template-columns:1fr}.hub-feature-news{min-height:180px;padding:16px}.hub-feature-news-stat{width:78px;height:78px;flex-basis:78px;border-radius:22px}.hub-feature-news-stat strong{font-size:18px}}
    `}</style>

    <section className="hub-hero">
      <div style={{ position: "relative", zIndex: 1 }}>
        <span className="hub-kicker">Your Lumio money hub</span>
        <h1 className="hub-title">Welcome back, {identity.firstName}.</h1>
        <div className="hub-lede">Catch up on the money news, build practical strategies and learn in quick, useful moments. Anika and the Lumio team are here when you need a hand.</div>
        <div className="hub-hero-bottom" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 22, marginTop: 23 }}>
          <button style={{ ...primary, border: 0 }} onClick={() => setActiveTab("news")}><i className="ti ti-sparkles" style={{ marginRight: 6 }} />See what’s happening <i className="ti ti-arrow-right" style={{ marginLeft: 7 }} /></button>
          <div className="hub-stats" style={{ display: "flex", alignItems: "center" }}>
            {[{ label: "Reward points", value: points.toLocaleString(), icon: "ti-gift" }, { label: "Member tier", value: "Gold", icon: "ti-medal-2" }, { label: "Learning streak", value: "4 weeks", icon: "ti-flame" }].map((stat) => <div className="hub-stat" key={stat.label}><i className={`ti ${stat.icon}`} style={{ color: "#D7CCFF", fontSize: 14, marginRight: 5 }} /><strong>{stat.value}</strong><span>{stat.label}</span></div>)}
          </div>
        </div>
      </div>
    </section>

    <nav className="hub-nav" aria-label="My Hub sections">
      {tabs.map((tab) => <button key={tab.id} className={activeTab === tab.id ? "active" : ""} onClick={() => { setActiveTab(tab.id); setSearch(""); }} aria-current={activeTab === tab.id ? "page" : undefined}><i className={`ti ${tab.icon}`} style={{ fontSize: 15 }} /><span>{tab.label}</span></button>)}
    </nav>

    {activeTab === "overview" && <>
      <div className="hub-grid hub-two-col">
        <section className="hub-promo" style={{ display: "flex", gap: 16, alignItems: "center", minHeight: 168 }}>
          <span style={{ width: 52, height: 52, flexShrink: 0, display: "grid", placeItems: "center", borderRadius: 17, color: "white", background: "linear-gradient(145deg,#7659ED,#4D73E8)", boxShadow: "0 9px 21px #7155e83d" }}><i className="ti ti-sparkles" style={{ fontSize: 23 }} /></span>
          <div style={{ flex: 1 }}><span className="hub-eyebrow" style={{ color: "#6C54D9" }}>A note from Anika</span><h2 style={{ margin: "7px 0 5px", fontSize: 18, lineHeight: 1.25, letterSpacing: "-.03em" }}>Your next money question has a friendly place to start.</h2><p style={{ margin: 0, color: "#67708B", fontSize: 11, lineHeight: 1.5 }}>Ask about a loan term, credit score or repayment. Anika can explain the basics and help you prepare questions for your Lumio team.</p><button onClick={() => setActiveTab("anika")} style={{ ...primary, marginTop: 12, padding: "8px 11px" }}>Talk to Anika <i className="ti ti-arrow-right" style={{ marginLeft: 6 }} /></button></div>
        </section>
        <section style={{ ...card, padding: 19, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
          <div><span className="hub-eyebrow" style={{ color: "#0B8C70" }}>Your learning path</span><h2 style={{ fontSize: 16, margin: "7px 0 5px" }}>Money confidence, one step at a time</h2><p style={{ color: "#68718B", fontSize: 11, lineHeight: 1.5, margin: 0 }}>Pick a topic that matters to you. No pressure to finish everything today.</p></div>
          <div style={{ marginTop: 18 }}><div style={{ display: "flex", justifyContent: "space-between", color: "#68718B", fontSize: 9, marginBottom: 6 }}><span>Credit score basics</span><b style={{ color: "#6548E8" }}>60% complete</b></div><div style={{ height: 7, background: "#EEEFFC", borderRadius: 9, overflow: "hidden" }}><div style={{ height: "100%", width: "60%", borderRadius: 9, background: "linear-gradient(90deg,#7759EA,#41B99C)" }} /></div><button onClick={() => setActiveTab("learn")} style={{ ...button, marginTop: 11, padding: "7px 10px" }}>Pick up where you left off <i className="ti ti-arrow-right" /></button></div>
        </section>
      </div>
      <section>
        <div className="hub-section-head"><div><span className="hub-eyebrow" style={{ color: "#6548E8" }}>Quick watch · short reads</span><h2 style={{ marginTop: 5 }}>Lumio in a minute</h2><p>Short explainers for the money questions that come up in everyday life.</p></div><button onClick={() => setActiveTab("media")} style={button}>Explore all media <i className="ti ti-arrow-right" /></button></div>
        <div className="hub-short-grid">{shortItems.map(shortCard)}</div>
      </section>
      <section>
        <div className="hub-section-head"><div><span className="hub-eyebrow" style={{ color: "#0B8C70" }}>Build your money playbook</span><h2 style={{ marginTop: 5 }}>Practical strategies for your next move</h2><p>Simple tools to help you plan, compare and feel prepared.</p></div><button onClick={() => setActiveTab("learn")} style={button}>Browse learning <i className="ti ti-arrow-right" /></button></div>
        <div className="hub-strategy-grid">{strategyItems.map((item) => contentCard(item, true))}</div>
      </section>
      <section>
        <div className="hub-section-head"><div><span className="hub-eyebrow" style={{ color: "#6548E8" }}>Lumio news & insights</span><h2 style={{ marginTop: 5 }}>Your money briefing</h2><p>Rates, property, vehicles and the economy, explained with links to the original source.</p></div><div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><span className="hub-pill"><i className="ti ti-refresh" />Updated 10 Nov 2026</span><button onClick={() => setActiveTab("news")} style={button}>All insights <i className="ti ti-arrow-right" /></button></div></div>
        <div className="hub-news-layout">
          <button className="hub-feature-news" onClick={() => setDetail(newsItems[0])}>
            <span className="hub-feature-news-copy"><span className="hub-eyebrow" style={{ color: "#6246DA" }}>RBA update · 3 Nov 2026</span><strong style={{ display: "block", marginTop: 9, color: "#202846", font: "700 19px/1.2 'Sora',sans-serif", letterSpacing: "-.03em" }}>The cash rate is now 4.85%</strong><span style={{ display: "block", marginTop: 7, color: "#68718B", fontSize: 10, lineHeight: 1.5 }}>The Reserve Bank raised the target by 0.25 percentage points. Learn what a rate change may mean for repayments and borrowing costs.</span><span style={{ display: "inline-flex", alignItems: "center", gap: 5, marginTop: 14, color: "#6246DA", fontSize: 9, fontWeight: 800 }}>Read the briefing <i className="ti ti-arrow-up-right" /></span></span>
            <span className="hub-feature-news-stat"><strong>4.85%</strong><span>cash rate</span></span>
          </button>
          <div className="hub-news-list">{newsItems.slice(1).map((item) => contentCard(item, true))}</div>
        </div>
        <div className="hub-tip" style={{ marginTop: 10 }}>News summaries are general information. Check the linked source for full details and speak with your Lumio team about how changes may relate to your circumstances.</div>
      </section>
      <section style={{ ...card, padding: 19, display: "flex", alignItems: "center", gap: 15, flexWrap: "wrap" }}>
        <div style={{ width: 42, height: 42, borderRadius: 14, background: "#FFF3E0", color: "#B56C16", display: "grid", placeItems: "center" }}><i className="ti ti-users-group" style={{ fontSize: 20 }} /></div><div style={{ flex: 1, minWidth: 200 }}><strong style={{ fontSize: 13 }}>Good money questions are better together.</strong><div style={{ color: "#68718B", fontSize: 10, marginTop: 4 }}>Join a live Q&A or explore practical tips shared by the Lumio community.</div></div><button onClick={() => setActiveTab("community")} style={button}>Explore community <i className="ti ti-arrow-right" /></button>
      </section>
    </>}

    {activeTab === "learn" && <section>
      <div className="hub-section-head"><div><span className="hub-eyebrow" style={{ color: "#6548E8" }}>Learn at your pace</span><h2 style={{ marginTop: 5 }}>Build confidence with clear, useful guidance</h2><p>Explore guides, articles, explainers, news and practical tips. Start with whatever matters to you.</p></div><div style={{ position: "relative", minWidth: 220 }}><i className="ti ti-search" style={{ position: "absolute", left: 11, top: 11, color: "#9299AC" }} /><input className="hub-input" style={{ width: "100%", boxSizing: "border-box", paddingLeft: 34 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search learning library" /></div></div>
      <div className="hub-grid">{filteredLearn.map((item) => contentCard(item))}</div>
      {filteredLearn.length === 0 && <div style={{ ...card, padding: 30, textAlign: "center", color: "#68718B" }}>No results yet. Try another topic or phrase.</div>}
    </section>}

    {activeTab === "news" && <section>
      <div className="hub-section-head"><div><span className="hub-eyebrow" style={{ color: "#6548E8" }}>Rates · property · vehicles · economy</span><h2 style={{ marginTop: 5 }}>News and insights for your money decisions</h2><p>Clear summaries, useful context and links to each publisher’s full update.</p></div><div style={{ position: "relative", minWidth: 220 }}><i className="ti ti-search" style={{ position: "absolute", left: 11, top: 11, color: "#9299AC" }} /><input className="hub-input" style={{ width: "100%", boxSizing: "border-box", paddingLeft: 34 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search news and topics" /></div></div>
      <div className="hub-news-layout">{filteredNews.includes(newsItems[0]) && <button className="hub-feature-news" onClick={() => setDetail(newsItems[0])}><span className="hub-feature-news-copy"><span className="hub-eyebrow" style={{ color: "#6246DA" }}>RBA update · 3 Nov 2026</span><strong style={{ display: "block", marginTop: 9, color: "#202846", font: "700 19px/1.2 'Sora',sans-serif", letterSpacing: "-.03em" }}>The cash rate is now 4.85%</strong><span style={{ display: "block", marginTop: 7, color: "#68718B", fontSize: 10, lineHeight: 1.5 }}>The Reserve Bank raised the target by 0.25 percentage points. Learn what a rate change may mean for repayments and borrowing costs.</span><span style={{ display: "inline-flex", alignItems: "center", gap: 5, marginTop: 14, color: "#6246DA", fontSize: 9, fontWeight: 800 }}>Read the briefing <i className="ti ti-arrow-up-right" /></span></span><span className="hub-feature-news-stat"><strong>4.85%</strong><span>cash rate</span></span></button>}<div className="hub-news-list">{filteredNews.filter((item) => item !== newsItems[0]).map((item) => contentCard(item, true))}</div></div>
      {filteredNews.length === 0 && <div style={{ ...card, padding: 28, marginTop: 12, color: "#68718B", textAlign: "center" }}>No stories match that search. Try another topic.</div>}
      <div className="hub-tip" style={{ marginTop: 12 }}>Lumio summaries are general information, not personal financial advice. Open the source for its complete data and methodology.</div>
    </section>}

    {activeTab === "media" && <section>
      <div className="hub-section-head"><div><span className="hub-eyebrow" style={{ color: "#6548E8" }}>Watch, listen, learn</span><h2 style={{ marginTop: 5 }}>Lumio across your favourite formats</h2><p>Podcast conversations, video blogs, short explainers and tips to make finance easier to understand.</p></div></div>
      <div className="hub-media-filter" style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 14 }}>
        {mediaProviders.map((provider) => <button className="hub-provider" key={provider.name} onClick={() => setMediaFilter(provider.name)} style={{ borderColor: mediaFilter === provider.name ? `${provider.color}66` : undefined, background: mediaFilter === provider.name ? `${provider.color}0D` : "#fff", color: mediaFilter === provider.name ? provider.color : undefined }}><i className={`ti ${provider.icon}`} style={{ fontSize: 15, color: provider.color }} />{provider.name}</button>)}
        <input className="hub-input" style={{ marginLeft: "auto", minWidth: 180 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search shows and videos" />
      </div>
      <div className="hub-grid">{filteredMedia.map((item) => contentCard(item))}</div>
      <div className="hub-tip" style={{ marginTop: 14 }}><b>Media connections:</b> Spotify, Apple Podcasts and YouTube are shown as destinations for Lumio content. Channel links and playback will be connected when the media library is configured.</div>
    </section>}

    {activeTab === "anika" && <section className="hub-grid hub-two-col">
      <div style={{ ...card, padding: 21 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center", borderBottom: "1px solid #ECEEF4", paddingBottom: 15 }}><div style={{ width: 44, height: 44, borderRadius: 15, display: "grid", placeItems: "center", color: "white", background: "linear-gradient(145deg,#7759EA,#4F78E8)" }}><i className="ti ti-sparkles" style={{ fontSize: 21 }} /></div><div><span className="hub-eyebrow" style={{ color: "#6548E8" }}>Lumio's AI guide</span><h2 style={{ margin: "4px 0 0", fontSize: 17 }}>Talk it through with Anika</h2></div><span style={{ marginLeft: "auto", fontSize: 9, color: "#12805C", background: "#E8F7F1", borderRadius: 99, padding: "5px 8px", fontWeight: 800 }}>Here to help</span></div>
        <div style={{ background: "#F6F5FF", borderRadius: 14, padding: 14, marginTop: 16, maxWidth: "92%" }}><span className="hub-eyebrow" style={{ color: "#6548E8" }}>Anika</span><p style={{ margin: "5px 0 0", fontSize: 12, color: "#424B68", lineHeight: 1.55 }}>Hi Moses. I can help explain financial concepts, compare the details you share or help you prepare questions for your analyst. What would you like to understand?</p></div>
        {asked && <><div style={{ margin: "14px 0 0 auto", padding: 12, background: "#EFF3FF", borderRadius: 14, maxWidth: "82%", fontSize: 12, lineHeight: 1.5, color: "#303A5C" }}>{asked}</div><div style={{ background: "#F6F5FF", borderRadius: 14, padding: 14, marginTop: 12, maxWidth: "92%" }}><span className="hub-eyebrow" style={{ color: "#6548E8" }}>Anika</span><p style={{ margin: "5px 0 0", fontSize: 12, color: "#424B68", lineHeight: 1.55 }}>I can help you explore that. In a full member account, I would use your current profile and lender information to give a relevant explanation. For personal recommendations or a decision about a loan, your Lumio team can review the details with you.</p></div></>}
        <form onSubmit={(e) => { e.preventDefault(); askAnika(); }} style={{ display: "flex", gap: 8, marginTop: 17 }}><input className="hub-input" style={{ flex: 1, minWidth: 0 }} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask about repayments, credit or a loan term…" /><button type="submit" style={primary} aria-label="Send question to Anika"><i className="ti ti-send-2" /></button></form>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 7, marginTop: 11 }}>{["How do loan terms affect repayments?", "What is a comparison rate?", "How can I prepare for a broker call?"].map((prompt) => <button key={prompt} onClick={() => setQuestion(prompt)} style={{ ...button, padding: "7px 9px", fontSize: 9 }}>{prompt}</button>)}</div>
        <div className="hub-tip" style={{ marginTop: 14 }}>Anika provides general information and guidance. It does not approve finance or replace a personalised assessment with your Lumio team.</div>
      </div>
      <div>
        <div className="hub-section-head"><div><h2 style={{ fontSize: 17 }}>Member tools</h2><p>Explore example scenarios and useful questions.</p></div></div>
        <div style={{ display: "grid", gap: 9 }}>{toolItems.map((tool) => <button key={tool.title} onClick={() => notify(`${tool.title} preview opened`)} style={{ ...card, display: "flex", textAlign: "left", width: "100%", gap: 12, padding: 15, alignItems: "center", cursor: "pointer" }}><span style={{ width: 39, height: 39, display: "grid", placeItems: "center", background: tool.tone === "violet" ? "#F1EDFF" : tool.tone === "blue" ? "#EDF4FF" : "#EAF8F3", color: tool.tone === "violet" ? "#6548E8" : tool.tone === "blue" ? "#2878D0" : "#0B8C70", borderRadius: 13 }}><i className={`ti ${tool.icon}`} style={{ fontSize: 19 }} /></span><span style={{ flex: 1 }}><strong style={{ display: "block", fontSize: 11 }}>{tool.title}</strong><span style={{ display: "block", fontSize: 9, lineHeight: 1.45, marginTop: 4, color: "#68718B" }}>{tool.description}</span><span style={{ color: "#6548E8", fontWeight: 800, display: "block", marginTop: 7, fontSize: 9 }}>{tool.action} →</span></span></button>)}</div>
      </div>
    </section>}

    {activeTab === "rewards" && <>
      <section className="hub-grid hub-two-col">
        <div className="hub-hero" style={{ padding: 23 }}><span className="hub-kicker">Lumio member rewards · Gold tier</span><div style={{ display: "flex", alignItems: "end", justifyContent: "space-between", gap: 15, marginTop: 8 }}><div><div style={{ fontSize: 39, fontWeight: 850, letterSpacing: "-.06em" }}>{points.toLocaleString()} <span style={{ fontSize: 15, letterSpacing: 0, color: "#D5CCFF" }}>points</span></div><div style={{ color: "rgba(255,255,255,.7)", fontSize: 10 }}>Points are a sample balance for this preview.</div></div><i className="ti ti-gift" style={{ fontSize: 35, color: "#D9D0FF" }} /></div><div style={{ marginTop: 17, height: 8, background: "rgba(255,255,255,.18)", borderRadius: 99 }}><div style={{ width: `${(points / 3000) * 100}%`, maxWidth: "100%", background: "linear-gradient(90deg,#B4A4FF,#72D5BE)", height: "100%", borderRadius: 99 }} /></div><div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "rgba(255,255,255,.72)", marginTop: 6 }}><span>Gold</span><span>{Math.max(0,3000-points).toLocaleString()} points to Platinum</span></div></div>
        <div style={{ ...card, padding: 20 }}><span className="hub-eyebrow" style={{ color: "#6548E8" }}>Share the Lumio experience</span><h2 style={{ fontSize: 17, margin: "7px 0" }}>Invite someone you care about</h2><p style={{ fontSize: 10, lineHeight: 1.55, color: "#68718B" }}>Share your referral code. A reward may be available when a referral meets the program terms.</p><div style={{ background: "#F6F5FF", border: "1px dashed #B9AFFF", padding: "10px 12px", borderRadius: 11, fontFamily: "monospace", letterSpacing: ".08em", color: "#6548E8", fontWeight: 800 }}>LUM-00847 <button onClick={copyReferral} style={{ ...button, float: "right", padding: "4px 7px", fontSize: 9 }}>Copy link</button></div><span style={{ display: "block", color: "#9299AC", fontSize: 8, marginTop: 9 }}>Referral rewards are subject to eligibility and program terms.</span></div>
      </section>
      <section><div className="hub-section-head"><div><h2>Explore partner reward examples</h2><p>See how a points marketplace could work for Lumio members.</p></div><span className="hub-pill"><i className="ti ti-info-circle" />Example rewards</span></div><div className="hub-grid">{rewardExamples.map((reward) => <article key={reward.name} style={{ ...card, padding: 18 }}><div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}><span style={{ width: 43, height: 43, display: "grid", placeItems: "center", color: reward.color, background: `${reward.color}12`, borderRadius: 14 }}><i className={`ti ${reward.icon}`} style={{ fontSize: 21 }} /></span><span className="hub-tag">Illustrative</span></div><h3 style={{ fontSize: 13, margin: "13px 0 5px" }}>{reward.name}</h3><div style={{ color: "#68718B", fontSize: 10 }}>{reward.value} · {reward.points}</div><button onClick={() => notify("Partner rewards are an example and are not redeemable in this preview.")} style={{ ...button, width: "100%", marginTop: 13 }}>View reward <i className="ti ti-arrow-right" /></button></article>)}</div></section>
      <section style={{ ...card, padding: 17, display: "flex", gap: 10, alignItems: "center", color: "#626C87", fontSize: 10, lineHeight: 1.5 }}><i className="ti ti-shield-check" style={{ color: "#0B8C70", fontSize: 18 }} />Rewards balances, referral links and partner offers shown here are illustrative product concepts. Any live rewards program will show its terms, eligibility and expiry before redemption.</section>
    </>}

    {activeTab === "community" && <>
      <section><div className="hub-section-head"><div><span className="hub-eyebrow" style={{ color: "#6548E8" }}>Learn together</span><h2 style={{ marginTop: 5 }}>Events, voices and real member questions</h2><p>Join an educational session or send us a topic you would like covered.</p></div></div><div className="hub-grid">{[{ title: "Ask a Lumio broker", type: "Live Q&A", date: "Monthly · Online", icon: "ti-device-tv", color: "#0B8C70", desc: "Bring your questions about applications, loan features and getting ready to compare." }, { title: "Money Talks recording", type: "Podcast studio", date: "Upcoming · Online", icon: "ti-microphone-2", color: "#B56C16", desc: "Suggest a question for the next conversation with a finance professional." }, { title: "Money confidence workshop", type: "Member workshop", date: "Coming soon", icon: "ti-users-group", color: "#2878D0", desc: "A relaxed session on budgeting, credit and setting goals for a future purchase." }].map((event) => <article key={event.title} style={{ ...card, padding: 19 }}><span className="hub-eyebrow" style={{ color: event.color }}>{event.type}</span><h3 style={{ fontSize: 14, margin: "8px 0 5px" }}>{event.title}</h3><p style={{ minHeight: 48, color: "#68718B", fontSize: 10, lineHeight: 1.5 }}>{event.desc}</p><div className="hub-meta"><i className={`ti ${event.icon}`} />{event.date}</div><button onClick={() => notify("Thanks. Event registration will be available when sessions are published.")} style={{ ...button, marginTop: 13 }}>Get event updates <i className="ti ti-arrow-right" /></button></article>)}</div></section>
      <section className="hub-promo" style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}><span style={{ width: 42, height: 42, display: "grid", placeItems: "center", borderRadius: 14, background: "#fff", color: "#6548E8" }}><i className="ti ti-message-question" style={{ fontSize: 20 }} /></span><div style={{ flex: 1, minWidth: 200 }}><strong style={{ fontSize: 13 }}>Help shape what we publish next</strong><div style={{ fontSize: 10, color: "#68718B", marginTop: 4 }}>Suggest a podcast guest, video topic or guide for the member library.</div></div><button onClick={() => notify("Topic suggestions will be available in your member account.")} style={button}>Suggest a topic</button></section>
    </>}

    {toast && <div role="status" style={{ position: "fixed", right: 22, bottom: 22, zIndex: 150, background: "#202846", color: "white", borderRadius: 12, padding: "12px 16px", boxShadow: "0 12px 30px #11182733", fontSize: 11 }}>{toast}</div>}
    {detail && <div role="presentation" onClick={() => setDetail(null)} style={{ position: "fixed", inset: 0, zIndex: 140, background: "rgba(18,24,47,.45)", display: "grid", placeItems: "center", padding: 18 }}><section role="dialog" aria-modal="true" aria-label={detail.title} onClick={(e) => e.stopPropagation()} style={{ ...card, width: "min(480px,100%)", padding: 23, position: "relative" }}><button aria-label="Close" onClick={() => setDetail(null)} style={{ ...button, position: "absolute", right: 14, top: 14, padding: "5px 8px" }}><i className="ti ti-x" /></button><span className="hub-eyebrow" style={{ color: detail.color }}>{detail.kind}{detail.channel ? ` · ${detail.channel}` : ""}</span><h2 style={{ fontSize: 21, letterSpacing: "-.03em", margin: "10px 30px 7px 0" }}>{detail.title}</h2><p style={{ fontSize: 12, color: "#68718B", lineHeight: 1.6 }}>{detail.description}</p><div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginTop: 15 }}><span className="hub-pill"><i className="ti ti-clock" />{detail.duration}</span><span className="hub-pill"><i className="ti ti-sparkles" />Member learning</span></div><div className="hub-tip" style={{ marginTop: 17 }}>{detail.url ? "This is a brief member summary. Open the original publication for its full data, methodology and context." : detail.kind === "Lumio Short" ? "Short-form learning preview. Video, captions and audio can be connected to Lumio’s published media feed." : "This member preview demonstrates the content experience. Full articles, audio and video destinations can be connected to Lumio's published media library."}</div><button onClick={() => { if (detail.url) window.open(detail.url, "_blank", "noopener,noreferrer"); setDetail(null); if (!detail.url) notify(detail.kind === "Lumio Short" ? "This short is a preview for the Lumio media feed." : "This preview item is ready for the Lumio content library."); }} style={{ ...primary, marginTop: 17 }}>{detail.url ? `Read source${detail.channel ? ` · ${detail.channel}` : ""}` : detail.kind === "Lumio Short" ? "Open short preview" : "Open content"} <i className="ti ti-arrow-up-right" style={{ marginLeft: 7 }} /></button></section></div>}
  </main>;
}
