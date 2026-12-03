const e=self,t=(t,n=[])=>e.postMessage(t,n),n={"pyodide.asm.wasm":865e4,"python_stdlib.zip":243e4,"lumio-python.zip":65e4},r={},i={...n};let a=-1;function o(e=0){let o=Object.keys(n).reduce((e,t)=>e+Math.min(r[t]??0,i[t]),0),s=Object.keys(n).reduce((e,t)=>e+i[t],0),c=Math.min(99,Math.round(o/s*80+e));c!==a&&(a=c,t({type:`progress`,percent:c}))}const s=e.fetch.bind(self);e.fetch=async(e,t)=>{let a=(typeof e==`string`?e:e instanceof URL?e.href:e.url).split(`?`)[0].split(`/`).pop()??``,c=await s(e,t);if(!(a in n)||!c.body)return c;let l=Number(c.headers.get(`content-length`));l>0&&(i[a]=l),r[a]=0;let u=new TransformStream({transform(e,t){r[a]+=e.byteLength,o(),t.enqueue(e)}});return new Response(c.body.pipeThrough(u),{status:c.status,statusText:c.statusText,headers:c.headers})};let c=null,l=null;async function u(n){let r=performance.now();o();let i=e.fetch(`${n}lumio-python.zip?consolidation=20261129`).then(e=>{if(!e.ok)throw Error(`lumio-python.zip?consolidation=20261129: HTTP ${e.status}`);return e.arrayBuffer()}),{loadPyodide:a}=await import(`${n}pyodide.mjs`);c=await a({indexURL:n,stdout:e=>console.log(`[python] ${e}`),stderr:e=>console.warn(`[python] ${e}`)}),o(8),c.unpackArchive(await i,`zip`,{extractDir:`/`}),c.runPython(`
import json, sys, zoneinfo
sys.path[:0] = ["/lumio/services/api", "/lumio/site-packages"]
zoneinfo.reset_tzpath(["/lumio/zoneinfo"])
from app.demo import routes  # registers the routes
from app.demo.runtime import handle as _handle

def lumio_handle(method, path, headers, body):
    status, out_headers, out = _handle(method, path, headers.to_py(), None if body is None else body.to_bytes())
    return status, json.dumps(out_headers), out

# Warm up: import and run the engines once, so the customer's first estimate is quick.
_handle("POST", "/v1/estimate", {}, b'{"state": {"loanUse": "personal"}}')
`),l=c.globals.get(`lumio_handle`),t({type:`ready`,ms:Math.round(performance.now()-r)})}function d(e){let n=500,r={"content-type":`application/json`},i;try{let t=l(e.method,e.path,e.headers,e.body?new Uint8Array(e.body):void 0),[a,o,s]=t.toJs();t.destroy(),n=a,r=JSON.parse(o),i=s.slice().buffer}catch(e){console.error(e),i=new TextEncoder().encode(JSON.stringify({error:{code:`internal_error`,message:String(e),details:null}})).buffer}t({type:`response`,id:e.id,status:n,headers:r,body:i},[i])}e.onmessage=e=>{let n=e.data;n.type===`init`?u(n.base).catch(e=>{console.error(e),t({type:`failed`,message:e instanceof Error?e.message:String(e)})}):n.type===`request`&&d(n)};