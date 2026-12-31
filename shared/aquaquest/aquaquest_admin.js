/* =========================================================================
   WAGHOR AQUA QUEST — Admin-Only Module (SSO, QR 2000px, Analytics, Edge-Back)
   Loaded ONLY by 1_Admin/WAGHOR_AQUA_QUEST_Admin.html
   ========================================================================= */

/* --- Admin SSO & Hash Helpers --- */
function hashCodeStr(str){let h=2166136261;const s=String(str||'');for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return (h>>>0).toString(36)}
// Legacy STAFF_PIN_HASH removed (migrated to Waghor Central SSO)
function hasValidAdminSso(){
  try{
    return Boolean(
      window.WaghorAuth &&
      typeof window.WaghorAuth.getToken === 'function' &&
      String(window.WaghorAuth.getToken() || '').trim()
    );
  }catch(_){
    return false;
  }
}
function isValidStaffPin(v){
  // Hardcoded PIN bypass removed; admin actions require an authenticated Waghor Central SSO session.
  return hasValidAdminSso();
}

/* --- High-Res 2000x2000 QR Generator --- */
/* ===== ระบบสร้างและแสดงคลัง QR Code 1:1 (2000x2000 px) สำหรับแอดมิน ===== */
const _QR_EXP=new Array(512),_QR_LOG=new Array(256);
(function(){let x=1;for(let i=0;i<255;i++){_QR_EXP[i]=x;_QR_LOG[x]=i;x<<=1;if(x&256)x^=0x11d}for(let i=255;i<512;i++)_QR_EXP[i]=_QR_EXP[i-255]})();
function _qrMul(a,b){return(a===0||b===0)?0:_QR_EXP[_QR_LOG[a]+_QR_LOG[b]]}
function _qrRsGen(n){let g=[1];for(let i=0;i<n;i++){const ng=new Array(g.length+1).fill(0);for(let j=0;j<g.length;j++){ng[j]^=g[j];ng[j+1]^=_qrMul(g[j],_QR_EXP[i])}g=ng}return g}
function _qrRsEnc(data,nsym){const gen=_qrRsGen(nsym),res=data.concat(new Array(nsym).fill(0));for(let i=0;i<data.length;i++){const c=res[i];if(c!==0)for(let j=1;j<gen.length;j++)res[i+j]^=_qrMul(gen[j],c)}return res.slice(data.length)}
function buildQrV1M(text){
  const raw=Array.from(new TextEncoder().encode(text));
  const bits=[],push=(v,l)=>{for(let b=l-1;b>=0;b--)bits.push((v>>b)&1)};
  push(4,4);push(raw.length,8);raw.forEach(b=>push(b,8));
  for(let i=0;i<4&&bits.length<128;i++)bits.push(0);
  while(bits.length%8!==0)bits.push(0);
  const dcw=[];for(let i=0;i<bits.length;i+=8){let v=0;for(let b=0;b<8;b++)v=(v<<1)|bits[i+b];dcw.push(v)}
  const pad=[0xec,0x11];let pi=0;while(dcw.length<16)dcw.push(pad[(pi++)%2]);
  const all=dcw.concat(_qrRsEnc(dcw,10)),ab=[];
  all.forEach(cw=>{for(let b=7;b>=0;b--)ab.push((cw>>b)&1)});
  const N=21,grid=Array.from({length:N},()=>new Array(N).fill(null)),fn=Array.from({length:N},()=>new Array(N).fill(false));
  const sf=(r,c,v)=>{grid[r][c]=v;fn[r][c]=true};
  const df=(tr,tc)=>{for(let r=-1;r<=7;r++)for(let c=-1;c<=7;c++){const rr=tr+r,cc=tc+c;if(rr>=0&&rr<N&&cc>=0&&cc<N)sf(rr,cc,(r===-1||r===7||c===-1||c===7)?0:(r===0||r===6||c===0||c===6||(r>=2&&r<=4&&c>=2&&c<=4))?1:0)}};
  df(0,0);df(0,N-7);df(N-7,0);
  for(let i=8;i<N-8;i++){const v=i%2===0?1:0;sf(6,i,v);sf(i,6,v)}
  sf(N-8,8,1);
  for(let i=0;i<9;i++){if(i!==6){fn[8][i]=true;fn[i][8]=true}}
  for(let i=0;i<8;i++){fn[8][N-1-i]=true;if(i<7)fn[N-1-i][8]=true}
  let bi=0,up=true,col=N-1;
  while(col>0){if(col===6)col--;for(let k=0;k<N;k++){const r=up?N-1-k:k;for(const dc of[0,-1]){const cc=col+dc;if(!fn[r][cc])grid[r][cc]=bi<ab.length?ab[bi++]:0}}up=!up;col-=2}
  const mfns=[(r,c)=>(r+c)%2===0,(r,c)=>r%2===0,(r,c)=>c%3===0,(r,c)=>(r+c)%3===0,(r,c)=>((r>>1)+Math.floor(c/3))%2===0,(r,c)=>((r*c)%2+(r*c)%3)===0,(r,c)=>(((r*c)%2+(r*c)%3)%2)===0,(r,c)=>(((r+c)%2+(r*c)%3)%2)===0];
  const af=(g,mid)=>{const fd=mid;let rem=fd<<10;for(let i=4;i>=0;i--)if((rem>>(i+10))&1)rem^=(0b10100110111<<i);const fmt=((fd<<10)|rem)^0b101010000010010;for(let i=0;i<6;i++)g[8][i]=(fmt>>(14-i))&1;g[8][7]=(fmt>>8)&1;g[8][8]=(fmt>>7)&1;g[7][8]=(fmt>>6)&1;for(let i=0;i<6;i++)g[5-i][8]=(fmt>>(5-i))&1;for(let i=0;i<7;i++)g[N-1-i][8]=(fmt>>(14-i))&1;for(let i=0;i<8;i++)g[8][N-8+i]=(fmt>>(7-i))&1};
  const pen=g=>{let p=0;for(let r=0;r<N;r++){let run=1;for(let c=1;c<N;c++){if(g[r][c]===g[r][c-1]){run++;if(run===5)p+=3;else if(run>5)p++}else run=1}}for(let c=0;c<N;c++){let run=1;for(let r=1;r<N;r++){if(g[r][c]===g[r-1][c]){run++;if(run===5)p+=3;else if(run>5)p++}else run=1}}return p};
  let best=null,bp=1e9;
  mfns.forEach((mfn,mid)=>{const g=grid.map(r=>r.slice());for(let r=0;r<N;r++)for(let c=0;c<N;c++)if(!fn[r][c]&&mfn(r,c))g[r][c]^=1;af(g,mid);const s=pen(g);if(s<bp){bp=s;best=g}});
  return best;
}
function renderStageQrCanvas(stage, size=2000){
  const c=document.createElement('canvas');c.width=size;c.height=size;
  const ctx=c.getContext('2d');
  const zoneColors={1:'#1f9d78',2:'#e0705f',3:'#2d6fb5',4:'#1d9bb0',5:'#b8891a'};
  const accent=zoneColors[stage.zoneNum]||'#2d6fb5';
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,size,size);
  ctx.strokeStyle=accent;ctx.lineWidth=size*0.012;
  ctx.beginPath();ctx.roundRect(size*0.02,size*0.02,size*0.96,size*0.96,size*0.04);ctx.stroke();
  ctx.fillStyle=accent;
  ctx.beginPath();ctx.roundRect(size*0.18,size*0.048,size*0.64,size*0.055,size*0.028);ctx.fill();
  ctx.fillStyle='#ffffff';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font=`800 ${Math.round(size*0.028)}px Prompt, Sarabun, sans-serif`;
  ctx.fillText(`WAGHOR AQUA QUEST · ด่านที่ ${stage.id} / STAGE ${stage.id}`,size/2,size*0.0755);
  ctx.fillStyle='#1d3a52';
  ctx.font=`800 ${Math.round(size*0.038)}px Prompt, Sarabun, sans-serif`;
  ctx.fillText(stage.name,size/2,size*0.14);
  ctx.fillStyle='#566e80';
  ctx.font=`600 ${Math.round(size*0.023)}px Prompt, Sarabun, sans-serif`;
  ctx.fillText(stage.name_en,size/2,size*0.182);
  const qr=buildQrV1M(stage.code),mod=Math.floor((size*0.54)/21),qSize=mod*21,qx=(size-qSize)/2,qy=size*0.225;
  ctx.fillStyle='#0f2337';
  for(let r=0;r<21;r++)for(let c2=0;c2<21;c2++)if(qr[r][c2])ctx.fillRect(qx+c2*mod,qy+r*mod,mod,mod);
  ctx.fillStyle='#f0f8fb';ctx.strokeStyle=accent;ctx.lineWidth=size*0.0035;
  ctx.beginPath();ctx.roundRect(size*0.18,size*0.80,size*0.64,size*0.088,size*0.022);ctx.fill();ctx.stroke();
  ctx.fillStyle='#1d3a52';
  ctx.font=`800 ${Math.round(size*0.036)}px Prompt, Sarabun, sans-serif`;
  ctx.fillText(`รหัสสำรอง / PIN: ${stage.code}`,size/2,size*0.844);
  ctx.fillStyle='#64788a';
  ctx.font=`500 ${Math.round(size*0.02)}px Sarabun, sans-serif`;
  ctx.fillText('สแกน QR ในหน้าเกมเพื่อปลดล็อก · พิพิธภัณฑ์สัตว์น้ำหว้ากอ',size/2,size*0.93);
  return c;
}
function openAdminQrGallery(){
  sfx.adminOpen();
  const grid=document.getElementById('qrAdmGrid');
  if(!grid) return;
  grid.innerHTML='';
  STAGES_DATA.forEach(st=>{
    const card=document.createElement('div');
    card.style.cssText='background:#f8fbfd;border:1.5px solid #c5d9e4;border-radius:16px;padding:10px;text-align:center;display:flex;flex-direction:column;gap:8px';
    const preview=renderStageQrCanvas(st,500);
    preview.style.cssText='width:100%;height:auto;border-radius:10px;box-shadow:none';
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='btn gold';
    btn.style.cssText='min-height:38px;padding:7px 10px;font-size:.82rem';
    btn.textContent=L(`⬇️ โหลด PNG 2000px (ด่าน ${st.id})`,`⬇️ Download 2000px PNG (Stage ${st.id})`);
    btn.onclick=async()=>{
      const hi=renderStageQrCanvas(st,2000);
      await saveOrShareCanvasImage(hi,`waghor-stage-${st.id}-qr-2000x2000.png`,`Stage ${st.id} QR Code`);
    };
    card.appendChild(preview);
    card.appendChild(btn);
    grid.appendChild(card);
  });
  document.getElementById('qrAdminModal').classList.add('show');
}
function closeAdminQrGallery(){
  sfx.tap();
  document.getElementById('qrAdminModal').classList.remove('show');
}

/* --- Staff Auth & Demo Unlock --- */
var staffAuthOk=false, staffTargetAction='unlock';
function runStaffAction_(mode){
  staffAuthOk=true;
  if(mode==='report') openFeedbackReport();
  else if(mode==='qr') openAdminQrGallery();
  else unlockAllForDemo();
}
function openStaffPin(mode='unlock'){
  staffTargetAction=mode;
  if(hasValidAdminSso()){
    runStaffAction_(mode);
    return;
  }
  const msg=L('กรุณาเข้าสู่ระบบผ่าน Waghor Central SSO ก่อนใช้งานโหมดเจ้าหน้าที่','Please sign in via Waghor Central SSO to access admin controls');
  if(window.WaghorAuth && typeof window.WaghorAuth.requireAuth==='function'){
    window.WaghorAuth.requireAuth(msg);
  }else{
    sfx.bad();toast(msg);
  }
}
function closeStaffPin(){if(window._staffPinVal) window._staffPinVal.reset();document.getElementById('staffModal').classList.remove('show')}
function confirmStaffPin(overrideMode){
  const mode=overrideMode||staffTargetAction||'unlock';
  if(hasValidAdminSso()){
    closeStaffPin();
    runStaffAction_(mode);
  }else{
    const msg=L('ต้องยืนยันตัวตนผ่าน Waghor Central SSO ก่อน','Waghor Central SSO authentication required');
    if(window.WaghorAuth && typeof window.WaghorAuth.requireAuth==='function'){
      window.WaghorAuth.requireAuth(msg);
    }
    sfx.bad();toast(msg);
  }
}
function unlockAllForDemo(){
  if(!S.name){
    S.name=L('เจ้าหน้าที่พิพิธภัณฑ์','Staff Member');
    const nmInput=document.getElementById('nmName');if(nmInput) nmInput.value=S.name;
    const certInput=document.getElementById('certName');if(certInput&&!certInput.value) certInput.value=S.name;
  }
  const nmModal=document.getElementById('nameModal');
  if(nmModal) nmModal.classList.remove('show');
  STAGES_DATA.forEach(s=>{
    const m=DEFAULT_STAGE_MAX[s.id]||10;
    Object.assign(S.stages[s.id],{unlocked:true,passed:true,score:m,max:m});
  });
  save();sfx.win();renderMap();renderStart();
  if(document.getElementById('viewStart').classList.contains('active')){
    go('viewMap');
  }
  toast(L('เข้าสู่โหมดเจ้าหน้าที่: ปลดล็อกครบ 7 ด่านพร้อมรับเกียรติบัตรทันที 🎉','Staff Mode: All 7 stages unlocked & ready 🎉'));
}

/* --- SWR Cache, Webhook/Sheet Override & Local History --- */
let cloudFeedbackCache=[];
let cloudPlaySummaryCache=[]; // เก็บเฉพาะในหน่วยความจำชั่วคราวเมื่อผู้ดูแลกดดึงข้อมูลจาก Google Sheet เท่านั้น (ไม่ลง localStorage เครื่องผู้เล่น)
let cloudPlayDailyCache=[];
let cloudPlayDailySupported=false;
let fbrPlayMode='monthly';
let fbrSelectedDay='';
const FBR_SWR_CACHE_KEY='wk_admin_feedback_swr_v1';
let fbrSwrCachedAt=0;

function formatFbrClock(ts){
  if(!ts) return '';
  try{ return new Date(ts).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'}); }catch(_){ return ''; }
}
function setFbrSyncStatus(text, showRetry){
  const bar=document.getElementById('fbrSyncBar');
  const txt=document.getElementById('fbrSyncStatus');
  const rBtn=document.getElementById('fbrRetryBtn');
  if(!bar || !txt) return;
  if(!text && !showRetry){
    bar.style.display='none';
    if(rBtn) rBtn.style.display='none';
    return;
  }
  txt.textContent=text||'';
  bar.style.display='flex';
  if(rBtn) rBtn.style.display=showRetry?'inline-flex':'none';
}
function loadFeedbackSwrCache(){
  const webhook=getActiveWebhookUrl();
  if(!webhook) return false;
  const raw=safeStorageGet(FBR_SWR_CACHE_KEY);
  if(!raw) return false;
  try{
    const parsed=JSON.parse(raw);
    if(!parsed || parsed.webhook!==webhook) return false;
    let loaded=false;
    if(Array.isArray(parsed.items)){
      cloudFeedbackCache=parsed.items;
      loaded=true;
    }
    if(Array.isArray(parsed.summary)){
      cloudPlaySummaryCache=parsed.summary;
      loaded=true;
    }
    if(Array.isArray(parsed.daily)){
      cloudPlayDailyCache=parsed.daily;
      loaded=true;
    }
    if(typeof parsed.dailySupported==='boolean'){
      cloudPlayDailySupported=parsed.dailySupported;
    }else if(Array.isArray(parsed.daily) && parsed.daily.length){
      cloudPlayDailySupported=true;
    }
    fbrSwrCachedAt=Number(parsed.savedAt)||0;
    return loaded;
  }catch(_){
    return false;
  }
}
function saveFeedbackSwrCache(webhook){
  try{
    const savedAt=Date.now();
    fbrSwrCachedAt=savedAt;
    safeStorageSet(FBR_SWR_CACHE_KEY,JSON.stringify({
      savedAt,
      webhook,
      items:Array.isArray(cloudFeedbackCache)?cloudFeedbackCache:[],
      summary:Array.isArray(cloudPlaySummaryCache)?cloudPlaySummaryCache:[],
      daily:Array.isArray(cloudPlayDailyCache)?cloudPlayDailyCache:[],
      dailySupported:!!cloudPlayDailySupported
    }));
  }catch(_){}
}
function getActiveSheetViewUrl(){
  return (SURVEY_CONFIG.sheetViewUrl || safeStorageGet('wk_admin_sheet_url') || '').trim();
}
const FB_HIST_KEY='wk_fb_history_v1';
function fbReadHistory(){
  try{const h=JSON.parse(localStorage.getItem(FB_HIST_KEY)||'[]');return Array.isArray(h)?h:[]}catch(e){return []}
}
function fbSaveHistoryItem(entry){
  try{
    const h=fbReadHistory().filter(x=>x.id!==entry.id);
    h.unshift(entry);
    localStorage.setItem(FB_HIST_KEY,JSON.stringify(h.slice(0,300)));
  }catch(e){}
}
function fbMergeAllItems(){
  const map=new Map();
  const keyOf=x=>x.id||`${x.dateStr||''}_${x.name||''}_${x.rating||''}_${x.comment||''}`;
  cloudFeedbackCache.forEach(x=>map.set(keyOf(x),x));
  fbReadHistory().forEach(x=>{
    const k=keyOf(x);
    if(!map.has(k)){
      // เช็กซ้ำด้วยเวลา+ชื่อ+ดาว เผื่อ Sheet ไม่ได้คืนคอลัมน์ id ในสคริปต์รุ่นเก่า
      const dup=cloudFeedbackCache.some(c=>c.dateStr===x.dateStr && c.name===x.name && +c.rating===+x.rating);
      if(!dup) map.set(k,x);
    }
  });
  return [...map.values()];
}

/* --- Feedback & Analytics Report Dashboard --- */
function normMonth(m, ts, dateStr){
  let s=String(m||'').trim();
  let match = s.match(/^(\d{4})[-/.](\d{1,2})/);
  if(match){
    let y=+match[1], mo=String(+match[2]).padStart(2,'0');
    if(y>2400) y-=543; // แปลง พ.ศ. เป็น ค.ศ.
    return `${y}-${mo}`;
  }
  // ถ้าไม่มี month ลองแกะจาก dateStr หรือ ts
  const str = String(dateStr||ts||'');
  match = str.match(/^(\d{4})[-/.](\d{1,2})/);
  if(match){
    let y=+match[1], mo=String(+match[2]).padStart(2,'0');
    if(y>2400) y-=543;
    return `${y}-${mo}`;
  }
  const now=new Date();
  return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
}

function formatMonthName(ym){
  if(ym==='all') return L('📊 ทุกเดือนรวมกัน','📊 All Months');
  const [y,m]=ym.split('-').map(Number);
  if(!y||!m) return ym;
  const d=new Date(y,m-1,1);
  const label=d.toLocaleDateString(LANG==='en'?'en-US':'th-TH',{month:'long',year:'numeric'});
  return `${label} (${ym})`;
}

function syncOpenSheetBtnHref(){
  const btn=document.getElementById('fbrOpenSheetBtn');
  if(!btn) return '';
  const si=document.getElementById('fbrSheetLinkInput');
  const sVal=si&&si.value ? si.value.trim() : '';
  const url=sVal || getActiveSheetViewUrl();
  btn.href=url || '#';
  return url;
}

function openFeedbackReport(){
  sfx.adminOpen();
  const wi=document.getElementById('fbrWebhookInput');
  const si=document.getElementById('fbrSheetLinkInput');
  if(wi) wi.value=getActiveWebhookUrl();
  if(si) si.value=getActiveSheetViewUrl();
  syncOpenSheetBtnHref();
  const ti=document.getElementById('fbrTokenInput');
  if(ti) ti.value=safeStorageGet('wk_admin_token')||'';
  const det=document.getElementById('fbrSetupDetails');
  if(det) det.open=!getActiveWebhookUrl();

  const hasSwr=loadFeedbackSwrCache();
  if(hasSwr){
    const clk=formatFbrClock(fbrSwrCachedAt);
    setFbrSyncStatus(L(`📦 แสดงแคชล่าสุด${clk?' ('+clk+')':''} · กำลังอัปเดตจาก Sheet...`,`📦 Showing cached data${clk?' ('+clk+')':''} · Updating...`),false);
  }else{
    setFbrSyncStatus('',false);
  }
  populateFeedbackMonths();
  renderFeedbackReport();
  document.getElementById('feedbackReportModal').classList.add('show');
  if(getActiveWebhookUrl()){
    fetchFeedbackFromSheet(true);
  }
}

function populateFeedbackMonths(){
  const sel=document.getElementById('fbMonthSelect');
  const all=fbMergeAllItems();
  const monthsSet=new Set();
  all.forEach(x=>{
    const m=normMonth(x.month, x.ts, x.dateStr);
    x.month=m;
    if(m) monthsSet.add(m);
  });
  (cloudPlaySummaryCache||[]).forEach(r=>{
    if(r && r.month && /^\d{4}-\d{2}$/.test(r.month)) monthsSet.add(r.month);
  });
  const now=new Date();
  const curYm=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  if(!monthsSet.size) monthsSet.add(curYm);
  const months=[...monthsSet].sort().reverse();
  if(sel){
    const prevVal=sel.value;
    // นำตัวเลือก 'all' (ทุกเดือนรวมกัน) ขึ้นเป็นอันดับแรกเสมอ เพื่อให้เปิดดูข้อมูลทั้งหมดได้ทันที!
    sel.innerHTML=`<option value="all">${formatMonthName('all')}</option>`+months.map(m=>`<option value="${m}">${formatMonthName(m)}</option>`).join('');
    if(prevVal && (months.includes(prevVal)||prevVal==='all')) sel.value=prevVal;
    else sel.value='all'; // ค่าเริ่มต้นเลือก "ทุกเดือนรวมกัน"
  }
}

function closeFeedbackReport(){
  sfx.tap();
  document.getElementById('feedbackReportModal').classList.remove('show');
}

function saveSheetConfigFromModal(){
  sfx.adminSave();
  const wi=document.getElementById('fbrWebhookInput');
  const si=document.getElementById('fbrSheetLinkInput');
  const wVal=(wi?wi.value:'').trim();
  const sVal=(si?si.value:'').trim();
  const tEl=document.getElementById('fbrTokenInput');
  const tVal=(tEl?tEl.value:'').trim();
  SURVEY_CONFIG.sheetWebhookUrl=wVal;
  SURVEY_CONFIG.sheetViewUrl=sVal;
  try{
    safeStorageSet('wk_admin_webhook_url',wVal);
    safeStorageSet('wk_admin_sheet_url',sVal);
    safeStorageSet('wk_admin_token',tVal);
  }catch(e){}
  syncOpenSheetBtnHref();
  sfx.ok();
  toast(L('บันทึกลิงก์เชื่อมต่อ Google Sheet แล้ว 💾','Google Sheet URLs saved 💾'));
  if(wVal) fetchFeedbackFromSheet();
}

function copySheetLinkFallback(url){
  const notify=()=>{
    sfx.ok();
    toast(L('คัดลอกลิงก์แล้ว วางในเบราว์เซอร์ได้เลย','Link copied! Paste it in your browser'));
  };
  const fallback=()=>{
    const ta=document.createElement('textarea');
    ta.value=url;ta.style.position='fixed';ta.style.opacity='0';
    document.body.appendChild(ta);ta.select();
    try{document.execCommand('copy');}catch(err){}
    ta.remove();
    notify();
  };
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(url).then(notify).catch(fallback);
  }else{
    fallback();
  }
}

function openConnectedGoogleSheet(e){
  if(e) e.preventDefault();
  const url=syncOpenSheetBtnHref();
  if(!url){
    sfx.bad();
    const det=document.getElementById('fbrSetupDetails');
    if(det) det.open=true;
    toast(L('กรุณาวางลิงก์หน้าตาราง Google Sheet ในช่องตั้งค่า','Please set your Google Sheet URL in the setup box first'));
    return false;
  }
  let win=null;
  try{
    win=window.open(url,'_blank');
    if(win){
      try{win.opener=null;}catch(_){}
    }
  }catch(_){}
  if(!win){
    copySheetLinkFallback(url);
  }
  return false;
}

async function fetchWithTimeout(url, options={}, timeoutMs=20000){
  const controller=typeof AbortController!=='undefined'?new AbortController():null;
  const timer=controller?setTimeout(()=>controller.abort(),timeoutMs):null;
  try{
    return await fetch(url, controller?{...options,signal:controller.signal}:options);
  }finally{
    if(timer) clearTimeout(timer);
  }
}

let _feedbackFetchInFlight=null;

async function fetchFeedbackFromSheet(silent=false){
  const webhook=getActiveWebhookUrl();
  if(!webhook){
    if(!silent){
      sfx.bad();
      const det=document.getElementById('fbrSetupDetails');
      if(det) det.open=true;
      toast(L('กรุณาตั้งค่า Google Apps Script Web App URL ก่อน','Please configure the Google Apps Script Web App URL first'));
    }
    return;
  }
  if(_feedbackFetchInFlight) return _feedbackFetchInFlight;
  const btn=document.getElementById('fbrFetchCloudBtn');
  if(btn){
    btn.disabled=true;
    btn.textContent=L('⏳ กำลังดึงข้อมูลจาก Sheet...','⏳ Loading from Sheet...');
  }
  const clk=formatFbrClock(fbrSwrCachedAt);
  setFbrSyncStatus(
    fbrSwrCachedAt
      ? L(`📦 แสดงแคชล่าสุด${clk?' ('+clk+')':''} · กำลังอัปเดตจาก Sheet...`,`📦 Cached${clk?' ('+clk+')':''} · Syncing latest...`)
      : L('⏳ กำลังเชื่อมต่อ Google Sheets...','⏳ Connecting to Google Sheets...'),
    false
  );
  _feedbackFetchInFlight=(async ()=>{
    try{
      const ssoTok=(window.WaghorAuth && typeof window.WaghorAuth.getToken==='function' ? window.WaghorAuth.getToken() : '') || '';
      const rawTok=(safeStorageGet('wk_admin_token')||'').trim();

      const fetchSheetAction=async (actionName)=>{
        try{
          const res=await fetchWithTimeout(webhook,{
            method:'POST',
            credentials:'omit',
            redirect:'follow',
            headers:{'Content-Type':'text/plain;charset=utf-8'},
            body:JSON.stringify({action:actionName,sessionToken:ssoTok,token:rawTok})
          },20000);
          return await res.json();
        }catch(e2){
          if(actionName==='session_summary') console.error('fetch session_summary failed',e2);
          return null;
        }
      };

      // ดึงข้อมูลแบบประเมินและตารางสรุปยอดผู้เล่นจริง (Play_Summary) พร้อมกันแบบขนาน
      const [data, sData]=await Promise.all([
        fetchSheetAction('list'),
        fetchSheetAction('session_summary').catch(se=>{console.error('fetch session_summary error',se);return null;})
      ]);

      if(data&&(data.error==='unauthorized'||data.error==='token_not_set')){
        populateFeedbackMonths();
        renderFeedbackReport();
        setFbrSyncStatus(
          data.error==='token_not_set'
            ? L('🔑 ยังไม่ได้ตั้ง ADMIN_TOKEN ใน Apps Script','🔑 ADMIN_TOKEN not set in Apps Script')
            : L('🔑 รหัสลับ ADMIN_TOKEN ไม่ตรง — แก้ไขแล้วลองใหม่','🔑 ADMIN_TOKEN mismatch — update and retry'),
          true
        );
        if(!silent){
          sfx.bad();
          const det=document.getElementById('fbrSetupDetails');
          if(det) det.open=true;
          toast(data.error==='token_not_set'
            ? L('ใน Apps Script ยังไม่ได้ตั้งรหัส ADMIN_TOKEN (หรือคัดลอกโค้ดใหม่ไปวางแล้ว Deploy > New version)','Please update Apps Script code and Deploy > New version')
            : L('รหัสลับ 🔑 ไม่ตรงกับ ADMIN_TOKEN ใน Apps Script','Admin token 🔑 does not match ADMIN_TOKEN in Apps Script'));
        }
        return;
      }
      const items = Array.isArray(data&&data.items) ? data.items : (Array.isArray(data&&data.data) ? data.data : (Array.isArray(data) ? data : null));
      if(items){
        cloudFeedbackCache=items;
        if(sData && Array.isArray(sData.rows)){
          cloudPlaySummaryCache = sData.rows.map(r=>{
            const lbl=String(r[0]||'').replace(/^'/,'');
            const isOld=r.length>=11;
            return {
              label: lbl,
              month: /^\d{4}-\d{2}$/.test(lbl) ? lbl : '',
              allTot: Number(isOld ? (r[7]||0) : (r[1]||0)),
              allPass: Number(isOld ? (r[8]||0) : (r[2]||0)),
              allFail: Number(isOld ? (r[9]||0) : (r[3]||0)),
              rate: Number(isOld ? (r[10]||0) : (r[4]||0))
            };
          });
        }
        if(sData && Array.isArray(sData.dailyRows)){
          cloudPlayDailySupported = true;
          cloudPlayDailyCache = sData.dailyRows.map(r=>{
            const d=String(r[0]||'').replace(/^'/,'').trim();
            return {
              date: d,
              month: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.slice(0,7) : '',
              allTot: Number(r[1]||0),
              allPass: Number(r[2]||0),
              allFail: Number(r[3]||0),
              rate: Number(r[4]||0)
            };
          }).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x.date));
        }else if(sData && !sData.error){
          cloudPlayDailySupported = false;
        }
        saveFeedbackSwrCache(webhook);
        populateFeedbackMonths();
        renderFeedbackReport();
        const syncedClk=formatFbrClock(fbrSwrCachedAt);
        setFbrSyncStatus(
          L(`✅ ซิงค์ล่าสุด${syncedClk?' '+syncedClk:''} (${fbMergeAllItems().length} รายการ)`,`✅ Synced${syncedClk?' at '+syncedClk:''} (${fbMergeAllItems().length} entries)`),
          false
        );
        if(!silent){
          sfx.ok();
          const totalMerged=fbMergeAllItems().length;
          toast(L(`ดึงข้อมูลสำเร็จ (${totalMerged} รายการ) 📊`,`Synced ${totalMerged} entries 📊`));
        }
      }else{
        populateFeedbackMonths();
        renderFeedbackReport();
        setFbrSyncStatus(
          fbrSwrCachedAt
            ? L(`⚠️ ซิงค์ไม่สำเร็จ — กำลังแสดงแคชล่าสุด (${formatFbrClock(fbrSwrCachedAt)})`,`⚠️ Sync incomplete — showing cached data`)
            : L('⚠️ ยังไม่ได้รับรายการข้อมูลจาก Sheet — กดลองใหม่ได้','⚠️ No data returned from Sheet — retry anytime'),
          true
        );
        if(!silent){
          const localCnt=fbReadHistory().length;
          if(localCnt>0){
            toast(L(`แสดงข้อมูลในเครื่อง ${localCnt} รายการ (หากต้องการดึงจากเครื่องอื่น ให้คัดลอกโค้ด Apps Script ใหม่ไป Deploy > New version)`,`Showing ${localCnt} local entries`));
          }else{
            toast(L('ยังไม่มีรายการส่งกลับจาก Sheet (ตรวจสอบว่ากด Deploy > New version ใน Apps Script แล้ว)','No list returned from Sheet yet (ensure Apps Script is deployed as New version)'));
          }
        }
      }
    }catch(err){
      populateFeedbackMonths();
      renderFeedbackReport();
      setFbrSyncStatus(
        fbrSwrCachedAt
          ? L(`⚠️ เชื่อมต่อไม่สำเร็จ — กำลังแสดงแคชล่าสุด (${formatFbrClock(fbrSwrCachedAt)})`,`⚠️ Network error — showing cached data`)
          : L('⚠️ ดึงข้อมูลจาก Sheet ไม่สำเร็จ — กรุณากดลองใหม่','⚠️ Failed to sync from Sheet — tap Retry'),
        true
      );
      if(!silent){
        sfx.bad();
        toast(L('ไม่สามารถดึงข้อมูลจาก Sheet ได้ กรุณาตรวจสอบสิทธิ์ Web App (Anyone)','Could not fetch data. Check Web App access (Anyone).'));
      }
    }finally{
      _feedbackFetchInFlight=null;
      if(btn){
        btn.disabled=false;
        btn.textContent=L('🔄 ดึงข้อมูลล่าสุดจาก Sheet','🔄 Sync Latest Data from Sheet');
      }
    }
  })();
  return _feedbackFetchInFlight;
}

function getFilteredFeedback(){
  const sel=document.getElementById('fbMonthSelect');
  const ym=sel?sel.value:'all';
  const all=fbMergeAllItems();
  all.forEach(x=>{ x.month = normMonth(x.month, x.ts, x.dateStr); });
  return ym==='all' ? all : all.filter(x=>x.month===ym);
}

function shortMonthLabel(ym){
  const m=/^(\d{4})-(\d{2})$/.exec(String(ym||''));
  if(!m) return String(ym||'');
  const thM=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
  const enM=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const idx=Math.max(0,Math.min(11,parseInt(m[2],10)-1));
  return LANG==='en' ? `${enM[idx]} ${m[1].slice(2)}` : `${thM[idx]} ${String(parseInt(m[1],10)+543).slice(2)}`;
}

function getLocalYmd(offsetDays=0){
  const d=new Date();
  d.setDate(d.getDate()+offsetDays);
  const y=d.getFullYear();
  const m=String(d.getMonth()+1).padStart(2,'0');
  const day=String(d.getDate()).padStart(2,'0');
  return `${y}-${m}-${day}`;
}
function shortDayLabel(ymd){
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd||''));
  if(!m) return String(ymd||'');
  const thM=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
  const enM=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const idx=Math.max(0,Math.min(11,parseInt(m[2],10)-1));
  const day=parseInt(m[3],10);
  return LANG==='en' ? `${day} ${enM[idx]}` : `${day} ${thM[idx]}`;
}
function formatThaiDayLabel(ymd, withTag=true){
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd||''));
  if(!m) return String(ymd||'');
  const thM=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
  const enM=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const idx=Math.max(0,Math.min(11,parseInt(m[2],10)-1));
  const day=parseInt(m[3],10);
  const yr=parseInt(m[1],10);
  let base = LANG==='en' ? `${day} ${enM[idx]} ${yr}` : `${day} ${thM[idx]} ${yr+543}`;
  if(withTag){
    if(ymd===getLocalYmd(0)) base += LANG==='en' ? ' (Today)' : ' (วันนี้)';
    else if(ymd===getLocalYmd(-1)) base += LANG==='en' ? ' (Yesterday)' : ' (เมื่อวาน)';
  }
  return base;
}
function setPlayStatsMode(mode){
  fbrPlayMode = (mode==='daily' ? 'daily' : 'monthly');
  renderPlaySummaryCharts();
}
function selectPlayStatsDay(ymd){
  fbrSelectedDay = String(ymd||'').trim();
  renderPlaySummaryCharts();
}
function renderPlaySummaryCharts(){
  const bodyEl=document.getElementById('fbrPlayBody');
  const badgeEl=document.getElementById('fbrPlayBadge');
  const titleEl=document.getElementById('fbrPlayTitle');
  if(!bodyEl) return;
  if(titleEl) titleEl.textContent=L('📊 สถิติผู้เล่นจริง (ไม่รวม Admin)','📊 Real Player Stats (Excl. Admin)');
  const sel=document.getElementById('fbMonthSelect');
  const ym=sel?sel.value:'all';
  if(badgeEl) badgeEl.textContent=ym==='all'?L('ทุกเดือนสะสม','All-Time Total'):formatMonthName(ym);

  const hasMonthly = Array.isArray(cloudPlaySummaryCache) && cloudPlaySummaryCache.length>0;
  const hasDaily = Array.isArray(cloudPlayDailyCache) && cloudPlayDailyCache.length>0;
  if(!hasMonthly && !hasDaily && !cloudPlayDailySupported){
    bodyEl.innerHTML=`<div class="ps-empty">${L('ยังไม่มีข้อมูลสถิติรอบเล่น — กดปุ่ม "🔄 ดึงข้อมูลล่าสุดจาก Sheet" (และตรวจสอบว่า Deploy Apps Script v2 เป็น New version แล้ว)','No play session data yet — tap "🔄 Sync Latest Data from Sheet" (ensure Apps Script v2 is deployed as New version).')}</div>`;
    return;
  }

  const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const modeTabsHtml=`
    <div class="ps-mode-tabs" role="tablist" aria-label="${L('เลือกมุมมองสถิติผู้เล่น','Select player stats view')}">
      <button type="button" class="ps-mode-btn${fbrPlayMode==='monthly'?' on':''}" role="tab" aria-selected="${fbrPlayMode==='monthly'}" onclick="setPlayStatsMode('monthly')">📅 ${L('รายเดือน','Monthly')}</button>
      <button type="button" class="ps-mode-btn${fbrPlayMode==='daily'?' on':''}" role="tab" aria-selected="${fbrPlayMode==='daily'}" onclick="setPlayStatsMode('daily')">📆 ${L('รายวัน','Daily')}</button>
    </div>`;

  if(fbrPlayMode==='daily'){
    if(!cloudPlayDailySupported && !hasDaily){
      if(badgeEl) badgeEl.textContent=L('รายวัน','Daily');
      bodyEl.innerHTML=`${modeTabsHtml}
        <div class="ps-day-notice">
          <b>⚙️ ${L('อัปเดต Apps Script เพื่อเปิดใช้งานสถิติรายวัน','Update Apps Script to enable Daily Stats')}</b><br>
          ${L('กดปุ่ม "📋 คัดลอกโค้ด Apps Script" ด้านล่าง นำไปวางทับโค้ดเดิมใน Google Apps Script แล้วกด <b>Deploy &gt; Manage deployments &gt; แก้ไข &gt; New version &gt; Deploy</b> จากนั้นกด "🔄 ดึงข้อมูลล่าสุดจาก Sheet" อีกครั้ง','Tap "📋 Copy Apps Script Code" below, replace the code in Google Apps Script, deploy a <b>New version</b>, then tap "🔄 Sync Latest Data from Sheet".')}
        </div>`;
      return;
    }

    const todayYmd=getLocalYmd(0);
    const yestYmd=getLocalYmd(-1);
    const scopedDays=(ym==='all' ? cloudPlayDailyCache : cloudPlayDailyCache.filter(x=>x.month===ym));
    const dayMap=new Map(cloudPlayDailyCache.map(x=>[x.date,x]));

    let activeDate=fbrSelectedDay;
    const isExplicitQuick=(activeDate===todayYmd || activeDate===yestYmd);
    if(!activeDate || (ym!=='all' && !isExplicitQuick && !activeDate.startsWith(ym+'-'))){
      if(scopedDays.some(x=>x.date===todayYmd)) activeDate=todayYmd;
      else if(scopedDays.length) activeDate=scopedDays[0].date;
      else activeDate=todayYmd;
      fbrSelectedDay=activeDate;
    }

    const active = dayMap.get(activeDate) || {date:activeDate,month:activeDate.slice(0,7),allTot:0,allPass:0,allFail:0,rate:0};
    if(badgeEl) badgeEl.textContent=formatThaiDayLabel(activeDate, true);

    const rate=Math.max(0,Math.min(100,Number(active.rate||0)));
    const r=21, circ=2*Math.PI*r, dash=(rate/100)*circ;
    const passPct=active.allTot?Math.round((active.allPass/active.allTot)*100):0;
    const failPct=active.allTot?(100-passPct):0;

    // Dropdown options: all scopedDays + activeDate if not in list
    const optDates=[...scopedDays];
    if(!optDates.some(x=>x.date===activeDate)){
      optDates.unshift({date:activeDate,month:activeDate.slice(0,7),allTot:active.allTot,allPass:active.allPass,allFail:active.allFail,rate:active.rate});
    }
    const dayOptionsHtml=optDates.map(row=>{
      const cntTxt=LANG==='en'?`(${row.allTot})`:`(${row.allTot} คน)`;
      return `<option value="${esc(row.date)}"${row.date===activeDate?' selected':''}>${esc(formatThaiDayLabel(row.date,true))} — ${cntTxt}</option>`;
    }).join('');

    let dailyTrendHtml='';
    if(scopedDays.length){
      const recent=[...scopedDays].slice(0,14).reverse();
      const maxTot=Math.max(1,...recent.map(x=>x.allTot));
      dailyTrendHtml=`
        <div class="ps-subhead">${L(`📈 ยอดผู้เล่นรายวัน (${recent.length} วันล่าสุด · แตะแท่งเพื่อเลือกวัน)`,`📈 Daily Plays (Last ${recent.length} Days · Tap a bar)`)}</div>
        <div class="ps-trend">
          ${recent.map(row=>{
            const hTot=Math.max(6,Math.round((row.allTot/maxTot)*64));
            const hPass=row.allTot?Math.round((row.allPass/row.allTot)*hTot):0;
            const hFail=Math.max(0,hTot-hPass);
            const isSel=(activeDate===row.date);
            return `<div class="ps-col clickable${isSel?' sel':''}" onclick="selectPlayStatsDay('${esc(row.date)}')" title="${esc(formatThaiDayLabel(row.date,false))}: ${L('ผ่าน','Pass')} ${row.allPass} / ${L('ไม่ผ่าน','Fail')} ${row.allFail}">
              <div class="ps-col-val">${row.allTot}</div>
              <div class="ps-col-bar" style="height:${hTot}px">
                <div style="height:${hPass}px;background:#27995f"></div>
                <div style="height:${hFail}px;background:#e05a5a"></div>
              </div>
              <div class="ps-col-lbl">${esc(shortDayLabel(row.date))}</div>
            </div>`;
          }).join('')}
        </div>`;
    }

    const sumTot=scopedDays.reduce((s,x)=>s+x.allTot,0);
    const sumPass=scopedDays.reduce((s,x)=>s+x.allPass,0);
    const sumFail=scopedDays.reduce((s,x)=>s+x.allFail,0);
    const sumRate=sumTot?((sumPass/sumTot)*100):0;
    const dayTableRows = (scopedDays.length ? `
      <tr class="ps-sum-row">
        <td>${ym==='all'?L(`รวม ${scopedDays.length} วัน`,`Total (${scopedDays.length}d)`):esc(formatMonthName(ym))}</td>
        <td><b>${sumTot}</b></td>
        <td style="color:#238654">${sumPass}</td>
        <td style="color:#c94545">${sumFail}</td>
        <td><b>${sumRate.toFixed(1)}%</b></td>
      </tr>` : '') + scopedDays.map(row=>`
      <tr class="ps-day-row${row.date===activeDate?' sel':''}" onclick="selectPlayStatsDay('${esc(row.date)}')">
        <td>${esc(formatThaiDayLabel(row.date,true))}</td>
        <td><b>${row.allTot}</b></td>
        <td style="color:#238654">${row.allPass}</td>
        <td style="color:#c94545">${row.allFail}</td>
        <td><b>${Number(row.rate||0).toFixed(1)}%</b></td>
      </tr>`).join('');

    bodyEl.innerHTML=`
      ${modeTabsHtml}
      <div class="ps-day-bar">
        <button type="button" class="ps-day-chip${activeDate===todayYmd?' on':''}" onclick="selectPlayStatsDay('${todayYmd}')">${L('วันนี้','Today')}</button>
        <button type="button" class="ps-day-chip${activeDate===yestYmd?' on':''}" onclick="selectPlayStatsDay('${yestYmd}')">${L('เมื่อวาน','Yesterday')}</button>
        <select class="ps-day-select" aria-label="${L('เลือกวันที่','Select date')}" onchange="selectPlayStatsDay(this.value)">${dayOptionsHtml}</select>
      </div>

      <div class="ps-kpi-grid">
        <div class="ps-kpi"><b>${active.allTot}</b><small>${L('เริ่มเล่นทั้งหมด','Total Plays')}</small></div>
        <div class="ps-kpi ok"><b>${active.allPass}</b><small>${L('ผ่านครบ 7 ด่าน','Passed (7/7)')}</small></div>
        <div class="ps-kpi fail"><b>${active.allFail}</b><small>${L('ยังไม่ผ่าน','Not Passed')}</small></div>
        <div class="ps-kpi">
          <div class="ps-donut-wrap">
            <svg viewBox="0 0 54 54" aria-hidden="true">
              <circle cx="27" cy="27" r="${r}" fill="none" stroke="#f2d2d2" stroke-width="6"></circle>
              <circle cx="27" cy="27" r="${r}" fill="none" stroke="#27995f" stroke-width="6" stroke-linecap="round" stroke-dasharray="${dash.toFixed(1)} ${circ.toFixed(1)}"></circle>
            </svg>
            <span class="ps-donut-pct">${rate.toFixed(0)}%</span>
          </div>
          <small>${L('อัตราผ่าน','Pass Rate')}</small>
        </div>
      </div>

      <div class="ps-bar-card">
        <div class="ps-bar-top">
          <b>🎯 ${L('สัดส่วนผ่าน / ไม่ผ่าน','Pass vs Not Passed')}</b>
          <span class="ps-bar-meta"><span style="color:#238654">${L('ผ่าน','Pass')} ${active.allPass} (${passPct}%)</span> · <span style="color:#c94545">${L('ไม่ผ่าน','Fail')} ${active.allFail} (${failPct}%)</span></span>
        </div>
        <div class="ps-stack">
          <div class="ps-seg-ok" style="width:${active.allTot?passPct:0}%"></div>
          <div class="ps-seg-fail" style="width:${active.allTot?failPct:0}%"></div>
        </div>
      </div>
      <div class="ps-legend">
        <span><i class="ps-dot" style="background:#27995f"></i>${L('ผ่านครบ 7 ด่าน','Passed all 7 stages')}</span>
        <span><i class="ps-dot" style="background:#e05a5a"></i>${L('ยังไม่ผ่าน / ออกกลางคัน','Not passed / dropped off')}</span>
      </div>

      ${dailyTrendHtml || `<div class="ps-empty">${L('ยังไม่มีสถิติการเล่นในช่วงที่เลือก','No play records in the selected period')}</div>`}

      ${scopedDays.length ? `
      <details style="margin-top:8px">
        <summary style="cursor:pointer;font-size:.78rem;font-weight:700;color:#2d7aa6;user-select:none">${L(`📋 ดูตารางตัวเลขรายวัน (${scopedDays.length} วัน)`,`📋 View Daily Table (${scopedDays.length} days)`)}</summary>
        <div class="ps-tbl-wrap">
          <table class="ps-tbl">
            <thead><tr>
              <th>${L('วันที่','Date')}</th>
              <th>${L('เริ่มเล่น','Plays')}</th>
              <th>${L('ผ่าน (7/7)','Passed')}</th>
              <th>${L('ยังไม่ผ่าน','Fail')}</th>
              <th>${L('อัตราผ่าน','Rate')}</th>
            </tr></thead>
            <tbody>${dayTableRows}</tbody>
          </table>
        </div>
      </details>` : ''}
    `;
    return;
  }

  const grandRow = cloudPlaySummaryCache.find(r=>!r.month) || cloudPlaySummaryCache[0] || {label:'',month:'',allTot:0,allPass:0,allFail:0,rate:0};
  const monthlyRows = cloudPlaySummaryCache.filter(r=>!!r.month);
  const active = ym==='all'
    ? grandRow
    : (monthlyRows.find(r=>r.month===ym) || {label:ym,month:ym,allTot:0,allPass:0,allFail:0,rate:0});

  const rate=Math.max(0,Math.min(100,Number(active.rate||0)));
  const r=21, circ=2*Math.PI*r, dash=(rate/100)*circ;
  const passPct=active.allTot?Math.round((active.allPass/active.allTot)*100):0;
  const failPct=active.allTot?(100-passPct):0;

  let trendHtml='';
  if(monthlyRows.length){
    const recent=[...monthlyRows].slice(0,6).reverse();
    const maxTot=Math.max(1,...recent.map(x=>x.allTot));
    trendHtml=`
      <div class="ps-subhead">${L('📈 แนวโน้มผู้เล่นรายเดือน (6 เดือนล่าสุด)','📈 Monthly Trend (Last 6 Months)')}</div>
      <div class="ps-trend">
        ${recent.map(row=>{
          const hTot=Math.max(6,Math.round((row.allTot/maxTot)*64));
          const hPass=row.allTot?Math.round((row.allPass/row.allTot)*hTot):0;
          const hFail=Math.max(0,hTot-hPass);
          const isSel=(ym===row.month);
          return `<div class="ps-col" style="${isSel?'background:#eaf5fc;border-radius:8px;padding:2px 4px':''}">
            <div class="ps-col-val">${row.allTot}</div>
            <div class="ps-col-bar" style="height:${hTot}px" title="${row.month}: ผ่าน ${row.allPass} / ไม่ผ่าน ${row.allFail}">
              <div style="height:${hPass}px;background:#27995f"></div>
              <div style="height:${hFail}px;background:#e05a5a"></div>
            </div>
            <div class="ps-col-lbl">${shortMonthLabel(row.month)}</div>
          </div>`;
        }).join('')}
      </div>`;
  }

  const tableRows=[grandRow,...monthlyRows].filter(Boolean).map((row,i)=>`
    <tr class="${i===0?'ps-sum-row':''}">
      <td>${i===0?L('รวมสะสม','Total'):esc(shortMonthLabel(row.month||row.label))}</td>
      <td><b>${row.allTot}</b></td>
      <td style="color:#238654">${row.allPass}</td>
      <td style="color:#c94545">${row.allFail}</td>
      <td><b>${Number(row.rate||0).toFixed(1)}%</b></td>
    </tr>`).join('');

  bodyEl.innerHTML=`
    ${modeTabsHtml}
    <div class="ps-kpi-grid">
      <div class="ps-kpi"><b>${active.allTot}</b><small>${L('เริ่มเล่นทั้งหมด','Total Plays')}</small></div>
      <div class="ps-kpi ok"><b>${active.allPass}</b><small>${L('ผ่านครบ 7 ด่าน','Passed (7/7)')}</small></div>
      <div class="ps-kpi fail"><b>${active.allFail}</b><small>${L('ยังไม่ผ่าน','Not Passed')}</small></div>
      <div class="ps-kpi">
        <div class="ps-donut-wrap">
          <svg viewBox="0 0 54 54" aria-hidden="true">
            <circle cx="27" cy="27" r="${r}" fill="none" stroke="#f2d2d2" stroke-width="6"></circle>
            <circle cx="27" cy="27" r="${r}" fill="none" stroke="#27995f" stroke-width="6" stroke-linecap="round" stroke-dasharray="${dash.toFixed(1)} ${circ.toFixed(1)}"></circle>
          </svg>
          <span class="ps-donut-pct">${rate.toFixed(0)}%</span>
        </div>
        <small>${L('อัตราผ่าน','Pass Rate')}</small>
      </div>
    </div>

    <div class="ps-bar-card">
      <div class="ps-bar-top">
        <b>🎯 ${L('สัดส่วนผ่าน / ไม่ผ่าน','Pass vs Not Passed')}</b>
        <span class="ps-bar-meta"><span style="color:#238654">${L('ผ่าน','Pass')} ${active.allPass} (${passPct}%)</span> · <span style="color:#c94545">${L('ไม่ผ่าน','Fail')} ${active.allFail} (${failPct}%)</span></span>
      </div>
      <div class="ps-stack">
        <div class="ps-seg-ok" style="width:${active.allTot?passPct:0}%"></div>
        <div class="ps-seg-fail" style="width:${active.allTot?failPct:0}%"></div>
      </div>
    </div>
    <div class="ps-legend">
      <span><i class="ps-dot" style="background:#27995f"></i>${L('ผ่านครบ 7 ด่าน','Passed all 7 stages')}</span>
      <span><i class="ps-dot" style="background:#e05a5a"></i>${L('ยังไม่ผ่าน / ออกกลางคัน','Not passed / dropped off')}</span>
    </div>

    ${trendHtml}

    <details style="margin-top:8px">
      <summary style="cursor:pointer;font-size:.78rem;font-weight:700;color:#2d7aa6;user-select:none">${L('📋 ดูตารางตัวเลขสะสมและรายเดือน','📋 View Detailed Cumulative & Monthly Table')}</summary>
      <div class="ps-tbl-wrap">
        <table class="ps-tbl">
          <thead><tr>
            <th>${L('เดือน','Month')}</th>
            <th>${L('เริ่มเล่นทั้งหมด','Total')}</th>
            <th>${L('ผ่านครบ 7 ด่าน','Passed')}</th>
            <th>${L('ยังไม่ผ่าน','Not Passed')}</th>
            <th>${L('อัตราผ่าน','Rate')}</th>
          </tr></thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>
    </details>
  `;
}
function renderFeedbackReport(){
  renderPlaySummaryCharts();
  const sel=document.getElementById('fbMonthSelect');
  if(sel){
    [...sel.options].forEach(opt=>{opt.textContent=formatMonthName(opt.value)});
  }
  const items=getFilteredFeedback();
  const cnt=items.length;
  const avg=cnt ? (items.reduce((a,x)=>a+(+x.rating||0),0)/cnt).toFixed(2) : '0.00';
  const cEl=document.getElementById('fbrCountVal');if(cEl)cEl.textContent=cnt;
  const aEl=document.getElementById('fbrAvgVal');if(aEl)aEl.textContent=`⭐ ${avg}`;

  const distBox=document.getElementById('fbrDistBox');
  if(distBox){
    distBox.innerHTML=[5,4,3,2,1].map(star=>{
      const n=items.filter(x=>+x.rating===star).length;
      const pct=cnt?Math.round((n/cnt)*100):0;
      return `<div class="fb-dist-row"><span style="width:42px">${star} ⭐</span><div class="fb-dist-bar"><i style="width:${pct}%"></i></div><span style="width:68px;text-align:right">${n} (${pct}%)</span></div>`;
    }).join('');
  }

  const listEl=document.getElementById('fbrList');
  if(listEl){
    if(!cnt){
      const hasUrl=!!getActiveWebhookUrl();
      listEl.innerHTML=`<div style="text-align:center;color:var(--muted);padding:16px 8px;font-family:Prompt,Sarabun,Thonburi,Tahoma,sans-serif;font-size:.88rem">${
        hasUrl
          ? L('กดปุ่ม "🔄 ดึงข้อมูลล่าสุดจาก Sheet" เพื่อโหลดข้อมูลรายเดือน หรือเปิดดูในตาราง Google Sheet โดยตรง','Tap "🔄 Sync Latest Data from Sheet" to load monthly entries, or open the Google Sheet directly.')
          : L('ยังไม่ได้ตั้งค่าลิงก์ Google Apps Script Web App URL (ดูวิธีติดตั้งในหัวข้อ ⚙️ ด้านบน)','Google Apps Script Web App URL is not configured yet (see ⚙️ setup instructions above).')
      }</div>`;
    }else{
      const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
      listEl.innerHTML=items.map(it=>`
        <div class="fb-item">
          <div class="fb-item-head">
            <span class="fb-item-stars">${'⭐'.repeat(Math.max(1,Math.min(5,+it.rating||5)))} (${Math.max(1,Math.min(5,+it.rating||5))}/5)</span>
            <span style="color:var(--muted)">${esc(it.dateStr||'')}</span>
          </div>
          <div style="font-weight:700;color:var(--deep);font-size:.88rem;margin-bottom:2px">
            👤 ${esc(it.name||'-')}${it.school?` · 🏫 ${esc(it.school)}`:''} · 🎯 ${L('คะแนนเกม','Score')}: ${+it.score||0}
          </div>
          <div style="color:var(--txt)">${it.comment?esc(it.comment):`<i style="color:var(--muted)">${L('(ให้คะแนนดาวโดยไม่ระบุข้อความ)','(Rated without written comment)')}</i>`}</div>
        </div>
      `).join('');
    }
  }
}

function exportFeedbackCSV(){
  const items=getFilteredFeedback();
  if(!items.length){
    sfx.bad();
    return toast(L('กรุณากดดึงข้อมูลจาก Google Sheet ก่อนส่งออกไฟล์ .CSV','Please sync data from Google Sheet before exporting .CSV'));
  }
  const sel=document.getElementById('fbMonthSelect');
  const ym=sel?sel.value:'all';
  const csvEsc=v=>`"${String(v??'').replace(/"/g,'""')}"`;
  const headers=LANG==='en'
    ? ['Date-Time','Month','Explorer Name','School/Organization','Game Score','Satisfaction Rating (1-5)','Suggestions & Feedback']
    : ['วันที่-เวลา','เดือน','ชื่อ-นามสกุล','โรงเรียน/หน่วยงาน','คะแนนรวมในเกม','ความพึงพอใจ (1-5 ดาว)','ข้อเสนอแนะ/ติชม'];
  const rows=items.map(it=>[
    it.dateStr||'',
    it.month||'',
    it.name||'',
    it.school||'',
    it.score??0,
    it.rating??5,
    it.comment||''
  ].map(csvEsc).join(','));
  const avg=(items.reduce((a,x)=>a+(+x.rating||0),0)/items.length).toFixed(2);
  const summaryRow=[
    csvEsc(L('สรุปค่าเฉลี่ย','Summary Average')),
    csvEsc(ym),
    csvEsc(L(`ผู้ประเมินรวม ${items.length} คน`,`Total ${items.length} responses`)),
    csvEsc(''),
    csvEsc(''),
    csvEsc(avg),
    csvEsc('')
  ].join(',');
  const csvContent='﻿'+[headers.map(csvEsc).join(','),...rows,'',summaryRow].join('\n');
  const blob=new Blob([csvContent],{type:'text/csv;charset=utf-8;'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;
  a.download=`waghor-feedback-${ym}.csv`;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
  sfx.ok();
  toast(L('ดาวน์โหลดไฟล์สรุปผล .CSV เรียบร้อยแล้ว 📥','Monthly report .CSV downloaded 📥'));
}

function copyFeedbackSummaryText(btnEl){
  const items=getFilteredFeedback();
  if(!items.length){
    sfx.bad();
    return toast(L('กรุณากดดึงข้อมูลจาก Google Sheet ก่อนคัดลอกสรุป','Please sync data from Google Sheet first'));
  }
  const sel=document.getElementById('fbMonthSelect');
  const ym=sel?sel.value:'all';
  const avg=(items.reduce((a,x)=>a+(+x.rating||0),0)/items.length).toFixed(2);
  const comments=items.filter(x=>x.comment).map((x,i)=>`${i+1}. [${x.rating}⭐] ${x.comment} (${x.name})`).join('\n');
  const text=LANG==='en'
    ? `📊 WAGHOR AQUA QUEST: Underwater Adventure — Feedback Summary (${formatMonthName(ym)})
• Total Responses: ${items.length}
• Average Rating: ${avg} / 5.00 ⭐
• Comments:
${comments||'(No written comments)'}`
    : `📊 สรุปผลความพึงพอใจและข้อเสนอแนะ WAGHOR AQUA QUEST ภารกิจพิชิตโลกใต้น้ำ (${formatMonthName(ym)})
• จำนวนผู้ประเมิน: ${items.length} คน
• คะแนนเฉลี่ย: ${avg} / 5.00 ⭐
• ข้อเสนอแนะ/ติชม:
${comments||'(ไม่มีข้อความเสนอแนะเพิ่มเติม)'}`;
  const targetBtn=btnEl||document.getElementById('fbrCopyBtn');
  if(window.WaghorMicroUX&&typeof window.WaghorMicroUX.copyWithFeedback==='function'){
    window.WaghorMicroUX.copyWithFeedback(targetBtn,text,{
      label:'✓ คัดลอกแล้ว!',
      onSuccess:()=>{sfx.ok();toast(L('คัดลอกสรุปรายงานแล้ว 📋','Summary copied to clipboard 📋'))}
    });
  }else if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(()=>{sfx.ok();toast(L('คัดลอกสรุปรายงานแล้ว 📋','Summary copied to clipboard 📋'))}).catch(()=>fallbackCopy(text));
  }else{
    fallbackCopy(text);
  }
}

function copyGoogleAppsScriptCode(btnEl){
  const scriptCode = [
    "// === โค้ด Google Apps Script สำหรับเกมพาสปอร์ตนักสำรวจ 7 ด่าน (WAGHOR AQUA QUEST v2) ===",
    "// รองรับ: (1) เก็บคะแนนดาวและข้อเสนอแนะ (Responses + Monthly_Summary)",
    "//         (2) นับยอดผู้เล่นทั้งผ่านและไม่ผ่าน แยกเวอร์ชัน Pass / NoPass และตัดฝั่ง Admin ออก (Play_Sessions + Play_Summary)",
    "// วิธีใช้: เปิด Google Sheet > ส่วนขยาย (Extensions) > Apps Script > วางโค้ดนี้แทนของเดิมทั้งหมด > บันทึก",
    "// อย่าลืมใส่ค่า ADMIN_TOKEN เดิมของคุณที่บรรทัดด้านล่างก่อนกด Deploy!",
    "// ถ้าเคย Deploy แล้ว: Deploy > Manage deployments > แก้ไข > Version: New version > Deploy (URL เดิมไม่เปลี่ยน)",
    "",
    "var ADMIN_TOKEN = ''; // <-- ใส่รหัสลับเดิมของคุณในเครื่องหมายคำพูด (ห้ามเว้นว่าง)",
    "",
    "function json_(o) {",
    "  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);",
    "}",
    "",
    "// ตัดความยาว และกันข้อความที่ขึ้นต้นด้วย = + - @ ถูกตีเป็นสูตรใน Google Sheets",
    "function clean_(v, maxLen) {",
    "  var s = String(v == null ? '' : v).slice(0, maxLen);",
    "  if (/^[=+\\-@\\t\\r]/.test(s)) s = \"'\" + s;",
    "  return s;",
    "}",
    "",
    "function monthOf_(v) {",
    "  if (v instanceof Date) return Utilities.formatDate(v, 'GMT+7', 'yyyy-MM');",
    "  return String(v || '').replace(/^'/, '');",
    "}",
    "",
    "function dateOf_(v) {",
    "  if (v instanceof Date) return Utilities.formatDate(v, 'GMT+7', 'yyyy-MM-dd HH:mm');",
    "  return String(v || '');",
    "}",
    "",
    "function listResponses_(token) {",
    "  if (!ADMIN_TOKEN) return json_({error: 'token_not_set'});",
    "  if (token !== ADMIN_TOKEN) return json_({error: 'unauthorized'});",
    "  var ss = SpreadsheetApp.getActiveSpreadsheet();",
    "  var sheet = ss.getSheetByName('Responses') || ss.getSheets()[0];",
    "  if (!sheet || sheet.getLastRow() <= 1) return json_({items: []});",
    "  var colCount = Math.max(8, Math.min(10, sheet.getLastColumn()));",
    "  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, colCount).getValues();",
    "  var items = rows.reverse().map(function(r) {",
    "    return {",
    "      dateStr: dateOf_(r[0]),",
    "      month: monthOf_(r[1]),",
    "      name: String(r[2] || ''),",
    "      school: String(r[3] || ''),",
    "      score: Number(r[4] || 0),",
    "      rating: Number(r[5] || 5),",
    "      comment: String(r[6] || ''),",
    "      lang: String(r[7] || 'th'),",
    "      version: colCount >= 10 ? String(r[9] || '') : ''",
    "    };",
    "  });",
    "  return json_({items: items});",
    "}",
    "",
    "function getSessionSummary_(token) {",
    "  if (!ADMIN_TOKEN) return json_({error: 'token_not_set'});",
    "  if (token !== ADMIN_TOKEN) return json_({error: 'unauthorized'});",
    "  var ss = SpreadsheetApp.getActiveSpreadsheet();",
    "  var sumSheet = ss.getSheetByName('Play_Summary');",
    "  var headers = [], rows = [];",
    "  if (sumSheet && sumSheet.getLastRow() > 1) {",
    "    var values = sumSheet.getRange(1, 1, sumSheet.getLastRow(), sumSheet.getLastColumn()).getValues();",
    "    headers = values[0];",
    "    rows = values.slice(1);",
    "  }",
    "  var dailyRows = [];",
    "  var sessSheet = ss.getSheetByName('Play_Sessions');",
    "  if (sessSheet && sessSheet.getLastRow() > 1) {",
    "    var sVals = sessSheet.getRange(2, 1, sessSheet.getLastRow() - 1, 7).getValues();",
    "    var byDay = {};",
    "    for (var i = 0; i < sVals.length; i++) {",
    "      var ver = String(sVals[i][4] || '').toLowerCase().trim();",
    "      if (ver !== 'pass' && ver !== 'nopass') continue;",
    "      var rawDt = sVals[i][1];",
    "      var dayStr = '';",
    "      if (Object.prototype.toString.call(rawDt) === '[object Date]' && !isNaN(rawDt.getTime())) {",
    "        dayStr = Utilities.formatDate(rawDt, 'GMT+7', 'yyyy-MM-dd');",
    "      } else {",
    "        var dm = /^(\\d{4}-\\d{2}-\\d{2})/.exec(String(rawDt || '').replace(/^'/, '').trim());",
    "        if (dm) dayStr = dm[1];",
    "      }",
    "      if (!dayStr) continue;",
    "      if (!byDay[dayStr]) byDay[dayStr] = {tot: 0, pass: 0, fail: 0};",
    "      var isPass = (String(sVals[i][5] || '').trim() === 'ผ่าน' || Number(sVals[i][6] || 0) >= 7);",
    "      byDay[dayStr].tot++;",
    "      if (isPass) byDay[dayStr].pass++; else byDay[dayStr].fail++;",
    "    }",
    "    var days = Object.keys(byDay).sort().reverse();",
    "    for (var j = 0; j < days.length; j++) {",
    "      var d = days[j];",
    "      var b = byDay[d];",
    "      var rate = b.tot > 0 ? Math.round((b.pass / b.tot) * 1000) / 10 : 0;",
    "      dailyRows.push([d, b.tot, b.pass, b.fail, rate]);",
    "    }",
    "  }",
    "  return json_({headers: headers, rows: rows, dailyRows: dailyRows});",
    "}",
    "",
    "function handlePlaySession_(ss, data) {",
    "  var ver = String(data.version || '').toLowerCase();",
    "  // นับเฉพาะรุ่น pass และ nopass เท่านั้น ตัดรุ่น admin ออก 100%",
    "  if (ver !== 'pass' && ver !== 'nopass') return json_({status: 'ignored_version'});",
    "  var sid = clean_(data.sessionId, 60);",
    "  if (!sid) return json_({status: 'error', message: 'missing_session_id'});",
    "",
    "  var cache = CacheService.getScriptCache();",
    "  var rateKey = 'sess_rate_' + Math.floor(Date.now() / 60000);",
    "  var rateCnt = Number(cache.get(rateKey) || 0);",
    "  if (rateCnt >= 120) return json_({status: 'busy'});",
    "  cache.put(rateKey, String(rateCnt + 1), 120);",
    "",
    "  var sheet = ss.getSheetByName('Play_Sessions');",
    "  if (!sheet) {",
    "    sheet = ss.insertSheet('Play_Sessions');",
    "    sheet.appendRow([",
    "      'รหัสรอบเล่น', 'เวลาเริ่มเล่น', 'อัปเดตล่าสุด', 'เดือน (YYYY-MM)',",
    "      'เวอร์ชัน', 'สถานะ', 'ด่านที่ผ่าน (เต็ม 7)', 'ด่านล่าสุดที่เล่น',",
    "      'คะแนนรวม', 'ชื่อผู้เล่น', 'ภาษา', 'ส่งประเมินแล้ว'",
    "    ]);",
    "    sheet.getRange(1, 1, 1, 12).setFontWeight('bold').setBackground('#d9edf7');",
    "  }",
    "",
    "  var nowStr = clean_(data.dateStr, 20) || Utilities.formatDate(new Date(), 'GMT+7', 'yyyy-MM-dd HH:mm');",
    "  var monthStr = clean_(data.month, 7) || Utilities.formatDate(new Date(), 'GMT+7', 'yyyy-MM');",
    "  var passedCount = Math.min(7, Math.max(0, Number(data.passedStages || 0)));",
    "  var lastStage = Math.min(7, Math.max(0, Number(data.lastStage || 0)));",
    "  var totalScore = Math.max(0, Number(data.totalScore || 0));",
    "  var playerName = clean_(data.name, 100) || '-';",
    "  var lang = data.lang === 'en' ? 'en' : 'th';",
    "  var isPassed = (passedCount >= 7 || data.status === 'ผ่าน');",
    "  var isRated = !!data.rated;",
    "",
    "  var lastRow = sheet.getLastRow();",
    "  var foundRow = -1;",
    "  if (lastRow > 1) {",
    "    var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();",
    "    for (var i = ids.length - 1; i >= 0; i--) {",
    "      if (String(ids[i][0]) === sid) {",
    "        foundRow = i + 2;",
    "        break;",
    "      }",
    "    }",
    "  }",
    "",
    "  if (foundRow > 0) {",
    "    var cur = sheet.getRange(foundRow, 1, 1, 12).getValues()[0];",
    "    var nextPassed = Math.max(Number(cur[6] || 0), passedCount);",
    "    var nextStatus = (String(cur[5]) === 'ผ่าน' || isPassed || nextPassed >= 7) ? 'ผ่าน' : 'ยังไม่ผ่าน';",
    "    var nextLastStage = lastStage > 0 ? Math.max(Number(cur[7] || 0), lastStage) : Number(cur[7] || 0);",
    "    var nextScore = Math.max(Number(cur[8] || 0), totalScore);",
    "    var nextName = (playerName && playerName !== '-') ? playerName : (String(cur[9] || '-'));",
    "    var nextRated = (String(cur[11]) === 'ใช่' || isRated) ? 'ใช่' : 'ยัง';",
    "    sheet.getRange(foundRow, 3, 1, 10).setValues([[",
    "      nowStr, cur[3], ver, nextStatus, nextPassed, nextLastStage, nextScore, nextName, lang, nextRated",
    "    ]]);",
    "  } else {",
    "    sheet.appendRow([",
    "      sid, nowStr, nowStr, \"'\" + monthStr, ver,",
    "      isPassed ? 'ผ่าน' : 'ยังไม่ผ่าน',",
    "      passedCount, lastStage, totalScore, playerName, lang, isRated ? 'ใช่' : 'ยัง'",
    "    ]);",
    "  }",
    "",
    "  updatePlaySummarySheet(ss);",
    "  return json_({status: 'ok'});",
    "}",
    "",
    "function updatePlaySummarySheet(ss) {",
    "  var sessSheet = ss.getSheetByName('Play_Sessions');",
    "  if (!sessSheet || sessSheet.getLastRow() <= 1) return;",
    "  var sumSheet = ss.getSheetByName('Play_Summary') || ss.insertSheet('Play_Summary');",
    "  sumSheet.clearContents();",
    "  var headers = ['เดือน (YYYY-MM)', 'เริ่มเล่นทั้งหมด', 'ผ่านครบ 7 ด่าน', 'ยังไม่ผ่าน', 'อัตราผ่าน (%)'];",
    "  sumSheet.appendRow(headers);",
    "  sumSheet.getRange(1, 1, 1, 5).setFontWeight('bold').setBackground('#d9edf7');",
    "",
    "  var rows = sessSheet.getRange(2, 1, sessSheet.getLastRow() - 1, 6).getValues();",
    "  var map = {};",
    "  var grand = {tot: 0, pass: 0, fail: 0};",
    "  rows.forEach(function(r) {",
    "    var ver = String(r[4] || '').toLowerCase();",
    "    // รวมเฉพาะรุ่น pass และ nopass เป็นชุดเดียวกัน ตัดฝั่ง admin ออก 100%",
    "    if (ver !== 'pass' && ver !== 'nopass') return;",
    "    var m = monthOf_(r[3]) || 'ไม่ระบุ';",
    "    var passed = (String(r[5] || '') === 'ผ่าน');",
    "    if (!map[m]) map[m] = {tot: 0, pass: 0, fail: 0};",
    "    map[m].tot++; grand.tot++;",
    "    if (passed) { map[m].pass++; grand.pass++; }",
    "    else { map[m].fail++; grand.fail++; }",
    "  });",
    "",
    "  function toRow_(label, d) {",
    "    var rate = d.tot > 0 ? Number(((d.pass / d.tot) * 100).toFixed(1)) : 0;",
    "    return [label, d.tot, d.pass, d.fail, rate];",
    "  }",
    "",
    "  sumSheet.appendRow(toRow_('รวมทั้งหมด (สะสม)', grand));",
    "  sumSheet.getRange(2, 1, 1, 5).setFontWeight('bold').setBackground('#e8f5e9');",
    "",
    "  Object.keys(map).sort().reverse().forEach(function(m) {",
    "    sumSheet.appendRow(toRow_(\"'\" + m, map[m]));",
    "  });",
    "}",
    "",
    "function doPost(e) {",
    "  var lock = LockService.getScriptLock();",
    "  lock.tryLock(10000);",
    "  try {",
    "    var data = JSON.parse(e.postData.contents);",
    "    if (data && data.action === 'list') return listResponses_(String(data.token || ''));",
    "    if (data && data.action === 'session_summary') return getSessionSummary_(String(data.token || ''));",
    "    var ss = SpreadsheetApp.getActiveSpreadsheet();",
    "    if (data && data.action === 'session') return handlePlaySession_(ss, data);",
    "",
    "    var sheet = ss.getSheetByName('Responses');",
    "    if (!sheet) {",
    "      sheet = ss.insertSheet('Responses');",
    "      sheet.appendRow(['วันที่-เวลา', 'เดือน (YYYY-MM)', 'ชื่อ-นามสกุล', 'โรงเรียน/หน่วยงาน', 'คะแนนรวมในเกม', 'ความพึงพอใจ (1-5 ดาว)', 'ข้อเสนอแนะ/ติชม', 'ภาษา', 'รหัสรายการ', 'เวอร์ชัน']);",
    "      sheet.getRange(1, 1, 1, 10).setFontWeight('bold').setBackground('#d9edf7');",
    "    } else {",
    "      if (!sheet.getRange(1, 9).getValue()) sheet.getRange(1, 9).setValue('รหัสรายการ').setFontWeight('bold').setBackground('#d9edf7');",
    "      if (!sheet.getRange(1, 10).getValue()) sheet.getRange(1, 10).setValue('เวอร์ชัน').setFontWeight('bold').setBackground('#d9edf7');",
    "    }",
    "    var id = String(data.id || '').slice(0, 40);",
    "    if (id && sheet.getLastRow() > 1) {",
    "      var ids = sheet.getRange(2, 9, sheet.getLastRow() - 1, 1).getValues();",
    "      for (var i = 0; i < ids.length; i++) {",
    "        if (String(ids[i][0]) === id) return json_({status: 'duplicate'});",
    "      }",
    "    }",
    "    var cache = CacheService.getScriptCache();",
    "    var rateKey = 'rate_' + Math.floor(Date.now() / 60000);",
    "    var rateCnt = Number(cache.get(rateKey) || 0);",
    "    if (rateCnt >= 40) return json_({status: 'busy'});",
    "    cache.put(rateKey, String(rateCnt + 1), 120);",
    "    var rating = Math.min(5, Math.max(1, Number(data.rating || 5)));",
    "    var ver = clean_(data.version, 20) || '-';",
    "    sheet.appendRow([",
    "      clean_(data.dateStr, 20) || Utilities.formatDate(new Date(), 'GMT+7', 'yyyy-MM-dd HH:mm'),",
    "      clean_(data.month, 7) || Utilities.formatDate(new Date(), 'GMT+7', 'yyyy-MM'),",
    "      clean_(data.name, 100) || '-',",
    "      clean_(data.school, 150) || '-',",
    "      Number(data.score || 0),",
    "      rating,",
    "      clean_(data.comment, 500),",
    "      data.lang === 'en' ? 'en' : 'th',",
    "      id,",
    "      ver",
    "    ]);",
    "    updateMonthlySummarySheet(ss);",
    "    return json_({status: 'ok'});",
    "  } catch (err) {",
    "    return json_({status: 'error', message: err.toString()});",
    "  } finally {",
    "    lock.releaseLock();",
    "  }",
    "}",
    "",
    "function doGet(e) {",
    "  var p = (e && e.parameter) || {};",
    "  if (p.action === 'list') return listResponses_(String(p.token || ''));",
    "  if (p.action === 'session_summary') return getSessionSummary_(String(p.token || ''));",
    "  return json_({status: 'ready'});",
    "}",
    "",
    "function updateMonthlySummarySheet(ss) {",
    "  var resSheet = ss.getSheetByName('Responses');",
    "  if (!resSheet || resSheet.getLastRow() <= 1) return;",
    "  var sumSheet = ss.getSheetByName('Monthly_Summary') || ss.insertSheet('Monthly_Summary');",
    "  sumSheet.clearContents();",
    "  sumSheet.appendRow(['เดือน (YYYY-MM)', 'จำนวนผู้ประเมิน (คน)', 'คะแนนเฉลี่ย (เต็ม 5)', '5 ดาว', '4 ดาว', '3 ดาว', '2 ดาว', '1 ดาว']);",
    "  sumSheet.getRange(1, 1, 1, 8).setFontWeight('bold').setBackground('#fcf8e3');",
    "  var rows = resSheet.getRange(2, 1, resSheet.getLastRow() - 1, 8).getValues();",
    "  var map = {};",
    "  rows.forEach(function(r) {",
    "    var m = monthOf_(r[1]) || 'ไม่ระบุ';",
    "    var star = Math.min(5, Math.max(1, Number(r[5] || 5)));",
    "    if (!map[m]) map[m] = {count: 0, sum: 0, stars: {1:0, 2:0, 3:0, 4:0, 5:0}};",
    "    map[m].count++;",
    "    map[m].sum += star;",
    "    map[m].stars[star] = (map[m].stars[star] || 0) + 1;",
    "  });",
    "  Object.keys(map).sort().reverse().forEach(function(m) {",
    "    var d = map[m];",
    "    var avg = (d.sum / d.count).toFixed(2);",
    "    sumSheet.appendRow([\"'\" + m, d.count, Number(avg), d.stars[5], d.stars[4], d.stars[3], d.stars[2], d.stars[1]]);",
    "  });",
    "}"
  ].join('\n');

  const targetBtn=btnEl||document.getElementById('fbrCopyScriptBtn');
  if(window.WaghorMicroUX&&typeof window.WaghorMicroUX.copyWithFeedback==='function'){
    window.WaghorMicroUX.copyWithFeedback(targetBtn,scriptCode,{
      label:'✓ คัดลอกแล้ว!',
      onSuccess:()=>{sfx.ok();toast(L('คัดลอกโค้ด Google Apps Script แล้ว! นำไปวางใน Google Sheet ได้เลย 📋','Google Apps Script code copied! Paste it in Extensions > Apps Script 📋'))}
    });
  }else if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(scriptCode).then(()=>{sfx.ok();toast(L('คัดลอกโค้ด Google Apps Script แล้ว! นำไปวางใน Google Sheet ได้เลย 📋','Google Apps Script code copied! Paste it in Extensions > Apps Script 📋'))}).catch(()=>fallbackCopy(scriptCode));
  }else{
    fallbackCopy(scriptCode);
  }
}

function fallbackCopy(text){
  const ta=document.createElement('textarea');
  ta.value=text;ta.style.position='fixed';ta.style.opacity='0';
  document.body.appendChild(ta);ta.select();
  try{document.execCommand('copy');sfx.ok();toast(L('คัดลอกข้อความเรียบร้อยแล้ว 📋','Copied to clipboard 📋'))}catch(e){}
  ta.remove();
}

// ทางเข้าลับสำหรับผู้ดูแลในหน้าเกียรติบัตร (กดค้าง 3 วินาทีที่หัวข้อเกียรติบัตร หรือหัวข้อแบบสอบถาม เหมือนโลโก้ในหน้าที่ 2)
(function(){
  ['certHeading','fbHeading'].forEach(id=>{
    const el=document.getElementById(id);
    if(!el) return;
    let t=null;
    const stop=()=>clearTimeout(t);
    el.addEventListener('pointerdown',()=>{stop();t=setTimeout(()=>openStaffPin('report'),3000)});
    ['pointerup','pointerleave','pointercancel'].forEach(ev=>el.addEventListener(ev,stop));
    el.addEventListener('contextmenu',e=>e.preventDefault());
  });
})();

/* --- Admin DOM Bindings (Staff PIN, Copy Buttons, 3s Long-Press) --- */
(function(){
  const spEl=document.getElementById('staffPin');
  if(spEl) spEl.addEventListener('keydown',e=>{if(e.key==='Enter')confirmStaffPin()});
  const fbrCopyScriptBtn=document.getElementById('fbrCopyScriptBtn');
  if(fbrCopyScriptBtn) fbrCopyScriptBtn.addEventListener('click',function(){copyGoogleAppsScriptCode(this)});
  const fbrCopyBtn=document.getElementById('fbrCopyBtn');
  if(fbrCopyBtn) fbrCopyBtn.addEventListener('click',function(){copyFeedbackSummaryText(this)});
  if(window.WaghorMicroUX&&typeof window.WaghorMicroUX.bindInlineValidation==='function'){
    if(spEl) window._staffPinVal=window.WaghorMicroUX.bindInlineValidation(spEl,v=>/^\d+$/.test(String(v||'').trim())||L('กรุณากรอกรหัส PIN ตัวเลข','Please enter a numeric Staff PIN'));
  }
  ['staffLogo','startLogo'].forEach(id=>{
    const el=document.getElementById(id);
    if(!el) return;
    el.style.userSelect='none';
    el.style.webkitUserSelect='none';
    let t=null;
    const stop=()=>clearTimeout(t);
    el.addEventListener('pointerdown',()=>{stop();t=setTimeout(openStaffPin,3000)});
    ['pointerup','pointerleave','pointercancel'].forEach(ev=>el.addEventListener(ev,stop));
    el.addEventListener('contextmenu',e=>e.preventDefault());
  });
})();

/* --- Waghor Central SSO Init --- */
(function () {
    if (window.WaghorAuth && typeof window.WaghorAuth.init === 'function') {
      window.WaghorAuth.init({
        appKey: 'Perm_QuestAdmin',
        requireLogin: true,
        authUrl: 'https://waghor-api-gateway.waghoraquarium.workers.dev/api/sso',
        hubUrl: '../WaghorHub/'
      });
    }
  })();

/* --- PWA Edge-Back Bar (Admin) --- */
(function(){
  if(document.getElementById('waghor-edge-back-css')) return;
  var st=document.createElement('style');
  st.id='waghor-edge-back-css';
  st.textContent="#wg-eb-wrap{position:fixed;left:0;top:64%;transform:translateY(-50%);z-index:2147483000;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}#wg-eb-hit{padding:18px 22px 18px 0;display:flex;align-items:center;cursor:ew-resize}#wg-eb-bar{width:8px;height:55px;border-radius:0 999px 999px 0;opacity:0.05;transition:width .24s cubic-bezier(.22,1,.36,1),opacity .42s ease,box-shadow .28s ease}#wg-eb-bar.wg-awake{width:9px;opacity:0.88}#wg-eb-pill{position:fixed;left:12px;top:64%;transform:translateY(-50%);z-index:2147483001;display:none;align-items:center;gap:6px;padding:9px 14px;border-radius:999px;font:700 13px/1 system-ui,-apple-system,\"Noto Sans Thai\",sans-serif;text-decoration:none;box-shadow:0 8px 24px rgba(0,0,0,.32);-webkit-tap-highlight-color:transparent}#wg-eb-pill.wg-show{display:inline-flex}#wg-eb-svg{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147482999;pointer-events:none;display:none}#wg-eb-badge{position:fixed;z-index:2147483002;pointer-events:none;display:none;align-items:center;gap:3px;font:700 12px/1 system-ui,-apple-system,\"Noto Sans Thai\",sans-serif}@media (hover:hover) and (pointer:fine){#wg-eb-hit:hover #wg-eb-bar{width:9px;opacity:0.88}}@media print{#wg-eb-wrap,#wg-eb-pill,#wg-eb-svg,#wg-eb-badge{display:none!important}}";
  document.head.appendChild(st);
})();
(function(){try{var isStandalone=(window.matchMedia&&window.matchMedia("(display-mode: standalone)").matches)||window.navigator.standalone===true;if(!isStandalone||document.getElementById("wg-eb-wrap"))return;var CFG={sleepOp:0.05,sleepW:8,awakeOp:0.88,awakeW:9,h:55,topPct:64,threshold:48,delay:1500,glow:true,key:"waghor_edge_back_top"};var isLightBg=function(){try{var bg=window.getComputedStyle(document.body).backgroundColor;if(!bg||bg==="transparent"||bg==="rgba(0, 0, 0, 0)")bg=window.getComputedStyle(document.documentElement).backgroundColor;var m=String(bg||"").match(/\d+/g);if(!m||m.length<3)return false;return((+m[0]*299+ +m[1]*587+ +m[2]*114)/1000)>165;}catch(e){return false;}};var mount=function(){if(document.getElementById("wg-eb-wrap")||!document.body)return;try{var sv=Number(localStorage.getItem(CFG.key));if(sv>=20&&sv<=82)CFG.topPct=sv;}catch(e){}var light=isLightBg();var barCol=light?"#0f172a":"#38bdf8";var txtCol=light?"#ffffff":"#082f49";var glowCss=light?"0 0 10px rgba(15,23,42,.38)":"0 0 12px rgba(56,189,248,.68)";var wrap=document.createElement("div");wrap.id="wg-eb-wrap";wrap.style.top=CFG.topPct+"%";var hit=document.createElement("div");hit.id="wg-eb-hit";var bar=document.createElement("div");bar.id="wg-eb-bar";bar.style.backgroundColor=barCol;bar.style.height=CFG.h+"px";hit.appendChild(bar);wrap.appendChild(hit);var pill=document.createElement("a");pill.id="wg-eb-pill";pill.href="../WaghorHub/";pill.style.top=CFG.topPct+"%";pill.style.backgroundColor=barCol;pill.style.color=txtCol;pill.setAttribute("aria-label","กลับหน้าหลัก Waghor Hub");pill.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 19l-7-7 7-7"/></svg><span>Waghor Hub</span>';var ns="http://www.w3.org/2000/svg";var svg=document.createElementNS(ns,"svg");svg.id="wg-eb-svg";var path=document.createElementNS(ns,"path");svg.appendChild(path);var badge=document.createElement("div");badge.id="wg-eb-badge";badge.style.color=txtCol;badge.innerHTML='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 19l-7-7 7-7"/></svg><span id="wg-eb-lbl" style="display:none">Hub</span>';document.body.appendChild(svg);document.body.appendChild(wrap);document.body.appendChild(pill);document.body.appendChild(badge);var lbl=document.getElementById("wg-eb-lbl");var timer=null;var awake=false;var tapOpen=false;var hovering=false;var hidePill=function(){tapOpen=false;pill.classList.remove("wg-show");};var sleep=function(){awake=false;clearTimeout(timer);bar.classList.remove("wg-awake");bar.style.width=CFG.sleepW+"px";bar.style.opacity=String(CFG.sleepOp);bar.style.boxShadow="none";};var wake=function(hold){awake=true;bar.classList.add("wg-awake");bar.style.width=CFG.awakeW+"px";bar.style.opacity=String(CFG.awakeOp);bar.style.boxShadow=CFG.glow?glowCss:"none";clearTimeout(timer);if(!hold)timer=setTimeout(sleep,CFG.delay);};var clearCurve=function(){svg.style.display="none";badge.style.display="none";path.setAttribute("d","");};var drawCurve=function(dist,cy){var vh=window.innerHeight||700;var vw=window.innerWidth||390;svg.setAttribute("viewBox","0 0 "+vw+" "+vh);var d=Math.max(0,Math.min(dist,128));var w=Math.min(d*0.78,86);var hh=62+d*0.36;var ty=Math.max(40,cy-hh);var by=Math.min(vh-40,cy+hh);path.setAttribute("d","M 0 "+ty+" C 0 "+(cy-hh*0.45)+", "+w+" "+(cy-hh*0.32)+", "+w+" "+cy+" C "+w+" "+(cy+hh*0.32)+", 0 "+(cy+hh*0.45)+", 0 "+by+" Z");path.setAttribute("fill",barCol);path.setAttribute("fill-opacity",d>=CFG.threshold?"0.96":"0.78");svg.style.display="block";badge.style.display="flex";badge.style.left=Math.max(6,w-46)+"px";badge.style.top=(cy-9)+"px";badge.style.opacity=d>12?"1":"0";if(lbl)lbl.style.display=d>=CFG.threshold?"inline":"none";};var st={on:false,mode:null,sx:0,sy:0,sTop:CFG.topPct,dx:0,cy:0};hit.addEventListener("pointerdown",function(e){e.preventDefault();st={on:true,mode:null,sx:e.clientX,sy:e.clientY,sTop:CFG.topPct,dx:0,cy:e.clientY};try{hit.setPointerCapture(e.pointerId);}catch(err){}});hit.addEventListener("pointermove",function(e){if(!st.on)return;var dx=e.clientX-st.sx;var dy=e.clientY-st.sy;if(!st.mode&&(Math.abs(dx)>7||Math.abs(dy)>7)){if(dx>7&&Math.abs(dx)>=Math.abs(dy)){st.mode="pull";hidePill();clearTimeout(timer);bar.style.opacity="0";}else if(Math.abs(dy)>Math.abs(dx)){st.mode="move";hidePill();clearTimeout(timer);wake();}}if(st.mode==="pull"){st.dx=Math.max(0,dx);drawCurve(st.dx,st.cy);}else if(st.mode==="move"){var vh=window.innerHeight||700;CFG.topPct=Math.round(Math.max(20,Math.min(82,st.sTop+(dy/vh)*100)));wrap.style.top=CFG.topPct+"%";pill.style.top=CFG.topPct+"%";}});var endDrag=function(){if(!st.on)return;var m=st.mode;var d=st.dx;st.on=false;clearCurve();if(m==="pull"){if(d>=CFG.threshold){window.location.href="../WaghorHub/";return;}wake();}else if(m==="move"){try{localStorage.setItem(CFG.key,String(CFG.topPct));}catch(e){}wake();}else{tapOpen=!tapOpen;pill.classList.toggle("wg-show",tapOpen);if(tapOpen)wake();else sleep();}};hit.addEventListener("pointerup",endDrag);hit.addEventListener("pointercancel",endDrag);var canHover=window.matchMedia&&window.matchMedia("(hover: hover) and (pointer: fine)").matches;if(canHover){var lastEdgeTs=0;hit.addEventListener("pointerenter",function(e){if(e.pointerType==="mouse"){hovering=true;wake(true);}});hit.addEventListener("pointerleave",function(e){if(e.pointerType==="mouse"){hovering=false;if(!st.on&&!tapOpen){clearTimeout(timer);timer=setTimeout(sleep,CFG.delay);}}});document.addEventListener("pointermove",function(e){if(e.pointerType!=="mouse"||st.on||hovering)return;if(e.clientX<=18){var now=Date.now();if(!awake||now-lastEdgeTs>400){lastEdgeTs=now;wake(false);}}},{passive:true});}document.addEventListener("pointerdown",function(e){if(tapOpen&&!pill.contains(e.target)&&!wrap.contains(e.target))hidePill();},true);var lastWinY=window.scrollY||0;var scMap=typeof WeakMap==="function"?new WeakMap():null;var onScroll=function(ev){var t=ev&&ev.target;var y=0;var prev=0;if(!t||t===document||t===window){y=window.scrollY||document.documentElement.scrollTop||0;prev=lastWinY;lastWinY=Math.max(0,y);}else if(typeof t.scrollTop==="number"){y=t.scrollTop;prev=scMap?(scMap.get(t)||0):0;if(scMap)scMap.set(t,Math.max(0,y));}else return;if(y>prev+8){if(tapOpen)hidePill();if(awake&&!hovering)sleep();}else if(y<prev-8){wake(false);}};window.addEventListener("scroll",onScroll,{passive:true});document.addEventListener("scroll",onScroll,{passive:true,capture:true});sleep();};if(document.readyState==="loading"){document.addEventListener("DOMContentLoaded",mount);}else{mount();}}catch(e){}})();
