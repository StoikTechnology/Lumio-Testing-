import { assetUrl } from "@/shared/lib/assetUrl";
const highlights = [
  {
    number: "01",
    icon: "ti-chart-dots-3",
    title: "Get your bearings",
    copy: "Review your financial position, applications, documents and upcoming repayments.",
  },
  {
    number: "02",
    icon: "ti-sparkles",
    title: "Explore your next step",
    copy: "Use Anika for insights, compare finance options and browse vehicles at your own pace.",
  },
  {
    number: "03",
    icon: "ti-messages",
    title: "Talk it through",
    copy: "Message your Lumio team or the people helping with a vehicle, insurance or finance offer.",
  },
];

const spaces = [
  { icon: "ti-wallet", label: "Loans and repayments" },
  { icon: "ti-chart-bar", label: "Financial insights" },
  { icon: "ti-school", label: "Guides and learning" },
  { icon: "ti-car-suv", label: "Vehicle marketplace" },
  { icon: "ti-folder", label: "Documents and tasks" },
  { icon: "ti-message-circle", label: "People and messages" },
];

export const HeroPanel = () => (
  <aside className="lumio-welcome-panel" aria-label="Welcome to Lumio">
    <style>{`
      .lumio-welcome-panel{--welcome-ink:#fff;--lumio-blue:#3868FF;--lumio-violet:#963BFF;position:relative;isolation:isolate;display:flex;flex:1;min-width:0;min-height:0;overflow:auto;padding:clamp(30px,4.4vw,72px);box-sizing:border-box;color:var(--welcome-ink);background:radial-gradient(ellipse at 82% 13%,rgba(112,65,255,.55),transparent 32%),radial-gradient(ellipse at 91% 54%,rgba(35,104,255,.3),transparent 42%),radial-gradient(ellipse at 8% 95%,rgba(30,84,214,.4),transparent 38%),linear-gradient(145deg,#070D26 0%,#111B49 47%,#21145B 100%);font-family:Inter,sans-serif}
      .lumio-welcome-panel:before,.lumio-welcome-panel:after{position:absolute;content:"";pointer-events:none}
      .lumio-welcome-panel:before{z-index:0;width:400px;height:400px;right:-185px;top:9%;border:1px solid rgba(213,220,255,.32);border-radius:50%;background:radial-gradient(circle at 29% 24%,rgba(255,255,255,.72) 0,rgba(191,178,255,.72) 3%,rgba(126,102,255,.54) 12%,rgba(49,83,231,.24) 39%,rgba(18,27,76,.08) 65%,transparent 72%);box-shadow:inset -24px -30px 54px rgba(9,14,47,.42),inset 12px 10px 30px rgba(255,255,255,.18),0 0 80px rgba(92,86,255,.3);transform:rotateY(-24deg) rotateX(14deg);filter:saturate(1.15)}
      .lumio-welcome-panel:after{z-index:0;width:680px;height:280px;left:37%;bottom:-118px;border:1px solid rgba(151,177,255,.28);border-radius:50%;background:linear-gradient(180deg,rgba(82,118,255,.12),rgba(129,76,255,.025) 45%,transparent 70%);box-shadow:0 0 28px rgba(77,105,255,.14),inset 0 0 26px rgba(134,112,255,.13);transform:perspective(780px) rotateX(68deg) rotateZ(-18deg)}
      .lumio-welcome-inner{position:relative;z-index:1;width:100%;max-width:940px;margin:auto;}
      .lumio-welcome-hero{display:grid;grid-template-columns:minmax(0,1.04fr) minmax(300px,.96fr);gap:18px;align-items:center}
      .lumio-welcome-kicker{display:inline-flex;align-items:center;gap:9px;padding:8px 12px;border:1px solid rgba(153,166,255,.25);border-radius:999px;background:linear-gradient(110deg,rgba(85,114,255,.16),rgba(160,74,255,.1));color:#E8EAFF;font-size:10px;font-weight:750;letter-spacing:.11em;text-transform:uppercase;box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 8px 24px rgba(4,8,34,.18)}
      .lumio-welcome-kicker i{font-size:14px;color:#B99BFF}
      .lumio-welcome-title{max-width:600px;margin:24px 0 12px;font-family:Sora,Inter,sans-serif;font-size:clamp(34px,4vw,52px);font-weight:700;letter-spacing:-.045em;line-height:1.08;text-shadow:0 8px 34px rgba(74,95,255,.18)}
      .lumio-welcome-lead{max-width:570px;margin:0;color:rgba(236,239,255,.78);font-size:clamp(14px,1.15vw,16px);line-height:1.7}
      .lumio-welcome-note{display:flex;gap:14px;align-items:flex-start;margin-top:28px;padding:17px 19px;border:1px solid rgba(132,153,255,.24);border-radius:18px;background:linear-gradient(110deg,rgba(44,91,255,.16),rgba(141,68,255,.09) 56%,rgba(255,255,255,.045));box-shadow:0 18px 44px rgba(3,8,35,.2),inset 0 1px 0 rgba(255,255,255,.11)}
      .lumio-welcome-note-icon{display:grid;place-items:center;width:38px;height:38px;flex:0 0 38px;border-radius:12px;background:rgba(160,139,255,.2);color:#D2C8FF;font-size:18px}
      .lumio-welcome-note strong{display:block;margin:1px 0 4px;color:#fff;font-family:Sora,Inter,sans-serif;font-size:13px}
      .lumio-welcome-note p{margin:0;color:rgba(235,237,255,.76);font-size:12px;line-height:1.6}
      .lumio-welcome-grid{display:grid;grid-template-columns:minmax(0,1.12fr) minmax(260px,.88fr);gap:16px;margin-top:18px}
      .lumio-welcome-card{padding:19px;border:1px solid rgba(141,156,255,.17);border-radius:18px;background:linear-gradient(145deg,rgba(20,36,91,.55),rgba(15,19,58,.42));box-shadow:0 14px 36px rgba(2,7,28,.12),inset 0 1px 0 rgba(255,255,255,.07);backdrop-filter:blur(16px)}
      .lumio-welcome-card h2{margin:0 0 15px;color:#fff;font-family:Sora,Inter,sans-serif;font-size:15px;font-weight:650;letter-spacing:-.015em}
      .lumio-welcome-steps{display:grid;gap:13px}
      .lumio-welcome-step{display:grid;grid-template-columns:31px 1fr;gap:11px;align-items:start}
      .lumio-welcome-step-number{display:grid;place-items:center;width:29px;height:29px;border:1px solid rgba(191,180,255,.24);border-radius:10px;background:rgba(147,124,255,.14);color:#CFC4FF;font-size:9px;font-weight:800}
      .lumio-welcome-step h3{margin:1px 0 3px;color:#fff;font-size:11px;font-weight:750}
      .lumio-welcome-step p{margin:0;color:rgba(231,234,255,.68);font-size:10px;line-height:1.55}
      .lumio-welcome-spaces{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
      .lumio-welcome-space{display:flex;align-items:center;gap:8px;min-height:45px;padding:8px 9px;box-sizing:border-box;border:1px solid rgba(255,255,255,.095);border-radius:12px;background:rgba(255,255,255,.055);color:rgba(244,245,255,.88);font-size:9px;font-weight:600;line-height:1.35}
      .lumio-welcome-space i{display:grid;place-items:center;width:25px;height:25px;flex:0 0 25px;border-radius:8px;background:rgba(161,143,255,.14);color:#CFC4FF;font-size:13px}
      .lumio-welcome-footer{display:flex;justify-content:space-between;align-items:center;gap:18px;margin-top:18px;padding:14px 17px;border-top:1px solid rgba(255,255,255,.14);color:rgba(232,235,255,.67);font-size:10px;line-height:1.5}
      .lumio-welcome-footer strong{color:#fff;font-family:Sora,Inter,sans-serif;font-size:11px;white-space:nowrap}
      .lumio-scene{position:relative;display:grid;place-items:center;min-height:335px;perspective:1100px;isolation:isolate}
      .lumio-scene-glow{position:absolute;width:285px;height:285px;border-radius:50%;background:radial-gradient(circle at 38% 32%,rgba(178,95,255,.6),rgba(69,115,255,.25) 43%,rgba(38,78,255,.08) 62%,transparent 73%);filter:blur(5px);animation:lumioGlow 5s ease-in-out infinite alternate}
      .lumio-scene-orbit{position:absolute;width:340px;height:144px;border:1px solid rgba(150,171,255,.48);border-radius:50%;transform:rotateX(68deg) rotateZ(-24deg);box-shadow:0 0 28px rgba(72,106,255,.2),inset 0 0 17px rgba(158,103,255,.09);animation:lumioOrbit 18s linear infinite}
      .lumio-scene-orbit:before,.lumio-scene-orbit:after{position:absolute;content:"";width:7px;height:7px;border-radius:50%;background:#D5CCFF;box-shadow:0 0 15px #B9A6FF}
      .lumio-scene-orbit:before{top:18px;left:48px}.lumio-scene-orbit:after{right:34px;bottom:15px;background:#83D9F5}
      .lumio-scene-window{position:relative;width:min(100%,370px);padding:13px;border:1px solid rgba(147,165,255,.42);border-radius:21px;background:linear-gradient(145deg,rgba(38,54,125,.88),rgba(28,28,91,.83) 58%,rgba(66,42,139,.82));box-shadow:0 38px 85px rgba(1,7,30,.48),0 0 38px rgba(92,96,255,.17),inset 0 1px 0 rgba(255,255,255,.28),inset 0 -14px 32px rgba(20,17,65,.22);backdrop-filter:blur(20px);transform:rotateY(-11deg) rotateX(5deg) rotateZ(1deg);animation:lumioFloat 6s ease-in-out infinite}
      .lumio-scene-top{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:1px 2px 12px;border-bottom:1px solid rgba(255,255,255,.13)}
      .lumio-scene-brand{display:flex;align-items:center;gap:7px;color:#fff;font-size:9px;font-weight:750;letter-spacing:.03em}.lumio-scene-brand img{width:22px;height:22px;object-fit:contain;border-radius:7px;background:#070D26;box-shadow:0 2px 10px rgba(0,0,0,.22)}
      .lumio-scene-status{display:flex;align-items:center;gap:5px;color:#B8F1D8;font-size:8px}.lumio-scene-status:before{content:"";width:5px;height:5px;border-radius:50%;background:#6DE0AC;box-shadow:0 0 9px #6DE0AC}
      .lumio-scene-body{padding:13px 2px 2px}.lumio-scene-label{color:rgba(230,233,255,.59);font-size:8px;text-transform:uppercase;letter-spacing:.1em}.lumio-scene-heading{margin:5px 0 12px;color:#fff;font:650 15px Sora,Inter,sans-serif}
      .lumio-scene-intro{max-width:290px;margin:0;color:rgba(239,241,255,.77);font-size:9px;line-height:1.6}
      .lumio-scene-prompts{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:13px}
      .lumio-scene-prompt{display:flex;align-items:center;gap:7px;min-height:38px;padding:7px 8px;border:1px solid rgba(137,158,255,.22);border-radius:10px;background:linear-gradient(140deg,rgba(54,94,213,.25),rgba(120,65,207,.17));color:rgba(247,248,255,.9);font-size:8px;line-height:1.35;box-shadow:inset 0 1px 0 rgba(255,255,255,.08)}
      .lumio-scene-prompt i{color:#B7C7FF;font-size:13px;flex:0 0 auto}
      .lumio-scene-metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}.lumio-scene-metric{min-height:52px;padding:9px;border:1px solid rgba(255,255,255,.12);border-radius:11px;background:rgba(8,15,48,.3)}.lumio-scene-metric span{display:block;color:rgba(230,233,255,.58);font-size:7px}.lumio-scene-metric strong{display:block;margin-top:5px;color:#fff;font-size:9px;font-weight:700}
      .lumio-scene-row{display:flex;align-items:center;gap:9px;margin-top:8px;padding:9px 10px;border:1px solid rgba(255,255,255,.11);border-radius:11px;background:rgba(255,255,255,.07);color:rgba(245,246,255,.86);font-size:8px}.lumio-scene-row i{color:#C8BBFF;font-size:13px}.lumio-scene-row span{flex:1}.lumio-scene-row b{color:#C2F5D9;font-size:7px;font-weight:700}
      @keyframes lumioFloat{0%,100%{translate:0 0}50%{translate:0 -9px}}
      @keyframes lumioOrbit{to{rotate:336deg}}
      @keyframes lumioGlow{to{opacity:.65;scale:1.08}}
      @media(prefers-reduced-motion:reduce){.lumio-scene-glow,.lumio-scene-orbit,.lumio-scene-window{animation:none}}
      @media(max-width:1050px){.lumio-welcome-panel{padding:32px}.lumio-welcome-hero{grid-template-columns:1fr}.lumio-scene{min-height:280px}.lumio-welcome-grid{grid-template-columns:1fr}.lumio-welcome-title{font-size:37px}.lumio-welcome-footer{align-items:flex-start;flex-direction:column;gap:5px}}
      @media(max-height:760px){.lumio-welcome-panel{padding-top:24px;padding-bottom:24px}.lumio-welcome-title{margin-top:15px;font-size:34px}.lumio-welcome-note{margin-top:16px;padding:13px 15px}.lumio-welcome-grid{margin-top:12px}.lumio-welcome-card{padding:14px}.lumio-welcome-steps{gap:8px}.lumio-welcome-footer{margin-top:10px;padding-top:10px}.lumio-scene{min-height:245px}.lumio-scene-window{max-width:325px}.lumio-scene-orbit{width:275px}}
    `}</style>

    <div className="lumio-welcome-inner">
      <div className="lumio-welcome-hero">
        <div>
          <div className="lumio-welcome-kicker"><i className="ti ti-sparkles" aria-hidden="true" /> Welcome to Lumio Member Dashboard</div>
          <h1 className="lumio-welcome-title">Your finance journey, guided in one place.</h1>
          <p className="lumio-welcome-lead">Set up your Lumio account and return to one place to explore available loan products, manage applications and understand your next steps. Anika AI is your finance companion, with the Lumio team ready when you need a person.</p>
        </div>
        <div className="lumio-scene" aria-label="A three dimensional preview of the Lumio dashboard and Anika AI companion">
          <div className="lumio-scene-glow" />
          <div className="lumio-scene-orbit" />
          <div className="lumio-scene-window">
            <div className="lumio-scene-top"><div className="lumio-scene-brand"><img src={assetUrl(AnikaLogo)} alt="" /> ANIKA AI</div><div className="lumio-scene-status">Here to help</div></div>
            <div className="lumio-scene-body">
              <div className="lumio-scene-label">Your AI finance companion</div>
              <div className="lumio-scene-heading">Hi, I’m Anika.</div>
              <p className="lumio-scene-intro">I can help you explore loan options, make sense of your finances and see what to do next.</p>
              <div className="lumio-scene-prompts">
                <div className="lumio-scene-prompt"><i className="ti ti-arrows-left-right" /> Compare finance options</div>
                <div className="lumio-scene-prompt"><i className="ti ti-chart-dots-3" /> Explain my finances</div>
              </div>
              <div className="lumio-scene-row"><i className="ti ti-bulb" /><span>Clear guidance. Your decision.</span><b>Ask Anika</b></div>
            </div>
          </div>
        </div>
      </div>

      <div className="lumio-welcome-note">
        <span className="lumio-welcome-note-icon"><i className="ti ti-heart-handshake" aria-hidden="true" /></span>
        <div>
          <strong>More than a loan dashboard</strong>
          <p>We brought finance options, application updates, financial insights, learning, vehicle offers and conversations together so you can manage your journey without losing the bigger picture. Anika can guide and explain. You decide what happens next.</p>
        </div>
      </div>

      <div className="lumio-welcome-grid">
        <section className="lumio-welcome-card" aria-labelledby="welcome-start-title">
          <h2 id="welcome-start-title">A simple place to start</h2>
          <div className="lumio-welcome-steps">
            {highlights.map((item) => (
              <div className="lumio-welcome-step" key={item.number}>
                <span className="lumio-welcome-step-number">{item.number}</span>
                <div><h3>{item.title}</h3><p>{item.copy}</p></div>
              </div>
            ))}
          </div>
        </section>

        <section className="lumio-welcome-card" aria-labelledby="welcome-dashboard-title">
          <h2 id="welcome-dashboard-title">More than a loan dashboard</h2>
          <div className="lumio-welcome-spaces">
            {spaces.map((item) => (
              <div className="lumio-welcome-space" key={item.label}>
                <i className={`ti ${item.icon}`} aria-hidden="true" />{item.label}
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="lumio-welcome-footer">
        <strong>Lumio lights the way forward.</strong>
        <span>Explore finance, understand your options and choose your next step with Anika by your side.</span>
      </div>
    </div>
  </aside>
);
import AnikaLogo from "@/assets/logo/AnikaLogo.webp";

