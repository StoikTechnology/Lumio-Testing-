import{mt as e,s as t,yt as n}from"./shield-check-BdBqE7n9.js";import{c as r}from"./Button-BQk14aoZ.js";var i=n(e(),1),a=t();function o({label:e,value:t,displayValue:n,min:o,max:s,step:c=1,onChange:l,minLabel:u,maxLabel:d,accentColor:f,prefix:p,suffix:m,valueText:h,ariaLabel:g,id:_,compact=false}){let v=(0,i.useId)().replace(/:/g,``),y=`${_??v}-label`,b=`${_??v}-range`,x=`${_??v}-input`,[S,C]=(0,i.useState)(null),[dragValue,setDragValue]=i.useState(null),drag=i.useRef(null);
i.useEffect(()=>()=>drag.current?.cleanup(),[]);
function beginDrag(event){
  if(!compact||event.button!==0||drag.current)return;
  const pointerId=event.pointerId;
  function finish(event){
    if(event.type!=="blur"&&event.pointerId!==pointerId)return;
    const current=drag.current;
    if(!current)return;
    current.cleanup();
    drag.current=null;
    setDragValue(null);
    if(current.value!==undefined)l(current.value);
  }
  const cleanup=()=>{
    window.removeEventListener("pointerup",finish,true);
    window.removeEventListener("pointercancel",finish,true);
    window.removeEventListener("blur",finish);
  };
  drag.current={cleanup,value:undefined};
  window.addEventListener("pointerup",finish,true);
  window.addEventListener("pointercancel",finish,true);
  window.addEventListener("blur",finish);
}
function moveSlider(event){
  const value=E(Number(event.target.value));
  if(drag.current){drag.current.value=value;setDragValue(value);}
  else l(value);
}
let w=dragValue??(Number(t)||0),T=Math.max(0,Math.min(100,(w-o)/(s-o)*100)),E=e=>Math.round(Math.min(s,Math.max(o,e))/c)*c,D=e=>{let t=parseInt(e??``,10);C(null),isNaN(t)||l(E(t))},O=e=>{let t=e.target.value.replace(/[^0-9]/g,``);C(t);let n=parseInt(t,10);!isNaN(n)&&n>=o&&n<=s&&l(Math.round(n/c)*c)},k=p!==void 0||m!==void 0,A=S??(p?w.toLocaleString(`en-AU`):String(t)),j=h??(typeof n==`string`?n:void 0),M=(0,a.jsx)(`div`,{className:`rs-track-outer`,style:{"--rs-pct":`${T}%`,...f?{"--rs-fill":f}:{}},children:(0,a.jsx)(`input`,{id:b,type:`range`,className:`rs-input`,min:o,max:s,step:c,value:w,"aria-labelledby":e?y:void 0,"aria-label":e?void 0:g??`Value`,"aria-valuetext":j,onPointerDown:beginDrag,onChange:moveSlider})}),N=u||d?(0,a.jsxs)(`div`,{className:`range-minmax`,"aria-hidden":`true`,children:[(0,a.jsx)(`span`,{children:u}),(0,a.jsx)(`span`,{children:d})]}):null;return(0,a.jsxs)(`div`,{className:compact?"range-wrap range-wrap-compact":"range-wrap",children:[(0,a.jsxs)(`div`,{className:`range-header`,children:[e?(0,a.jsx)(`label`,{id:y,className:`range-label`,htmlFor:k?x:b,children:e}):(0,a.jsx)(`span`,{}),!k&&n!==void 0&&(0,a.jsx)(`span`,{className:`range-val`,"aria-hidden":`true`,children:n})]}),k?(0,a.jsxs)(`div`,{className:`range-body-row`,children:[(0,a.jsxs)(`div`,{className:`range-track-wrap`,children:[M,N]}),(0,a.jsx)(`div`,{className:`range-side-input`,children:(0,a.jsxs)(`div`,{className:`range-field`,children:[p&&(0,a.jsx)(`span`,{className:`range-field-prefix`,"aria-hidden":`true`,children:p}),(0,a.jsx)(`input`,{id:x,className:r(`range-field-input`),"aria-label":e?void 0:g,inputMode:`numeric`,value:A,onChange:O,onFocus:e=>{C(String(t)),e.target.select()},onBlur:()=>D(S),onKeyDown:e=>e.key===`Enter`&&D(S)}),m&&(0,a.jsx)(`span`,{className:`range-field-suffix`,"aria-hidden":`true`,children:m})]})})]}):(0,a.jsxs)(a.Fragment,{children:[M,N]})]})}export{o as t};