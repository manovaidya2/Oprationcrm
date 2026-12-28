const fs=require('fs'),path=require('path'),cp=require('child_process'),os=require('os');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'phdprint-'));
const {entranceResultView,generateEntranceResult}=require('./backend/src/utils/phdEntranceResult');
const browser=cp.spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--no-first-run','--disable-background-networking','--disable-sync','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+tmp,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});
browser.stderr.on('data',b=>{if(/ERROR/.test(b)&&!fs.existsSync(tmp+'/DevToolsActivePort'))console.log(String(b).slice(0,120))});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let ws;console.log(tmp);
(async()=>{
for(let i=0;i<100&&!fs.existsSync(tmp+'/DevToolsActivePort');i++)await wait(100);
const port=parseInt(fs.readFileSync(tmp+'/DevToolsActivePort','utf8'));
const target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page');
ws=new (require(require.resolve("ws",{paths:["./backend","./frontend"]})))(target.webSocketDebuggerUrl,{perMessageDeflate:false});await new Promise(r=>{ws.onerror=e=>console.error(e.message);ws.onopen=r});
let id=0;const pending=new Map;
ws.onclose=e=>console.log("closed",e.code,e.reason);ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){pending.get(m.id)(m);pending.delete(m.id)}};
const send=(method,params={})=>new Promise(r=>{pending.set(++id,r);ws.send(JSON.stringify({id,method,params}))}).then(m=>{if(m.error)throw Error(m.error.message);return m.result});
const run=async expression=>{let r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception.description);return r.result.value};
await send('Emulation.setEmulatedMedia',{media:'print'});
await send('Emulation.setDeviceMetricsOverride',{width:794,height:1123,deviceScaleFactor:1,mobile:false});
const src=['phdCourseMarks','phdLetters'].map(n=>fs.readFileSync('frontend/src/lib/'+n+'.js','utf8')).join('\n').replace(/^import .*$/gm,'').replace(/export /g,'').replace('window.open(\'\', \'_blank\')','window');
const img=n=>fs.readFileSync('backend/src/utils/phd'+n+'Signature.png','base64');
const images={director:img('Director'),deputy:img('Registrar')};
const assets={};for(const n of fs.readdirSync('frontend/public/phd-letter'))assets[n]='data:image/'+n.split('.').pop().replace('jpg','jpeg')+';base64,'+fs.readFileSync('frontend/public/phd-letter/'+n,'base64');
console.log('assets',JSON.stringify(assets).length);await run('window.assets='+JSON.stringify(assets)+';window.images='+JSON.stringify(images)+';true');
const source=src.replace(/^const file = .*$/m,'const file = name => window.assets[name];');
const calls={entrance:'openEntranceResultLetter(v.letter)',offer:'openAdmissionOfferLetter(v.offer)',registration:'openRegistrationLetter(v.registration)',instructions:'openRegistrationInstructions(v.registration)',marks:'openVerifiedCourseMarks(window,v.courseMarks,images.deputy)',certificate:'openCourseCertificate(v.certificate,images.deputy,window)',guide:'openGuideAllotmentLetter(v.guide,images,window)',synopsis:'openSynopsisLetter(v.synopsis,images,window)',rdc:'openRdcLetter(v.rdc,images,window)',pre:'openPreThesis(v.preThesis,images,window)',thesis:'openThesis(v.thesis,images,window)',viva:'openViva(v.viva,images,window)',notification:'openNotification(v.notification,images,window)'};
for(const long of [false,true]){
const rep=(s,n)=>long?s.repeat(n).trim():s.trim();
const s={session:'2022-2025',name:rep('Solanki Bharatkumar Vitthalbhai ',3),fatherName:rep('Solanki Vitthalbhai Jinabhai ',3),gender:'Male',enrollmentNumber:'A2022G000001880',subject:rep('Computer Science & Application ',3),entranceForm:{faculty:rep('Computer Applications ',3)},address:rep('Sector 14, Research Colony, Dimapur, Nagaland ',4),registrationMode:'Full-Time',researchTopic:rep('Trusted and Explainable AI in Higher Education Systems ',5),entranceResult:{...generateEntranceResult('2022-2025'),number:1880,marks:64,rdcEdits:{topic:rep('Trusted and Explainable AI in Higher Education Systems ',5),supervisorName:'Dr. Example'}}};
s.entranceResult.courseMarks={...entranceResultView(s).courseMarks,savedAt:new Date(),verifiedAt:new Date(),verifiedBy:'test',result:'Pass',scores:[58,45,45,50].map(external=>({external,internal:23,grade:'B'}))};
const v=entranceResultView(s);
for(const [key,call] of Object.entries(calls)){
const stats=await run('(async()=>{const v='+JSON.stringify(v)+';\n'+source+'\n'+call+';await Promise.all([...document.images].map(i=>i.decode()));await document.fonts.ready;window.dispatchEvent(new Event("beforeprint"));return ('+measure.toString()+')()})()');
const pdf=Buffer.from((await send('Page.printToPDF',{preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false})).data,'base64').toString('latin1');
const pages=(pdf.match(/\/Type\s*\/Page\b/g)||[]).length;
console.log(long?'long':'std',key,pages,stats);
if(!long&&process.env.SHOTS){const result=await send('Page.captureScreenshot',{format:'jpeg',quality:80,clip:{x:0,y:0,width:794,height:1123,scale:.4}});fs.writeFileSync(tmp+'/'+key+'.jpg',Buffer.from(result.data,'base64'))}
}
}
console.log(tmp);
await send('Browser.close');
})().catch(e=>{console.error(e.message.slice(0,400));process.exitCode=1}).finally(()=>{ws?.close();browser.kill()});
function measure(){
const q=s=>document.querySelector(s),box=e=>e.getBoundingClientRect(),body=q('.page > article,.body,.cert'),footer=q('.foot');if(!footer)return 'image';
const lim=q('.sign,.registrar')||footer,mm=3.77953;
const range=document.createRange();let min=1000,max=0,bottom=0;
const it=document.createTreeWalker(body,NodeFilter.SHOW_TEXT);
while(it.nextNode()){if(!it.currentNode.textContent.trim())continue;range.selectNodeContents(it.currentNode);for(const r of range.getClientRects()){min=Math.min(min,r.left);max=Math.max(max,r.right);bottom=Math.max(bottom,r.bottom)}}
for(const e of body.querySelectorAll('img,table')){const r=box(e);bottom=Math.max(bottom,r.bottom);max=Math.max(max,r.right);min=Math.min(min,r.left)}
return [Math.round((box(lim).top-bottom)/mm),Math.round(Math.min(min,box(q('.page')).right-max)/mm),body.style.transform||'100%',Math.round((box(body).top-box(q('.head')).bottom)/mm)].join(' ');
}
