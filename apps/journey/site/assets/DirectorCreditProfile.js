import { s as runtime } from "./shield-check-BdBqE7n9.js";
import { AnikaAvatar } from "./AnikaPresence.js";
const {jsx,jsxs}=runtime();
export const creditBands=[{min:0,max:459,label:"Below average"},{min:460,max:660,label:"Average"},{min:661,max:734,label:"Good"},{min:735,max:852,label:"Very good"},{min:853,max:1200,label:"Excellent"}];
export function directorCreditSummary(state) {
 const rows=Array.isArray(state.directorCreditProfiles)?state.directorCreditProfiles:[];
 const required=(state.directors??[]).filter(row=>row.guarantor||row.isApplicant);
 const scores=rows.map(row=>row?.score);
 const valid=scores.filter(score=>Number.isInteger(score)&&score>=0&&score<=1200);
 const requiredCount=Math.max(required.length,rows.length);
 const complete=scores.length>0&&valid.length===scores.length&&rows.length>=required.length;
 return {source:"self_reported_equifax_director",verified:false,complete,declaredCount:rows.length,requiredCount,
   missingCount:requiredCount-valid.length,lowestScore:complete?Math.min(...valid):null,
   additionalLowestScore:complete&&scores.length>1?Math.min(...scores.slice(1)):null};
}
export function directorCreditFacts(state) {
 const summary=directorCreditSummary(state);
 return {"business.director_min_score":summary.lowestScore,"business.additional_director_min_score":summary.additionalLowestScore,
   "business.director_score_source":summary.declaredCount?summary.source:null};
}
export function DirectorScoreMatchingNote({state}) {
 if(!["bizvehicle","equipment","bizunsecured"].includes(state.loanType))return null;
 const summary=directorCreditSummary(state);
 if(!summary.declaredCount)return null;
 return jsxs("aside",{className:"card director-matching-note",role:"status",children:[
   jsx("strong",{children:summary.complete?"Director Equifax indication: "+summary.lowestScore+" / 1,200":"Director credit indications incomplete"}),
   jsx("p",{children:summary.complete?"Anika uses the lowest declared director score for preliminary commercial policy matching. The lender confirms the score model and credit file before pricing or approval.":"Add the remaining director scores to use a combined indication. You can continue with scores unknown."})
 ]});
}
const colors=["#df7186","#e7a456","#d6bc57","#64b8b0","#8c6af4"];
const point=(angle,r)=>[180+Math.cos(angle*Math.PI/180)*r,170-Math.sin(angle*Math.PI/180)*r];
export function scoreAngle(score){const index=creditBands.findIndex(b=>score>=b.min&&score<=b.max);const b=creditBands[index];return 180-(index+(score-b.min)/(b.max-b.min))*36;}
function arc(index){const a=point(180-index*36-1,145),b=point(180-(index+1)*36+1,145);return `M ${a.join(" ")} A 145 145 0 0 1 ${b.join(" ")}`;}
function Gauge({score,onChange,label}){
 const known=score!=null;const angle=known?scoreAngle(score):90;const tip=point(angle,105);
 const drag=e=>{const rect=e.currentTarget.getBoundingClientRect();const x=(e.clientX-rect.left)*360/rect.width-180,y=170-(e.clientY-rect.top)*210/rect.height;const fraction=(180-Math.max(0,Math.min(180,Math.atan2(y,x)*180/Math.PI)))/36;const index=Math.min(4,Math.floor(fraction));const b=creditBands[index];onChange(Math.round(b.min+Math.min(1,fraction-index)*(b.max-b.min)));};
 return jsxs("svg",{viewBox:"0 0 360 210",className:"credit-gauge",role:"img","aria-label":known?`${label}: ${score} out of 1200`:"Credit score not entered",onPointerDown:e=>{e.currentTarget.setPointerCapture(e.pointerId);drag(e)},onPointerMove:e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))drag(e)},children:[
 ...creditBands.map((b,i)=>jsx("path",{d:arc(i),fill:"none",stroke:colors[i],strokeWidth:35,opacity:known?1:.35},b.label)),
 jsx("text",{x:15,y:202,className:"gauge-end",children:"0"}),jsx("text",{x:345,y:202,textAnchor:"end",className:"gauge-end",children:"1,200"}),
 jsx("line",{x1:180,y1:170,x2:tip[0],y2:tip[1],stroke:"var(--text,#252035)",strokeWidth:7,strokeLinecap:"round",opacity:known?1:.25}),jsx("circle",{cx:180,cy:170,r:13,fill:"var(--bg,#fff)",stroke:"#8c6af4",strokeWidth:6}),
 jsx("text",{x:180,y:116,textAnchor:"middle",className:"gauge-score",children:known?score:"?"}),jsx("text",{x:180,y:138,textAnchor:"middle",className:"gauge-end",children:known?"out of 1,200":"Your score"})]});
}
const guidance=["I’ll check which business lenders may consider this score. Credit history and the business position still matter, so I may need more information.","This helps me compare lenders whose score requirements may fit. I’ll also consider the business profile, loan amount and deposit.","I’ll use this score alongside the business details to narrow down lenders and compare their requirements.","This may meet more lenders’ score requirements. I’ll still compare the business profile, loan structure and overall cost.","This may give us more lenders to compare. I’ll look at policy fit and overall cost alongside the business details."];
export function DirectorCreditProfile({state,update}){
 const rows=state.directorCreditProfiles??[{id:"director-1",name:"",score:null}];
 const change=(id,patch)=>update({directorCreditProfiles:rows.map(row=>row.id===id?{...row,...patch}:row)});
 return jsxs("section",{className:"director-credit-profile",children:[
 jsx("h3",{children:"Where does your credit score sit?"}),jsx("p",{children:"Add each director’s Equifax score to help Anika find business lenders that may suit. You can drag the dial, move the slider or enter the score."}),
 ...rows.map((row,index)=>{const known=row.score!=null;const bandIndex=known?creditBands.findIndex(b=>row.score>=b.min&&row.score<=b.max):-1;const band=creditBands[bandIndex];return jsxs("div",{className:"director-credit-row",children:[
 jsxs("label",{children:["Director "+(index+1),jsx("input",{className:"inp",value:row.name,placeholder:"Director name or initials",onChange:e=>change(row.id,{name:e.target.value})})]}),
 jsxs("div",{className:"credit-gauge-layout",children:[
 jsxs("div",{className:"credit-dial-wrap",children:[jsx(Gauge,{score:row.score,onChange:score=>change(row.id,{score}),label:row.name||"Director "+(index+1)}),jsx("span",{className:"credit-band-pill",style:known?{background:colors[bandIndex]+"22",color:"var(--text,#292334)"}:{},children:known?band.label:"Score unknown"})]}),
 jsx("div",{className:"credit-band-key",children:creditBands.map((b,i)=>jsxs("button",{type:"button",className:"credit-band-option"+(i===bandIndex?" active":""),onClick:()=>change(row.id,{score:b.min}),"aria-pressed":i===bandIndex,children:[jsx("span",{className:"credit-band-dot",style:{background:colors[i]}}),jsx("strong",{children:b.label}),jsx("span",{children:b.min+" to "+b.max})]},b.label))})]}),
 jsx("label",{className:"sr-only",htmlFor:"credit-slider-"+row.id,children:"Equifax credit score for "+(row.name||"director "+(index+1))}),
 jsx("input",{id:"credit-slider-"+row.id,type:"range",min:0,max:1200,step:1,value:known?row.score:0,"aria-valuetext":known?row.score+", "+band.label:"Unknown. Move to enter a score",onChange:e=>change(row.id,{score:Number(e.target.value)})}),
 jsxs("div",{className:"credit-entry",children:[jsxs("label",{children:["Equifax score",jsx("input",{type:"number",min:0,max:1200,step:1,className:"inp",value:known?row.score:"",placeholder:"0 to 1200",onChange:e=>{const value=e.target.value;if(value==="")change(row.id,{score:null});else if(Number.isInteger(Number(value))&&Number(value)>=0&&Number(value)<=1200)change(row.id,{score:Number(value)})}})]}),jsx("button",{type:"button",className:"btn btn-secondary btn-sm",onClick:()=>change(row.id,{score:null}),children:"I don’t know my score"})]}),
 jsxs("aside",{className:"credit-anika",children:[jsx(AnikaAvatar,{size:36}),jsxs("div",{children:[jsx("strong",{children:"Anika AI"}),jsx("p",{children:known?guidance[bandIndex]:"Not sure of your score? You can continue without it. I’ll use the business details to compare lenders and flag where a credit score still needs checking."})]})]}),
 rows.length>1&&jsx("button",{type:"button",className:"btn btn-secondary btn-sm",onClick:()=>update({directorCreditProfiles:rows.filter(item=>item.id!==row.id)}),children:"Remove director"})]},row.id)}),
 jsx("button",{type:"button",className:"btn btn-secondary btn-sm",onClick:()=>update({directorCreditProfiles:[...rows,{id:crypto.randomUUID(),name:"",score:null}]}),children:"Add another director"}),
 jsx("p",{className:"credit-disclosure",children:"Entering a score does not run a credit check. Scores are supplied by you and need to be verified. Anika uses the lowest declared director score for preliminary matching once all scores are provided. A score alone does not confirm a rate or approval."}),
 jsx("a",{href:"https://www.equifax.com.au/personal/what-credit-score",target:"_blank",rel:"noopener noreferrer",children:"About Equifax’s Australian score ranges"})]});
}
