import { mt as reactModule, yt as interop } from "./shield-check-BdBqE7n9.js";
import { demoApplicationId, submitVerifiedDemoApplication } from "./client-34F5f_7U.js";
import { readDemoIdentity, issueDemoIdentity, completeDemoIdentity } from "./DemoIdentity.js";
import { OrigoVerificationCard } from "./OrigoIdentity.js";
import{dt as e,ft as t,n,o as r,s as i,t as a}from"./shield-check-BdBqE7n9.js";import{c as o,i as s,n as c,r as l,t as u,u as d}from"./Button-BQk14aoZ.js";import{t as f}from"./circle-check-D_W0W6zI.js";import{t as p}from"./circle-D15fdic-.js";import{t as m}from"./clock-BhYR1kbp.js";import{a as h,s as g}from"./index-uvFXf71t.js";import{t as _}from"./ScreenHeader-wPV9TNuH.js";var v=i(),y={done:`Done`,todo:`To do`,pending:`Pending`,review:`Being reviewed`,failed:`Action needed`,optional:`Optional`,unknown:`Checking…`};function b({s:e}){return e===`done`?(0,v.jsx)(f,{size:20,className:`vstat-ico vstat-ico--done`,"aria-hidden":`true`}):(e===`review`||e===`pending`)?(0,v.jsx)(m,{size:20,className:`vstat-ico vstat-ico--review`,"aria-hidden":`true`}):e===`todo`?(0,v.jsx)(d,{size:20,className:`vstat-ico vstat-ico--todo`,"aria-hidden":`true`}):e===`unknown`?(0,v.jsx)(n,{size:20,className:`vstat-ico vstat-spin`,"aria-hidden":`true`}):(0,v.jsx)(p,{size:20,className:`vstat-ico`,"aria-hidden":`true`})}const {useState,useEffect}=interop(reactModule(),1);
function IdentityCheck({applicationId,mobile,ready,onVerified}){
  const [record,setRecord]=useState(()=>readDemoIdentity(applicationId));
  const [capture,setCapture]=useState(false);
  const [problem,setProblem]=useState("");
  useEffect(()=>{
    const refresh=()=>setRecord(readDemoIdentity(applicationId));
    refresh();
    const timer=setInterval(refresh,1000);
    return ()=>clearInterval(timer);
  },[applicationId]);
  useEffect(()=>{onVerified(record?.status==="verified")},[record?.status,onVerified]);
  function request(){
    try{setRecord(issueDemoIdentity(applicationId));setProblem("");setCapture(false)}
    catch(error){setProblem(error.message)}
  }
  function complete(){
    try{setRecord(completeDemoIdentity(applicationId,record.token));setCapture(false);setProblem("")}
    catch(error){setProblem(error.message);setCapture(false)}
  }
  const verified=record?.status==="verified";
  return v.jsxs("section",{className:"vstat-card identity-glass","aria-labelledby":"identity-title",children:[
    v.jsx("h2",{id:"identity-title",children:"Verify your identity"}),
    v.jsx("p",{children:"Anika · This check helps confirm who’s applying and supports our identity and anti-money laundering checks. Complete it before submitting your application."}),
    v.jsx("p",{children:"In the live journey, we’ll text a link to your verified mobile. Open it on your phone, photograph your ID and follow the selfie and liveness prompts. The link is valid for 24 hours."}),
    v.jsx("p",{role:"status",children:verified?"Demo identity check completed.":record?.status==="expired"?"Your demo link expired. Request a new one.":record?.status==="pending"?"Demo link ready · expires "+new Date(record.expiresAt).toLocaleString("en-AU"):"Identity check required"}),
    !verified&&v.jsx(s,{variant:"secondary",disabled:!ready||!applicationId,onClick:request,children:record?"Create new demo SMS link":"Preview SMS verification"}),
    !ready&&v.jsx("p",{children:"Verify your email and mobile first."}),
    record?.status==="pending"&&v.jsxs("div",{className:"identity-sms",children:[
      v.jsx("strong",{children:mobile?"Demo SMS to mobile ending "+mobile.slice(-4):"Demo SMS preview"}),
      v.jsx("p",{children:"Lumio Finance: Verify your identity within 24 hours to continue your application. This preview keeps the link in this browser session."}),
      v.jsx(s,{variant:"secondary",onClick:()=>setCapture(true),children:"Open demo verification link"}),
      capture&&v.jsxs("div",{className:"identity-capture",children:[
        v.jsx("p",{children:"1. Photograph your ID. 2. Take a selfie and follow the liveness prompts. 3. Wait for the provider result."}),
        v.jsx("p",{children:"Demo only. This screen collects no ID images or biometrics and sends no SMS."}),
        v.jsx(s,{onClick:complete,children:"Simulate successful verification"}),
      ]}),
    ]}),
    problem&&v.jsx("p",{role:"alert",children:problem}),
  ]});
}
function x(){let{state,next:n,prev:i,goTo:d}=r(),f=g(),[identityReady,setIdentityReady]=useState(false),[identity,setIdentity]=useState(null),[submitting,setSubmitting]=useState(false),[submissionError,setSubmissionError]=useState(""),p=f.income===`verified`?`Your payslips match the income you told us.`:f.income===`variance`?`Your payslips mostly match the income you told us. Our team will look at the difference.`:f.income===`mismatch`?`Your payslips don't match the income you told us. Our team will review them.`:`Upload your payslips and Anika will check them against the income you told us.`,m=[{key:`identity`,title:`Identity (KYC/AML)`,state:identity?.state??`pending`,detail:identity?.detail??`Pending. Start identification with OrigoID below. It takes about 3 minutes.`,action:identity?.state===`done`||identity?.state===`review`?void 0:{label:`Start`,anchor:`#oid-title`}},{key:`account`,title:`Email and mobile`,state:f.states.account,detail:f.account?.verified?`${f.account.email??`Email`} and ${f.account.mobile??`mobile`} are verified.`:`Not verified yet. We need this before we can send you updates.`,action:f.states.account===`todo`?{label:`Verify`,screen:`signup`}:void 0},{key:`documents`,title:`Required documents`,state:f.states.documents,detail:f.progress.total?`${f.progress.done} of ${f.progress.total} uploaded.${f.progress.outstanding.length?` Still needed: ${f.progress.outstanding.map(e=>e.title).join(`, `)}.`:` Our team checks each one.`}`:`No documents needed yet.`,action:f.states.documents===`todo`?{label:`Upload`,screen:`documentsupload`}:void 0},...f.hasPayslipsDoc?[{key:`payslips`,title:`Income check`,state:f.states.payslips,detail:p}]:[],{key:`bank`,title:`Bank transactions`,state:f.states.bank,detail:f.bank?.status===`connected`?`Connected${f.bank.provider.simulated?` (simulated: no real bank data)`:``}.`:f.statements?`${f.statements} ${f.statements===1?`statement`:`statements`} uploaded. Our team will check them.`:`Not connected. Lenders may ask for bank statements.`,action:f.states.bank===`optional`?{label:`Connect`,screen:`connectbanks`}:void 0}],x=m.filter(e=>[`todo`,`pending`,`failed`].includes(e.state)).length,S=m.every(e=>e.state===`done`||e.state===`optional`)&&!f.loading,C=f.loading?`Checking your details…`:S?`Everything we need is in`:x?`${x} ${x===1?`thing`:`things`} to complete ASAP`:`Some checks are being reviewed`;async function submit(){
  setSubmitting(true);setSubmissionError("");
  try{await submitVerifiedDemoApplication(state);n()}
  catch(error){setSubmissionError(error.message)}
  finally{setSubmitting(false)}
}
return(0,v.jsxs)(`div`,{className:`screen-enter vstat-page`,children:[(0,v.jsx)(_,{eyebrow:`Step ${e(`verificationstatus`)} · Verification status`,title:`Verification`,titleGradient:`status`,sub:(0,v.jsxs)(`span`,{className:`sh-sub-row`,children:[(0,v.jsx)(a,{size:13,className:`sh-ico`}),(0,v.jsx)(`span`,{children:`What we’ve checked so far, and anything still to do.`})]})}),v.jsx(OrigoVerificationCard,{key:demoApplicationId()??"draft",state,applicationId:demoApplicationId(),ready:!!f.account?.verified,onReady:setIdentityReady,onSummary:setIdentity}),(0,v.jsxs)(`section`,{className:`vstat-card`,"aria-labelledby":`vstat-heading`,children:[(0,v.jsx)(`h2`,{id:`vstat-heading`,className:o(`vstat-heading`,S&&`vstat-heading--done`),children:C}),(0,v.jsx)(`p`,{className:`vstat-lead`,children:S?`Our credit team will review your application and contact you if they need anything else.`:`You can submit your application now. Complete these as soon as you can: the lender can’t approve the loan until identity checks are done.`}),(0,v.jsx)(`ul`,{className:`vstat-list`,children:m.map(e=>(0,v.jsxs)(`li`,{className:o(`vstat-row`,`vstat-row--${e.state}`),"data-check":e.key,children:[(0,v.jsx)(b,{s:e.state}),(0,v.jsxs)(`div`,{className:`vstat-row-body`,children:[(0,v.jsxs)(`div`,{className:`vstat-row-head`,children:[(0,v.jsx)(`span`,{className:`vstat-row-title`,children:e.title}),(0,v.jsx)(`span`,{className:o(`vstat-row-state`,`vstat-row-state--${e.state}`),children:y[e.state]})]}),(0,v.jsx)(`p`,{className:`vstat-row-detail`,children:e.detail})]}),e.action&&(0,v.jsx)(s,{variant:`secondary`,size:`sm`,className:`vstat-row-action`,onClick:()=>e.action?.anchor?document.querySelector(e.action.anchor)?.closest(`section`)?.scrollIntoView({behavior:`smooth`,block:`start`}):d(t(e.action?.screen??``)),children:e.action.label})]},e.key))})]}),(0,v.jsx)(`section`,{className:`vstat-card vstat-guide`,children:(0,v.jsx)(h,{compact:!0})}),submissionError&&v.jsx("p",{role:"alert",children:submissionError}),(0,v.jsxs)(l,{children:[(0,v.jsx)(u,{onClick:i,children:`← Back`}),v.jsx(s,{variant:"secondary",onClick:n,children:"Go to my dashboard"}),state.selectedLender&&v.jsx(c,{onClick:submit,disabled:submitting,children:submitting?"Submitting…":"Submit demo application →"})]})]})}export{x as VerificationStatusScreen};