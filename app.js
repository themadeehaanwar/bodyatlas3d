import * as THREE from 'three';
import {OrbitControls} from 'three/addons/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/RoomEnvironment.js';

const $=s=>document.querySelector(s);
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const sstep=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)};
const mix=(a,b,t)=>a+(b-a)*t;
const V=(x,y,z)=>new THREE.Vector3(x,y,z);

/* ---------------- systems ---------------- */
// opacity at the 4 depth stops: [skin, muscles, organs, bones]
const SYS={
  skin:     {n:'Skin',              c:'#e8b9a0',st:[.96,0,0,0]},
  muscles:  {n:'Muscles',           c:'#c4483f',st:[0,1,0,0],r:.62},
  skeleton: {n:'Bones & joints',    c:'#ece3cc',st:[0,1,.4,1],r:.42},
  arteries: {n:'Arteries',          c:'#e5484d',st:[0,0,1,0],r:.5},
  veins:    {n:'Veins',             c:'#4a7dff',st:[0,0,1,0],r:.5},
  nervous:  {n:'Brain & nerves',    c:'#f0d27a',st:[0,0,1,0],r:.5},
  heart:    {n:'Heart',             c:'#d0394f',st:[0,0,1,0],r:.45},
  lungs:    {n:'Lungs & airway',    c:'#ee9aa3',st:[0,0,1,0],r:.45},
  digestive:{n:'Digestive',         c:'#e5a45c',st:[0,0,1,0],r:.45},
  organs:   {n:'Urinary & glands',  c:'#d98a8a',st:[0,0,1,0],r:.45},
  senses:   {n:'Eyes & ears',       c:'#9ad0ff',st:[0,1,1,0],r:.45}
};
SYS.skin.r=1.0;
const ORDER=['skin','muscles','skeleton','arteries','veins','nervous','heart','lungs','digestive','organs','senses'];
const STOPN=['Skin','Muscles','Organs','Bones'];
const LOAD_ORDER=['skin','skeleton','muscles','heart','lungs','digestive','organs','nervous','arteries','veins','senses'];

/* ---------------- renderer / scene ---------------- */
const stage=$('#stage');
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
let DPR_MAX=Math.min(window.devicePixelRatio||1,2);let dpr=Math.min(DPR_MAX,1.75);
renderer.setPixelRatio(dpr);
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
renderer.localClippingEnabled=true;
stage.appendChild(renderer.domElement);
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(32,1,0.05,200);scene.add(camera);
const pm=new THREE.PMREMGenerator(renderer);scene.environment=pm.fromScene(new RoomEnvironment(),0.04).texture;
const key=new THREE.DirectionalLight(0xfff1e6,1.9);key.position.set(2.5,3,3);camera.add(key);
const kt=new THREE.Object3D();kt.position.set(0,0,-6);camera.add(kt);key.target=kt;
const rim=new THREE.DirectionalLight(0x9cc2ff,1.5);rim.position.set(-6,5,-8);scene.add(rim);
const rim2=new THREE.DirectionalLight(0xffb4b4,.7);rim2.position.set(7,-2,-5);scene.add(rim2);
scene.add(new THREE.HemisphereLight(0xdfe7ff,0x2a1616,.55));
const controls=new OrbitControls(camera,renderer.domElement);
controls.enableDamping=true;controls.dampingFactor=.09;controls.rotateSpeed=.85;controls.zoomSpeed=1.1;controls.panSpeed=.7;
controls.screenSpacePanning=true;controls.minDistance=.35;controls.maxDistance=34;
controls.touches={ONE:THREE.TOUCH.ROTATE,TWO:THREE.TOUCH.DOLLY_PAN};
controls.autoRotateSpeed=1.6;

let need=2;const invalidate=(n=2)=>{need=Math.max(need,n)};
controls.addEventListener('change',()=>invalidate());
controls.addEventListener('start',()=>{userTouched();invalidate(30)});

// floor glow
{
  const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');
  const gr=g.createRadialGradient(128,128,4,128,128,126);gr.addColorStop(0,'rgba(120,160,255,.55)');gr.addColorStop(.45,'rgba(90,120,230,.16)');gr.addColorStop(1,'rgba(60,80,200,0)');
  g.fillStyle=gr;g.fillRect(0,0,256,256);
  const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
  const m=new THREE.Mesh(new THREE.PlaneGeometry(7,7),new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));
  m.rotation.x=-Math.PI/2;m.position.set(0,-.42,.3);m.renderOrder=-1;scene.add(m);
  const ring=new THREE.Mesh(new THREE.RingGeometry(2.05,2.09,96),new THREE.MeshBasicMaterial({color:0x7aa0ff,transparent:true,opacity:.35,depthWrite:false,side:THREE.DoubleSide}));
  ring.rotation.x=-Math.PI/2;ring.position.set(0,-.415,.3);ring.renderOrder=-1;scene.add(ring);
}

/* ---------------- materials ---------------- */
const MATS=new Map();           // key -> material
const SYSMATS={};               // sys -> [materials]
function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return (h>>>0)/4294967295}
function tint(hex,name,sys){
  const c=new THREE.Color(hex);
  if(sys==='muscles'||sys==='skeleton'||sys==='nervous'){const h=hash(name);const hsl={};c.getHSL(hsl);c.setHSL(hsl.h+(h-.5)*.025,clamp(hsl.s*(0.85+h*.3),0,1),clamp(hsl.l*(0.86+hash(name+'l')*.26),0,1))}
  return c;
}
function stdMat(sys,colHex,name){
  const base=colHex||SYS[sys].c;
  const k=sys+base+(sys==='muscles'||sys==='skeleton'||sys==='nervous'?name:'');
  let m=MATS.get(k);if(m)return m;
  const rough={muscles:.5,skeleton:.46,arteries:.38,veins:.38,nervous:.5,heart:.42,lungs:.55,digestive:.42,organs:.45,senses:.2,skin:.6}[sys]||.5;
  m=new THREE.MeshPhysicalMaterial({color:tint(base,name,sys),roughness:rough,metalness:0,clearcoat:sys==='muscles'?.35:.2,clearcoatRoughness:.4,sheen:sys==='muscles'?.4:0,sheenRoughness:.6,sheenColor:new THREE.Color(0xff9a8a)});
  m.userData={sys,base:m.color.clone()};
  MATS.set(k,m);(SYSMATS[sys]=SYSMATS[sys]||[]).push(m);return m;
}
const skinMat=new THREE.ShaderMaterial({
  uniforms:{o:{value:.55},c1:{value:new THREE.Color(0xf3c9b2)},c2:{value:new THREE.Color(0xa9c8ff)}},
  transparent:true,depthWrite:false,clipping:true,side:THREE.FrontSide,
  vertexShader:`varying vec3 vN;varying vec3 vV;
#include <clipping_planes_pars_vertex>
void main(){vec4 mvPosition=modelViewMatrix*vec4(position,1.);vN=normalize(normalMatrix*normal);vV=normalize(-mvPosition.xyz);gl_Position=projectionMatrix*mvPosition;
#include <clipping_planes_vertex>
}`,
  fragmentShader:`uniform float o;uniform vec3 c1;uniform vec3 c2;varying vec3 vN;varying vec3 vV;
#include <clipping_planes_pars_fragment>
void main(){
#include <clipping_planes_fragment>
vec3 n=normalize(vN);float nv=abs(dot(n,normalize(vV)));float f=pow(1.-nv,2.2);
float l=.55+.45*dot(n,normalize(vec3(.4,.6,.7)));
vec3 col=mix(c1*l,c2,f*.75);float a=o*(.5+.5*f);gl_FragColor=vec4(col,clamp(a,0.,1.));}`
});
skinMat.userData={sys:'skin',skin:true};
(SYSMATS.skin=SYSMATS.skin||[]).push(skinMat);
const hiMats=new Map();
function hiMat(m){
  let h=hiMats.get(m);if(h)return h;
  h=m.clone();h.emissive=new THREE.Color(0x3d6dff);h.emissiveIntensity=.55;h.transparent=false;h.opacity=1;h.depthWrite=true;
  hiMats.set(m,h);return h;
}

/* ---------------- state ---------------- */
let man=null,facts={};
const PARTS=[];const MESHES=[];const BYSYS={};
const hidden=new Set();const override={};                 // sys -> 0|1
let depthP=1,depthT=1;                                      // 0..3
let ex=0,exT=0,xray=false,labelsOn=false,sectionOn=false,secAxis=0,quiz=null;
let sel=null,isoPart=null,focusDim=false,introRun=false,userActed=false;
let VIEW={w:1,h:1,FW:1,FH:1,fw:1,fh:1};
const BODY={c:V(0,3.95,.1),R:4.6};
let CEN=V(0,3.95,.3);
let lastAlpha={};

/* ---------------- loading ---------------- */
const ld=$('#ldBar'),ldTxt=$('#ldTxt');
let loadedBytes=0,totalBytes=1;
function prog(txt){ld.style.width=Math.max(3,Math.min(100,loadedBytes/totalBytes*100))+'%';if(txt)ldTxt.textContent=txt}
async function fetchBin(url,expected){
  const r=await fetch(url);if(!r.ok)throw new Error(url+' '+r.status);
  const reader=r.body&&r.body.getReader?r.body.getReader():null;
  if(!reader){const b=await r.arrayBuffer();loadedBytes+=expected;prog();return b}
  const chunks=[];let got=0;
  for(;;){const {done,value}=await reader.read();if(done)break;chunks.push(value);got+=value.length;loadedBytes+=value.length;prog()}
  const out=new Uint8Array(got);let o=0;for(const c of chunks){out.set(c,o);o+=c.length}
  if(got<expected) loadedBytes+=expected-got;
  return out.buffer;
}
function buildSystem(sys,buf){
  const list=man.parts.filter(p=>p.s===sys);
  for(const p of list){
    const o=p.o;const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(new Int16Array(buf,o[0],o[1]*3),3,true));
    g.setAttribute('normal',new THREE.BufferAttribute(new Int8Array(buf,o[2],o[1]*3),3,true));
    g.setIndex(new THREE.BufferAttribute(o[5]===2?new Uint16Array(buf,o[3],o[4]):new Uint32Array(buf,o[3],o[4]),1));
    g.boundingSphere=new THREE.Sphere(new THREE.Vector3(),1.75);
    let mat;
    if(sys==='skin'&&p.n==='Skin')mat=skinMat;else mat=stdMat(sys,p.col,p.n);
    const m=new THREE.Mesh(g,mat);
    m.scale.setScalar(p.r);m.position.set(p.c[0],p.c[1],p.c[2]);
    m.matrixAutoUpdate=false;m.updateMatrix();
    m.renderOrder=sys==='skin'?5:0;
    const part={id:p.i,name:p.n,sys,reg:p.rg,side:p.d,pp:p.pp,k:p.k,r:p.r,base:V(p.c[0],p.c[1],p.c[2]),mesh:m,mat,facts:null,off:V(),baseMat:mat};
    m.userData.part=part;m.visible=false;scene.add(m);
    PARTS.push(part);MESHES.push(m);(BYSYS[sys]=BYSYS[sys]||[]).push(part);
  }
  computeExplodeVectors(BYSYS[sys]);
  invalidate(10);
}
function computeExplodeVectors(list){
  for(const p of list){
    const d=p.base.clone().sub(CEN);const L=SYS[p.sys].r||.5;
    p.exv=V(d.x*.95*L,d.y*.32*L,d.z*1.3*L);
    if(p.sys==='skin')p.exv.set(0,0,0);
  }
}
async function load(){
  man=await (await fetch('data/manifest.json')).json();
  try{facts=await (await fetch('data/facts.json')).json()}catch(e){}
  totalBytes=Object.values(man.systems).reduce((a,s)=>a+s.bytes,0)*0.9;
  const bufs={};
  const first=['skin','skeleton','muscles'];
  const get=async s=>{bufs[s]=await fetchBin('data/'+man.systems[s].file,man.systems[s].bytes);buildSystem(s,bufs[s])};
  prog('Building the body…');
  await Promise.all(first.map(get));
  document.dispatchEvent(new Event('firstready'));
  const rest=LOAD_ORDER.filter(s=>!first.includes(s)&&man.systems[s]);
  await Promise.all(rest.map(get));
  document.dispatchEvent(new Event('allready'));
}

/* ---------------- visibility / opacity ---------------- */
function depthAlpha(sys,p){
  const st=SYS[sys].st;const i=Math.min(2,Math.floor(p)),f=sstep(0,1,p-i);
  return mix(st[i],st[i+1],f);
}
function sysAlpha(sys){
  let a=depthAlpha(sys,depthP);
  if(override[sys]===0)a=0;else if(override[sys]===1)a=Math.max(a,1);
  return a;
}
let appliedKey='';
function applyVis(force){
  const al={};let k='';
  for(const s of ORDER){al[s]=sysAlpha(s);k+=al[s].toFixed(3)+','}
  k+=[xray,sel&&sel.id,isoPart&&isoPart.id,hidden.size,focusDim,sectionOn,secAxis].join('|');
  if(!force&&k===appliedKey)return;appliedKey=k;lastAlpha=al;
  const dim=sel?.14:1;
  for(const p of PARTS){
    const m=p.mesh;let a=al[p.sys];
    if(a<.012||hidden.has(p.id)){m.visible=false;continue}
    if(isoPart&&p!==isoPart)a=0;
    if(a<.012){m.visible=false;continue}
    m.visible=true;
    const isSel=p===sel;
    if(xray&&!isSel)a*=.3;
    if(sel&&!isSel)a*=dim;
    if(isSel){m.material=hiMat(p.baseMat===skinMat?stdMat('skin','#e8b9a0','skin'):p.baseMat);m.material.opacity=1;continue}
    m.material=p.baseMat;
  }
  for(const s of ORDER){
    const arr=SYSMATS[s];if(!arr)continue;
    let a=al[s];const mult=(xray?.3:1)*(sel?dim:1);const fin=isoPart?0:a*mult;
    for(const m of arr){
      if(m.userData.skin){m.uniforms.o.value=fin;continue}
      m.opacity=fin;const tr=fin<.985;m.transparent=tr;m.depthWrite=!tr;
    }
  }
  if(isoPart){isoPart.mesh.visible=true;isoPart.mesh.material=hiMat(isoPart.baseMat);}
  updateChips();updateSub();invalidate(8);
}
function visibleParts(){return PARTS.filter(p=>p.mesh.visible&&lastAlpha[p.sys]>.25&&!hidden.has(p.id))}

/* ---------------- explode ---------------- */
let exApplied=-1;
function applyExplode(){
  if(Math.abs(ex-exApplied)<1e-4)return;exApplied=ex;
  const k=ex*ex*(3-2*ex);
  for(const p of PARTS){
    if(!p.exv)continue;const m=p.mesh;
    m.position.set(p.base.x+p.exv.x*k,p.base.y+p.exv.y*k,p.base.z+p.exv.z*k);m.updateMatrix();
  }
  invalidate(4);
}

/* ---------------- layout / camera ---------------- */
let viewTgt=null,viewCur=null;
function layout(snap){
  const w=innerWidth,h=innerHeight;renderer.setSize(w,h);
  const wide=w>=900,land=h<=560&&w>h;
  const top=($('#top').getBoundingClientRect().bottom)+6;
  const dock=$('#dock').getBoundingClientRect();
  let L=0,R=0,B=0;
  if(wide||land){R=Math.max(0,w-dock.left)+6;B=14;if(!$('#card').hidden)L=$('#card').getBoundingClientRect().right+6}
  else{B=Math.max(0,h-dock.top)+6;if(!$('#card').hidden){const c=$('#card').getBoundingClientRect();B=Math.max(B,h-c.top+6)}}
  const fw=Math.max(140,w-L-R),fh=Math.max(140,h-top-B);
  viewTgt={w,h,fl:L,fr:w-R,ft:top,fb:h-B};
  if(snap||!viewCur||viewCur.w!==w||viewCur.h!==h)viewCur={...viewTgt};
  applyView(viewCur);
  VIEW=viewFrom(viewTgt);
  document.documentElement.style.setProperty('--dockH',(wide||land?60:Math.max(0,h-dock.top))+'px');
  invalidate(30);
}
function viewFrom(v){
  const fw=Math.max(140,v.fr-v.fl),fh=Math.max(140,v.fb-v.ft);
  const cx=(v.fl+v.fr)/2,cy=(v.ft+v.fb)/2,dx=v.w/2-cx,dy=v.h/2-cy;
  return {w:v.w,h:v.h,FW:v.w+2*Math.abs(dx),FH:v.h+2*Math.abs(dy),fw,fh,dx,dy};
}
function applyView(v){
  const o=viewFrom(v);
  camera.aspect=o.FW/o.FH;camera.setViewOffset(o.FW,o.FH,o.dx>0?2*o.dx:0,o.dy>0?2*o.dy:0,o.w,o.h);camera.updateProjectionMatrix();
}
function stepView(dt){
  if(!viewTgt||!viewCur)return;let d=0;
  for(const k of ['fl','fr','ft','fb']){const df=viewTgt[k]-viewCur[k];d+=Math.abs(df);viewCur[k]+=df*Math.min(1,dt/130)}
  if(d>.4){applyView(viewCur);invalidate(4)}else if(d>0){for(const k of ['fl','fr','ft','fb'])viewCur[k]=viewTgt[k];applyView(viewCur)}
}
function fitDist(R){const tf=Math.tan(THREE.MathUtils.degToRad(camera.fov)/2);const vf=2*Math.atan(tf*VIEW.fh/VIEW.FH),hf=2*Math.atan(tf*VIEW.fw/VIEW.FH);return R/Math.sin(Math.min(vf,hf)/2)}
let fly=null;
function flyTo(c,R,dir,dur=900){
  const t0=controls.target.clone(),off=camera.position.clone().sub(t0);const d0=off.clone().normalize(),l0=off.length();
  const d1=(dir?dir.clone():d0.clone()).normalize();
  fly={t:0,dur,t0,t1:c.clone(),d0,d1,l0,l1:fitDist(R)};invalidate(60);
}
const ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
function stepFly(dt){
  if(!fly)return;fly.t+=dt;const k=ease(clamp(fly.t/fly.dur,0,1));
  const tg=fly.t0.clone().lerp(fly.t1,k);
  const q=new THREE.Quaternion().setFromUnitVectors(fly.d0,fly.d1);const qi=new THREE.Quaternion().slerp(q,k);
  const dir=fly.d0.clone().applyQuaternion(qi);const len=fly.l0*Math.pow(fly.l1/fly.l0,k);
  controls.target.copy(tg);camera.position.copy(tg).addScaledVector(dir,len);camera.lookAt(tg);
  if(k>=1)fly=null;invalidate(4);
}
function homeView(dur=1100){flyTo(BODY.c,BODY.R,V(.28,.08,1),dur)}

/* ---------------- facts ---------------- */
const SYN={'esophagus':'oesophagus','gallbladder':'gall bladder','cecum':'caecum','appendix':'vermiform appendix','vertebral column':'cervical vertebrae','hip bone':'hip bone','kidney':'right kidney','intervertebral disk':'intervertebral discs','manubrium of sternum':'manubrium','sternum':'body of sternum'};
function factsFor(name){
  let n=name.toLowerCase();
  const tries=[n];
  const a=n.replace(/\b(left|right)\b ?/g,'').replace(/^(cavity|wall|part|body|trunk) of /,'').trim();tries.push(a);
  const m=n.match(/(?:of|in) (?:the )?(.+)$/);if(m)tries.push(m[1].replace(/\b(left|right)\b ?/g,'').trim());
  for(const t of tries){const t2=SYN[t]||t;if(facts[t2])return facts[t2];}
  const side=/\bleft\b/.test(n)?'left ':/\bright\b/.test(n)?'right ':'';
  for(const t of tries){const s=SYN[t]||t;if(facts[side+s])return facts[side+s]}
  if(/vertebra/.test(n)){const cv=/cervical|atlas|axis/.test(n)?'cervical vertebrae':/thoracic/.test(n)?'thoracic vertebrae':/lumbar/.test(n)?'lumbar vertebrae':null;if(cv&&facts[cv])return facts[cv]}
  if(/^(left|right) (first|second|third|fourth|fifth|sixth|seventh) rib/.test(n)||/^(left|right) rib/.test(n)){return facts['true ribs']||null}
  if(/costal cartilage/.test(n))return facts['costal cartilages']||null;
  if(/lobe of (right|left) lung|(upper|lower|middle) lobe/.test(n)&&false)return null;
  return null;
}

/* ---------------- selection / card ---------------- */
let hl=null,autoMin=false;
function select(p,{fly:doFly=false,silent=false}={}){
  sel=p;isoPart=(p&&isoPart===p)?p:null;
  if(!p){$('#card').hidden=true;if(autoMin){autoMin=false;$('#dock').classList.remove('min')}applyVis(true);layout();updateLabels();return}
  showCard(p);applyVis(true);updateLabels();
  if(doFly)zoomTo(p);
  invalidate(8);
}
function zoomTo(p){
  const b=new THREE.Box3().setFromObject(p.mesh);const s=b.getBoundingSphere(new THREE.Sphere());
  const dir=camera.position.clone().sub(controls.target).normalize();
  flyTo(s.center,Math.max(s.radius*1.15,.14),dir,850);
}
function showCard(p){
  const S=SYS[p.sys];
  $('#cSys').innerHTML=`<i style="--c:${S.c}"></i>${S.n}`;
  $('#cReg').textContent=[p.reg,p.side==='L'?'Left':p.side==='R'?'Right':''].filter(Boolean).join(' · ');
  $('#cName').textContent=p.name;
  const f=factsFor(p.name);
  $('#cAlt').textContent=f?f.a:(p.pp?'Part of: '+cap(p.pp):'');
  $('#cFacts').innerHTML=f?f.f.map(x=>`<li>${x}</li>`).join(''):'';
  $('#cFacts').hidden=!f;$('#cNone').hidden=!!f;
  const rel=related(p);
  $('#cRel').innerHTML=rel.map(r=>`<button data-id="${r.id}">${esc(r.name)}</button>`).join('');
  $('#cRel').hidden=!rel.length;
  $('#cIso').textContent=isoPart===p?'Show all':'Isolate';
  $('#cHide').textContent='Hide';
  $('#card').hidden=false;$('#coach').hidden=true;$('#peelHint').hidden=true;
  if(innerWidth<900&&innerHeight>560&&!$('#dock').classList.contains('min')){autoMin=true;$('#dock').classList.add('min')}
  layout();
}
const cap=s=>s?s[0].toUpperCase()+s.slice(1):s;
const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function related(p){
  let pool=PARTS.filter(q=>q!==p&&q.sys===p.sys&&!hidden.has(q.id));
  if(p.pp)pool=pool.filter(q=>q.pp===p.pp).concat(pool.filter(q=>q.pp!==p.pp));
  pool=pool.map(q=>({q,d:q.base.distanceTo(p.base)})).sort((a,b)=>a.d-b.d).slice(0,6).map(o=>o.q);
  return pool;
}
$('#cRel').onclick=e=>{const b=e.target.closest('[data-id]');if(!b)return;const p=PARTS[+b.dataset.id];if(p)select(p,{fly:true})};
$('#cX').onclick=()=>select(null);
$('#cZoom').onclick=()=>sel&&zoomTo(sel);
$('#cIso').onclick=()=>{if(!sel)return;isoPart=isoPart===sel?null:sel;$('#cIso').textContent=isoPart?'Show all':'Isolate';applyVis(true);if(isoPart)zoomTo(sel)};
$('#cHide').onclick=()=>{if(!sel)return;hidden.add(sel.id);toast(sel.name+' hidden');sel=null;isoPart=null;$('#card').hidden=true;if(autoMin){autoMin=false;$('#dock').classList.remove('min')}applyVis(true);layout();$('[data-t=showall]').hidden=false;updateToggles()};

/* ---------------- picking / gestures ---------------- */
const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();
function pick(cx,cy){
  const r=renderer.domElement.getBoundingClientRect();
  ndc.set((cx-r.left)/r.width*2-1,-(cy-r.top)/r.height*2+1);ray.setFromCamera(ndc,camera);
  const cands=[];
  for(const p of PARTS){
    if(!p.mesh.visible||p.sys==='skin')continue;
    const a=lastAlpha[p.sys]*(xray?.3:1);if(a<.2&&!(p===sel))continue;cands.push(p.mesh);
  }
  const hits=ray.intersectObjects(cands,false).filter(h=>{
    const pl=renderer.clippingPlanes;return !pl||!pl.length||pl.every(q=>q.distanceToPoint(h.point)>=0)});
  if(!hits.length)return null;
  return hits[0].object.userData.part;
}
let down=null,lastTap=0,lastTapXY=[0,0];
renderer.domElement.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY,t:performance.now(),id:e.pointerId,multi:false};userTouched()});
renderer.domElement.addEventListener('pointermove',e=>{if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>8)down.moved=true});
let touches=0;
renderer.domElement.addEventListener('touchstart',e=>{touches=Math.max(touches,e.touches.length);if(e.touches.length>1&&down)down.multi=true},{passive:true});
renderer.domElement.addEventListener('touchend',e=>{if(e.touches.length===0)setTimeout(()=>touches=0,50)},{passive:true});
renderer.domElement.addEventListener('pointerup',e=>{
  if(!down)return;const d=down;down=null;
  if(d.moved||d.multi||touches>1||performance.now()-d.t>450)return;
  const now=performance.now();const dbl=now-lastTap<320&&Math.hypot(e.clientX-lastTapXY[0],e.clientY-lastTapXY[1])<30;
  lastTap=now;lastTapXY=[e.clientX,e.clientY];
  const p=pick(e.clientX,e.clientY);
  if(quiz){if(p)quizTap(p);return}
  if(dbl){if(p){select(p,{fly:true})}else{select(null);homeView()}return}
  if(p)select(p);else if(sel)select(null);
});
renderer.domElement.addEventListener('contextmenu',e=>e.preventDefault());

/* ---------------- UI: layers, depth, toggles ---------------- */
function buildChips(){
  $('#layers').innerHTML=ORDER.map(s=>`<button class="chip" data-s="${s}" style="--c:${SYS[s].c}"><i></i>${SYS[s].n}</button>`).join('');
}
let pressT=null;
$('#layers').addEventListener('pointerdown',e=>{
  const b=e.target.closest('[data-s]');if(!b)return;
  pressT=setTimeout(()=>{pressT=null;solo(b.dataset.s);b.dataset.long='1'},520);
});
$('#layers').addEventListener('pointerup',e=>{
  const b=e.target.closest('[data-s]');if(pressT){clearTimeout(pressT);pressT=null;if(b)toggleSys(b.dataset.s)}
  if(b)delete b.dataset.long;
});
$('#layers').addEventListener('pointerleave',()=>{if(pressT){clearTimeout(pressT);pressT=null}});
$('#layers').addEventListener('pointercancel',()=>{if(pressT){clearTimeout(pressT);pressT=null}});
function toggleSys(s){
  userTouched();const on=sysAlpha(s)>.5;override[s]=on?0:1;
  if(!on)toast(SYS[s].n+' on');
  applyVis(true);
}
function solo(s){
  userTouched();for(const k of ORDER)override[k]=k===s?1:0;
  toast('Only '+SYS[s].n+' · tap Reset to restore');applyVis(true);
}
function updateChips(){
  for(const b of document.querySelectorAll('#layers [data-s]')){
    const a=lastAlpha[b.dataset.s]||0;b.classList.toggle('off',a<=.3);
  }
}
function updateSub(){
  const n=PARTS.filter(p=>p.mesh.visible).length;
  if(!sel)$('#sub').textContent=n?`${STOPN[Math.round(clamp(depthP,0,3))]} view · tap any structure`:'Loading…';
  else $('#sub').textContent=sel.name;
}
const dsl=$('#depth');
dsl.addEventListener('input',()=>{userTouched();depthP=depthT=dsl.value/100;hideHints();applyVis();syncStops()});
dsl.addEventListener('change',()=>{depthT=Math.round(dsl.value/100);dsl.value=depthT*100});
function syncStops(){
  const i=Math.round(clamp(depthP,0,3));$('#depthName').textContent=STOPN[i];
  document.querySelectorAll('#stops button').forEach(b=>b.classList.toggle('on',+b.dataset.s===i));
}
$('#stops').onclick=e=>{const b=e.target.closest('button');if(!b)return;userTouched();hideHints();depthT=+b.dataset.s;dsl.value=depthT*100;invalidate(60)};
const exs=$('#explode');
exs.addEventListener('input',()=>{userTouched();hideHints();exT=ex=exs.value/100;$('#exName').textContent=ex<.03?'Together':ex<.5?'Slightly apart':'Fully apart';applyExplode()});
function updateToggles(){
  const set=(t,on)=>{const b=$('[data-t='+t+']');if(b)b.classList.toggle('on',!!on)};
  set('xray',xray);set('labels',labelsOn);set('section',sectionOn);set('quiz',!!quiz);set('rotate',controls.autoRotate);
  $('[data-t=showall]').hidden=hidden.size===0;
}
$('#toggles').onclick=e=>{
  const b=e.target.closest('[data-t]');if(!b)return;userTouched();hideHints();
  const t=b.dataset.t;
  if(t==='xray'){xray=!xray;applyVis(true)}
  else if(t==='labels'){labelsOn=!labelsOn;updateLabels()}
  else if(t==='section'){sectionOn=!sectionOn;$('#secRow').hidden=!sectionOn;setSection()}
  else if(t==='quiz'){quiz?endQuiz():startQuiz()}
  else if(t==='rotate'){controls.autoRotate=!controls.autoRotate;invalidate(100)}
  else if(t==='showall'){hidden.clear();applyVis(true)}
  else if(t==='reset'){resetAll()}
  updateToggles();
};
function resetAll(){
  for(const k in override)delete override[k];hidden.clear();xray=false;labelsOn=false;sectionOn=false;$('#secRow').hidden=true;isoPart=null;
  if(quiz)endQuiz();
  select(null);setSection();depthT=1;dsl.value=100;exT=0;exs.value=0;$('#exName').textContent='Together';
  controls.autoRotate=false;homeView();updateToggles();applyVis(true);toast('View reset');
}
// section / cut
const plane=new THREE.Plane(V(0,-1,0),0);
const AX=[['Horizontal',V(0,-1,0)],['Front-back',V(0,0,-1)],['Left-right',V(1,0,0)]];
function setSection(){
  if(!sectionOn){renderer.clippingPlanes=[];invalidate(4);return}
  const t=$('#section').value/100;
  if(secAxis===0){const pos=mix(8.4,-.45,t);plane.normal.set(0,-1,0);plane.constant=pos}
  else if(secAxis===1){const pos=mix(1.3,-1.5,t);plane.normal.set(0,0,-1);plane.constant=pos}
  else{const pos=mix(-1.9,1.9,t);plane.normal.set(1,0,0);plane.constant=-pos}
  renderer.clippingPlanes=[plane];invalidate(4);
}
$('#section').addEventListener('input',()=>{userTouched();setSection()});
$('#secAxis').onclick=()=>{secAxis=(secAxis+1)%3;$('#secAxis').textContent=AX[secAxis][0];setSection()};
$('#grab').onclick=()=>{autoMin=false;$('#dock').classList.toggle('min');layout()};

/* ---------------- labels ---------------- */
const labelsEl=$('#labels');let labelNodes=[];
function updateLabels(){
  if(!labelsOn&&!sel){labelsEl.innerHTML='';labelNodes=[];return}
  let ps=[];
  if(labelsOn){
    const bys={};for(const p of visibleParts()){if(p.sys==='skin')continue;(bys[p.sys]=bys[p.sys]||[]).push(p)}
    for(const s in bys){bys[s].sort((a,b)=>b.r-a.r);ps.push(...bys[s].slice(0,s==='skeleton'||s==='muscles'?7:3))}
  }
  if(sel&&!ps.includes(sel))ps.push(sel);
  labelsEl.innerHTML='';labelNodes=ps.map(p=>{const d=document.createElement('div');d.className='lb'+(p===sel?' sel':'');d.style.setProperty('--c',SYS[p.sys].c);d.textContent=p.name.length>26?p.name.slice(0,25)+'…':p.name;labelsEl.appendChild(d);return {p,d}});
  placeLabels();
}
const tmpV=new THREE.Vector3();
function placeLabels(){
  if(!labelNodes.length)return;const placed=[];
  const sorted=labelNodes.slice().sort((a,b)=>(b.p===sel)-(a.p===sel)||b.p.r-a.p.r);
  for(const o of sorted){
    const m=o.p.mesh;if(!m.visible){o.d.style.display='none';continue}
    tmpV.copy(m.position);tmpV.project(camera);
    const x=(tmpV.x*.5+.5)*VIEW.w,y=(-tmpV.y*.5+.5)*VIEW.h;
    const ok=tmpV.z<1&&x>20&&x<VIEW.w-20&&y>60&&y<VIEW.h-20;
    let hit=false;if(ok&&o.p!==sel){for(const q of placed)if(Math.abs(q[0]-x)<90&&Math.abs(q[1]-y)<22){hit=true;break}}
    if(!ok||hit){o.d.style.display='none';continue}
    placed.push([x,y]);o.d.style.display='block';o.d.style.left=x+'px';o.d.style.top=y+'px';
  }
}

/* ---------------- search ---------------- */
const listEl=$('#list'),itemsEl=$('#items'),qEl=$('#q');
function renderList(filter){
  const f=filter.trim().toLowerCase();let html='';
  for(const s of ORDER){
    const ps=(BYSYS[s]||[]).filter(p=>!f||p.name.toLowerCase().includes(f)||(SYS[s].n.toLowerCase().includes(f)));
    if(!ps.length)continue;ps.sort((a,b)=>a.name.localeCompare(b.name));
    html+=`<div class="sec" style="--c:${SYS[s].c}"><i></i>${SYS[s].n} · ${ps.length}</div>`;
    html+=ps.slice(0,f?80:40).map(p=>`<div class="it" data-id="${p.id}"><span>${esc(p.name)}</span><small>${p.reg}</small></div>`).join('');
    if(ps.length>(f?80:40))html+=`<div class="it" style="color:var(--mut)">…type to narrow ${ps.length-(f?80:40)} more</div>`;
  }
  itemsEl.innerHTML=html||'<div class="sec">No match</div>';
}
$('#btnSearch').onclick=()=>{listEl.hidden=false;renderList('');qEl.value='';setTimeout(()=>qEl.focus(),60)};
$('#lX').onclick=()=>{listEl.hidden=true};
listEl.addEventListener('click',e=>{if(e.target===listEl)listEl.hidden=true});
qEl.addEventListener('input',()=>renderList(qEl.value));
itemsEl.addEventListener('click',e=>{
  const it=e.target.closest('[data-id]');if(!it)return;const p=PARTS[+it.dataset.id];if(!p)return;
  listEl.hidden=true;hidden.delete(p.id);
  if(sysAlpha(p.sys)<.5)override[p.sys]=1;
  select(p,{fly:true});
});

/* ---------------- quiz ---------------- */
function startQuiz(){
  quiz={score:0,tries:0,last:null,locked:false};select(null);$('#quiz').hidden=false;quizNext();updateToggles();toast('Tip: use Depth and Hide to find hidden parts');
}
function endQuiz(){quiz=null;$('#quiz').hidden=true;updateToggles()}
function quizPool(){return visibleParts().filter(p=>p.sys!=='skin'&&p.r>.03)}
function quizNext(){
  const ps=quizPool().filter(p=>p.name!==quiz.last);if(!ps.length){$('#qName').textContent='Nothing visible';return}
  const p=ps[Math.floor(Math.random()*ps.length)];quiz.target=p;quiz.last=p.name;quiz.locked=false;$('#qName').textContent=p.name;renderQ();
}
function renderQ(){let best=0;try{best=+localStorage.getItem('baBest')||0}catch(e){}$('#qScore').innerHTML=`<b style="color:#fff;font-size:15px">${quiz.score}</b> / ${quiz.tries}<br>best ${best}`}
function quizTap(p){
  if(quiz.locked)return;quiz.tries++;
  if(p===quiz.target||p.name===quiz.target.name){
    quiz.score++;toast('✓ Correct','ok');try{const b=+localStorage.getItem('baBest')||0;if(quiz.score>b)localStorage.setItem('baBest',quiz.score)}catch(e){}
    quiz.locked=true;sel=p;applyVis(true);setTimeout(()=>{if(quiz){sel=null;applyVis(true);quizNext()}},1000);
  }else toast('✗ That’s '+p.name,'bad');
  renderQ();
}
$('#qShow').onclick=()=>{if(!quiz)return;const p=quiz.target;sel=p;applyVis(true);zoomTo(p);quiz.tries++;renderQ()};
$('#qEnd').onclick=()=>{endQuiz();sel=null;applyVis(true)};

/* ---------------- toast / hints ---------------- */
let tT=null;function toast(t,c){const e=$('#toast');e.textContent=t;e.className='show '+(c||'');clearTimeout(tT);tT=setTimeout(()=>e.className=c||'',1400)}
function hideHints(){$('#coach').hidden=true;$('#peelHint').hidden=true}
function userTouched(){
  if(introRun){introRun=false;finishIntro()}
  userActed=true;
}

/* ---------------- intro ---------------- */
let introT=0;
function startIntro(){
  introRun=true;introT=0;depthP=depthT=0;dsl.value=0;ex=0;exT=0;
  const d=V(.9,.18,.55);
  camera.position.copy(BODY.c).addScaledVector(d.normalize(),fitDist(BODY.R)*1.35);controls.target.copy(BODY.c);camera.lookAt(BODY.c);
  homeView(3200);
  applyVis(true);syncStops();invalidate(300);
}
function finishIntro(){
  introRun=false;depthP=depthT=1;dsl.value=100;ex=0;exT=0;exs.value=0;applyExplode();syncStops();applyVis(true);
  if(!userActed){$('#coach').hidden=false;setTimeout(()=>{if(!userActed)$('#peelHint').hidden=false},1500);setTimeout(()=>{$('#coach').hidden=true},9000)}
}
function stepIntro(dt){
  if(!introRun)return;introT+=dt;const t=introT;
  // 0-1300 show skin, 1300-3300 peel to muscles with explode pulse
  if(t>1300){const k=sstep(1300,3300,t);depthP=k;depthT=1;dsl.value=Math.round(k*100);
    ex=Math.sin(k*Math.PI)*.38;exApplied=-1;applyExplode();syncStops()}
  applyVis();
  if(t>3700){finishIntro()}
  invalidate(4);
}

/* ---------------- loop ---------------- */
let last=performance.now(),slowN=0,fastN=0,frames=0;
function frame(now){
  requestAnimationFrame(frame);
  const dt=Math.min(64,now-last);last=now;
  stepFly(dt);stepIntro(dt);stepView(dt);
  // tween depth
  if(Math.abs(depthP-depthT)>.002){depthP+=(depthT-depthP)*Math.min(1,dt/110);if(Math.abs(depthP-depthT)<.004)depthP=depthT;dsl.value=Math.round(depthP*100);applyVis();syncStops();invalidate(4)}
  if(!introRun&&Math.abs(ex-exT)>.001){ex+=(exT-ex)*Math.min(1,dt/120);applyExplode()}
  const moved=controls.update();
  if(controls.autoRotate)invalidate(2);
  if(need>0||moved){
    need=Math.max(0,need-1);
    renderer.render(scene,camera);
    if(labelNodes.length)placeLabels();
    // adaptive resolution
    frames++;
    if(dt>34)slowN++;else if(dt<19)fastN++;
    if(frames%40===0){
      if(slowN>20&&dpr>1){dpr=Math.max(1,dpr-.25);renderer.setPixelRatio(dpr);layout()}
      else if(fastN>38&&dpr<Math.min(DPR_MAX,1.75)){dpr=Math.min(DPR_MAX,dpr+.25);renderer.setPixelRatio(dpr);layout()}
      slowN=fastN=0;
    }
  }
}

/* ---------------- install / offline / menu ---------------- */
let deferred=null;
const isiOS=/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;$('#mInstall').hidden=false});
addEventListener('appinstalled',()=>{$('#mInstall').hidden=true;toast('Installed')});
if(isiOS&&!standalone)$('#mInstall').hidden=false;
$('#btnMenu').onclick=()=>{$('#menu').hidden=false;offStatus()};
$('#menu').addEventListener('click',e=>{if(e.target.id==='menu')$('#menu').hidden=true});
$('#mClose').onclick=()=>$('#menu').hidden=true;
$('#mAbout').onclick=()=>{$('#menu').hidden=true;$('#about').hidden=false};
$('#aClose').onclick=()=>$('#about').hidden=true;
$('#about').addEventListener('click',e=>{if(e.target.id==='about')$('#about').hidden=true});
$('#mInstall').onclick=async()=>{
  $('#menu').hidden=true;
  if(deferred){deferred.prompt();try{await deferred.userChoice}catch(e){}deferred=null;$('#mInstall').hidden=true}
  else if(isiOS)$('#iosHint').hidden=false;
};
$('#iosX').onclick=()=>$('#iosHint').hidden=true;
const CACHE='bodyatlas-v1';
function offStatus(){let ok=false;try{ok=localStorage.getItem('baOffline')===CACHE}catch(e){}$('#offSt').textContent=ok?'Saved on this device ✓ Works without internet':'Save everything on this device (≈ 8 MB)'}
$('#mOffline').onclick=async()=>{
  if(!('caches' in window)){toast('Offline saving isn’t supported in this browser');return}
  const urls=['./','index.html','style.css','app.js','manifest.webmanifest','vendor/three.module.js','vendor/addons/OrbitControls.js','vendor/addons/RoomEnvironment.js','data/manifest.json','data/facts.json',...Object.values(man.systems).map(s=>'data/'+s.file),'assets/icon-192.png','assets/icon-512.png','assets/mark.svg','assets/apple-touch-icon.png'];
  const st=$('#offSt');st.textContent='Saving… 0%';
  try{
    const c=await caches.open(CACHE);let n=0;
    for(const u of urls){try{await c.add(new Request(u,{cache:'reload'}))}catch(e){}n++;st.textContent='Saving… '+Math.round(n/urls.length*100)+'%'}
    try{localStorage.setItem('baOffline',CACHE)}catch(e){}
    st.textContent='Saved on this device ✓ Works without internet';toast('Ready for offline use','ok');
  }catch(e){st.textContent='Could not save. Try again on Wi-Fi.'}
};
if('serviceWorker' in navigator&&location.protocol.startsWith('http')){addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}))}

/* ---------------- boot ---------------- */
function webglOK(){try{const c=document.createElement('canvas');return !!(c.getContext('webgl2')||c.getContext('webgl'))}catch(e){return false}}
async function boot(){
  if(!webglOK()){ldTxt.textContent='Your browser can’t show 3D. Please try Chrome or Safari.';return}
  buildChips();layout(true);addEventListener('resize',()=>{layout();updateLabels()});
  addEventListener('orientationchange',()=>setTimeout(layout,300));
  homeView(0);
  document.addEventListener('firstready',()=>{
    layout(true);applyVis(true);
    setTimeout(()=>{$('#loader').classList.add('done');startIntro()},250);
  },{once:true});
  document.addEventListener('allready',()=>{
    CEN=V(0,3.95,.3);for(const s in BYSYS)computeExplodeVectors(BYSYS[s]);applyVis(true);exApplied=-1;applyExplode();
  },{once:true});
  try{await load()}catch(e){ldTxt.textContent='Could not load the models. Check your connection and reload.';console.error(e)}
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
boot();
window.__ba={PARTS,SYS,select,flyTo,applyVis,get depthT(){return depthT},set depthT(v){depthT=v},setEx(v){exT=ex=v;exApplied=-1;applyExplode()},camera,controls,renderer,scene,override,hidden,startIntro,finishIntro,get introRun(){return introRun}};
