import { assetUrl } from "@/shared/lib/assetUrl";
import { useEffect, useState } from "react";
import AnikaMark from "@/assets/logo/AnikaLogo.webp";
import {
  APPLICATION_JOURNEY_STAGES,
  getApplicationJourney,
  subscribeToApplicationJourney,
  updateApplicationJourney,
  type ApplicationJourneyRecord,
  type ApplicationJourneyStageId,
} from "@/features/overview/applicationJourneyStore";

const groups = ["Application", "Lender decision", "Contract and vehicle", "Settlement"] as const;
const documentStageIndex = APPLICATION_JOURNEY_STAGES.findIndex((stage) => stage.id === "more_information_needed");
const assetStageIndex = APPLICATION_JOURNEY_STAGES.findIndex((stage) => stage.id === "asset_information_needed");

const statusForRequest = (index: number, requestAt: number) => {
  if (index === requestAt) return { label: "Action required", className: "journey-request--action", icon: "ti-bell-ringing" };
  if (index > requestAt) return { label: "Received", className: "journey-request--complete", icon: "ti-circle-check" };
  return { label: "Not requested", className: "journey-request--pending", icon: "ti-clock" };
};

export function ApplicationJourney() {
  const [journey, setJourney] = useState<ApplicationJourneyRecord>(() => getApplicationJourney());
  const isJourneyDemo = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("journeyDemo") === "1";

  useEffect(() => subscribeToApplicationJourney(() => setJourney(getApplicationJourney())), []);

  const currentIndex = Math.max(0, APPLICATION_JOURNEY_STAGES.findIndex((stage) => stage.id === journey.currentStageId));
  const currentStage = APPLICATION_JOURNEY_STAGES[currentIndex];
  const currentStageKind = "kind" in currentStage ? currentStage.kind : undefined;
  const progress = Math.round(((currentIndex + 1) / APPLICATION_JOURNEY_STAGES.length) * 100);
  const requestedStatus = statusForRequest(currentIndex, documentStageIndex);
  const assetStatus = statusForRequest(currentIndex, assetStageIndex);
  const updatedDate = new Date(journey.updatedAt).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });

  return (
    <section className="journey-card" aria-labelledby="journey-title">
      <style>{`
        .journey-card{position:relative;overflow:hidden;margin-bottom:16px;padding:22px;border:1px solid #E6E8F2;border-radius:24px;background:linear-gradient(145deg,#fff 0%,#FCFBFF 68%,#F7F8FF 100%);box-shadow:0 14px 36px rgba(28,33,76,.07),inset 0 1px 0 #fff;color:#0A0F2C}
        .journey-card:before{position:absolute;top:0;left:0;right:0;height:3px;content:"";background:linear-gradient(90deg,#2563EB 0%,#7C3AED 52%,#B45AF2 100%)}
        .journey-header{display:flex;align-items:center;justify-content:space-between;gap:18px}
        .journey-title-group{display:flex;align-items:center;gap:13px;min-width:0}
        .journey-title-icon{position:relative;display:grid;place-items:center;width:44px;height:44px;flex:0 0 44px;border-radius:15px;background:linear-gradient(145deg,#EEF1FF,#F4EAFE);box-shadow:inset 0 1px 0 #fff,0 5px 14px rgba(82,72,180,.1);isolation:isolate}
        .journey-title-icon:before{position:absolute;inset:5px;border:1px solid rgba(105,63,234,.18);border-radius:12px;content:"";animation:journeyAnikaPulse 3.6s ease-in-out infinite}
        .journey-title-icon img{position:relative;z-index:1;width:28px;height:28px;object-fit:contain;filter:drop-shadow(0 3px 4px rgba(86,57,190,.18));animation:journeyAnikaFloat 3.2s ease-in-out infinite}
        @keyframes journeyAnikaFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-2px)}}
        @keyframes journeyAnikaPulse{0%,100%{transform:scale(.94);opacity:.55}50%{transform:scale(1.06);opacity:1}}
        .journey-heading{margin:0;font:700 16px/1.25 Sora,Inter,sans-serif;letter-spacing:-.02em;color:#0A0F2C}
        .journey-meta{margin-top:5px;color:#667085;font-size:11px;line-height:1.4}
        .journey-status{display:inline-flex;align-items:center;gap:8px;padding:9px 12px;border:1px solid #B7E8D3;border-radius:999px;background:#F0FBF6;color:#087A50;font-size:11px;font-weight:750;white-space:nowrap}
        .journey-status--action{border-color:#F1D28C;background:#FFF9E8;color:#946200}
        .journey-status--progress{border-color:#CEC8FB;background:#F7F5FF;color:#6541CD}
        .journey-status i{font-size:14px}
        .journey-header-actions{display:flex;align-items:center;justify-content:flex-end;gap:9px;flex-wrap:wrap}
        .journey-demo-select{min-height:36px;padding:0 10px;border:1px solid #DCD8F6;border-radius:10px;background:#fff;color:#5D45B5;font:600 10px Inter,sans-serif}
        .journey-summary{display:flex;align-items:center;gap:12px;margin:18px 0 16px;padding:13px 15px;border:1px solid #E5E7F3;border-radius:15px;background:linear-gradient(100deg,#F8F9FF,#F5F2FF)}
        .journey-summary-copy{min-width:0;flex:1}
        .journey-summary-title{display:flex;align-items:center;justify-content:space-between;gap:12px;color:#2B3150;font-size:11px;font-weight:700}
        .journey-summary-title span:last-child{color:#6451C6;font-size:10px;font-weight:750;white-space:nowrap}
        .journey-progress{height:5px;margin-top:9px;overflow:hidden;border-radius:999px;background:#E7E9F4}
        .journey-progress span{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,#3475F6,#8051EF);box-shadow:0 1px 8px rgba(99,79,234,.24);transition:width .35s ease}
        .journey-updated{margin-top:6px;color:#858BA0;font-size:9px;line-height:1.4}
        .journey-section-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 11px}
        .journey-section-heading h3{margin:0;color:#252B49;font:700 12px/1.3 Sora,Inter,sans-serif}
        .journey-section-heading span{color:#7C849B;font-size:10px}
        .journey-groups{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:11px}
        .journey-group{min-width:0;padding:14px;border:1px solid #E7E9F2;border-radius:16px;background:linear-gradient(150deg,#fff,#FAFAFE)}
        .journey-group--current{border-color:#CFC8F7;background:linear-gradient(150deg,#FCFBFF,#F6F3FF);box-shadow:0 7px 18px rgba(100,72,210,.08)}
        .journey-group--done{border-color:#DFEDE6;background:linear-gradient(150deg,#fff,#F8FCFA)}
        .journey-group-heading{display:flex;align-items:center;gap:8px;margin-bottom:10px;color:#303650;font-size:11px;font-weight:750}
        .journey-group-heading i{display:grid;place-items:center;width:27px;height:27px;border-radius:9px;background:#EEEAFE;color:#6846DF;font-size:14px}
        .journey-group--done .journey-group-heading i{background:#E8F7EF;color:#16845E}
        .journey-step-list{display:grid;gap:9px}
        .journey-step{display:grid;grid-template-columns:18px minmax(0,1fr);align-items:start;gap:7px;color:#A0A5B5;font-size:10px;line-height:1.35}
        .journey-step--done{color:#4B526D}
        .journey-step--current{color:#5D3DC3;font-weight:750}
        .journey-step-icon{display:grid;place-items:center;width:17px;height:17px;margin-top:-1px;border:1px solid #E4E6EF;border-radius:50%;background:#F8F9FC;color:#A5AABC;font-size:9px}
        .journey-step--done .journey-step-icon{border-color:#C9EBD8;background:#E9F8F0;color:#15956C}
        .journey-step--current .journey-step-icon{border-color:#CDC4F6;background:#EDE9FF;color:#6541CD;box-shadow:0 0 0 3px rgba(109,78,221,.08)}
        .journey-step--action .journey-step-icon{border-color:#F0D38F;background:#FFF5D9;color:#A66B08}
        .journey-step-copy{min-width:0}
        .journey-step-state{display:block;margin-top:3px;color:#858BA0;font-size:9px;font-weight:500}
        .journey-step--current .journey-step-state{color:#7055C7}
        .journey-documents{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:13px}
        .journey-request{min-width:0;padding:14px;border:1px solid #E9EAF1;border-radius:15px;background:#FCFCFE}
        .journey-request--action{border-color:#F0DDAA;background:linear-gradient(105deg,#FFFCF3,#FFFDF8)}
        .journey-request--complete{border-color:#D8EDE2;background:linear-gradient(105deg,#F8FCFA,#fff)}
        .journey-request-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}
        .journey-request-title{display:flex;align-items:center;gap:8px;color:#333A56;font-size:11px;font-weight:750}
        .journey-request-title i{color:#6B52D8;font-size:15px}
        .journey-request--action .journey-request-title i{color:#A66B08}
        .journey-request--complete .journey-request-title i{color:#16845E}
        .journey-request-state{display:inline-flex;align-items:center;gap:5px;padding:5px 8px;border:1px solid #E2E5EF;border-radius:999px;background:#fff;color:#777F94;font-size:9px;font-weight:700;white-space:nowrap}
        .journey-request--action .journey-request-state{border-color:#F0D38F;background:#FFF8E6;color:#95620A}
        .journey-request--complete .journey-request-state{border-color:#C9EBD8;background:#F2FBF6;color:#16845E}
        .journey-document-list{display:flex;flex-wrap:wrap;gap:6px}
        .journey-document{display:inline-flex;align-items:center;gap:5px;min-height:25px;padding:4px 8px;border:1px solid #E9EAF2;border-radius:8px;background:#fff;color:#626A81;font-size:9px;line-height:1.3}
        .journey-document i{color:#A66B08;font-size:10px}
        .journey-request--complete .journey-document i{color:#16845E}
        .journey-request--pending .journey-document i{color:#A5AABC}
        @media(max-width:1080px){.journey-groups{grid-template-columns:repeat(2,minmax(0,1fr))}}
        @media(max-width:680px){.journey-card{padding:16px;border-radius:20px}.journey-header{align-items:flex-start;flex-direction:column}.journey-title-icon{width:40px;height:40px;flex-basis:40px}.journey-summary{padding:12px}.journey-summary-title{align-items:flex-start;flex-direction:column;gap:4px}.journey-groups,.journey-documents{grid-template-columns:1fr}.journey-group{padding:13px}.journey-step-list{gap:10px}.journey-request{padding:13px}}
        @media(prefers-reduced-motion:reduce){.journey-progress span{transition:none}.journey-title-icon:before,.journey-title-icon img{animation:none}}
      `}</style>

      <header className="journey-header">
        <div className="journey-title-group">
          <div className="journey-title-icon" aria-hidden="true"><img src={assetUrl(AnikaMark)} alt="" /></div>
          <div>
            <h2 className="journey-heading" id="journey-title">Application journey</h2>
            <div className="journey-meta">{journey.applicationId} <span aria-hidden="true">·</span> Toyota Hilux SR5 <span aria-hidden="true">·</span> Pepper Money</div>
          </div>
        </div>
        <div className="journey-header-actions">
          {isJourneyDemo && (
            <select
              className="journey-demo-select"
              aria-label="Preview analyst status update"
              value={journey.currentStageId}
              onChange={(event) => updateApplicationJourney({ currentStageId: event.target.value as ApplicationJourneyStageId, updatedBy: "Lumio analyst preview" })}
            >
              {APPLICATION_JOURNEY_STAGES.map((stage) => <option key={stage.id} value={stage.id}>Preview: {stage.label}</option>)}
            </select>
          )}
          <span className={`journey-status ${currentStageKind === "action" ? "journey-status--action" : currentIndex === APPLICATION_JOURNEY_STAGES.length - 1 ? "" : "journey-status--progress"}`}>
            <i className={`ti ${currentStageKind === "action" ? "ti-bell-ringing" : currentIndex === APPLICATION_JOURNEY_STAGES.length - 1 ? "ti-circle-check" : "ti-loader"}`} aria-hidden="true" />
            {currentStageKind === "action" ? "Action required" : currentStage.label}
          </span>
        </div>
      </header>

      <div className="journey-summary">
        <div className="journey-summary-copy">
          <div className="journey-summary-title"><span>Application milestones</span><span>{currentIndex + 1} of {APPLICATION_JOURNEY_STAGES.length} reached</span></div>
          <div className="journey-progress" role="progressbar" aria-label="Application milestone progress" aria-valuemin={1} aria-valuemax={APPLICATION_JOURNEY_STAGES.length} aria-valuenow={currentIndex + 1}><span style={{ width: `${progress}%` }} /></div>
          <div className="journey-updated">Last updated {updatedDate} by {journey.updatedBy}</div>
        </div>
      </div>

      <div className="journey-section-heading">
        <h3>Application timeline</h3>
        <span>Stages update as your application progresses</span>
      </div>
      <div className="journey-groups">
        {groups.map((group) => {
          const steps = APPLICATION_JOURNEY_STAGES.filter((stage) => stage.group === group);
          const groupStart = APPLICATION_JOURNEY_STAGES.findIndex((stage) => stage.id === steps[0].id);
          const groupEnd = groupStart + steps.length - 1;
          const groupState = currentIndex > groupEnd ? "done" : currentIndex >= groupStart ? "current" : "upcoming";
          const icon = group === "Application" ? "ti-file-check" : group === "Lender decision" ? "ti-building-bank" : group === "Contract and vehicle" ? "ti-car" : "ti-flag-checkered";
          return (
            <section className={`journey-group journey-group--${groupState}`} key={group} aria-label={group}>
              <h4 className="journey-group-heading"><i className={`ti ${icon}`} aria-hidden="true" />{group}</h4>
              <div className="journey-step-list">
                {steps.map((stage) => {
                  const stepIndex = APPLICATION_JOURNEY_STAGES.findIndex((item) => item.id === stage.id);
                  const stageKind = "kind" in stage ? stage.kind : undefined;
                  const state = stepIndex < currentIndex ? "done" : stepIndex === currentIndex ? "current" : "upcoming";
                  const stateText = state === "done" ? "Completed" : state === "current" ? stageKind === "action" ? "Action required" : stageKind === "update" ? "New update" : "Current stage" : stepIndex === currentIndex + 1 ? "Next step" : "Upcoming";
                  const stateIcon = state === "done" ? "ti-check" : state === "current" ? stageKind === "action" ? "ti-bell-ringing" : "ti-point-filled" : "ti-circle";
                  return (
                    <div className={`journey-step journey-step--${state} ${state === "current" && stageKind === "action" ? "journey-step--action" : ""}`} key={stage.id}>
                      <span className="journey-step-icon" aria-hidden="true"><i className={`ti ${stateIcon}`} /></span>
                      <span className="journey-step-copy">{stage.label}<span className="journey-step-state">{stateText}</span></span>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <div className="journey-documents">
        <section className={`journey-request ${requestedStatus.className}`} aria-labelledby="journey-docs-title">
          <div className="journey-request-heading">
            <div className="journey-request-title"><i className="ti ti-file-description" aria-hidden="true" /><span id="journey-docs-title">Documents requested</span></div>
            <span className="journey-request-state"><i className={`ti ${requestedStatus.icon}`} aria-hidden="true" />{requestedStatus.label}</span>
          </div>
          <div className="journey-document-list">
            {journey.requestedDocuments.slice(0, 2).map((document) => <span className="journey-document" key={document}><i className={`ti ${requestedStatus.icon}`} aria-hidden="true" />{document}</span>)}
          </div>
        </section>
        <section className={`journey-request ${assetStatus.className}`} aria-labelledby="journey-assets-title">
          <div className="journey-request-heading">
            <div className="journey-request-title"><i className="ti ti-car-garage" aria-hidden="true" /><span id="journey-assets-title">Asset information</span></div>
            <span className="journey-request-state"><i className={`ti ${assetStatus.icon}`} aria-hidden="true" />{assetStatus.label}</span>
          </div>
          <div className="journey-document-list">
            {journey.requestedAssetDetails.map((item) => <span className="journey-document" key={item}><i className={`ti ${assetStatus.icon}`} aria-hidden="true" />{item}</span>)}
          </div>
        </section>
      </div>
    </section>
  );
}
