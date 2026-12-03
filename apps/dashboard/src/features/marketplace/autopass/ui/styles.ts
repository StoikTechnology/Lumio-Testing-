/** Shared styles for the AutoPass customer screens. Lumio purple, matches the showroom cards. */
export const APX_CSS = `
.apx{color:#0A0F2C;font-family:Inter,system-ui,sans-serif;font-size:11px}
.apx *{box-sizing:border-box}
.apx h2,.apx h3,.apx h4,.apx p{margin:0}
.apx button{font-family:inherit}
.apx-card{background:#fff;border:1px solid #E7E9F1;border-radius:16px;box-shadow:0 6px 20px rgba(28,36,73,.05);min-width:0}
.apx-pad{padding:15px}
.apx-h{font:700 13px/1.3 Sora,Inter,sans-serif;color:#1E2542}
.apx-sub{color:#6B7490;font-size:10px;line-height:1.5}
.apx-eyebrow{color:#6D28D9;font-size:8.5px;font-weight:850;letter-spacing:.1em;text-transform:uppercase}
.apx-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
label.apx-row:has(> input[type=checkbox]),label.apx-row:has(> input[type=radio]){flex-wrap:nowrap}
.apx input[type=checkbox],.apx input[type=radio]{flex:0 0 auto;margin-top:2px;accent-color:#6648E7}
.apx-between{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap}
.apx-grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.apx-grid3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.apx-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:34px;padding:8px 13px;border:0;border-radius:10px;background:linear-gradient(135deg,#6648E7,#8750E9);color:#fff;font-size:10.5px;font-weight:800;cursor:pointer;white-space:nowrap;box-shadow:0 6px 16px rgba(102,72,231,.2)}
.apx-btn:disabled{opacity:.45;cursor:not-allowed;box-shadow:none}
.apx-btn--ghost{background:#fff;color:#5B3FD0;border:1px solid #DCD7FA;box-shadow:none}
.apx-btn--quiet{background:#F4F5F9;color:#46506B;box-shadow:none}
.apx-btn--good{background:linear-gradient(135deg,#0E9F6E,#10B981);box-shadow:0 6px 16px rgba(16,185,129,.2)}
.apx-btn--sm{min-height:28px;padding:5px 10px;font-size:9.5px}
.apx-btn:focus-visible,.apx input:focus-visible,.apx select:focus-visible,.apx textarea:focus-visible,.apx-chip:focus-visible{outline:2px solid #7C3AED;outline-offset:2px}
.apx-pill{display:inline-flex;align-items:center;gap:5px;padding:4px 8px;border-radius:99px;background:#F1EEFF;color:#5B3FD0;font-size:9px;font-weight:800;white-space:nowrap}
.apx-pill--good{background:#EAF8F2;color:#0B7A55}
.apx-pill--warn{background:#FFF6E5;color:#9A5B11}
.apx-pill--bad{background:#FDECEC;color:#B42318}
.apx-pill--grey{background:#F1F2F6;color:#5D6681}
.apx-chip{display:inline-flex;align-items:center;gap:5px;padding:6px 10px;border:1px solid #E0E3EE;border-radius:99px;background:#fff;color:#4E5770;font-size:9.5px;font-weight:700;cursor:pointer}
.apx-chip[aria-pressed=true]{border-color:#7459EB;background:#F4F1FF;color:#5B3FD0}
.apx-field{display:flex;flex-direction:column;gap:4px;min-width:0}
.apx-field label,.apx-field legend,.apx-label{color:#334155;font-size:9.5px;font-weight:750}
.apx-field input,.apx-field select,.apx-field textarea{width:100%;min-height:34px;padding:7px 10px;border:1px solid #DFE3EE;border-radius:10px;background:#fff;color:#0A0F2C;font:500 10.5px Inter,sans-serif}
.apx-field textarea{min-height:60px;resize:vertical}
.apx-help{color:#8A92A6;font-size:9px;line-height:1.45}
.apx-err{color:#B42318;font-size:9.5px}
.apx-note{display:flex;gap:7px;align-items:flex-start;padding:9px 11px;border-radius:10px;background:#F8FAFC;color:#55607A;font-size:9.5px;line-height:1.5}
.apx-note--warn{background:#FFF8EA;color:#7A5200;border:1px solid #F3DDAE}
.apx-note--good{background:#EFFAF5;color:#0B6B4B;border:1px solid #C6EBDA}
.apx-note--anika{background:linear-gradient(110deg,#F8F6FF,#F2EEFF);border:1px solid #E6DFFF;color:#475569}
.apx-anika-mark{display:grid;place-items:center;width:24px;height:24px;flex:0 0 24px;border-radius:8px;background:linear-gradient(145deg,#7455E8,#A076FF);color:#fff;font-size:13px}
.apx-modal-bg{position:fixed;inset:0;z-index:400;display:grid;place-items:center;padding:14px;background:rgba(10,15,44,.5)}
.apx-modal{width:min(560px,100%);max-height:calc(100dvh - 28px);overflow:auto;background:#fff;border-radius:20px;padding:18px;box-shadow:0 28px 80px rgba(10,15,44,.28)}
.apx-modal--wide{width:min(760px,100%)}
.apx-list{margin:6px 0 0;padding-left:16px;list-style:disc;color:#334155;font-size:10px;line-height:1.55}
.apx-dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin:0}
.apx-dl div{padding:7px 9px;border-radius:9px;background:#F8F9FC;border:1px solid #EEF0F5;min-width:0}
.apx-dl dt{color:#8A92A6;font-size:8px;font-weight:800;text-transform:uppercase;letter-spacing:.05em}
.apx-dl dd{margin:2px 0 0;color:#1E293B;font-size:10px;font-weight:700;overflow-wrap:anywhere}
.apx-toast{position:fixed;right:18px;bottom:18px;z-index:500;padding:11px 14px;border-radius:12px;background:#1E2542;color:#fff;font-size:10px;box-shadow:0 12px 30px rgba(18,24,49,.3);max-width:min(360px,calc(100vw - 36px))}
@media(max-width:760px){.apx-grid2,.apx-grid3{grid-template-columns:1fr}.apx-dl{grid-template-columns:1fr 1fr}}
`;
