"use strict";
const $=id=>document.getElementById(id);
const esc=s=>String(s??"—").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const store={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v);}catch(e){return d;}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}};

/* ================= Theme ================= */
let theme=store.get("pipelines.theme","light");
document.documentElement.dataset.theme=theme;
const cssVar=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/* ================= DLS (Alberta Township System) =================
   Grid formula + per-township corrections learned from AER pipeline endpoints
   (median error ≈ 190 m on held-out data). Approximate — for navigation only. */
const DLS=(()=>{
  const MER={4:-110,5:-114,6:-118}, MILE=1609.344, RA=20.1168, H=6*MILE+3*RA, W=H, MLAT=111132;
  const SEC=[[6,5,4,3,2,1],[7,8,9,10,11,12],[18,17,16,15,14,13],[19,20,21,22,23,24],[30,29,28,27,26,25],[31,32,33,34,35,36]];
  const LSD=[[4,3,2,1],[5,6,7,8],[12,11,10,9],[13,14,15,16]];
  const QTR={SE:[1,2,7,8],SW:[3,4,5,6],NW:[11,12,13,14],NE:[9,10,15,16]};
  let OFF={};
  const rc=(grid,v)=>{for(let r=0;r<grid.length;r++){const c=grid[r].indexOf(v);if(c>=0)return [r,c];}return null;};
  const lat0=t=>49+(t-1)*H/MLAT;
  function offset(t,r,m){
    const k=OFF[`${t}-${r}-${m}`]; if(k) return k;
    let sx=0,sy=0,n=0;
    for(let d=1;d<=3&&!n;d++) for(let a=-d;a<=d;a++) for(let b=-d;b<=d;b++){const o=OFF[`${t+a}-${r+b}-${m}`]; if(o){sx+=o[0];sy+=o[1];n++;}}
    return n?[sx/n,sy/n]:[0,0];
  }
  // fx: 0 = west edge, 1 = east edge of township; fy: 0 = south, 1 = north
  function pt(t,r,m,fx,fy){
    const o=offset(t,r,m), lat=lat0(t)+fy*H/MLAT;
    const lon=MER[m]-((r-1)*W+(1-fx)*W)/(111320*Math.cos(lat*Math.PI/180));
    return [lon+o[0],lat+o[1]];
  }
  // Bounds in township fractions for a parsed key
  function frac(k){
    if(k.kind==="twp") return [0,0,1,1];
    const s=rc(SEC,k.sec); if(!s) return null;
    const sx=s[1]/6, sy=s[0]/6;
    if(k.kind==="sec") return [sx,sy,sx+1/6,sy+1/6];
    const lsds=k.kind==="qtr"?QTR[k.qtr]:[k.lsd];
    let x0=1,y0=1,x1=0,y1=0;
    for(const l of lsds){const c=rc(LSD,l); if(!c) return null; x0=Math.min(x0,sx+c[1]/24);y0=Math.min(y0,sy+c[0]/24);x1=Math.max(x1,sx+(c[1]+1)/24);y1=Math.max(y1,sy+(c[0]+1)/24);}
    return [x0,y0,x1,y1];
  }
  function polygon(k){
    const f=frac(k); if(!f) return null;
    const [x0,y0,x1,y1]=f, ring=[];
    const N=6; // densify so curved meridian convergence is followed
    for(let i=0;i<=N;i++) ring.push(pt(k.twp,k.rge,k.mer,x0+(x1-x0)*i/N,y0));
    for(let i=1;i<=N;i++) ring.push(pt(k.twp,k.rge,k.mer,x1,y0+(y1-y0)*i/N));
    for(let i=1;i<=N;i++) ring.push(pt(k.twp,k.rge,k.mer,x1-(x1-x0)*i/N,y1));
    for(let i=1;i<=N;i++) ring.push(pt(k.twp,k.rge,k.mer,x0,y1-(y1-y0)*i/N));
    return ring;
  }
  function fromLL(lon,lat){
    if(lat<49||lat>60.1||lon<-120.1||lon>-109.9) return null;
    const m=lon>=-114?4:lon>=-118?5:6;
    let lo=lon,la=lat,t,r,fx,fy;
    for(let it=0;it<3;it++){
      t=Math.floor((la-49)*MLAT/H)+1;
      const x=(MER[m]-lo)*111320*Math.cos(la*Math.PI/180);
      r=Math.floor(x/W)+1;
      const o=offset(t,r,m); lo=lon-o[0]; la=lat-o[1];
      fy=((la-49)*MLAT/H)-(t-1); fx=1-((MER[m]-lo)*111320*Math.cos(la*Math.PI/180)/W-(r-1));
    }
    t=Math.floor((la-49)*MLAT/H)+1; fy=((la-49)*MLAT/H)-(t-1);
    if(t<1||r<1||fx<0||fx>1||fy<0||fy>1) return null;
    const sr=Math.min(5,Math.floor(fy*6)), sc=Math.min(5,Math.floor(fx*6));
    const lr=Math.min(3,Math.floor((fy*6-sr)*4)), lc=Math.min(3,Math.floor((fx*6-sc)*4));
    return {kind:"lsd",lsd:LSD[lr][lc],sec:SEC[sr][sc],twp:t,rge:r,mer:m};
  }
  const p2=n=>String(n).padStart(2,"0"), p3=n=>String(n).padStart(3,"0");
  function label(k){
    const base=`${p3(k.twp)}-${p2(k.rge)}W${k.mer}`;
    if(k.kind==="twp") return base;
    if(k.kind==="sec") return `${p2(k.sec)}-${base}`;
    if(k.kind==="qtr") return `${k.qtr}-${p2(k.sec)}-${base}`;
    return `${p2(k.lsd)}-${p2(k.sec)}-${base}`;
  }
  // Parse "16-33-044-24W4", "16-33-44-24-W4", "NE-33-44-24-4", "33-044-24W4", "044-24W4", "Twp 44 Rge 24 W4"
  function parse(q){
    let s=q.trim().toUpperCase().replace(/\bTWP\b|\bRGE\b|\bSEC\b|\bLSD\b/g," ").replace(/[,_.]/g," ").trim();
    let qtr=null; const qm=s.match(/^(NE|NW|SE|SW)[\s-]+/); if(qm){qtr=qm[1]; s=s.slice(qm[0].length);}
    const m=s.match(/^([\d\s-]*?)[\s-]*W\s*([456])(?:M)?$/) ;
    let nums,mer;
    if(m){nums=m[1].split(/[\s-]+/).filter(Boolean).map(Number); mer=+m[2];}
    else{
      const all=s.split(/[\s-]+/).filter(Boolean); if(!all.every(x=>/^\d+$/.test(x))) return null;
      nums=all.map(Number); if(nums.length<4) return null; mer=nums.pop(); if(![4,5,6].includes(mer)) return null;
    }
    const ok=(k)=>k.twp>=1&&k.twp<=126&&k.rge>=1&&k.rge<=30&&(!k.sec||(k.sec>=1&&k.sec<=36))&&(!k.lsd||(k.lsd>=1&&k.lsd<=16));
    let k=null;
    if(qtr&&nums.length===3) k={kind:"qtr",qtr,sec:nums[0],twp:nums[1],rge:nums[2],mer};
    else if(!qtr&&nums.length===4) k={kind:"lsd",lsd:nums[0],sec:nums[1],twp:nums[2],rge:nums[3],mer};
    else if(!qtr&&nums.length===3) k={kind:"sec",sec:nums[0],twp:nums[1],rge:nums[2],mer};
    else if(!qtr&&nums.length===2&&m) k={kind:"twp",twp:nums[0],rge:nums[1],mer};
    return k&&ok(k)?k:null;
  }
  const cc=new Map();
  function centerOf(s){ if(!s) return null; if(cc.has(s)) return cc.get(s); const k=parse(s); let r=null; if(k){const f=frac(k); if(f) r=pt(k.twp,k.rge,k.mer,(f[0]+f[2])/2,(f[1]+f[3])/2);} cc.set(s,r); return r; }
  return {parse,label,polygon,fromLL,centerOf,setOffsets:o=>{OFF=o||{}; cc.clear();},QTR,p2,p3};
})();

/* ================= Coordinates (GRS80 / NAD83) ================= */
const COORD=(()=>{
  const a=6378137,f=1/298.257222101,n=f/(2-f),A=a/(1+n)*(1+n*n/4+n**4/64);
  const be=[n/2-2*n*n/3+37*n**3/96, n*n/48+n**3/15, 17*n**3/480];
  const de=[2*n-2*n*n/3-2*n**3, 7*n*n/3-8*n**3/5, 56*n**3/15];
  function inv(E,N,lon0,k0,FE=500000,FN=0){
    const xi=(N-FN)/(k0*A), eta=(E-FE)/(k0*A);
    let xp=xi,ep=eta;
    for(let j=1;j<=3;j++){xp-=be[j-1]*Math.sin(2*j*xi)*Math.cosh(2*j*eta); ep-=be[j-1]*Math.cos(2*j*xi)*Math.sinh(2*j*eta);}
    const chi=Math.asin(Math.sin(xp)/Math.cosh(ep));
    let phi=chi; for(let j=1;j<=3;j++) phi+=de[j-1]*Math.sin(2*j*chi);
    const lam=lon0*Math.PI/180+Math.atan(Math.sinh(ep)/Math.cos(xp));
    return [lam*180/Math.PI,phi*180/Math.PI];
  }
  const inAB=([lo,la])=>la>48.9&&la<60.1&&lo>-120.2&&lo<-109.8;
  const SYS={u11:{name:"UTM 11N",lon0:-117,k0:.9996},u12:{name:"UTM 12N",lon0:-111,k0:.9996},tm10:{name:"10TM AEP Forest",lon0:-115,k0:.9992}};
  function parse(q){
    const s=q.trim().toUpperCase();
    // projected with explicit system
    let m=s.match(/^(?:UTM\s*)?(11|12)\s*[UN]?\s+(\d{6}(?:\.\d+)?)[\s,]+(\d{7}(?:\.\d+)?)$/);
    if(m){const ll=inv(+m[2],+m[3],SYS["u"+m[1]].lon0,.9996); return inAB(ll)?[{ll,label:`${SYS["u"+m[1]].name} ${m[2]} E, ${m[3]} N`}]:[];}
    m=s.match(/^10\s*TM\s+(\d{5,6}(?:\.\d+)?)[\s,]+(\d{7}(?:\.\d+)?)$/);
    if(m){const ll=inv(+m[1],+m[2],-115,.9992); return inAB(ll)?[{ll,label:`10TM ${m[1]} E, ${m[2]} N`}]:[];}
    const nums=(s.match(/-?\d+(?:\.\d+)?/g)||[]).map(Number);
    // projected, system not given → offer every system that lands in Alberta
    if(nums.length===2&&/^[\d.\s,]+$/.test(s)){
      const [e,nn]=nums[0]>nums[1]?[nums[1],nums[0]]:nums;
      if(e>=100000&&e<=900000&&nn>=5400000&&nn<=6700000)
        return Object.values(SYS).map(z=>({ll:inv(e,nn,z.lon0,z.k0),label:`${e} E, ${nn} N as ${z.name}`})).filter(c=>inAB(c.ll));
    }
    // geographic: decimal, DM or DMS, with optional N/S/E/W
    const parts=s.replace(/[°'"′″NSEW]/g,m=>"°'\"'\"".includes(m)||"′″".includes(m)?" ":" "+m+" ").split(/[,;]|(?<=[NSEW])\s+(?=[\d-])/).map(x=>x.trim()).filter(Boolean);
    let vals=null;
    const dms=p=>{const ns=(p.match(/-?\d+(?:\.\d+)?/g)||[]).map(Number); if(!ns.length||ns.length>3) return null;
      let v=Math.abs(ns[0])+(ns[1]||0)/60+(ns[2]||0)/3600; if(ns[0]<0||/[SW]/.test(p)) v=-v; return {v,h:(p.match(/[NSEW]/)||[""])[0]};};
    if(parts.length===2){const a=dms(parts[0]),b=dms(parts[1]); if(a&&b) vals=[a,b];}
    else if(nums.length===2&&!/[NSEW°']/.test(s)) vals=[{v:nums[0],h:""},{v:nums[1],h:""}];
    else if((nums.length===4||nums.length===6)&&parts.length<2){const h=nums.length/2; vals=[dms(nums.slice(0,h).join(" ")),dms(nums.slice(h).join(" "))];}
    if(!vals||!vals[0]||!vals[1]) return null;
    let lat,lon;
    const [p,q2]=vals;
    if(p.h==="E"||p.h==="W"||q2.h==="N"||q2.h==="S"){lon=p.v;lat=q2.v;} else {lat=p.v;lon=q2.v;}
    if(Math.abs(lat)>90&&Math.abs(lon)<=90){[lat,lon]=[lon,lat];}
    if(Math.abs(lat)>=100&&Math.abs(lat)<=125&&Math.abs(lon)>=48&&Math.abs(lon)<=61){[lat,lon]=[lon,lat];}
    if(lon>0&&lon>=109&&lon<=121&&!/E/.test(s)) lon=-lon;  // Alberta: assume west longitude
    if(Math.abs(lat)>90||Math.abs(lon)>180) return null;
    return [{ll:[lon,lat],label:`${lat.toFixed(5)}, ${lon.toFixed(5)}`}];
  }
  return {parse};
})();

/* ================= Map ================= */
const NONE=["==",["get","lic"],"__none__"];
const STATUS_COL={Operating:"#2F6FAE",Permitted:"#8A5CC8",Discontinued:"#D08A1E",Abandoned:"#B5452F",Removed:"#8F8C83"};
const INACTIVE=["Discontinued","Abandoned","Removed"];
const colorExpr=["match",["get","st"],...Object.entries(STATUS_COL).flat(),"#8F8C83"];
const width=(base,add=0)=>["interpolate",["linear"],["zoom"],4,0.45*base+add,8,0.85*base+add,11,1.7*base+add,14,["+",add,["*",base,["max",1.7,["min",6,["/",["coalesce",["get","od"],100],70]]]]]];
const keyExpr=["concat",["get","lic"],"-",["get","line"]];

const BASEMAPS={
  topo:{label:"Topo",tiles:["https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}"],attr:"Esri, HERE, Garmin, © OpenStreetMap contributors, and the GIS user community",max:19},
  imagery:{label:"Satellite",tiles:["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],attr:"Esri, Maxar, Earthstar Geographics, and the GIS User Community",max:19,
           ref:["https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"]},
  none:{label:"None",tiles:null},
};
let basemap=store.get("pipelines.basemap","topo"); if(!BASEMAPS[basemap]) basemap="topo";

const AB=[[-110,49],[-114.06,49],[-114.4,49.4],[-114.6,49.6],[-114.7,50.1],[-115.0,50.5],[-115.5,50.8],[-116.0,51.2],[-116.5,51.6],[-116.9,51.9],[-117.4,52.2],[-118.0,52.4],[-118.3,52.8],[-118.7,53.1],[-119.2,53.3],[-119.6,53.6],[-120,53.8],[-120,60],[-110,60],[-110,49]];
const grid={type:"FeatureCollection",features:[]};
for(let lat=49;lat<=60;lat++) grid.features.push({type:"Feature",properties:{k:"lat"},geometry:{type:"LineString",coordinates:[[-120,lat],[-110,lat]]}});
for(const lon of [-110,-114,-118]) grid.features.push({type:"Feature",properties:{k:"mer"},geometry:{type:"LineString",coordinates:[[lon,49],[lon,60]]}});
const CITIES=[["Edmonton",-113.49,53.546],["Calgary",-114.07,51.045],["Red Deer",-113.81,52.268],["Lethbridge",-112.84,49.694],["Medicine Hat",-110.68,50.04],["Fort McMurray",-111.38,56.726],["Grande Prairie",-118.79,55.17],["Athabasca",-113.285,54.719],["Lloydminster",-110.0,53.28],["Cold Lake",-110.2,54.46],["Peace River",-117.29,56.234],["Slave Lake",-114.77,55.283],["Whitecourt",-115.68,54.143],["Hinton",-117.57,53.4],["Drayton Valley",-114.98,53.22],["Rocky Mountain House",-114.92,52.375],["Drumheller",-112.71,51.464],["Brooks",-111.9,50.564],["High Level",-117.14,58.517],["Bonnyville",-110.73,54.268],["Lac La Biche",-111.97,54.77],["Wainwright",-110.86,52.84],["Edson",-116.44,53.58],["Fox Creek",-116.81,54.4]];

const protocol=new pmtiles.Protocol();
maplibregl.addProtocol("pmtiles",protocol.tile);
const EMPTY={type:"FeatureCollection",features:[]};
const map=new maplibregl.Map({
  container:"map", center:[-114.2,54.2], zoom:5.2, minZoom:3.5, maxZoom:18, attributionControl:{compact:true},
  style:{version:8,sources:{
    ab:{type:"geojson",data:{type:"Feature",geometry:{type:"Polygon",coordinates:[AB]}}},
    grid:{type:"geojson",data:grid},
    dls:{type:"geojson",data:EMPTY},
    gd:{type:"geojson",data:EMPTY},
    route:{type:"geojson",data:EMPTY},
  },layers:[
    {id:"bg",type:"background",paint:{"background-color":cssVar("--map-out")}},
    {id:"ab-fill",type:"fill",source:"ab",paint:{"fill-color":cssVar("--map-land")}},
    {id:"grid",type:"line",source:"grid",paint:{"line-color":cssVar("--map-grid"),"line-width":["match",["get","k"],"mer",1.2,0.6],"line-dasharray":[4,3]}},
    {id:"ab-line",type:"line",source:"ab",paint:{"line-color":cssVar("--map-border"),"line-width":1.2}},
    {id:"dls-fill",type:"fill",source:"dls",paint:{"fill-color":"#D97757","fill-opacity":0.10}},
    {id:"dls-line",type:"line",source:"dls",paint:{"line-color":"#D97757","line-width":2,"line-dasharray":[3,2]}},
    {id:"route-glow",type:"line",source:"route",layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":"#D97757","line-width":["interpolate",["linear"],["zoom"],5,6,14,16],"line-opacity":0.3,"line-blur":2}},
    {id:"gd-fill",type:"fill",source:"gd",filter:["==",["get","k"],"area"],paint:{"fill-color":"#D97757","fill-opacity":0.16}},
    {id:"gd-line",type:"line",source:"gd",filter:["==",["get","k"],"area"],paint:{"line-color":"#C6613F","line-width":2.5}},
    {id:"gd-zone",type:"line",source:"gd",filter:["==",["get","k"],"zone"],paint:{"line-color":"#C6613F","line-width":1.6,"line-dasharray":[2,2]}},
    {id:"gd-draft",type:"line",source:"gd",filter:["==",["get","k"],"draft"],paint:{"line-color":"#C6613F","line-width":2,"line-dasharray":[1,1]}},
  ]}
});
map.addControl(new maplibregl.NavigationControl({showCompass:false}),"top-right");
map.addControl(new maplibregl.ScaleControl({unit:"metric"}),"bottom-right");
const cityMarkers=CITIES.map(([n,x,y])=>{const e=document.createElement("div");e.className="city";e.textContent=n;return new maplibregl.Marker({element:e,anchor:"left",offset:[-3,0]}).setLngLat([x,y]);});
const merMarkers=[["W4 · 110°",-110],["W5 · 114°",-114],["W6 · 118°",-118]].map(([l,x])=>{const e=document.createElement("div");e.className="mer";e.textContent=l;return new maplibregl.Marker({element:e,anchor:"bottom"}).setLngLat([x,60]);});

function applyTheme(){
  document.documentElement.dataset.theme=theme;
  if(!map.isStyleLoaded()) return;
  map.setPaintProperty("bg","background-color",cssVar("--map-out"));
  map.setPaintProperty("ab-fill","fill-color",cssVar("--map-land"));
  map.setPaintProperty("grid","line-color",cssVar("--map-grid"));
  map.setPaintProperty("ab-line","line-color",cssVar("--map-border"));
  if(map.getLayer("pl-casing")) map.setPaintProperty("pl-casing","line-color",basemap==="imagery"?"#FFFFFF":cssVar("--halo"));
}
$("themeBtn").onclick=()=>{theme=theme==="light"?"dark":"light"; store.set("pipelines.theme",theme); applyTheme();};

/* ================= Diagnostics ================= */
const diag={ready:false,size:0,meta:null,bytes:0,basemapErr:"",err:""};
function showDiag(){
  const el=$("diag"); const sm=$("dataSummary"); if(sm) sm.textContent=diag.ready?`· AER ${(diag.meta&&diag.meta.source_file_date)||""}`:"· loading";
  if(!diag.ready){el.innerHTML="Not loaded yet."+(diag.err?`<div class="err">${esc(diag.err)}</div>`:"");return;}
  const g=diag.meta||{};
  const row=(a,b)=>`<div class="row"><span>${a}</span><span>${b}</span></div>`;
  el.innerHTML=row("AER data date",esc(g.source_file_date||"?"))+
    row("Segments",g.segments?g.segments.toLocaleString():"?")+
    row("Facility list date",esc(g.facility_file_date||"?"))+
    row("Downloaded this visit",`${(diag.bytes/1048576).toFixed(1)} MB`)+
    row("Zoom",`${map.getZoom().toFixed(1)} · every line from z${g.full_detail_from_zoom||10}`)+
    (diag.basemapErr?`<div class="err">${esc(diag.basemapErr)}</div>`:"")+
    (diag.err?`<div class="err">${esc(diag.err)}</div>`:"");
}

/* ================= Basemaps ================= */
function setBasemap(k){
  basemap=k; store.set("pipelines.basemap",k);
  document.querySelectorAll("#basemaps button").forEach(b=>b.classList.toggle("on",b.dataset.k===k));
  diag.basemapErr=""; bmErrCount=0;
  for(const id of ["bm-ref","bm"]){ if(map.getLayer(id)) map.removeLayer(id); if(map.getSource(id)) map.removeSource(id); }
  const b=BASEMAPS[k];
  if(b.tiles){
    map.addSource("bm",{type:"raster",tiles:b.tiles,tileSize:256,maxzoom:b.max,attribution:b.attr});
    map.addLayer({id:"bm",type:"raster",source:"bm",paint:k==="imagery"?{}:{"raster-saturation":-0.45,"raster-opacity":0.85}},"ab-fill");
    if(b.ref){ map.addSource("bm-ref",{type:"raster",tiles:b.ref,tileSize:256,maxzoom:b.max}); map.addLayer({id:"bm-ref",type:"raster",source:"bm-ref"},map.getLayer("pl-inactive")?"pl-inactive":"dls-fill"); }
  }
  const plain=!b.tiles;
  for(const id of ["ab-fill","grid"]) map.setLayoutProperty(id,"visibility",plain?"visible":"none");
  for(const m of [...cityMarkers,...merMarkers]) plain?m.addTo(map):m.remove();
  applyTheme(); showDiag();
}
for(const [k,v] of Object.entries(BASEMAPS)){const b=document.createElement("button");b.textContent=v.label;b.dataset.k=k;b.onclick=()=>setBasemap(k);$("basemaps").appendChild(b);}
let bmErrCount=0;
map.on("error",e=>{
  if(e.sourceId==="bm"||e.sourceId==="bm-ref"){
    if(++bmErrCount>6&&!diag.basemapErr){diag.basemapErr=`The ${BASEMAPS[basemap].label} basemap isn't loading (offline or blocked by your network). Try another, or None.`;showDiag();}
    return;
  }
  diag.err=(e.error&&e.error.message)||"Map error"; showDiag();
});
map.on("load",()=>setBasemap(basemap));

/* ================= Pipeline data (hosted) ================= */
// Same origin on GitHub Pages, and the same layout when both repositories are served from one local folder.
const DATA_URL=location.protocol.startsWith("http")?new URL("../terraform/data/pipelines.json",location.href).href:"https://chromamaps.github.io/terraform/data/pipelines.json";
function idb(){return new Promise((res,rej)=>{const r=indexedDB.open("pipelines",1);r.onupgradeneeded=()=>r.result.createObjectStore("kv");r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});}
async function kvSet(k,v){try{const db=await idb();await new Promise((res,rej)=>{const t=db.transaction("kv","readwrite");t.objectStore("kv").put(v,k);t.oncomplete=res;t.onerror=()=>rej(t.error);});}catch(e){}}
async function kvGet(k){try{const db=await idb();return await new Promise((res,rej)=>{const t=db.transaction("kv").objectStore("kv").get(k);t.onsuccess=()=>res(t.result);t.onerror=()=>rej(t.error);});}catch(e){return null;}}
$("layerImport").onclick=()=>$("layerFile").click();
$("layerFile").onchange=async e=>{ for(const f of e.target.files) await importLayerFile(f); e.target.value=""; };
["dragenter","dragover"].forEach(ev=>document.addEventListener(ev,e=>{ if(e.dataTransfer&&[...e.dataTransfer.types].includes("Files")) e.preventDefault(); }));
document.addEventListener("drop",async e=>{ e.preventDefault(); for(const f of [...(e.dataTransfer.files||[])].filter(isLayerFile)) await importLayerFile(f); });
let archive=null, IDX=null;
function loadState(html,frac){ const l=$("loader"); l.style.display=html?"":"none"; if(html) $("loaderMsg").innerHTML=html; $("loaderBar").style.width=`${Math.round(100*(frac||0))}%`; }
async function loadData(){
  diag.err=""; loadState("Connecting to the pipeline data…");
  try{
    const src=await HostedArchive.open(DATA_URL,{
      bytes:n=>{diag.bytes+=n;},
      progress:f=>loadState(`Loading search… ${Math.round(100*f)}%`,f),
      // one copy of the index is kept, for the current data version
      cacheGet:async k=>{const c=await kvGet("index"); return c&&c.k===k?c.data:null;},
      cacheSet:(k,data)=>kvSet("index",{k,data})});
    const p=new pmtiles.PMTiles(src), h=await p.getHeader();
    if(h.tileType!==1) throw new Error("the data file has no vector tiles");
    archive=p; protocol.add(p); diag.size=src.total; diag.ready=false;
    installPipelineLayers("pmtiles://"+src.getKey()); updateHint();   // lines first; search follows
    const meta=await p.getMetadata(); loadState("Preparing search…",1); await new Promise(r=>setTimeout(r,30));
    diag.meta=meta.geodesk||null; diag.ready=true;
    IDX=prepareIndex((meta.geodesk&&meta.geodesk.search)||null);
    if(!IDX||!IDX.seg) throw new Error("the search index is missing from the data file");
    buildFilterUI();
    const g=meta.geodesk;
    $("subtitle").textContent=`${g.segments.toLocaleString()} Alberta segments · AER data ${g.source_file_date||""}`;
    loadState(""); showDiag(); updateHint();
    if($("q").value.trim()) runSearch();
  }catch(e){
    diag.err=e.message; showDiag();
    loadState(`Couldn't load the pipeline data: ${esc(e.message)}. <button class="btn sm" id="retry">Try again</button>`);
    $("retry").onclick=loadData;
  }
}
function prepareIndex(d){
  if(!d) return null;
  if(d.dlsTwpOffset) DLS.setOffsets(d.dlsTwpOffset);
  d.opBox=d.ops.map(()=>[180,90,-180,-90]);
  for(const [,oi,a,b,c,e] of d.lic){const bb=d.opBox[oi];bb[0]=Math.min(bb[0],a);bb[1]=Math.min(bb[1],b);bb[2]=Math.max(bb[2],c);bb[3]=Math.max(bb[3],e);}
  if(d.seg){
    const L=d.seg.lic; d.byLic=new Map();
    for(let i=0;i<L.length;i++){const k=L[i].replace(/^0+/,""); let a=d.byLic.get(k); if(!a){a=[];d.byLic.set(k,a);} a.push(i);}
    d.licIdx=new Map(d.lic.map((r,i)=>[r[0],i]));
    d.keyIdx=new Map(); d.normIdx=new Map();
    for(let i=0;i<L.length;i++){ d.keyIdx.set(L[i]+"-"+d.seg.line[i],i); d.normIdx.set(L[i].replace(/^0+/,"")+"-"+d.seg.line[i].replace(/^0+/,""),i); }
    if(d.graph){ const u32=b=>{const s=atob(b),u=new Uint8Array(s.length); for(let k=0;k<s.length;k++) u[k]=s.charCodeAt(k); return new Uint32Array(u.buffer);};
      d.G={off:u32(d.graph.off),nb:u32(d.graph.nb),toff:u32(d.graph.toff),tnb:u32(d.graph.tnb),tol:d.graph.tol_m}; delete d.graph; }
  }
  return d;
}

/* ================= Pipeline layers ================= */
function installPipelineLayers(url){
  const go=()=>{
    for(const id of ["pl-sel","pl-sel-glow","pl-branch","pl-hover","pl-active","pl-casing","pl-inactive"]) if(map.getLayer(id)) map.removeLayer(id);
    if(map.getSource("pl")) map.removeSource("pl");
    map.addSource("pl",{type:"vector",url,attribution:"Alberta Energy Regulator"});
    const src={source:"pl","source-layer":"pipelines"}, act=["!",["in",["get","st"],["literal",INACTIVE]]];
    map.addLayer({id:"pl-inactive",type:"line",...src,filter:["in",["get","st"],["literal",INACTIVE]],paint:{"line-color":colorExpr,"line-width":width(0.9),"line-opacity":0.85,"line-dasharray":[2,1.5]}},"dls-fill");
    map.addLayer({id:"pl-casing",type:"line",...src,filter:act,layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":cssVar("--halo"),"line-width":width(1,1.6),"line-opacity":["interpolate",["linear"],["zoom"],6,0,9,0.75]}},"dls-fill");
    map.addLayer({id:"pl-active",type:"line",...src,filter:act,layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":colorExpr,"line-width":width(1),"line-opacity":0.95}},"dls-fill");
    map.addLayer({id:"pl-hover",type:"line",...src,filter:NONE,layout:{"line-cap":"round"},paint:{"line-color":"#D97757","line-width":["interpolate",["linear"],["zoom"],4,3,12,8],"line-opacity":0.35}});
    map.addLayer({id:"pl-branch",type:"line",...src,filter:NONE,layout:{"line-cap":"round"},paint:{"line-color":"#D97757","line-width":["interpolate",["linear"],["zoom"],4,1.5,12,3.5],"line-dasharray":[1.2,1.2],"line-opacity":0.9}});
    map.addLayer({id:"pl-sel-glow",type:"line",...src,filter:NONE,layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":"#D97757","line-width":["interpolate",["linear"],["zoom"],4,7,12,16],"line-opacity":0.28,"line-blur":2}});
    map.addLayer({id:"pl-sel",type:"line",...src,filter:NONE,layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":"#D97757","line-width":["interpolate",["linear"],["zoom"],4,2.5,12,5.5]}});
    if(map.getLayer("bm-ref")) map.moveLayer("bm-ref","pl-inactive");
    applyFilters(); applyTheme(); setSelection(selection); setBranches(branchSel);
  };
  map.isStyleLoaded()?go():map.once("load",go);
}
let selection=NONE;
function setSelection(f){ selection=f; for(const id of ["pl-sel","pl-sel-glow"]) if(map.getLayer(id)) map.setFilter(id,f); }
let branchSel=NONE;
function setBranches(f){ branchSel=f; if(map.getLayer("pl-branch")) map.setFilter("pl-branch",f); }
const selKeys=keys=>keys.length?["in",keyExpr,["literal",keys]]:NONE;
function updateHint(){
  const h=$("hint"); if(!archive){h.style.display="none";return;}
  const fz=(diag.meta&&diag.meta.full_detail_from_zoom)||10;
  if(map.getZoom()<fz-0.5){h.textContent=`Overview — zoom in to see every line (zoom ${fz}+)`;h.style.display="";} else h.style.display="none";
}
map.on("zoomend",()=>{updateHint();showDiag();});
map.on("mousemove",e=>{
  const {lat,lng}=e.lngLat, k=DLS.fromLL(lng,lat);
  $("coords").innerHTML=`${lat.toFixed(5)}, ${lng.toFixed(5)}`+(k?` <span>· ≈ ${DLS.label(k)}</span>`:"");
});

/* ================= Filters ================= */
const fState={st:new Set(Object.keys(STATUS_COL)),sub:"",co:null};
function applyFilters(){
  if(!map.getLayer("pl-active")) return;
  const b=["all",["in",["get","st"],["literal",[...fState.st]]]];
  if(fState.sub) b.push(["==",["get","sub"],fState.sub]);
  if(fState.co&&fState.co.length) b.push(["in",["get","co"],["literal",fState.co]]);
  const act=["!",["in",["get","st"],["literal",INACTIVE]]];
  map.setFilter("pl-inactive",["all",["in",["get","st"],["literal",INACTIVE]],b]);
  map.setFilter("pl-active",["all",act,b]);
  map.setFilter("pl-casing",["all",act,b]);
}
function buildFilterUI(){
  const counts=IDX?Object.fromEntries(IDX.status):{};
  const sEl=$("statuses"); sEl.innerHTML="";
  for(const s of Object.keys(STATUS_COL)){
    const l=document.createElement("label"); l.className="st";
    l.innerHTML=`<input type="checkbox" ${fState.st.has(s)?"checked":""}><span class="sw ${INACTIVE.includes(s)?"dash":""}" style="border-color:${STATUS_COL[s]}"></span>${s}<span class="n">${counts[s]!=null?counts[s].toLocaleString():""}</span>`;
    l.querySelector("input").onchange=e=>{e.target.checked?fState.st.add(s):fState.st.delete(s);applyFilters();stSummary();};
    sEl.appendChild(l);
  }
  const sub=$("sub"); sub.innerHTML=`<option value="">All substances</option>`;
  if(IDX) for(const [s,n] of IDX.substance){ if(!s) continue; const o=document.createElement("option"); o.value=s; o.textContent=`${s} (${n.toLocaleString()})`; sub.appendChild(o); }
  sub.value=fState.sub; sub.onchange=()=>{fState.sub=sub.value;applyFilters();};
  stSummary();
}
function stSummary(){ const n=fState.st.size, t=Object.keys(STATUS_COL).length; $("stSummary").textContent=n===t?"· all shown":`· ${n} of ${t} shown`; }
/* ---- operator filter: type part of a name (e.g. "atco") to show every matching operator ---- */
function opMatches(q){ q=(q||"").trim().toLowerCase(); if(!IDX||!q) return [];
  const out=[]; IDX.ops.forEach((o,i)=>{ const p=o.toLowerCase().indexOf(q); if(p>=0) out.push([p===0?0:1,i]); });
  out.sort((a,b)=>a[0]-b[0]||IDX.opCount[b[1]]-IDX.opCount[a[1]]); return out.map(x=>x[1]); }
function setOpFilter(names,label,doFit){
  names=(names||[]).filter(Boolean); fState.co=names.length?names:null; fState.coLabel=names.length?(label||names[0]):"";
  $("opf").value=names.length?(label||names[0]):""; $("opfClear").style.display=names.length?"":"none"; closeOpMenu();
  applyFilters();
  if(names.length){
    setChip("op",names.length===1?`Only ${names[0]}`:`Operator: “${label}” (${names.length})`,()=>setOpFilter(null));
    if(doFit&&IDX){ let bb=[180,90,-180,-90]; for(const n of names){const i=IDX.ops.indexOf(n); if(i>=0){const b=IDX.opBox[i]; bb=[Math.min(bb[0],b[0]),Math.min(bb[1],b[1]),Math.max(bb[2],b[2]),Math.max(bb[3],b[3])];}} if(bb[0]<180) fit(bb,12); }
  } else if(chips.op){ chips.op.remove(); delete chips.op; }
}
let opSel=0, opItems=[];
function closeOpMenu(){ $("opMenu").classList.remove("on"); $("opf").setAttribute("aria-expanded","false"); }
function renderOpMenu(){
  const q=$("opf").value.trim(), m=$("opMenu");
  if(!IDX){ m.innerHTML=`<div class="opempty">Search is still loading</div>`; m.classList.add("on"); return; }
  if(!q){ closeOpMenu(); return; }
  const ids=opMatches(q); opItems=[];
  if(ids.length>1){ const seg=ids.reduce((s,i)=>s+IDX.opCount[i],0); opItems.push({names:ids.map(i=>IDX.ops[i]),label:q,html:`<b>All ${ids.length} operators matching “${esc(q)}”</b><small>${seg.toLocaleString()} seg</small>`}); }
  for(const i of ids.slice(0,40)) opItems.push({names:[IDX.ops[i]],label:IDX.ops[i],html:`<span>${esc(IDX.ops[i])}</span><small>${IDX.opCount[i].toLocaleString()} seg</small>`});
  if(!opItems.length){ m.innerHTML=`<div class="opempty">No operator matches “${esc(q)}”</div>`; m.classList.add("on"); return; }
  opSel=Math.min(opSel,opItems.length-1);
  m.innerHTML=opItems.map((it,k)=>`<div class="opitem${k===opSel?" on":""}" data-k="${k}" role="option">${it.html}</div>`).join("")+(ids.length>40?`<div class="opempty">…${ids.length-40} more. Keep typing to narrow.</div>`:"");
  m.querySelectorAll(".opitem").forEach(el=>{ el.onmousedown=ev=>{ev.preventDefault(); const it=opItems[+el.dataset.k]; setOpFilter(it.names,it.label,true);}; });
  m.classList.add("on"); $("opf").setAttribute("aria-expanded","true");
}
$("opf").addEventListener("input",()=>{ opSel=0; renderOpMenu(); });
$("opf").addEventListener("focus",()=>{ if($("opf").value.trim()&&!fState.co) renderOpMenu(); });
$("opf").addEventListener("blur",()=>setTimeout(()=>{ closeOpMenu(); if(document.activeElement!==$("opf")) $("opf").value=fState.co?(fState.coLabel||fState.co[0]):""; },150));
$("opf").addEventListener("keydown",e=>{
  const open=$("opMenu").classList.contains("on");
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){ e.preventDefault(); if(!open) renderOpMenu(); if(!opItems.length) return; opSel=(opSel+(e.key==="ArrowDown"?1:-1)+opItems.length)%opItems.length; renderOpMenu(); const el=$("opMenu").querySelector(".opitem.on"); if(el) el.scrollIntoView({block:"nearest"}); }
  else if(e.key==="Enter"){ e.preventDefault(); const q=$("opf").value.trim(); if(!q){ setOpFilter(null); return; } renderOpMenu(); const it=opItems[opSel]; if(it) setOpFilter(it.names,it.label,true); }
  else if(e.key==="Escape"){ closeOpMenu(); }
});
$("opfClear").onclick=()=>setOpFilter(null);
buildFilterUI();

/* ================= Search ================= */
const qEl=$("q"), resEl=$("results"), hitsEl=$("hits");
const segRow=i=>{const s=IDX.seg;return {i,lic:s.lic[i],line:s.line[i],op:IDX.ops[s.op[i]],st:IDX.stCodes[s.st[i]],sub:IDX.subCodes[s.sub[i]],od:s.od[i],from:s.from[i],to:s.to[i],bb:[s.bb[4*i]/1e4,s.bb[4*i+1]/1e4,s.bb[4*i+2]/1e4,s.bb[4*i+3]/1e4]};};
const segKey=r=>`${r.lic}-${r.line}`;
const hasV3=()=>!!(IDX&&IDX.seg&&IDX.seg.ft);
const FAC_LABEL={"Blind End":"Blind end","Pipeline":"Pipeline tie-in","Inj./Disposal Plant":"Injection/disposal plant","Meter Reg. Station":"Meter/regulator station","Gas Processing Plant":"Gas plant"};
function endInfo(i,side){
  const s=IDX.seg, C=IDX.codes;
  const type=C.fac[s[side?"tt":"ft"][i]]||"";
  const fi=s[side?"tn":"fn"][i], q=s[side?"tnd":"fnd"][i];
  let fac=null;
  if(fi>=0){const f=IDX.fac[fi]; fac={fi,name:f[0]||C.fsub[f[1]],named:!!f[0],sub:C.fsub[f[1]],id:f[2],status:C.fst[f[3]],d:q>>1,same:!(q&1)};}
  return {type,label:FAC_LABEL[type]||type,loc:s[side?"to":"from"][i],fac};
}
const endShort=e=>e.fac&&e.fac.named?`${e.label}: ${e.fac.name}`:e.label;
function describe(i){ if(!hasV3()) return ""; return `${endShort(endInfo(i,0))} → ${endShort(endInfo(i,1))}`; }
const facTip=f=>`Matched by location to AER facility list (ST102): nearest ${f.sub.toLowerCase()} to this pipeline end, ${f.d} m away${f.same?", same operator":", different operator"}. Facility ${f.id}, ${f.status}.`;
const fmtDate=n=>n?`${String(n).slice(0,4)}-${String(n).slice(4,6)}-${String(n).slice(6,8)}`:"—";
const segLen=i=>(IDX.seg.len&&IDX.seg.len[i])||0;
let facLines=null;
function buildFacLines(){
  if(facLines) return facLines; facLines=new Map(); const s=IDX.seg;
  for(let i=0;i<s.fn.length;i++) for(const [k,side] of [["fn",0],["tn",1]]){const fi=s[k][i]; if(fi>=0){let a=facLines.get(fi); if(!a){a=[];facLines.set(fi,a);} a.push({i,f:side===0,t:side===1});}}
  return facLines;
}
/* ---- my pipeline names (kept in this browser; export/import as CSV) ---- */
let NAMES=store.get("pipelines.names",{});
const licKey=l=>String(l).replace(/^0+/,"");
const lineKey=(l,n)=>`${licKey(l)}-${licKey(n)}`;
// a line-level name (e.g. "54419-32") wins over a licence-level name ("54419")
const nameOf=(l,n)=>(n!=null&&NAMES[lineKey(l,n)])||NAMES[licKey(l)]||"";
const segName=i=>nameOf(IDX.seg.lic[i],IDX.seg.line[i]);
function setName(l,name){ const k=licKey(l); name=(name||"").trim(); if(name) NAMES[k]=name; else delete NAMES[k]; store.set("pipelines.names",NAMES); renderNames(); }
function setLineNames(ids,name){ name=(name||"").trim(); for(const i of ids){const k=lineKey(IDX.seg.lic[i],IDX.seg.line[i]); if(name) NAMES[k]=name; else delete NAMES[k];} store.set("pipelines.names",NAMES); renderNames(); }
function namedGroups(){ const g=new Map(); for(const [k,v] of Object.entries(NAMES)){ if(!g.has(v)) g.set(v,[]); g.get(v).push(k);} return g; }
function idsForKeys(keys){ const out=[]; if(!IDX||!IDX.seg) return out;
  for(const k of keys){ if(k.includes("-")){const i=IDX.normIdx.get(k); if(i!=null) out.push(i);} else out.push(...(IDX.byLic.get(k)||[])); }
  return [...new Set(out)]; }
function renderNames(){
  const el=$("namesCard"); if(!el) return; const g=[...namedGroups().entries()];
  if(!g.length){el.innerHTML=`<div style="color:var(--muted)">None yet. Click a line → <b>Trace connected</b> to name a whole run (e.g. “North Line”), or name a licence from its licence card. Names become searchable.</div>`;return;}
  g.sort((a,b)=>a[0].localeCompare(b[0]));
  const desc=keys=>keys.length===1?(keys[0].includes("-")?`line ${keys[0]}`:`licence ${keys[0]}`):`${keys.length} ${keys.every(k=>k.includes("-"))?"lines":"entries"}`;
  el.innerHTML=g.slice(0,12).map(([n,keys])=>`<div class="row" data-n="${esc(n)}"><span>${esc(n)}</span><span>${esc(desc(keys))}</span></div>`).join("")+(g.length>12?`<div class="row" style="cursor:default"><span>…and ${g.length-12} more (search them)</span><span></span></div>`:"");
  el.querySelectorAll(".row[data-n]").forEach(r=>r.onclick=()=>showNamed(r.dataset.n));
}
renderNames();
$("namesExport").onclick=()=>{
  const q=v=>/[",\n]/.test(v)?`"${v.replace(/"/g,'""')}"`:v;
  const csv="licence_or_line,name\n"+Object.keys(NAMES).map(k=>`${k},${q(NAMES[k])}`).join("\n")+"\n";
  const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"})); a.download="pipeline_names.csv"; document.body.appendChild(a); a.click(); setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);
};
$("namesImport").onclick=()=>$("namesFile").click();
$("namesFile").onchange=async e=>{
  const f=e.target.files[0]; if(!f) return; const txt=await f.text(); let n=0;
  for(const line of txt.split(/\r?\n/)){
    const m=line.match(/^\s*"?0*(\d{1,7})(?:\s*-\s*0*(\d{1,4}))?"?\s*,\s*(.+?)\s*$/); if(!m) continue;
    let name=m[3]; if(/^".*"$/.test(name)) name=name.slice(1,-1).replace(/""/g,'"');
    if(name){NAMES[m[2]?`${m[1]}-${m[2]}`:m[1]]=name;n++;}
  }
  store.set("pipelines.names",NAMES); renderNames(); e.target.value="";
  setChip("imp",`Imported ${n} name${n===1?"":"s"}`,()=>{});
};
function search(q){
  const out=[]; if(!q) return out;
  // 1. Coordinates (a land description wins, e.g. 33-044-24W4 is not a lat/long)
  const k=DLS.parse(q);
  const cs=k?null:COORD.parse(q);
  if(cs&&cs.length) for(const c of cs) out.push({g:"Location",main:`<b>Go to</b> ${esc(c.label)}`,s2:(()=>{const k=DLS.fromLL(c.ll[0],c.ll[1]);return k?"≈ "+DLS.label(k):"";})(),go:()=>goPoint(c.ll,c.label)});
  // 2. Land description
  if(k){
    const m=IDX&&IDX.seg?matchDLS(k):null;
    const what={lsd:"LSD",qtr:"Quarter",sec:"Section",twp:"Township"}[k.kind];
    out.push({g:"Land location",main:`<b>${what} ${DLS.label(k)}</b>`,s2:m?`${m.length.toLocaleString()} line${m.length===1?"":"s"} start or end here`:"Search is still loading",go:()=>goDLS(k)});
  }
  if(!IDX) return out;
  // 2b. My pipeline names
  if(/[a-z]{2,}/i.test(q)&&!k){
    const ql=q.toLowerCase().trim();
    for(const [name,keys] of namedGroups()) if(name.toLowerCase().includes(ql)){
      const ids=idsForKeys(keys), lics=[...new Set(ids.map(i=>IDX.seg.lic[i]))];
      out.push({g:"My pipeline names",main:`<b>${esc(name)}</b>`,s2:ids.length?`${ids.length} line${ids.length===1?"":"s"} · licence${lics.length>1?"s":""} ${lics.slice(0,4).join(", ")}${lics.length>4?"…":""}`:"Not found in this data file",go:ids.length?()=>showNamed(name):null});
    }
  }
  // 3. Licence-line
  const ll=q.match(/^\s*0*(\d{1,6})\s*[-\/\s]\s*0*(\d{1,4})\s*$/);
  if(ll&&IDX.byLic){
    const arr=IDX.byLic.get(ll[1])||[];
    for(const i of arr){ const s=IDX.seg; if(s.line[i].replace(/^0+/,"")===ll[2]){ const r=segRow(i); out.push({g:"Licence-line",main:`<b>${esc(segKey(r))}</b>${nameOf(r.lic,r.line)?` <span class="ntag">${esc(nameOf(r.lic,r.line))}</span>`:""} · ${esc(r.op)}`,s2:hasV3()?`${r.st} · ${describe(i)}`:`${r.st} · ${r.sub||"—"} · ${r.from} → ${r.to}`,dot:STATUS_COL[r.st],go:()=>goSeg(r)}); } }
    if(!arr.length) out.push({g:"Licence-line",main:`No licence ${esc(ll[1])} in this data`,s2:"Check the number, or it may be unmapped / outside AER jurisdiction",go:null});
    else if(!out.some(o=>o.g==="Licence-line")) out.push({g:"Licence-line",main:`Licence ${esc(ll[1])} has no line ${esc(ll[2])}`,s2:`It has ${arr.length} line${arr.length>1?"s":""}. Showing the licence below.`,go:null});
  }
  // 4. Licence numbers
  const lq=q.match(/^\s*0*(\d{2,6})\b/);
  if(lq&&!k&&!(cs&&cs.length)){
    const key=lq[1]; const hits=[];
    for(const r of IDX.lic){ if(r[0].replace(/^0+/,"").startsWith(key)){hits.push(r); if(hits.length>=60) break;} }
    hits.sort((a,b)=>a[0].length-b[0].length||a[0].localeCompare(b[0]));
    for(const r of hits.slice(0,12)) out.push({g:"Licence",main:`<b>Licence ${esc(r[0])}</b>${nameOf(r[0])?` <span class="ntag">${esc(nameOf(r[0]))}</span>`:""} · ${esc(IDX.ops[r[1]])}`,small:`${r[6]} line${r[6]>1?"s":""}`,go:()=>goLicence(r)});
  }
  // 5. Operators
  if(/[a-z]{2,}/i.test(q)&&!k){
    const ql=q.toLowerCase().trim(); const ops=[];
    IDX.ops.forEach((o,i)=>{ const p=o.toLowerCase().indexOf(ql); if(p>=0) ops.push([p===0?0:1,i]); });
    ops.sort((a,b)=>a[0]-b[0]||IDX.opCount[b[1]]-IDX.opCount[a[1]]);
    if(ops.length>1){ const names=ops.map(x=>IDX.ops[x[1]]), seg=ops.reduce((s,x)=>s+IDX.opCount[x[1]],0), lbl=q.trim();
      out.push({g:"Operator",main:`<b>Show all ${ops.length} operators matching “${esc(lbl)}”</b>`,small:`${seg.toLocaleString()} seg`,go:()=>{clearPlace();hideHits();setOpFilter(names,lbl,true);}}); }
    for(const [,i] of ops.slice(0,12)) out.push({g:"Operator",main:`<b>${esc(IDX.ops[i])}</b>`,small:`${IDX.opCount[i].toLocaleString()} seg`,go:()=>setOperator(i)});
  }
  // 6. Facilities (named plants, batteries, terminals… that pipeline ends were matched to)
  if(hasV3()&&/[a-z]{3,}/i.test(q)&&!k){
    const ql=q.toLowerCase().trim(), fl=buildFacLines(), hits=[];
    for(let fi=0;fi<IDX.fac.length;fi++){const n=IDX.fac[fi][0]; if(!n) continue; const p=n.toLowerCase().indexOf(ql); if(p>=0) hits.push([p===0?0:1,-(fl.get(fi)||[]).length,fi]); if(hits.length>400) break;}
    hits.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    for(const [,neg,fi] of hits.slice(0,10)){const f=IDX.fac[fi]; out.push({g:"Facility",main:`<b>${esc(f[0])}</b>`,s2:`${IDX.codes.fsub[f[1]]} · ${IDX.codes.fst[f[3]]}`,small:`${-neg} line${neg===-1?"":"s"}`,go:()=>goFacility(fi)});}
  }
  return out;
}
function matchDLS(k){
  const s=IDX.seg, n=s.from.length, out=[];
  const p2=DLS.p2, p3=DLS.p3, twpKey=`${p3(k.twp)}-${p2(k.rge)}W${k.mer}`, secKey=k.sec?`${p2(k.sec)}-${twpKey}`:null;
  let test;
  if(k.kind==="lsd"){const full=`${p2(k.lsd)}-${secKey}`; test=v=>v===full;}
  else if(k.kind==="qtr"){const set=new Set(DLS.QTR[k.qtr].map(l=>`${p2(l)}-${secKey}`)); test=v=>set.has(v);}
  else if(k.kind==="sec") test=v=>v.length>3&&v.slice(3)===secKey;
  else test=v=>v.length>6&&v.slice(6)===twpKey;
  for(let i=0;i<n;i++){const f=test(s.from[i]),t=test(s.to[i]); if(f||t) out.push({i,f,t});}
  return out;
}
let kb=-1, lastResults=[];
function runSearch(){
  const q=qEl.value.trim(); kb=-1;
  if(q.length<2){resEl.classList.remove("on");resEl.innerHTML="";return;}
  lastResults=search(q);
  resEl.innerHTML=""; let g=null;
  for(const [j,r] of lastResults.entries()){
    if(r.g!==g){g=r.g; const h=document.createElement("div"); h.className="rgroup"; h.textContent=g; resEl.appendChild(h);}
    const d=document.createElement("div"); d.className="ritem"; d.dataset.j=j;
    d.innerHTML=`${r.dot?`<span style="width:8px;height:8px;border-radius:50%;background:${r.dot};flex:none;margin-top:4px"></span>`:""}<div class="main"><div>${r.main}</div>${r.s2?`<div class="s2">${esc(r.s2)}</div>`:""}</div>${r.small?`<small>${esc(r.small)}</small>`:""}`;
    if(r.go) d.onclick=()=>{r.go(); resEl.classList.remove("on");}; else d.style.cursor="default";
    resEl.appendChild(d);
  }
  if(!lastResults.length) resEl.innerHTML=`<div class="rempty">${IDX?"No match. Try a licence (11130), licence-line (11130-2), LSD (16-33-044-24W4), coordinates or an operator name.":"Search is still loading. Results appear when it finishes."}</div>`;
  resEl.classList.add("on");
}
qEl.addEventListener("input",runSearch);
qEl.addEventListener("focus",()=>{if(qEl.value.trim().length>=2) runSearch();});
qEl.addEventListener("keydown",e=>{
  const items=[...resEl.querySelectorAll(".ritem")].filter(x=>lastResults[+x.dataset.j]&&lastResults[+x.dataset.j].go);
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault(); if(!items.length) return; kb=(kb+(e.key==="ArrowDown"?1:-1)+items.length)%items.length; items.forEach((x,i)=>x.classList.toggle("kb",i===kb)); items[kb].scrollIntoView({block:"nearest"});}
  else if(e.key==="Enter"){const it=items[kb>=0?kb:0]; if(it) it.click();}
  else if(e.key==="Escape"){resEl.classList.remove("on");}
});
document.addEventListener("click",e=>{if(!e.target.closest(".searchbox")&&!e.target.closest("#results")) resEl.classList.remove("on");});
$("gdBtn").onclick=()=>{ openGD(); if(!gdArea()) gdStart(GD.mode); };

function afterMove(fn){ let done=false; const go=()=>{if(done) return; done=true; fn();}; map.once("moveend",()=>{ map.once("idle",go); setTimeout(go,2500); }); }
function fit(bb,maxZoom=15){ map.fitBounds([[bb[0],bb[1]],[bb[2],bb[3]]],{padding:{top:70,bottom:70,left:70,right:70},maxZoom,duration:900}); }
/* ---- go-to actions ---- */
let pin=null, dlsLabel=null;
function resetGo(){ clearPlace(); clearEndMarker(); routeClear(); gdClearMap(); if(chips.gd){chips.gd.remove();delete chips.gd;} setSelection(NONE); setBranches(NONE); hideHits(); for(const c of ["place","sel"]) if(chips[c]){chips[c].remove();delete chips[c];} if(popup){popup.remove();popup=null;} if(pointPopup){pointPopup.remove();pointPopup=null;} }
let pointPopup=null;
function clearPlace(){ if(pin){pin.remove();pin=null;} if(dlsLabel){dlsLabel.remove();dlsLabel=null;} map.getSource("dls")&&map.getSource("dls").setData(EMPTY); }
function goSeg(r){
  resetGo();
  setSelection(["all",["==",["get","lic"],r.lic],["==",["get","line"],r.line]]);
  afterMove(()=>showSegPopupByKey(r)); fit(r.bb,15);
  setChip("sel",`Line ${segKey(r)}`,()=>setSelection(NONE));
}
function goLicence(r){
  resetGo();
  setSelection(["==",["get","lic"],r[0]]);
  fit([r[2],r[3],r[4],r[5]],14);
  setChip("sel",`Licence ${r[0]}`,()=>setSelection(NONE));
  if(IDX.byLic) showLicenceCard(r[0]);
}
function openLicence(l){ const i=IDX&&IDX.licIdx.get(l); const r=i!=null?IDX.lic[i]:IDX&&IDX.lic.find(x=>licKey(x[0])===licKey(l)); if(r) goLicence(r); }
function goFacility(fi){
  resetGo();
  const list=buildFacLines().get(fi)||[], f=IDX.fac[fi], s=IDX.seg;
  let bb=[180,90,-180,-90]; for(const h of list){const i=h.i; bb=[Math.min(bb[0],s.bb[4*i]/1e4),Math.min(bb[1],s.bb[4*i+1]/1e4),Math.max(bb[2],s.bb[4*i+2]/1e4),Math.max(bb[3],s.bb[4*i+3]/1e4)];}
  if(list.length){ fit(bb,14); setSelection(selKeys(list.map(h=>`${s.lic[h.i]}-${s.line[h.i]}`))); }
  showHits(f[0]||IDX.codes.fsub[f[1]],`${IDX.codes.fsub[f[1]]} · ${IDX.codes.fst[f[3]]} · facility ${f[2]} · ${list.length} line end${list.length===1?"":"s"} matched here by location`,list,null);
  setChip("place",f[0]||f[2],()=>{setSelection(NONE);hideHits();});
}
/* ================= Geometry (simplified line shapes stored inside the data file) ================= */
const GEOM={cache:new Map(),pending:new Map()};
function geomReset(){ GEOM.cache.clear(); GEOM.pending.clear(); }
function decodeGeom(b,scale){
  let p=0; const rd=()=>{let x=0,s=1,c; do{c=b[p++]; x+=(c&0x7f)*s; s*=128;}while(c&0x80); return x;};
  const zz=v=>(v%2?-(v+1)/2:v/2), out=[];
  while(p<b.length){ const np=rd(), parts=[];
    for(let k=0;k<np;k++){ const n=rd(), a=new Float64Array(2*n); let x=0,y=0; for(let j=0;j<n;j++){x+=zz(rd());y+=zz(rd()); a[2*j]=x/scale; a[2*j+1]=y/scale;} parts.push(a); }
    out.push(parts); }
  return out;
}
const hasGeom=()=>!!(archive&&diag.meta&&diag.meta.geom);
function geomChunk(k){
  if(GEOM.cache.has(k)) return Promise.resolve(GEOM.cache.get(k));
  if(GEOM.pending.has(k)) return GEOM.pending.get(k);
  const g=diag.meta.geom, a=archive;
  const pr=a.getZxy(g.z,k,g.y).then(r=>{ if(!r||!r.data) throw new Error("line geometry missing from data file"); const segs=decodeGeom(new Uint8Array(r.data),g.scale); if(a===archive) GEOM.cache.set(k,segs); return segs; })
    .finally(()=>GEOM.pending.delete(k));
  GEOM.pending.set(k,pr); return pr;
}
async function segGeom(i){ const g=diag.meta.geom; const segs=await geomChunk(Math.floor(i/g.chunk)); return segs[i%g.chunk]||[]; }
async function loadGeoms(ids){ const g=diag.meta.geom; await Promise.all([...new Set(ids.map(i=>Math.floor(i/g.chunk)))].map(geomChunk)); const out=new Map(); for(const i of ids) out.set(i,await segGeom(i)); return out; }
const R_E=6371008.8, rad=Math.PI/180;
function hav(lo1,la1,lo2,la2){ const dla=(la2-la1)*rad, dlo=(lo2-lo1)*rad, a=Math.sin(dla/2)**2+Math.cos(la1*rad)*Math.cos(la2*rad)*Math.sin(dlo/2)**2; return 2*R_E*Math.asin(Math.min(1,Math.sqrt(a))); }
function flat(parts){ // join a segment's pieces into one line: AER stores some multi-piece segments out of order
  if(parts.length<=1) return parts[0]||new Float64Array(0);
  const P=parts.map(a=>({a,s:[a[0],a[1]],e:[a[a.length-2],a[a.length-1]]})), n=P.length;
  const chainFrom=(k,rev)=>{ const used=new Uint8Array(n); used[k]=1; const seq=[[k,rev]]; let end=rev?P[k].s:P[k].e, gap=0;
    for(let c=1;c<n;c++){ let best=-1,br=false,bd=Infinity; for(let j=0;j<n;j++) if(!used[j]){ const ds=dPt(end,P[j].s), de=dPt(end,P[j].e); if(ds<bd){bd=ds;best=j;br=false;} if(de<bd){bd=de;best=j;br=true;} }
      used[best]=1; seq.push([best,br]); gap+=bd; end=br?P[best].s:P[best].e; }
    return {seq,gap}; };
  let best=null; const tries=n<=12?n:1;
  for(let k=0;k<tries;k++) for(const rev of [false,true]){ const c=chainFrom(k,rev); if(!best||c.gap<best.gap) best=c; }
  let len=0; for(const p of parts) len+=p.length; const out=new Float64Array(len); let o=0;
  for(const [k,rev] of best.seq){ const a=P[k].a; if(!rev){out.set(a,o);o+=a.length;} else for(let j=a.length-2;j>=0;j-=2){out[o++]=a[j];out[o++]=a[j+1];} }
  return out; }
const firstPt=a=>[a[0],a[1]], lastPt=a=>[a[a.length-2],a[a.length-1]];
function polyLen(a){ let d=0; for(let j=2;j<a.length;j+=2) d+=hav(a[j-2],a[j-1],a[j],a[j+1]); return d; }
const dPt=(p,q)=>hav(p[0],p[1],q[0],q[1]);
// Which geometry end is AER's FROM end? Uses the FROM/TO LSDs (geometry drawing direction is not reliable).
function fromEndIsStart(i,a){
  const fc=DLS.centerOf(IDX.seg.from[i]), tc=DLS.centerOf(IDX.seg.to[i]); if(!fc||!tc) return null;
  if(dPt(fc,tc)<300) return null;
  const s=firstPt(a), e=lastPt(a); return dPt(s,fc)+dPt(e,tc) <= dPt(s,tc)+dPt(e,fc);
}
/* ---- end markers ---- */
let endMarker=null;
function clearEndMarker(){ if(endMarker){endMarker.remove();endMarker=null;} }
function dropEndMarker(ll,text){
  clearEndMarker(); const e=document.createElement("div"); e.className="endmk"; e.innerHTML=`<i></i><span>${esc(text)}</span>`;
  endMarker=new maplibregl.Marker({element:e,anchor:"left",offset:[-7,0]}).setLngLat(ll).addTo(map);
}
async function zoomToEnd(si,side){
  const loc=side?IDX.seg.to[si]:IDX.seg.from[si];
  let ll=null;
  try{ if(hasGeom()){ const a=flat(await segGeom(si)); if(a.length>=4){ const f=fromEndIsStart(si,a); const fromPt=f===false?lastPt(a):firstPt(a), toPt=f===false?firstPt(a):lastPt(a);
      if(f===null){ const c=DLS.centerOf(loc); ll=c?(dPt(firstPt(a),c)<=dPt(lastPt(a),c)?firstPt(a):lastPt(a)):(side?toPt:fromPt); } else ll=side?toPt:fromPt; } } }catch(e){ console.warn(e); }
  if(!ll) ll=DLS.centerOf(loc);
  if(!ll) return;
  map.flyTo({center:ll,zoom:Math.max(map.getZoom(),15.5),duration:800});
  dropEndMarker(ll,`${side?"To":"From"} ${IDX.seg.lic[si]}-${IDX.seg.line[si]} · ${loc}`);
}
/* ================= KP / chainage along a run ================= */
let KP=null; const kpStore=store.get("pipelines.kp",{});
function saveKpSettings(){ store.set("pipelines.kp",kpStore); }
function kpClear(){ if(KP){ for(const m of KP.ticks) m.remove(); } KP=null; clearEndMarker(); }
function farthest(src,nodes,adj,L){ // Dijkstra (binary heap); node weights = segment lengths
  const inSet=new Set(nodes), dist=new Map([[src,L.get(src)]]), prev=new Map(), done=new Set(), H=[[L.get(src),src]];
  const push=x=>{H.push(x); let i=H.length-1; while(i){const p=(i-1)>>1; if(H[p][0]<=H[i][0]) break; [H[p],H[i]]=[H[i],H[p]]; i=p;}};
  const pop=()=>{const top=H[0], last=H.pop(); if(H.length){H[0]=last; let i=0; for(;;){const l=2*i+1,r=l+1; let m=i; if(l<H.length&&H[l][0]<H[m][0]) m=l; if(r<H.length&&H[r][0]<H[m][0]) m=r; if(m===i) break; [H[m],H[i]]=[H[i],H[m]]; i=m;}} return top;};
  while(H.length){ const [du,u]=pop(); if(done.has(u)) continue; done.add(u);
    for(const w of adj.get(u)) if(inSet.has(w)&&!done.has(w)){ const nd=du+L.get(w); if(nd<(dist.has(w)?dist.get(w):Infinity)){dist.set(w,nd);prev.set(w,u);push([nd,w]);} } }
  let best=src,bd=-1; for(const [v,d] of dist) if(d>bd){bd=d;best=v;}
  return {best,prev};
}
// Join separate pieces of a run with the shortest possible straight bridges (Kruskal over piece ends).
// Bridges only ever connect pieces that don't already touch, so the KP path can't jump over a segment.
function stitchPieces(valid,adj,A,cap){
  const comp=new Map(); let nc=0;
  for(const s of valid){ if(comp.has(s)) continue; comp.set(s,nc); const q=[s]; while(q.length){const u=q.pop(); for(const w of adj.get(u)) if(!comp.has(w)&&A.get(w).length>=4){comp.set(w,nc);q.push(w);}} nc++; }
  if(nc<=1) return 0;
  const pts=[]; for(const i of valid){ const a=A.get(i); pts.push([i,a[0],a[1]],[i,a[a.length-2],a[a.length-1]]); }
  const CY=cap/111132, grid=new Map(), lat0=pts[0][2], CX=cap/(111320*Math.cos(lat0*rad));
  pts.forEach((p,k)=>{ const kk=Math.floor(p[1]/CX)+","+Math.floor(p[2]/CY); let a=grid.get(kk); if(!a){a=[];grid.set(kk,a);} a.push(k); });
  const edges=[];
  pts.forEach((p,k)=>{ const gx=Math.floor(p[1]/CX), gy=Math.floor(p[2]/CY);
    for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++){ const arr=grid.get((gx+a)+","+(gy+b)); if(!arr) continue;
      for(const m of arr){ if(m<=k) continue; const q=pts[m]; if(comp.get(q[0])===comp.get(p[0])) continue; const d=hav(p[1],p[2],q[1],q[2]); if(d<=cap) edges.push([d,p[0],q[0]]); } } });
  edges.sort((x,y)=>x[0]-y[0]);
  const par=Array.from({length:nc},(_,i)=>i), find=x=>{while(par[x]!==x){par[x]=par[par[x]];x=par[x];} return x;};
  let joined=0;
  for(const [,i,j] of edges){ const a=find(comp.get(i)), b=find(comp.get(j)); if(a===b) continue; par[a]=b; adj.get(i).push(j); adj.get(j).push(i); joined++; if(joined===nc-1) break; }
  return joined;
}
async function buildKP(run,key,gap=25,start=null){
  const geoms=await loadGeoms(run), adj=new Map(), L=new Map(), A=new Map();
  for(const i of run){ const a=flat(geoms.get(i)); A.set(i,a); L.set(i,a.length>=4?polyLen(a):0); adj.set(i,[]); }
  // joins (≤25 m) from the same, correctly ordered line ends that KP is measured along
  { const pts=[]; for(const i of run){ const a=A.get(i); if(a.length>=4) pts.push([i,a[0],a[1]],[i,a[a.length-2],a[a.length-1]]); }
    const CY=40/111132, CX=40/(111320*Math.cos((pts.length?pts[0][2]:54)*rad)), grid=new Map();
    pts.forEach((p,k)=>{ const kk=Math.floor(p[1]/CX)+","+Math.floor(p[2]/CY); let a=grid.get(kk); if(!a){a=[];grid.set(kk,a);} a.push(k); });
    pts.forEach((p,k)=>{ const gx=Math.floor(p[1]/CX), gy=Math.floor(p[2]/CY);
      for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++){ const arr=grid.get((gx+a)+","+(gy+b)); if(!arr) continue;
        for(const m of arr){ const q=pts[m]; if(m<=k||q[0]===p[0]) continue; if(hav(p[1],p[2],q[1],q[2])<=25){ const x=adj.get(p[0]); if(!x.includes(q[0])){x.push(q[0]); adj.get(q[0]).push(p[0]);} } } } }); }
  const valid=run.filter(i=>A.get(i).length>=4); if(!valid.length) throw new Error("no line geometry for this run");
  const bridged=gap>25?stitchPieces(valid,adj,A,gap):0;
  // main path = longest chain through the run (ignores side branches and duplicate parallel segments)
  const comp=new Set(); { const q=[valid[0]]; comp.add(valid[0]); while(q.length){const u=q.pop(); for(const w of adj.get(u)) if(!comp.has(w)){comp.add(w);q.push(w);}} }
  // use the largest connected piece
  let nodes=[...comp]; { const seen=new Set(nodes); for(const s of valid){ if(seen.has(s)) continue; const c=new Set([s]),q=[s]; while(q.length){const u=q.pop(); for(const w of adj.get(u)) if(!c.has(w)){c.add(w);q.push(w);}} for(const v of c) seen.add(v); let lc=0,ln=0; for(const v of c) lc+=L.get(v); for(const v of nodes) ln+=L.get(v); if(lc>ln) nodes=[...c]; } }
  const set=kpStore[key]||{rev:false,off:0};
  const longest=ns=>{ const b=farthest(ns[0],ns,adj,L).best, r2=farthest(b,ns,adj,L); const p=[]; for(let v=r2.best; v!==undefined; v=r2.prev.get(v)) p.push(v); return p; };
  // side branches = connected pieces of the run left off the path (e.g. two lines leaving the same terminal)
  const branchesOff=path=>{ const on=new Map(path.map((v,k)=>[v,k])), seen=new Set(), out=[];
    for(const s of nodes){ if(on.has(s)||seen.has(s)) continue; const c=[s]; seen.add(s); const att=new Set();
      for(let q=0;q<c.length;q++) for(const w of adj.get(c[q])){ if(on.has(w)) att.add(on.get(w)); else if(!seen.has(w)){seen.add(w);c.push(w);} }
      let km=0; const lic=new Map(); for(const v of c){ km+=L.get(v); const l=IDX.seg.lic[v]; lic.set(l,(lic.get(l)||0)+L.get(v)); }
      if(km>=3000&&att.size) out.push({ids:c,at:Math.min(...att),km:km/1000,lic:[...lic].sort((a,b)=>b[1]-a[1])[0][0],first:c[0]}); }
    return out.sort((a,b)=>b.km-a.km); };
  let path=longest(nodes), via=null, auto=false;
  // the user picked which way to go where the run splits: keep the side of the path holding the traced line, follow the chosen branch
  if(set.via){ const vi=IDX.keyIdx.get(set.via); if(vi!=null&&path.includes(vi)) via=set.via; const br=vi!=null&&!via&&branchesOff(path).find(x=>x.ids.includes(vi));
    if(br){ const si=start!=null?path.indexOf(start):-1, keepLow=si>=0?si<=br.at:br.at>=path.length-1-br.at;
      const keep=keepLow?path.slice(0,br.at+1):path.slice(br.at), ns=[...keep,...br.ids], end=keepLow?path[0]:path[path.length-1];
      const r=farthest(end,ns,adj,L); const p=[]; for(let v=r.best; v!==undefined; v=r.prev.get(v)) p.push(v); path=p; via=set.via; } }
  let branches=branchesOff(path);
  // orient each segment so it continues from the previous one
  const nearEnd=(p,b)=>Math.min(dPt(p,firstPt(b)),dPt(p,lastPt(b)));
  const orient=path=>{ const segs=[]; let prevEnd=null;
  for(let k=0;k<path.length;k++){ const i=path[k]; let a=A.get(i); let fwd=true;
    if(prevEnd){ fwd=dPt(prevEnd,firstPt(a))<=dPt(prevEnd,lastPt(a));
      // a spur at a junction: the next segment leaves from the same end we entered, so don't walk out and back along it
      if(k+1<path.length){ const nx=A.get(path[k+1]), entry=fwd?firstPt(a):lastPt(a), exit=fwd?lastPt(a):firstPt(a);
        if(nearEnd(entry,nx)<nearEnd(exit,nx)) continue; } }
    else if(path.length>1){ const nx=A.get(path[1]), ends=[firstPt(nx),lastPt(nx)], dE=Math.min(...ends.map(q=>dPt(lastPt(a),q))), dS=Math.min(...ends.map(q=>dPt(firstPt(a),q))); fwd=dE<=dS; }
    segs.push({i,a,fwd}); prevEnd=fwd?lastPt(a):firstPt(a); }
  return segs; };
  // flow direction vote from AER FROM → TO (length-weighted)
  const voteOf=segs=>{ let vote=0,agree=0,counted=0,w=0; for(const s of segs){ const f=fromEndIsStart(s.i,s.a); if(f===null) continue; counted++; const along=(f===s.fwd); vote+=(along?1:-1)*L.get(s.i); w+=L.get(s.i); if(along) agree++; } return {vote,agree,counted,cons:w?Math.abs(vote)/w:0}; };
  let segs=orient(path), V=voteOf(segs);
  // where the run splits, prefer the way along which AER's flow direction is consistent (one pipeline, not two lines meeting at a terminal)
  if(!via&&branches.length&&V.cons<0.8){ for(const br of branches.slice(0,3)){
      for(const keepLow of [true,false]){ const keep=keepLow?path.slice(0,br.at+1):path.slice(br.at), end=keepLow?path[0]:path[path.length-1];
        const r=farthest(end,[...keep,...br.ids],adj,L); const p=[]; for(let v=r.best; v!==undefined; v=r.prev.get(v)) p.push(v);
        const sg=orient(p), v2=voteOf(sg); if(start!=null&&path.includes(start)&&!p.includes(start)) continue; if(v2.cons>V.cons+0.15&&v2.counted>=3){ path=p; segs=sg; V=v2; auto=true; } } }
    branches=branchesOff(path); }
  let {vote,agree,counted}=V;
  if(vote<0){ segs.reverse(); for(const s of segs) s.fwd=!s.fwd; agree=counted-agree; }
  // concatenate coordinates; drop loops where the path wanders through station piping and comes back
  // (500 m – 3 km along the line but ≤150 m apart in a straight line, e.g. a terminal manifold) — KP hops straight across instead
  const LOOP_R=150, CYl=LOOP_R/111132; let CXl=segs.length?LOOP_R/(111320*Math.cos(segs[0].a[1]*rad)):1;
  const xs=[],ys=[],sg=[],hop=[],cut=new Set(), lgrid=new Map(), cuts=[];
  let cum=[0];
  for(const s of segs){ const a=s.a, n=a.length/2;
    for(let j=0;j<n;j++){ const jj=s.fwd?j:n-1-j, x=a[2*jj], y=a[2*jj+1];
      if(xs.length){ const dd=hav(xs[xs.length-1],ys[ys.length-1],x,y); if(dd<0.5&&j===0) continue;
        const here=cum[cum.length-1]+dd, gx=Math.floor(x/CXl), gy=Math.floor(y/CYl); let best=-1, bd=0;
        for(let u=-1;u<=1;u++) for(let v=-1;v<=1;v++){ const arr=lgrid.get((gx+u)+","+(gy+v)); if(!arr) continue;
          for(const k of arr){ if(k>=xs.length-1||k<0) continue; const dk=hav(xs[k],ys[k],x,y); if(dk>LOOP_R) continue; const along=here-cum[k];
            if(along>=500&&along<=3000&&along>=4*dk&&(best<0||k<best)){ best=k; bd=dk; } } }
        if(best>=0){ cuts.push({m:Math.round(here-cum[best]-bd),dAt:cum[best]}); xs.length=sg.length=cum.length=hop.length=best+1; ys.length=best+1; cut.add(best+1);
          xs.push(x); ys.push(y); sg.push(s.i); hop.push(false); cum.push(cum[best]+bd); }
        else { xs.push(x); ys.push(y); sg.push(s.i); hop.push(j===0); cum.push(here); }
      } else { xs.push(x); ys.push(y); sg.push(s.i); hop.push(false); }
      { const kk=Math.floor(x/CXl)+","+Math.floor(y/CYl); let arr=lgrid.get(kk); if(!arr){arr=[];lgrid.set(kk,arr);} arr.push(xs.length-1); } } }
  if(xs.length&&cum.length>xs.length) cum.length=xs.length;
  const ranges=[], gaps=[]; let d=cum[cum.length-1]||0;
  for(let k=0;k<xs.length;k++){ const i=sg[k];
    if(k&&hop[k]){ const m=cum[k]-cum[k-1]; if(m>25) gaps.push({d:cum[k-1],m}); }
    const r=ranges.length&&ranges[ranges.length-1].i===i?ranges[ranges.length-1]:null;
    if(r) r.k1=cum[k]; else ranges.push({i,k0:k&&!cut.has(k)?cum[k-1]:cum[k],k1:cum[k],fwd:segs.find(s=>s.i===i).fwd}); }
  // a segment can appear twice if the path re-enters it after a cut; keep one range per segment
  { const seen=new Map(); for(const r of ranges){ const o=seen.get(r.i); if(o){ o.k0=Math.min(o.k0,r.k0); o.k1=Math.max(o.k1,r.k1); r.dup=true; } else seen.set(r.i,r); } for(let k=ranges.length-1;k>=0;k--) if(ranges[k].dup) ranges.splice(k,1); }
  const total=d;
  const rngOf=new Map(ranges.map(r=>[r.i,r]));
  for(const br of branches){ let r=null; for(let k=0;k<path.length&&!r;k++) r=rngOf.get(path[br.at-k])||rngOf.get(path[br.at+k]); if(!r){ br.d=null; continue; } // attach segment may be a skipped spur // junction = end of that path segment nearest the branch
    const a=A.get(r.i), pS=r.fwd?firstPt(a):lastPt(a), pE=r.fwd?lastPt(a):firstPt(a); let dS=Infinity,dE=Infinity;
    for(const v of br.ids){ const b=A.get(v); if(b.length<4) continue; for(const q of [firstPt(b),lastPt(b)]){ dS=Math.min(dS,dPt(pS,q)); dE=Math.min(dE,dPt(pE,q)); } }
    br.d=dS<dE?r.k0:r.k1; }
  // spatial grid of path pieces for fast hover lookups
  const grid=new Map(), C=0.01;
  for(let j=1;j<xs.length;j++){ const x0=Math.floor(Math.min(xs[j-1],xs[j])/C),x1=Math.floor(Math.max(xs[j-1],xs[j])/C),y0=Math.floor(Math.min(ys[j-1],ys[j])/C),y1=Math.floor(Math.max(ys[j-1],ys[j])/C);
    for(let gx=x0;gx<=x1;gx++) for(let gy=y0;gy<=y1;gy++){const kk=gx+","+gy; let arr=grid.get(kk); if(!arr){arr=[];grid.set(kk,arr);} arr.push(j);} }
  return {kind:"aer",key,xs,ys,cum,total,ranges,gaps,rev:!!set.rev,off:+set.off||0,agree,counted,offPath:run.length-ranges.length,cuts,grid,C,ticks:[],segs,branches:branches.filter(b=>b.d!=null).slice(0,4),via,auto};
}
function interpKP(cal,d){ let i=1; while(i<cal.length-1&&cal[i][0]<d) i++; const [d0,k0]=cal[i-1],[d1,k1]=cal[i]; return d1===d0?k0:k0+(k1-k0)*(d-d0)/(d1-d0); }
function interpD(cal,kp){ const inc=cal[cal.length-1][1]>=cal[0][1]; let i=1; while(i<cal.length-1&&(inc?cal[i][1]<kp:cal[i][1]>kp)) i++; const [d0,k0]=cal[i-1],[d1,k1]=cal[i]; return k1===k0?d0:d0+(d1-d0)*(kp-k0)/(k1-k0); }
// distance along the stored path → KP (km). Calibrated routes follow the file's own KP markers.
const kpOf=(K,d)=>K.cal?interpKP(K.cal,d):K.cal1?K.cal1[1]+(K.rev?-1:1)*(d-K.cal1[0])/1000:(K.rev?K.total-d:d)/1000+K.off;
const dOfKp=(K,kp)=>K.cal?interpD(K.cal,kp):K.cal1?K.cal1[0]+(K.rev?-1:1)*(kp-K.cal1[1])*1000:(()=>{ const x=(kp-K.off)*1000; return K.rev?K.total-x:x; })();
function pointAt(K,d){ d=Math.max(0,Math.min(K.total,d)); let lo=0,hi=K.cum.length-1; while(hi-lo>1){const m=(lo+hi)>>1; if(K.cum[m]<=d) lo=m; else hi=m;}
  const seg=K.cum[hi]-K.cum[lo], t=seg>0?(d-K.cum[lo])/seg:0; return [K.xs[lo]+(K.xs[hi]-K.xs[lo])*t, K.ys[lo]+(K.ys[hi]-K.ys[lo])*t]; }
function nearestOnPath(K,lon,lat){
  const gx=Math.floor(lon/K.C), gy=Math.floor(lat/K.C), kx=Math.cos(lat*rad); let best=null;
  for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++){ const arr=K.grid.get((gx+a)+","+(gy+b)); if(!arr) continue;
    for(const j of arr){ const x0=K.xs[j-1],y0=K.ys[j-1],x1=K.xs[j],y1=K.ys[j];
      const vx=(x1-x0)*kx, vy=y1-y0, wx=(lon-x0)*kx, wy=lat-y0, L2=vx*vx+vy*vy; let t=L2>0?(wx*vx+wy*vy)/L2:0; t=Math.max(0,Math.min(1,t));
      const px=x0+(x1-x0)*t, py=y0+(y1-y0)*t, dist=hav(lon,lat,px,py);
      if(!best||dist<best.dist) best={dist,d:K.cum[j-1]+(K.cum[j]-K.cum[j-1])*t,pt:[px,py]}; } }
  return best;
}
const fmtKp=v=>v.toLocaleString(undefined,{minimumFractionDigits:3,maximumFractionDigits:3});
function kpEnds(K){ // [start, end] in displayed KP direction
  if(K.kind==="kml"){ const A={d:0,lbl:"Line end"}, B={d:K.total,lbl:"Line end"}; return kpOf(K,0)<=kpOf(K,K.total)?[A,B]:[B,A]; }
  const r0=K.ranges[0], r1=K.ranges[K.ranges.length-1];
  const sideAt=(r,atStart)=>{ const f=fromEndIsStart(r.i,K.segs.find(s=>s.i===r.i).a); if(f===null) return null; const geomEndIsStart=atStart?r.fwd:!r.fwd; return (geomEndIsStart===f)?0:1; };
  const A={d:0,r:r0,side:sideAt(r0,true)}, B={d:K.total,r:r1,side:sideAt(r1,false)};
  return K.rev?[B,A]:[A,B];
}
function endLabel(e){ if(e.lbl){ const p=pointAt(KP||{xs:[0],ys:[0],cum:[0],total:0},e.d), k=KP?DLS.fromLL(p[0],p[1]):null; return k?`${e.lbl} · ≈ ${DLS.label(k)}`:e.lbl; } const i=e.r.i; if(e.side===null) return `${IDX.seg.lic[i]}-${IDX.seg.line[i]} end`; const inf=hasV3()?endInfo(i,e.side):{label:"",loc:e.side?IDX.seg.to[i]:IDX.seg.from[i]}; return `${endShort(inf)} · ${inf.loc}`; }
function kpTicks(){
  if(!KP) return; for(const m of KP.ticks) m.remove(); KP.ticks=[];
  const z=map.getZoom(), step=z<7?50:z<8.5?20:z<10?10:z<11.5?2:z<13?1:z<14.5?0.2:0.1;
  const b=map.getBounds().toArray(), pad=0.02, inView=p=>p[0]>=b[0][0]-pad&&p[0]<=b[1][0]+pad&&p[1]>=b[0][1]-pad&&p[1]<=b[1][1]+pad;
  const k0=Math.min(kpOf(KP,0),kpOf(KP,KP.total)), k1=Math.max(kpOf(KP,0),kpOf(KP,KP.total));
  let n=0;
  for(let v=Math.ceil(k0/step-1e-9)*step; v<=k1+1e-9 && n<80; v+=step){ const p=pointAt(KP,dOfKp(KP,v)); if(!inView(p)) continue;
    const e=document.createElement("div"); e.className="kptick"; e.innerHTML=`<i></i><span>KP ${step<1?v.toFixed(1):Math.round(v)}</span>`;
    KP.ticks.push(new maplibregl.Marker({element:e,anchor:"left",offset:[-4,0]}).setLngLat(p).addTo(map)); n++; }
}
map.on("moveend",()=>{ if(KP) kpTicks(); });
async function kpSection(holder,run,startIdx,key,opts={}){
  holder.innerHTML=`<div class="lbl">Chainage (KP)</div><div class="kpbox muted">Calculating KP along this run…</div>`;
  let K=opts.K;
  if(!K){ if(!hasGeom()){ holder.querySelector(".kpbox").textContent="KP needs the newer pipelines.pmtiles (with line geometry)."; return; }
    try{ K=await buildKP(run,key,opts.gap||25,startIdx); }catch(e){ holder.querySelector(".kpbox").textContent="Couldn't calculate KP: "+e.message; return; } }
  if(!holder.isConnected) return;
  kpClear(); KP=K;
  const render=()=>{
    const [S,E]=kpEnds(K);
    const big=K.gaps.length?K.gaps.reduce((a,g)=>g.m>a.m?g:a):null;
    const gapNote=K.gaps.length?` Bridged ${K.gaps.length} mapping gap${K.gaps.length===1?"":"s"} with straight lines (largest ${Math.round(big.m)} m${big.d!=null?` at KP ${fmtKp(kpOf(K,big.d))}`:""}).`:"";
    const dirNote=K.kind==="kml"
      ? (K.cal?`KP follows the ${K.calN} KP marker${K.calN===1?"":"s"} in your file${K.calFit?" (they're inconsistent, so a best-fit line is used)":""}, interpolated between them by distance along your line.`
        : K.cal1?`KP set from the one KP marker in your file; use Reverse if it runs the wrong way.`
        : `Your file has no KP markers on this line, so KP is measured from one end. Set KP at start and Reverse to match the operator.`)+gapNote
      : (K.cuts&&K.cuts.length?`Skipped ${K.cuts.length} loop${K.cuts.length===1?"":"s"} through station piping (${(K.cuts.reduce((a,c)=>a+c.m,0)/1000).toFixed(2)} km, first at KP ${fmtKp(kpOf(K,K.cuts[0].dAt))}); KP hops straight across. `:"")+(K.counted?`KP 0 assumed at the upstream end: AER’s from → to direction (${K.agree} of ${K.counted} segments agree)${K.rev?", then reversed by you":""}.`:`AER from/to locations don't show a direction for this run; KP 0 is at an arbitrary end${K.rev?" (reversed)":""}.`)+gapNote;
    const tail=K.kind==="kml"?"Measured along your file's line.":"Measured along AER’s mapped geometry (simplified to 2 m), so it will drift from the operator’s survey chainage. Use the client’s KPs for reports.";
    holder.innerHTML=`<div class="lbl">Chainage (KP)</div>
      <div class="kpbox">
        <a class="kpend" data-e="0"><b>KP ${fmtKp(kpOf(K,S.d))}</b><span>${esc(endLabel(S))}</span></a>
        <a class="kpend" data-e="1"><b>KP ${fmtKp(kpOf(K,E.d))}</b><span>${esc(endLabel(E))}</span></a>
        ${K.cal?`<div class="kprow"><span class="muted">${(K.total/1000).toLocaleString(undefined,{maximumFractionDigits:2})} km along the line · calibrated</span></div>`:`<div class="kprow"><button class="btn ghost sm" data-k="rev">⇅ Reverse direction</button><span class="muted">${(K.total/1000).toLocaleString(undefined,{maximumFractionDigits:2})} km along the line</span></div>`}
        <div class="kprow"><input type="number" step="0.001" placeholder="Go to KP…" data-k="go"><button class="btn ghost sm" data-k="gob">Go</button></div>
        ${K.cal||K.cal1?"":`<div class="kprow"><label class="muted">KP at start</label><input type="number" step="0.001" value="${K.off}" data-k="off" title="Set if the operator's KP 0 is not at this end, e.g. 12.5"></div>`}
        <div class="kprow"><button class="btn ghost sm" data-k="copy">Copy KP table</button></div>
        ${K.branches&&K.branches.length?`<div class="kpsplit"><div class="muted">${K.via?"You chose the way at a split.":K.auto?"The run splits. KP follows the way where AER’s flow direction is consistent.":"The run splits. KP follows the longest way."} Other way${K.branches.length>1?"s":""}:</div>${K.branches.map((b,n)=>`<button class="btn ghost sm" data-br="${n}" title="Run KP along this branch instead">Follow ${esc(b.lic)} at KP ${fmtKp(kpOf(K,b.d))} · ${b.km.toFixed(1)} km</button>`).join("")}${K.via?`<button class="btn ghost sm" data-br="reset">Back to automatic</button>`:""}</div>`:""}
        <div class="warn">${esc(dirNote)} ${esc(tail)}${K.offPath?` ${K.offPath} side segment${K.offPath===1?"":"s"} off the main line ${K.offPath===1?"is":"are"} not chained.`:""}</div>
      </div>`;
    holder.querySelectorAll("[data-br]").forEach(bt=>{
      bt.onmouseenter=()=>{ const b=K.branches[+bt.dataset.br]; if(b) setBranches(selKeys(keysOf(b.ids))); }; bt.onmouseleave=()=>setBranches(NONE);
      bt.onclick=()=>{ const st=kpStore[key]||{rev:K.rev,off:K.off};
        if(bt.dataset.br==="reset") delete st.via; else { const b=K.branches[+bt.dataset.br]; st.via=`${IDX.seg.lic[b.first]}-${IDX.seg.line[b.first]}`; }
        kpStore[key]=st; saveKpSettings(); kpSection(holder,run,startIdx,key,{...opts,K:null}); }; });
    holder.querySelectorAll(".kpend").forEach(a=>a.onclick=()=>{ const e=[S,E][+a.dataset.e], p=pointAt(K,e.d); map.flyTo({center:p,zoom:Math.max(map.getZoom(),14.5),duration:800}); dropEndMarker(p,`KP ${fmtKp(kpOf(K,e.d))} · ${endLabel(e)}`); });
    const rb=holder.querySelector('[data-k="rev"]'); if(rb) rb.onclick=()=>{ K.rev=!K.rev; kpStore[key]={rev:K.rev,off:K.off}; saveKpSettings(); render(); kpTicks(); };
    const go=()=>{ const v=parseFloat(holder.querySelector('[data-k="go"]').value); if(!isFinite(v)) return; const lo=Math.min(kpOf(K,0),kpOf(K,K.total)), hi=Math.max(kpOf(K,0),kpOf(K,K.total));
      if(v<lo-1e-6||v>hi+1e-6){ holder.querySelector('[data-k="go"]').setCustomValidity(`KP must be between ${fmtKp(lo)} and ${fmtKp(hi)}`); holder.querySelector('[data-k="go"]').reportValidity(); return; }
      holder.querySelector('[data-k="go"]').setCustomValidity(""); const p=pointAt(K,dOfKp(K,v)); map.flyTo({center:p,zoom:Math.max(map.getZoom(),15),duration:800}); dropEndMarker(p,`KP ${fmtKp(v)}`); };
    holder.querySelector('[data-k="gob"]').onclick=go; holder.querySelector('[data-k="go"]').onkeydown=e=>{if(e.key==="Enter") go();};
    const ob=holder.querySelector('[data-k="off"]'); if(ob) ob.onchange=e=>{ const v=parseFloat(e.target.value); K.off=isFinite(v)?v:0; kpStore[key]={rev:K.rev,off:K.off}; saveKpSettings(); render(); kpTicks(); };
    holder.querySelector('[data-k="copy"]').onclick=e=>{
      if(K.kind==="kml"){ const s=IDX&&IDX.seg, aer=ROUTE&&ROUTE.K===K?ROUTE.aer:null;
        const txt=aer&&aer.length?["KP from\tKP to\tLicence-line\tName\tOperator\tStatus\tSubstance\tOD mm\tFrom LSD\tTo LSD",...aer.map(h=>[h.kp[0].toFixed(3),h.kp[1].toFixed(3),`${s.lic[h.i]}-${s.line[h.i]}`,segName(h.i),IDX.ops[s.op[h.i]],IDX.stCodes[s.st[h.i]],IDX.subCodes[s.sub[h.i]],s.od[h.i]??"",s.from[h.i],s.to[h.i]].join("\t"))].join("\n")
          :["KP\tLatitude\tLongitude",...(()=>{const o=[]; const z=Math.max(1,Math.round(K.total/1000/200)); for(let v=Math.ceil(Math.min(kpOf(K,0),kpOf(K,K.total))); v<=Math.max(kpOf(K,0),kpOf(K,K.total)); v+=z){const p=pointAt(K,dOfKp(K,v)); o.push([v.toFixed(3),p[1].toFixed(6),p[0].toFixed(6)].join("\t"));} return o;})()].join("\n");
        navigator.clipboard.writeText(txt).then(()=>e.target.textContent=aer&&aer.length?"Copied AER lines with KP ✓":"Copied KP points ✓",()=>e.target.textContent="Copy failed"); return; }
      const rows=K.ranges.map(r=>{const a=kpOf(K,r.k0),b=kpOf(K,r.k1); return {r,lo:Math.min(a,b),hi:Math.max(a,b)};}).sort((x,y)=>x.lo-y.lo);
      const s=IDX.seg, head="KP from\tKP to\tLicence-line\tName\tOperator\tStatus\tSubstance\tOD mm\tFrom LSD\tTo LSD";
      const txt=[head,...rows.map(({r,lo,hi})=>[lo.toFixed(3),hi.toFixed(3),`${s.lic[r.i]}-${s.line[r.i]}`,segName(r.i),IDX.ops[s.op[r.i]],IDX.stCodes[s.st[r.i]],IDX.subCodes[s.sub[r.i]],s.od[r.i]??"",s.from[r.i],s.to[r.i]].join("\t"))].join("\n");
      navigator.clipboard.writeText(txt).then(()=>e.target.textContent="Copied ✓",()=>e.target.textContent="Copy failed"); };
  };
  render(); kpTicks();
}
let kpHoverRaf=0;
map.on("mousemove",e=>{ if(!KP||kpHoverRaf) return; kpHoverRaf=requestAnimationFrame(()=>{ kpHoverRaf=0; if(!KP) return;
  const n=nearestOnPath(KP,e.lngLat.lng,e.lngLat.lat), mpp=40075016*Math.cos(e.lngLat.lat*rad)/(512*2**map.getZoom());
  const el=$("kpread"); if(n&&n.dist<=Math.max(30,14*mpp)){ el.textContent=`KP ${fmtKp(kpOf(KP,n.d))} · ${n.dist<1?"<1":Math.round(n.dist)} m from line`; el.style.display=""; } else el.style.display="none"; }); });
function kpRowFor(ll){ if(!KP) return ""; const n=nearestOnPath(KP,ll.lng,ll.lat); if(!n||n.dist>60) return ""; return `<tr><td>KP (${KP.kind==="kml"?"your route":"traced run"})</td><td><b>${fmtKp(kpOf(KP,n.d))}</b> <span class="muted">· ${Math.round(n.dist)} m off line</span></td></tr>`; }

/* ================= Ground disturbance check =================
   AER: search for pipelines 30 m beyond the perimeter of the planned work area and request a locate
   from Utility Safety Partners. Mapped AER line positions can be tens of metres off, so wider searches are offered. */
const GD={mode:"point",drawing:false,pts:[],center:null,radius:store.get("pipelines.gd.r",50),buffer:store.get("pipelines.gd.b",30),label:"",result:null};
function gdLocal(lat0){ const kx=111320*Math.cos(lat0*rad), ky=111132; return {kx,ky}; }
function circleRing(c,r,n=64){ const {kx,ky}=gdLocal(c[1]), out=[]; for(let k=0;k<=n;k++){const a=2*Math.PI*k/n; out.push([c[0]+r*Math.cos(a)/kx,c[1]+r*Math.sin(a)/ky]);} return out; }
function bufferRing(ring,dist){ // outward offset of a polygon for display (vertex bisector method; fine for drawn work areas)
  const lat0=ring[0][1], {kx,ky}=gdLocal(lat0), P=ring.slice(0,-1).map(p=>[p[0]*kx,p[1]*ky]), n=P.length; if(n<3) return ring;
  let A=0; for(let i=0;i<n;i++){const a=P[i],b=P[(i+1)%n]; A+=a[0]*b[1]-b[0]*a[1];} const sgn=A>0?1:-1;
  const out=[]; for(let i=0;i<n;i++){ const a=P[(i-1+n)%n],b=P[i],c=P[(i+1)%n];
    const n1=[ (b[1]-a[1]), -(b[0]-a[0]) ], n2=[ (c[1]-b[1]), -(c[0]-b[0]) ]; const l1=Math.hypot(...n1)||1,l2=Math.hypot(...n2)||1;
    let m=[n1[0]/l1+n2[0]/l2, n1[1]/l1+n2[1]/l2]; const lm=Math.hypot(...m)||1; m=[m[0]/lm,m[1]/lm];
    const cosh=Math.max(0.35,(m[0]*n1[0]/l1+m[1]*n1[1]/l1)); const d=sgn*dist/cosh;
    out.push([(b[0]+m[0]*d)/kx,(b[1]+m[1]*d)/ky]); }
  out.push(out[0]); return out; }
function segDist(px,py,ax,ay,bx,by){ const vx=bx-ax,vy=by-ay,L2=vx*vx+vy*vy; let t=L2?((px-ax)*vx+(py-ay)*vy)/L2:0; t=t<0?0:t>1?1:t; return Math.hypot(ax+vx*t-px,ay+vy*t-py); }
function segsCross(a,b,c,d){ const o=(p,q,r)=>Math.sign((q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]));
  return o(a,b,c)!==o(a,b,d)&&o(c,d,a)!==o(c,d,b); }
function inPoly(x,y,P){ let c=false; for(let i=0,j=P.length-1;i<P.length;j=i++){ const a=P[i],b=P[j]; if(((a[1]>y)!==(b[1]>y))&&(x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])) c=!c; } return c; }
// distance (m) from a pipeline (array of parts) to the work area; 0 if it touches or crosses it
function distToArea(parts,area,T){
  let best=Infinity;
  for(const a of parts){ const n=a.length/2; const L=new Array(n); for(let j=0;j<n;j++) L[j]=[(a[2*j]-T.lon0)*T.kx,(a[2*j+1]-T.lat0)*T.ky];
    if(area.kind==="point"){ for(let j=1;j<n;j++) best=Math.min(best,segDist(0,0,L[j-1][0],L[j-1][1],L[j][0],L[j][1])); if(n===1) best=Math.min(best,Math.hypot(L[0][0],L[0][1])); }
    else { const P=area.P;
      for(let j=0;j<n;j++) if(inPoly(L[j][0],L[j][1],P)) return 0;
      for(let j=1;j<n;j++) for(let k=0;k<P.length;k++){ const c=P[k],d=P[(k+1)%P.length]; if(segsCross(L[j-1],L[j],c,d)) return 0;
        best=Math.min(best,segDist(c[0],c[1],L[j-1][0],L[j-1][1],L[j][0],L[j][1]),segDist(L[j][0],L[j][1],c[0],c[1],d[0],d[1])); }
      if(n>=1) for(let k=0;k<P.length;k++){const c=P[k],d=P[(k+1)%P.length]; best=Math.min(best,segDist(L[0][0],L[0][1],c[0],c[1],d[0],d[1]));} } }
  return area.kind==="point"?Math.max(0,best-area.r):best;
}
/* ---- work area: modes point | poly | box (poly & box become an editable polygon) ---- */
const isPoly=()=>GD.mode!=="point";
GD.hist=[]; GD.redo=[]; GD.boxA=null; GD.cursor=null; GD.markers=[];
function gdArea(){ // current work area in a local metric frame
  if(!isPoly()){ if(!GD.center) return null; const [lon0,lat0]=GD.center, {kx,ky}=gdLocal(lat0); return {kind:"point",r:GD.radius,T:{lon0,lat0,kx,ky},ring:circleRing(GD.center,GD.radius)}; }
  if(GD.drawing||GD.pts.length<3) return null; const lat0=GD.pts.reduce((s,p)=>s+p[1],0)/GD.pts.length, lon0=GD.pts.reduce((s,p)=>s+p[0],0)/GD.pts.length, {kx,ky}=gdLocal(lat0);
  return {kind:"poly",P:GD.pts.map(p=>[(p[0]-lon0)*kx,(p[1]-lat0)*ky]),T:{lon0,lat0,kx,ky},ring:[...GD.pts,GD.pts[0]]};
}
const gdSnap=()=>({mode:GD.mode,pts:GD.pts.map(p=>p.slice()),center:GD.center&&GD.center.slice(),drawing:GD.drawing,boxA:GD.boxA&&GD.boxA.slice(),label:GD.label,radius:GD.radius});
function gdPush(){ GD.hist.push(gdSnap()); if(GD.hist.length>200) GD.hist.shift(); GD.redo=[]; }
function gdRestore(s){ Object.assign(GD,{mode:s.mode,pts:s.pts,center:s.center,drawing:s.drawing,boxA:s.boxA,label:s.label,radius:s.radius}); gdInteract(); gdDraw();
  if(gdArea()) gdRun(); else { GD.result=null; setSelection(NONE); gdPanel(); } }
function gdUndo(){ if(!GD.hist.length) return; GD.redo.push(gdSnap()); gdRestore(GD.hist.pop()); }
function gdRedo(){ if(!GD.redo.length) return; GD.hist.push(gdSnap()); gdRestore(GD.redo.pop()); }
let gdRunT=0; function gdRunSoon(){ clearTimeout(gdRunT); gdRunT=setTimeout(gdRun,150); }
function gdInteract(){ // map gestures that fight with drawing are paused while drawing
  map.getCanvas().style.cursor=GD.drawing?"crosshair":"";
  if(GD.drawing) map.doubleClickZoom.disable(); else map.doubleClickZoom.enable(); }
const rectPts=(a,b)=>[[a[0],a[1]],[b[0],a[1]],[b[0],b[1]],[a[0],b[1]]];
function gdShapes(){
  const src=map.getSource("gd"); if(!src) return; const f=[], A=gdArea();
  if(A){ f.push({type:"Feature",properties:{k:"area"},geometry:{type:"Polygon",coordinates:[A.ring]}});
    const z=A.kind==="point"?circleRing(GD.center,GD.radius+GD.buffer):bufferRing(A.ring,GD.buffer);
    f.push({type:"Feature",properties:{k:"zone"},geometry:{type:"LineString",coordinates:z}}); }
  else if(GD.drawing&&GD.mode==="poly"&&GD.pts.length){ const line=[...GD.pts]; if(GD.cursor) line.push(GD.cursor); if(line.length<2) line.push(line[0]);
    f.push({type:"Feature",properties:{k:"draft"},geometry:{type:"LineString",coordinates:line}}); }
  else if(GD.drawing&&GD.mode==="box"&&GD.boxA&&GD.cursor){ const r=rectPts(GD.boxA,GD.cursor); f.push({type:"Feature",properties:{k:"draft"},geometry:{type:"LineString",coordinates:[...r,r[0]]}}); }
  src.setData({type:"FeatureCollection",features:f});
}
function gdMarkers(){
  for(const m of GD.markers) m.remove(); GD.markers=[];
  if(!chips.gd) return;
  const mk=(cls,ll,opts={})=>{ const e=document.createElement("div"); e.className=cls; if(opts.title) e.title=opts.title; const m=new maplibregl.Marker({element:e,draggable:!!opts.drag}).setLngLat(ll).addTo(map); GD.markers.push(m); return {m,e}; };
  if(!isPoly()){
    if(GD.center&&!GD.drawing){ const {m}=mk("gdv first",GD.center,{drag:true,title:"Drag to move the work area"}); let pre;
      m.on("dragstart",()=>{pre=gdSnap();}); m.on("drag",()=>{const p=m.getLngLat(); GD.center=[p.lng,p.lat]; gdShapes();});
      m.on("dragend",()=>{GD.hist.push(pre); GD.redo=[]; GD.label=`${GD.center[1].toFixed(5)}, ${GD.center[0].toFixed(5)}`; gdRunSoon();}); }
    return; }
  if(GD.drawing&&GD.mode==="box") return;
  GD.pts.forEach((p,k)=>{
    const closeable=GD.drawing&&k===0&&GD.pts.length>=3;
    const {m,e}=mk("gdv"+(closeable?" first":""),p,{drag:true,title:closeable?"Click to close the area":"Drag to move · right-click to delete"}); let pre,moved=false;
    m.on("dragstart",()=>{pre=gdSnap(); moved=false;}); m.on("drag",()=>{moved=true; const q=m.getLngLat(); GD.pts[k]=[q.lng,q.lat]; gdShapes();});
    m.on("dragend",()=>{ if(!moved) return; GD.hist.push(pre); GD.redo=[]; gdMarkers(); if(!GD.drawing) gdRunSoon(); });
    e.addEventListener("click",ev=>{ ev.stopPropagation(); if(closeable&&!moved) gdFinish(); });
    e.addEventListener("contextmenu",ev=>{ ev.preventDefault(); ev.stopPropagation(); if(!GD.drawing&&GD.pts.length<=3) return; gdPush(); GD.pts.splice(k,1); gdDraw(); if(!GD.drawing) gdRunSoon(); else gdPanel(); });
  });
  if(!GD.drawing&&GD.pts.length>=3) GD.pts.forEach((p,k)=>{ const q=GD.pts[(k+1)%GD.pts.length];
    const {e}=mk("gdmid",[(p[0]+q[0])/2,(p[1]+q[1])/2],{title:"Click to add a corner here"});
    e.addEventListener("mousedown",ev=>ev.stopPropagation());
    e.addEventListener("click",ev=>{ ev.stopPropagation(); gdPush(); GD.pts.splice(k+1,0,[(p[0]+q[0])/2,(p[1]+q[1])/2]); gdDraw(); gdRunSoon(); }); });
}
function gdDraw(){ gdShapes(); gdMarkers(); }
function gdClearMap(){ GD.drawing=false; GD.boxA=null; GD.cursor=null; gdInteract(); map.dragPan.enable(); for(const m of GD.markers) m.remove(); GD.markers=[]; const s=map.getSource("gd"); if(s) s.setData(EMPTY); }
// map clicks go to the drawing tool while it is active
function gdCapture(e){
  if(GD.skipClick){ GD.skipClick=false; return true; }
  if(!GD.drawing) return false;
  const ll=[e.lngLat.lng,e.lngLat.lat];
  if(GD.mode==="point"){ gdPush(); GD.center=ll; GD.label=`${ll[1].toFixed(5)}, ${ll[0].toFixed(5)}`; GD.drawing=false; gdInteract(); gdDraw(); gdRun(); }
  else if(GD.mode==="box"){ if(!GD.boxA){ gdPush(); GD.boxA=ll; GD.cursor=ll; gdShapes(); gdPanel(); } else gdBoxDone(ll); }
  else { gdPush(); GD.pts.push(ll); gdDraw(); gdPanel(); }
  return true;
}
function gdBoxDone(b){ const a=GD.boxA; if(!a) return; GD.pts=rectPts(a,b); GD.boxA=null; GD.cursor=null; GD.drawing=false; GD.label="Box"; gdInteract(); map.dragPan.enable(); gdDraw(); gdRun(); }
// drag a box: press, drag, release
map.on("mousedown",e=>{ if(!(GD.drawing&&GD.mode==="box"&&!GD.boxA)) return; map.dragPan.disable(); gdPush(); GD.boxA=[e.lngLat.lng,e.lngLat.lat]; GD.boxDown=e.point; GD.cursor=GD.boxA; });
map.on("mouseup",e=>{ if(!(GD.drawing&&GD.mode==="box"&&GD.boxA&&GD.boxDown)) { map.dragPan.enable(); return; }
  const moved=Math.hypot(e.point.x-GD.boxDown.x,e.point.y-GD.boxDown.y)>6; GD.boxDown=null; map.dragPan.enable();
  if(moved){ GD.skipClick=true; gdBoxDone([e.lngLat.lng,e.lngLat.lat]); } else { GD.skipClick=true; gdShapes(); gdPanel(); } });
map.on("mousemove",e=>{ if(!GD.drawing) return; GD.cursor=[e.lngLat.lng,e.lngLat.lat]; if((GD.mode==="poly"&&GD.pts.length)||(GD.mode==="box"&&GD.boxA)) gdShapes(); });
map.on("dblclick",e=>{ if(GD.drawing&&GD.mode==="poly"){ e.preventDefault(); const n=GD.pts.length; if(n>=2&&dPt(GD.pts[n-1],GD.pts[n-2])<1) GD.pts.pop(); gdFinish(); } });
document.addEventListener("keydown",e=>{
  if(!chips.gd) return; const typing=/INPUT|SELECT|TEXTAREA/.test((document.activeElement||{}).tagName||"");
  if((e.ctrlKey||e.metaKey)&&!typing&&e.key.toLowerCase()==="z"){ e.preventDefault(); e.shiftKey?gdRedo():gdUndo(); return; }
  if((e.ctrlKey||e.metaKey)&&!typing&&e.key.toLowerCase()==="y"){ e.preventDefault(); gdRedo(); return; }
  if(!GD.drawing) return;
  if(e.key==="Escape"){ GD.drawing=false; GD.boxA=null; GD.cursor=null; gdInteract(); gdDraw(); if(gdArea()) gdRun(); else gdPanel(); }
  else if(e.key==="Enter"&&GD.mode==="poly"&&!typing) gdFinish();
  else if(e.key==="Backspace"&&!typing&&GD.mode==="poly"&&GD.pts.length){ e.preventDefault(); gdPush(); GD.pts.pop(); gdDraw(); gdPanel(); }
});
function gdFinish(){ if(GD.pts.length<3) return; GD.drawing=false; GD.cursor=null; gdInteract(); GD.label=`Drawn area (${GD.pts.length} corners)`; gdDraw(); gdRun(); }
function gdStart(mode){ if(GD.center||GD.pts.length) gdPush(); GD.mode=mode; GD.result=null; GD.drawing=true; GD.pts=[]; GD.center=null; GD.boxA=null; GD.cursor=null; gdInteract(); setSelection(NONE); gdDraw(); gdPanel(); }
function gdFromPoint(ll,label){ openGD(); GD.mode="point"; GD.center=ll; GD.label=label||`${ll[1].toFixed(5)}, ${ll[0].toFixed(5)}`; GD.drawing=false; gdInteract(); gdDraw(); gdRun(); fit(ringBox(circleRing(ll,GD.radius+GD.buffer)),17); }
function gdFromDLS(k){ openGD(); const ring=DLS.polygon(k); if(!ring) return; GD.mode="poly"; GD.pts=ring.slice(0,-1); GD.label=`≈ ${DLS.label(k)}`; GD.drawing=false; gdInteract(); gdDraw(); gdRun(); fit(ringBox(bufferRing(ring,GD.buffer+100)),16); }
const ringBox=r=>{const xs=r.map(p=>p[0]),ys=r.map(p=>p[1]); return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];};
function areaLSDs(A){ // legal land locations covered by the work area (sampled ~every 50 m)
  const set=new Set(), T=A.T; let xs,ys;
  if(A.kind==="point"){ xs=[-A.r,A.r]; ys=[-A.r,A.r]; } else { xs=[Math.min(...A.P.map(p=>p[0])),Math.max(...A.P.map(p=>p[0]))]; ys=[Math.min(...A.P.map(p=>p[1])),Math.max(...A.P.map(p=>p[1]))]; }
  const step=Math.max(25,Math.max(xs[1]-xs[0],ys[1]-ys[0])/60);
  for(let x=xs[0];x<=xs[1]+1e-6;x+=step) for(let y=ys[0];y<=ys[1]+1e-6;y+=step){
    const inside=A.kind==="point"?Math.hypot(x,y)<=A.r:inPoly(x,y,A.P); if(!inside) continue;
    const k=DLS.fromLL(T.lon0+x/T.kx,T.lat0+y/T.ky); if(k) set.add(DLS.label(k)); if(set.size>40) return [...set]; }
  if(!set.size){ const k=DLS.fromLL(T.lon0,T.lat0); if(k) set.add(DLS.label(k)); }
  return [...set].sort();
}
let gdRunId=0;
async function gdRun(){
  const A=gdArea(); if(!A||!IDX||!IDX.seg) { gdPanel(); return; }
  const id=++gdRunId; GD.result={busy:true}; gdPanel();
  const s=IDX.seg, n=s.lic.length, B=GD.buffer, padM=B+(A.kind==="point"?A.r:0)+60;
  let bx0=Infinity,by0=Infinity,bx1=-Infinity,by1=-Infinity;
  for(const p of A.ring){bx0=Math.min(bx0,p[0]);by0=Math.min(by0,p[1]);bx1=Math.max(bx1,p[0]);by1=Math.max(by1,p[1]);}
  const dx=padM/A.T.kx, dy=padM/A.T.ky, X0=(bx0-dx)*1e4,Y0=(by0-dy)*1e4,X1=(bx1+dx)*1e4,Y1=(by1+dy)*1e4, cand=[];
  for(let i=0;i<n;i++){ const k=4*i; if(s.bb[k]<=X1&&s.bb[k+2]>=X0&&s.bb[k+1]<=Y1&&s.bb[k+3]>=Y0) cand.push(i); }
  let hits=[];
  try{
    if(hasGeom()){ const G=await loadGeoms(cand); if(id!==gdRunId) return;
      for(const i of cand){ const d=distToArea(G.get(i),A,A.T); if(d<=B) hits.push({i,d}); } }
    else { GD.result={error:"The ground disturbance check needs the newer pipelines.pmtiles (with line geometry)."}; gdPanel(); return; }
  }catch(e){ GD.result={error:"Check failed: "+e.message}; gdPanel(); return; }
  hits.sort((a,b)=>a.d-b.d);
  const user=[]; for(const L of ULAYERS) if(L.visible) L.lines.forEach(l=>{ const d=distToArea(l.parts,A,A.T); if(d<=B) user.push({layer:L.name,name:l.name,d}); });
  user.sort((a,b)=>a.d-b.d);
  GD.result={hits,user,lsds:areaLSDs(A),A,cand:cand.length,at:new Date()};
  setSelection(selKeys(keysOf(hits.map(h=>h.i)).slice(0,3000)));
  gdPanel();
}
function gdTicketText(){
  const R=GD.result, A=R.A, s=IDX.seg, g=diag.meta||{};
  const area=A.kind==="point"?`Point ${A.T.lat0.toFixed(6)}, ${A.T.lon0.toFixed(6)} with ${A.r} m work radius`:`${GD.label}; centre ${A.T.lat0.toFixed(6)}, ${A.T.lon0.toFixed(6)}; vertices: ${GD.pts.map(p=>`${p[1].toFixed(5)},${p[0].toFixed(5)}`).join(" | ")}`;
  const lic=new Map(); for(const h of R.hits){ const o=IDX.ops[s.op[h.i]]; lic.set(o,(lic.get(o)||0)+1); }
  const lines=R.hits.map(h=>`- ${s.lic[h.i]}-${s.line[h.i]} · ${IDX.ops[s.op[h.i]]} · ${IDX.subCodes[s.sub[h.i]]||"—"} · ${IDX.stCodes[s.st[h.i]]} · ${s.od[h.i]?s.od[h.i]+" mm · ":""}${h.d<0.5?"crosses/inside work area":Math.round(h.d)+" m from work area"}`);
  return [`Ground disturbance pre-check (Pipelines, AER pipeline data ${g.source_file_date||"?"})`,
    `Work area: ${area}`, `Legal land (approx.): ${R.lsds.join(", ")||"—"}`,
    `Search distance: ${GD.buffer} m beyond the work area perimeter`,
    `AER-licensed pipelines found: ${R.hits.length}`, ...lines,
    `Licensees: ${[...lic.entries()].map(([o,c])=>`${o} (${c})`).join("; ")||"none found"}`,
    ...(R.user&&R.user.length?[`Other lines from your layers: ${R.user.map(u=>`${u.name} [${u.layer}] ${u.d<0.5?"in area":Math.round(u.d)+" m"}`).join("; ")}`]:[]),
    `Screening only, from AER mapped data. Not a locate. Submit a locate request to Utility Safety Partners: utilitysafety.ca / 1-800-242-3447.`].join("\n");
}
function openGD(){ resetGo(); GD.result=null; GD.center=null; GD.pts=[]; GD.label=""; GD.drawing=false; GD.hist=[]; GD.redo=[]; gdPanel(); }
function gdPanel(){
  const card=document.createElement("div"); card.className="lc gd";
  const R=GD.result, A=gdArea();
  const modeBtn=(m,l)=>`<button class="${GD.mode===m?"on":""}" data-m="${m}">${l}</button>`;
  let h=`<div class="seg gdm">${modeBtn("point","Point + radius")}${modeBtn("box","Box")}${modeBtn("poly","Draw area")}</div>`;
  if(GD.mode==="point") h+=`<div class="kprow" style="margin-top:9px"><label class="muted">Work radius</label><input type="number" min="1" max="5000" step="5" value="${GD.radius}" data-g="r"><span class="muted">m</span></div>`;
  h+=`<div class="kprow" style="margin-top:7px"><label class="muted">Search beyond area</label><select data-g="b">${[30,50,100,200].map(v=>`<option value="${v}" ${GD.buffer===v?"selected":""}>${v} m${v===30?" (AER minimum)":""}</option>`).join("")}</select></div>`;
  const ur=`<button class="btn ghost sm" data-g="undo" title="Undo (Ctrl+Z)" ${GD.hist.length?"":"disabled"}>↶ Undo</button><button class="btn ghost sm" data-g="redo" title="Redo (Ctrl+Y)" ${GD.redo.length?"":"disabled"}>↷ Redo</button>`;
  if(GD.drawing){
    const hint=GD.mode==="point"?"Click the map at the centre of your work area.":GD.mode==="box"?(GD.boxA?"Click the opposite corner.":"Drag a box on the map, or click two opposite corners."):`Click the map to add corners (${GD.pts.length} so far). Finish by clicking the first corner, double-clicking or pressing Enter.`;
    h+=`<div class="gdhint">${hint} <span class="muted">Ctrl+Z undoes · Esc stops.</span></div><div class="acts" style="margin-top:6px">${GD.mode==="poly"?`<button class="btn sm" data-g="fin" ${GD.pts.length<3?"disabled":""}>Finish area</button>`:""}${ur}</div>`;
  } else {
    if(A) h+=`<div class="gdhint muted2">${A.kind==="point"?"Drag the centre point to move the work area.":"Drag corners to adjust · click <b>+</b> to add a corner · right-click a corner to delete it."}</div>`;
    h+=`<div class="acts" style="margin-top:9px"><button class="btn sm" data-g="start">${A?"New area":GD.mode==="point"?"Click map to place point":GD.mode==="box"?"Start box":"Start drawing"}</button>${ur}</div>`;
  }
  if(R&&R.busy) h+=`<div class="gdhint">Checking…</div>`;
  else if(R&&R.error) h+=`<div class="gdhint err">${esc(R.error)}</div>`;
  else if(R&&R.hits){
    const s=IDX.seg, lic=new Map(); for(const x of R.hits){ const o=IDX.ops[s.op[x.i]]; const v=lic.get(o)||{n:0,d:Infinity,st:new Set()}; v.n++; v.d=Math.min(v.d,x.d); v.st.add(IDX.stCodes[s.st[x.i]]); lic.set(o,v); }
    const inside=R.hits.filter(x=>x.d<0.5).length, removed=R.hits.filter(x=>IDX.stCodes[s.st[x.i]]==="Removed").length;
    h+=`<div class="gdres ${R.hits.length?"warn":"ok"}"><b>${R.hits.length?`${R.hits.length} AER pipeline${R.hits.length===1?"":"s"} within ${GD.buffer} m`:`No AER pipelines within ${GD.buffer} m`}</b><span>${R.hits.length?`${inside} cross or sit inside the work area · ${lic.size} licensee${lic.size===1?"":"s"} to contact`:"AER data only. Other buried utilities, low-pressure gas lines and federal pipelines aren't in this data. A locate request is still required."}</span></div>
      <div class="grid" style="margin-top:8px"><span>Work area</span><span>${esc(GD.label||"—")}</span><span>Legal land ≈</span><span>${esc(R.lsds.slice(0,8).join(", ")+(R.lsds.length>8?` +${R.lsds.length-8} more`:""))}</span></div>`;
    if(lic.size) h+=`<div class="lbl">Licensees to contact</div><div class="gdlic">${[...lic.entries()].sort((a,b)=>a[1].d-b[1].d).map(([o,v])=>`<div><span>${esc(o)}</span><small>${v.n} line${v.n===1?"":"s"} · nearest ${v.d<0.5?"in area":Math.round(v.d)+" m"}</small></div>`).join("")}</div>`;
    if(R.user&&R.user.length) h+=`<div class="lbl">Your layers within ${GD.buffer} m</div><div class="gdlic">${R.user.map(u=>`<div><span>${esc(u.name)}</span><small>${esc(u.layer)} · ${u.d<0.5?"in area":Math.round(u.d)+" m"}</small></div>`).join("")}</div>`;
    if(removed) h+=`<div class="warn">${removed} line${removed===1?" is":"s are"} marked Removed by AER and may no longer be in the ground. Abandoned and discontinued lines usually still are.</div>`;
    h+=`<div class="acts"><button class="btn sm" data-g="ticket">Copy ticket text</button><button class="btn ghost sm" data-g="table">Copy table</button></div>`;
  }
  h+=`<div class="warn">AER rule: search for pipelines 30 m beyond the perimeter of the planned disturbance, and request a locate from Utility Safety Partners (<a href="https://utilitysafety.ca/wheres-the-line/submit-a-locate-request/" target="_blank" rel="noopener">utilitysafety.ca</a>, 1-800-242-3447). AER line positions are approximate, so a wider search is safer. This is a screening aid, not a locate.</div>`;
  card.innerHTML=h;
  card.querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>gdStart(b.dataset.m));
  const st=card.querySelector('[data-g="start"]'); if(st) st.onclick=()=>gdStart(GD.mode);
  const fin=card.querySelector('[data-g="fin"]'); if(fin) fin.onclick=gdFinish;
  const un=card.querySelector('[data-g="undo"]'); if(un) un.onclick=gdUndo;
  const re=card.querySelector('[data-g="redo"]'); if(re) re.onclick=gdRedo;
  const r=card.querySelector('[data-g="r"]'); if(r) r.onchange=()=>{ const v=Math.max(1,Math.min(5000,parseFloat(r.value)||50)); gdPush(); GD.radius=v; store.set("pipelines.gd.r",v); gdDraw(); if(gdArea()) gdRun(); else gdPanel(); };
  card.querySelector('[data-g="b"]').onchange=e=>{ GD.buffer=+e.target.value; store.set("pipelines.gd.b",GD.buffer); gdDraw(); if(gdArea()) gdRun(); else gdPanel(); };
  const tk=card.querySelector('[data-g="ticket"]'); if(tk) tk.onclick=()=>navigator.clipboard.writeText(gdTicketText()).then(()=>tk.textContent="Copied ✓",()=>tk.textContent="Copy failed");
  const tb=card.querySelector('[data-g="table"]'); if(tb) tb.onclick=()=>{ const s=IDX.seg; const rows=["Distance m\tLicence-line\tOperator\tStatus\tSubstance\tOD mm\tFrom LSD\tTo LSD",...GD.result.hits.map(x=>[x.d<0.5?0:Math.round(x.d),`${s.lic[x.i]}-${s.line[x.i]}`,IDX.ops[s.op[x.i]],IDX.stCodes[s.st[x.i]],IDX.subCodes[s.sub[x.i]],s.od[x.i]??"",s.from[x.i],s.to[x.i]].join("\t"))]; navigator.clipboard.writeText(rows.join("\n")).then(()=>tb.textContent="Copied ✓",()=>tb.textContent="Copy failed"); };
  const list=R&&R.hits?R.hits.map(x=>({i:x.i,f:false,t:false,d:x.d,extra:x.d<0.5?"In area":`${Math.round(x.d)} m`})):[];
  showHits("Ground disturbance check",`Pipelines within ${GD.buffer} m of your work area · AER data ${(diag.meta&&diag.meta.source_file_date)||""}`,list,null,card,R&&R.hits?"No AER pipelines found within the search distance.":" ",true);
  const had=!!chips.gd;
  setChip("gd","Ground disturbance check",()=>{ gdClearMap(); GD.result=null; setSelection(NONE); hideHits(); });
  if(!had) gdMarkers();
}

/* ================= Your layers (KML / KMZ) =================
   Read in the browser, never uploaded. Lines can be used as a KP route (calibrated to any KP markers in the file),
   matched to AER licence-lines, and are included in the ground disturbance check. */
const ULAYERS=[]; let ulSeq=0, ROUTE=null;
const isLayerFile=f=>/\.(kml|kmz)$/i.test(f.name);
async function unzipKmz(buf){
  const u=new Uint8Array(buf), dv=new DataView(buf); let e=-1;
  for(let i=u.length-22;i>=Math.max(0,u.length-70000);i--) if(dv.getUint32(i,true)===0x06054b50){e=i;break;}
  if(e<0) throw new Error("this isn't a valid KMZ file");
  const n=dv.getUint16(e+10,true); let p=dv.getUint32(e+16,true); const files=[];
  for(let k=0;k<n;k++){ if(dv.getUint32(p,true)!==0x02014b50) break;
    const method=dv.getUint16(p+10,true), csize=dv.getUint32(p+20,true), nlen=dv.getUint16(p+28,true), xlen=dv.getUint16(p+30,true), clen=dv.getUint16(p+32,true), off=dv.getUint32(p+42,true);
    files.push({name:new TextDecoder().decode(u.subarray(p+46,p+46+nlen)),method,csize,off}); p+=46+nlen+xlen+clen; }
  const f=files.find(x=>/(^|\/)doc\.kml$/i.test(x.name))||files.find(x=>/\.kml$/i.test(x.name));
  if(!f) throw new Error("there's no .kml inside this KMZ");
  const start=f.off+30+dv.getUint16(f.off+26,true)+dv.getUint16(f.off+28,true), data=u.subarray(start,start+f.csize);
  if(f.method===0) return new TextDecoder().decode(data);
  if(f.method!==8) throw new Error("this KMZ uses an unsupported compression; save it as .kml");
  if(typeof DecompressionStream==="undefined") throw new Error("this browser can't unzip KMZ; save it as .kml instead");
  return await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
}
function parseKP(s){ // "KP 12+500", "12+500", "KP 12.5", "KP: 12.500"
  if(!s) return null; s=String(s);
  let m=s.match(/\bKP\s*[:#=]?\s*(\d+)\s*\+\s*(\d{1,3}(?:\.\d+)?)/i)||s.match(/(?:^|[^\d.])(\d{1,4})\+(\d{3}(?:\.\d+)?)(?![\d])/);
  if(m) return +m[1]+(+m[2])/1000;
  m=s.match(/\bKP\s*[:#=]?\s*(\d+(?:\.\d+)?)/i); return m?+m[1]:null;
}
function parseKml(text){
  const doc=new DOMParser().parseFromString(text,"application/xml");
  if(doc.getElementsByTagName("parsererror").length) throw new Error("this file isn't valid KML");
  const kid=(el,tag)=>{ for(const c of el.children) if(c.localName===tag) return c.textContent.trim(); return ""; };
  const coords=s=>{ const a=[]; for(const t of s.trim().split(/\s+/)){ const p=t.split(","); const x=+p[0], y=+p[1]; if(isFinite(x)&&isFinite(y)&&Math.abs(y)<=90&&Math.abs(x)<=180) a.push(x,y);} return Float64Array.from(a); };
  const lines=[], points=[];
  for(const pm of doc.getElementsByTagNameNS("*","Placemark")){
    const name=kid(pm,"name"), desc=kid(pm,"description").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim().slice(0,600);
    const ext=[...pm.getElementsByTagNameNS("*","Data")].map(d=>`${d.getAttribute("name")||""}: ${kid(d,"value")}`).concat([...pm.getElementsByTagNameNS("*","SimpleData")].map(d=>`${d.getAttribute("name")||""}: ${d.textContent.trim()}`)).join("; ");
    const parts=[...pm.getElementsByTagNameNS("*","LineString")].map(ls=>{const c=ls.getElementsByTagNameNS("*","coordinates")[0]; return c?coords(c.textContent):null;}).filter(a=>a&&a.length>=4);
    if(parts.length) lines.push({name:name||"(unnamed line)",desc,ext,parts});
    for(const pt of pm.getElementsByTagNameNS("*","Point")){ const c=pt.getElementsByTagNameNS("*","coordinates")[0]; if(!c) continue; const a=coords(c.textContent); if(a.length<2) continue;
      points.push({name:name||"",desc,ll:[a[0],a[1]],kp:parseKP(name)??parseKP(ext)??parseKP(desc)}); }
  }
  if(!lines.length&&!points.length) throw new Error("no lines or points found in this file");
  return {lines,points};
}
const ULCOL=["#147D73","#3B5BA9","#A1467E","#5E7D1E"];
function layerBox(L){ let b=[180,90,-180,-90]; const add=(x,y)=>{b=[Math.min(b[0],x),Math.min(b[1],y),Math.max(b[2],x),Math.max(b[3],y)];};
  for(const l of L.lines) for(const a of l.parts) for(let j=0;j<a.length;j+=2) add(a[j],a[j+1]); for(const p of L.points) add(p.ll[0],p.ll[1]); return b; }
function lineLen(l){ let d=0; for(const a of l.parts) d+=polyLen(a); return d; }
function addLayerToMap(L){
  const fc={type:"FeatureCollection",features:[
    ...L.lines.map((l,li)=>({type:"Feature",properties:{lid:L.id,li,name:l.name},geometry:{type:"MultiLineString",coordinates:l.parts.map(a=>{const c=[]; for(let j=0;j<a.length;j+=2) c.push([a[j],a[j+1]]); return c;})}})),
    ...L.points.map((p,pi)=>({type:"Feature",properties:{lid:L.id,pi,name:p.name,kp:p.kp??-1},geometry:{type:"Point",coordinates:p.ll}}))]};
  const sid="ul-"+L.id; if(map.getSource(sid)) return;
  map.addSource(sid,{type:"geojson",data:fc});
  map.addLayer({id:sid+"-case",type:"line",source:sid,filter:["==",["geometry-type"],"MultiLineString"],layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":"#ffffff","line-width":["interpolate",["linear"],["zoom"],5,2.5,14,7],"line-opacity":0.8}});
  map.addLayer({id:sid+"-line",type:"line",source:sid,filter:["==",["geometry-type"],"MultiLineString"],layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":L.color,"line-width":["interpolate",["linear"],["zoom"],5,1.5,14,4]}});
  map.addLayer({id:sid+"-pt",type:"circle",source:sid,filter:["==",["geometry-type"],"Point"],paint:{"circle-radius":["interpolate",["linear"],["zoom"],6,2.5,14,5],"circle-color":["case",[">=",["get","kp"],0],"#ffffff",L.color],"circle-stroke-color":L.color,"circle-stroke-width":2}});
  setLayerVis(L);
}
function setLayerVis(L){ for(const s of ["-case","-line","-pt"]) if(map.getLayer("ul-"+L.id+s)) map.setLayoutProperty("ul-"+L.id+s,"visibility",L.visible?"visible":"none"); }
const userLayerIds=()=>ULAYERS.filter(L=>L.visible).flatMap(L=>["ul-"+L.id+"-line","ul-"+L.id+"-pt"]).filter(id=>map.getLayer(id));
async function saveLayers(){ await kvSet("layers",ULAYERS.map(L=>({name:L.name,text:L.text,visible:L.visible}))); }
function addLayer(name,text,{visible=true,fitTo=true,save=true}={}){
  const P=parseKml(text), L={id:++ulSeq,name,text,visible,color:ULCOL[(ulSeq-1)%ULCOL.length],...P};
  L.box=layerBox(L); L.kpPts=L.points.filter(p=>p.kp!=null).length; ULAYERS.push(L);
  const go=()=>{ addLayerToMap(L); if(fitTo) fit(L.box,15); };
  map.isStyleLoaded()?go():map.once("load",go);
  renderLayers(); if(save) saveLayers(); return L;
}
async function importLayerFile(f){
  try{ const text=/\.kmz$/i.test(f.name)?await unzipKmz(await f.arrayBuffer()):await f.text();
    if(ULAYERS.some(L=>L.name===f.name&&L.text===text)){ setChip("imp",`${f.name} is already loaded`,()=>{}); return; }
    const L=addLayer(f.name,text); setChip("imp",`Loaded ${f.name}: ${L.lines.length} line${L.lines.length===1?"":"s"}, ${L.points.length} point${L.points.length===1?"":"s"}${L.kpPts?` (${L.kpPts} with KP)`:""}`,()=>{});
  }catch(e){ setChip("imp",`Couldn't load ${f.name}: ${e.message}`,()=>{}); }
}
function removeLayer(L){ const sid="ul-"+L.id; for(const s of ["-case","-line","-pt"]) if(map.getLayer(sid+s)) map.removeLayer(sid+s); if(map.getSource(sid)) map.removeSource(sid);
  ULAYERS.splice(ULAYERS.indexOf(L),1); if(ROUTE&&ROUTE.lid===L.id){ resetGo(); } renderLayers(); saveLayers(); }
function renderLayers(){
  const el=$("layerList"); if(!el) return;
  if(!ULAYERS.length){ el.innerHTML=`<div class="muted" style="font-size:12.5px">Drop a KML or KMZ (e.g. an operator's pipeline centreline or your site list) onto the map, or use the button. Files stay on this computer.</div>`; return; }
  el.innerHTML=ULAYERS.map(L=>`<div class="ulrow" data-id="${L.id}"><label><input type="checkbox" ${L.visible?"checked":""}><i style="background:${L.color}"></i><span title="${esc(L.name)}">${esc(L.name)}</span></label><small>${L.lines.length} ln · ${L.points.length} pt</small><button data-a="zoom" title="Zoom to layer">⤢</button><button data-a="route" title="Use the whole file as one KP route" ${L.lines.length?"":"disabled"}>KP</button><button data-a="del" title="Remove layer">×</button></div>`).join("");
  el.querySelectorAll(".ulrow").forEach(r=>{ const L=ULAYERS.find(x=>x.id===+r.dataset.id);
    r.querySelector("input").onchange=e=>{L.visible=e.target.checked; setLayerVis(L); saveLayers();};
    r.querySelector('[data-a="zoom"]').onclick=()=>fit(L.box,15);
    r.querySelector('[data-a="route"]').onclick=()=>openRoute(L,"all");
    const d=r.querySelector('[data-a="del"]'); d.onclick=()=>{ if(!d.dataset.armed){d.dataset.armed=1;d.textContent="?";d.title="Click again to remove";setTimeout(()=>{if(d.isConnected){delete d.dataset.armed;d.textContent="×";}},2500);return;} removeLayer(L); }; });
}
/* ---- stitch a file's pieces into one continuous route (pieces may be unordered / reversed) ---- */
function stitchRoute(parts){
  const P=parts.filter(a=>a.length>=4).map(a=>({a,s:[a[0],a[1]],e:[a[a.length-2],a[a.length-1]]})), n=P.length;
  if(!n) return {coords:new Float64Array(0),gaps:[]};
  // start from the piece end that is farthest from every other piece end (a true end of the route)
  let start=0,startRev=false,bestIso=-1;
  if(n>1) for(let k=0;k<n;k++) for(const [pt,rev] of [[P[k].s,false],[P[k].e,true]]){ let iso=Infinity;
      for(let j=0;j<n;j++){ if(j===k) continue; iso=Math.min(iso,dPt(pt,P[j].s),dPt(pt,P[j].e)); } if(iso>bestIso){bestIso=iso;start=k;startRev=rev;} }
  const used=new Uint8Array(n); used[start]=1; const seq=[[start,startRev]]; let end=startRev?P[start].s:P[start].e; const gaps=[];
  for(let c=1;c<n;c++){ let best=-1,br=false,bd=Infinity;
    for(let j=0;j<n;j++) if(!used[j]){ const ds=dPt(end,P[j].s), de=dPt(end,P[j].e); if(ds<bd){bd=ds;best=j;br=false;} if(de<bd){bd=de;best=j;br=true;} }
    used[best]=1; seq.push([best,br]); if(bd>25) gaps.push({m:bd}); end=br?P[best].s:P[best].e; }
  let len=0; for(const p of P) len+=p.a.length; const out=new Float64Array(len); let o=0;
  for(const [k,rev] of seq){ const a=P[k].a; if(!rev){out.set(a,o);o+=a.length;} else for(let j=a.length-2;j>=0;j-=2){out[o++]=a[j];out[o++]=a[j+1];} }
  return {coords:out,gaps};
}
function kpGrid(xs,ys,C=0.01){ const grid=new Map();
  for(let j=1;j<xs.length;j++){ const x0=Math.floor(Math.min(xs[j-1],xs[j])/C),x1=Math.floor(Math.max(xs[j-1],xs[j])/C),y0=Math.floor(Math.min(ys[j-1],ys[j])/C),y1=Math.floor(Math.max(ys[j-1],ys[j])/C);
    for(let gx=x0;gx<=x1;gx++) for(let gy=y0;gy<=y1;gy++){const kk=gx+","+gy; let arr=grid.get(kk); if(!arr){arr=[];grid.set(kk,arr);} arr.push(j);} }
  return grid; }
function buildKPFromLine(a,key,kpPts,label){
  const xs=[],ys=[],cum=[]; let d=0;
  for(let j=0;j<a.length;j+=2){ const x=a[j],y=a[j+1]; if(xs.length){ const dd=hav(xs[xs.length-1],ys[ys.length-1],x,y); if(dd<0.01) continue; d+=dd; } xs.push(x);ys.push(y);cum.push(d); }
  const set=kpStore[key]||{rev:false,off:0};
  const K={kind:"kml",key,label,xs,ys,cum,total:d,ranges:[],gaps:[],segs:[],rev:!!set.rev,off:+set.off||0,agree:0,counted:0,offPath:0,C:0.01,ticks:[]};
  K.grid=kpGrid(xs,ys,K.C);
  // calibrate to KP markers in the file that sit on (within 100 m of) this line
  const cal=[]; for(const p of kpPts||[]){ const n=nearestOnPath(K,p.ll[0],p.ll[1]); if(n&&n.dist<=100) cal.push([n.d,p.kp]); }
  cal.sort((x,y)=>x[0]-y[0]);
  const dedup=[]; for(const c of cal) if(!dedup.length||c[0]-dedup[dedup.length-1][0]>1) dedup.push(c);
  if(dedup.length>=2){ const inc=dedup.every((c,i)=>!i||c[1]>dedup[i-1][1]), dec=dedup.every((c,i)=>!i||c[1]<dedup[i-1][1]);
    if(inc||dec) K.cal=dedup;
    else { // inconsistent markers: least-squares straight fit
      const n=dedup.length, mx=dedup.reduce((s,c)=>s+c[0],0)/n, my=dedup.reduce((s,c)=>s+c[1],0)/n; let sxy=0,sxx=0; for(const [x,y] of dedup){sxy+=(x-mx)*(y-my); sxx+=(x-mx)**2;}
      const b=sxx?sxy/sxx:0.001; K.cal=[[0,my-b*mx],[K.total,my+b*(K.total-mx)]]; K.calFit=true; }
    K.calN=dedup.length; }
  else if(dedup.length===1){ K.cal1=dedup[0]; K.calN=1; }
  return K;
}
async function openRoute(L,which){
  resetGo();
  const lines=which==="all"?L.lines:[L.lines[which]], label=which==="all"?L.name:(L.lines[which].name||L.name);
  const st=stitchRoute(lines.flatMap(l=>l.parts)); if(st.coords.length<4) return;
  const key=`kml:${L.name}:${which==="all"?"*":L.lines[which].name+"#"+which}`;
  const K=buildKPFromLine(st.coords,key,L.points.filter(p=>p.kp!=null),label); K.gaps=st.gaps.map(g=>({m:g.m}));
  ROUTE={lid:L.id,which,K,label,aer:null};
  const c=[]; for(let j=0;j<K.xs.length;j++) c.push([K.xs[j],K.ys[j]]);
  map.getSource("route").setData({type:"Feature",geometry:{type:"LineString",coordinates:c}});
  fit([Math.min(...K.xs),Math.min(...K.ys),Math.max(...K.xs),Math.max(...K.ys)],15);
  const card=document.createElement("div"); card.className="lc";
  const big=st.gaps.filter(g=>g.m>2000);
  card.innerHTML=`<div class="grid">
      <span>Layer</span><span>${esc(L.name)}</span>
      <span>Length</span><span>${(K.total/1000).toLocaleString(undefined,{maximumFractionDigits:2})} km${lines.length>1?` · ${lines.length} pieces joined`:""}</span>
      <span>KP markers</span><span>${K.calN?`${K.calN} on this line${K.calFit?" (inconsistent; best-fit used)":""}`:"none found"}</span></div>
    ${big.length?`<div class="warn">This file joins ${big.length} gap${big.length===1?"":"s"} over 2 km, so it probably holds more than one line. Click a single line on the map and choose <b>Use this line</b> instead.</div>`:""}
    <div class="kpwrap"></div>
    <div class="lbl">AER licences along this route</div>
    <div class="acts" style="margin-top:0"><button class="btn sm" data-a="aer">Find AER lines along it (within 30 m)</button></div>
    <div class="aerout"></div>`;
  showHits(label,`Your layer · ${(K.total/1000).toLocaleString(undefined,{maximumFractionDigits:1})} km`,[],null,card," ");
  setChip("sel",`Route: ${label}`,()=>{ map.getSource("route").setData(EMPTY); ROUTE=null; });
  await kpSection(card.querySelector(".kpwrap"),null,null,key,{K});
  card.querySelector('[data-a="aer"]').onclick=()=>findAerAlong(card);
}
async function findAerAlong(card,tol=30){
  const R=ROUTE; if(!R||!IDX||!IDX.seg) return; const K=R.K, out=card.querySelector(".aerout"), btn=card.querySelector('[data-a="aer"]');
  btn.disabled=true; btn.textContent="Searching…";
  const s=IDX.seg, n=s.lic.length, pad=(tol+50)/70000;
  const bx0=Math.min(...K.xs)-pad, bx1=Math.max(...K.xs)+pad, by0=Math.min(...K.ys)-pad, by1=Math.max(...K.ys)+pad, cand=[];
  for(let i=0;i<n;i++){ const k=4*i; if(s.bb[k]/1e4<=bx1&&s.bb[k+2]/1e4>=bx0&&s.bb[k+1]/1e4<=by1&&s.bb[k+3]/1e4>=by0) cand.push(i); }
  let G; try{ G=await loadGeoms(cand); }catch(e){ out.innerHTML=`<div class="warn">${esc(e.message)}</div>`; return; }
  const hits=[];
  for(const i of cand){ const a=flat(G.get(i)); if(a.length<4) continue; let inside=0,tot=0,lo=Infinity,hi=-Infinity;
    for(let j=0;j<a.length;j+=2){ tot++; const q=nearestOnPath(K,a[j],a[j+1]); if(q&&q.dist<=tol){ inside++; lo=Math.min(lo,q.d); hi=Math.max(hi,q.d); } }
    if(tot&&inside/tot>=0.6&&hi>lo){ const k1=kpOf(K,lo),k2=kpOf(K,hi); hits.push({i,f:false,t:false,d:Math.min(k1,k2),extra:`KP ${fmtKp(Math.min(k1,k2))}–${fmtKp(Math.max(k1,k2))}`,kp:[Math.min(k1,k2),Math.max(k1,k2)]}); } }
  if(ROUTE!==R) return;
  hits.sort((a,b)=>a.d-b.d); R.aer=hits;
  const lic=new Map(); for(const h of hits){ const l=s.lic[h.i]; lic.set(l,(lic.get(l)||0)+1); }
  // shared corridors carry several pipelines: group by pipe size + product so only the right one gets named
  const groups=new Map(), odC=[]; const odK=d=>{ if(d==null) return "?"; for(const c of odC) if(sameOD(c,d)) return c; odC.push(d); return d; }; for(const h of hits){ const g=`${odK(s.od[h.i])}|${IDX.subCodes[s.sub[h.i]]||"—"}|${IDX.ops[s.op[h.i]]}`; let v=groups.get(g); if(!v){v={key:g,od:s.od[h.i],sub:IDX.subCodes[s.sub[h.i]]||"—",op:IDX.ops[s.op[h.i]],ids:[],km:0}; groups.set(g,v);} v.ids.push(h.i); v.km+=h.kp[1]-h.kp[0]; }
  const GR=[...groups.values()].sort((a,b)=>b.km-a.km);
  out.innerHTML=hits.length?`<div class="gdres warn" style="margin-top:8px"><b>${hits.length} AER line${hits.length===1?"":"s"} within ${tol} m of this route</b><span>${GR.length>1?`${GR.length} different pipes share this corridor. Tick the one(s) this route is.`:`${lic.size} licence${lic.size===1?"":"s"}`}</span></div>
    <div class="grp">${GR.map((g,k)=>`<label><input type="checkbox" data-g="${k}" ${k===0?"checked":""}><span>${g.od?g.od+" mm":"? mm"} · ${esc(g.sub)}<small>${esc(g.op)} · ${g.ids.length} line${g.ids.length===1?"":"s"} · ${g.km.toFixed(1)} km of route</small></span></label>`).join("")}</div>
    <div class="nm" style="margin-top:8px"><input value="${esc(R.label)}"><button class="btn sm">Name ticked lines</button></div>`
    :`<div class="warn">No AER lines run along this route within ${tol} m. If it's a federal (CER) pipeline, it won't be in AER data.</div>`;
  btn.textContent="Search again"; btn.disabled=false;
  const ticked=()=>[...out.querySelectorAll("[data-g]")].filter(c=>c.checked).flatMap(c=>GR[+c.dataset.g].ids);
  const show=()=>{ const ids=new Set(ticked()); setSelection(selKeys(keysOf([...ids]).slice(0,3000))); const nb=out.querySelector(".nm button"); if(nb){ nb.textContent=`Name ${ids.size} ticked line${ids.size===1?"":"s"}`; nb.disabled=!ids.size; } };
  out.querySelectorAll("[data-g]").forEach(c=>c.onchange=show);
  const nb=out.querySelector(".nm button"); if(nb) nb.onclick=()=>{ const ids=ticked(); if(!ids.length) return; setLineNames(ids,out.querySelector(".nm input").value); nb.textContent=`Named ${ids.length} ✓`; const list=hitsEl.querySelector(".hitlist"); if(list) renderHitRows(list,hits); };
  // list the AER lines under the card, ordered by KP
  const list=hitsEl.querySelector(".hitlist"); if(list) renderHitRows(list,hits);
  if(hits.length) show(); else setSelection(NONE);
}
/* ---- popup for your own layer ---- */
function userHitsAt(pt){ const ids=userLayerIds(); if(!ids.length) return []; return map.queryRenderedFeatures([[pt.x-5,pt.y-5],[pt.x+5,pt.y+5]],{layers:ids}); }
function showUserPopup(f,lngLat){
  const L=ULAYERS.find(x=>x.id===f.properties.lid); if(!L) return;
  let h;
  if(f.properties.li!=null&&f.geometry.type!=="Point"){ const l=L.lines[f.properties.li];
    h=`<div class="pp"><h3>${esc(l.name)}</h3><div class="sub">${esc(L.name)}</div><table>${kpRowFor(lngLat)}<tr><td>Length</td><td>${(lineLen(l)/1000).toLocaleString(undefined,{maximumFractionDigits:2})} km${l.parts.length>1?` · ${l.parts.length} pieces`:""}</td></tr>${l.desc?`<tr><td>Notes</td><td>${esc(l.desc.slice(0,200))}</td></tr>`:""}${l.ext?`<tr><td>Data</td><td>${esc(l.ext.slice(0,200))}</td></tr>`:""}</table>
      <div class="btns"><button class="btn sm" data-r="one">Use this line (KP)</button>${L.lines.length>1?`<button class="btn ghost sm" data-r="all">Whole file as one route</button>`:""}</div></div>`; }
  else { const p=L.points[f.properties.pi]; const k=DLS.fromLL(p.ll[0],p.ll[1]);
    h=`<div class="pp"><h3>${esc(p.name||"Point")}</h3><div class="sub">${esc(L.name)}</div><table>${p.kp!=null?`<tr><td>KP (from file)</td><td><b>${fmtKp(p.kp)}</b></td></tr>`:""}${kpRowFor(lngLat)}<tr><td>Lat, long</td><td>${p.ll[1].toFixed(5)}, ${p.ll[0].toFixed(5)}</td></tr>${k?`<tr><td>≈ LSD</td><td>${DLS.label(k)}</td></tr>`:""}${p.desc?`<tr><td>Notes</td><td>${esc(p.desc.slice(0,200))}</td></tr>`:""}</table>
      <div class="btns"><button class="btn sm" data-gd="1">Ground disturbance check here</button></div></div>`; }
  if(popup) popup.remove();
  popup=new maplibregl.Popup({maxWidth:"340px",focusAfterOpen:false}).setLngLat(lngLat).setHTML(h).addTo(map);
  const el=popup.getElement();
  const one=el.querySelector('[data-r="one"]'); if(one) one.onclick=()=>openRoute(L,f.properties.li);
  const all=el.querySelector('[data-r="all"]'); if(all) all.onclick=()=>openRoute(L,"all");
  const g=el.querySelector("[data-gd]"); if(g){ const p=L.points[f.properties.pi]; g.onclick=()=>gdFromPoint(p.ll,p.name||"Point"); }
}
/* restore saved layers */
(async()=>{ const saved=await kvGet("layers"); if(Array.isArray(saved)) for(const s of saved){ try{ addLayer(s.name,s.text,{visible:s.visible!==false,fitTo:false,save:false}); }catch(e){} } renderLayers(); })();

function routeClear(){ ROUTE=null; const s=map.getSource("route"); if(s) s.setData(EMPTY); }

/* ---- tracing connected lines ---- */
let revTies=null;
function reverseTies(){ // lines whose END touches the MIDDLE of line j  →  revTies[j]
  if(revTies) return revTies; const G=IDX.G, n=G.off.length-1, cnt=new Uint32Array(n+1);
  for(let i=0;i<n;i++) for(let k=G.toff[i];k<G.toff[i+1];k++) cnt[G.tnb[k]+1]++;
  for(let i=0;i<n;i++) cnt[i+1]+=cnt[i];
  const nb=new Uint32Array(cnt[n]), pos=cnt.slice(0,n);
  for(let i=0;i<n;i++) for(let k=G.toff[i];k<G.toff[i+1];k++) nb[pos[G.tnb[k]]++]=i;
  return revTies={off:cnt,nb};
}
const TRACE_DEF={op:true,od:true,sub:true,active:true,ties:false,gap:25};
/* Line-end index (built once from the stored geometry) lets a trace jump AER mapping gaps. */
let ENDS=null, endsLoading=null, endsProgress=0;
function buildEnds(){
  if(ENDS&&ENDS.arch===archive) return Promise.resolve(ENDS); if(endsLoading) return endsLoading;
  endsLoading=(async()=>{ const arch=archive, g=diag.meta.geom, n=IDX.seg.lic.length, ex=new Float64Array(4*n).fill(NaN);
    const work=async k=>{ const had=GEOM.cache.has(k), segs=await geomChunk(k);
      for(let j=0;j<segs.length;j++){ const i=k*g.chunk+j; if(i>=n) break; const parts=segs[j], a=parts.length===1?parts[0]:flat(parts); if(!a||a.length<4) continue; ex[4*i]=a[0];ex[4*i+1]=a[1];ex[4*i+2]=a[a.length-2];ex[4*i+3]=a[a.length-1]; }
      if(!had) GEOM.cache.delete(k); };
    // small batches with a pause between them, so the page stays responsive while this runs
    for(let k=0;k<g.count;k+=6){ await Promise.all(Array.from({length:Math.min(6,g.count-k)},(_,m)=>work(k+m))); endsProgress=Math.round(100*Math.min(g.count,k+6)/g.count); const el=$("endsProg"); if(el) el.textContent=endsProgress+"%"; await new Promise(r=>setTimeout(r,0)); if(arch!==archive) return null; }
    if(arch!==archive) return null;
    const C=0.01, grid=new Map();
    for(let i0=0;i0<n;i0+=40000){ for(let i=i0;i<Math.min(n,i0+40000);i++) for(let e=0;e<2;e++){ const x=ex[4*i+2*e], y=ex[4*i+2*e+1]; if(isNaN(x)) continue; const key=Math.floor(x/C)+","+Math.floor(y/C); let a=grid.get(key); if(!a){a=[];grid.set(key,a);} a.push(2*i+e); }
      await new Promise(r=>setTimeout(r,0)); if(arch!==archive) return null; }
    ENDS={ex,grid,C,arch}; return ENDS; })().finally(()=>{endsLoading=null;});
  return endsLoading;
}
function gapNeighbours(i,T){
  const E=ENDS, out=[]; if(!E||E.arch!==archive) return out;
  for(let e=0;e<2;e++){ const x=E.ex[4*i+2*e], y=E.ex[4*i+2*e+1]; if(isNaN(x)) continue;
    const gx=Math.floor(x/E.C), gy=Math.floor(y/E.C), r=Math.max(1,Math.ceil(T/550));
    for(let a=-r;a<=r;a++) for(let b=-r;b<=r;b++){ const arr=E.grid.get((gx+a)+","+(gy+b)); if(!arr) continue;
      for(const v of arr){ const j=v>>1; if(j===i) continue; if(hav(x,y,E.ex[2*v],E.ex[2*v+1])<=T) out.push(j); } } }
  return out;
}
let traceOpts={...store.get("pipelines.trace",TRACE_DEF)};
function neighbours(i,ties,gap){
  const G=IDX.G, out=[];
  if(gap>25&&ENDS) out.push(...gapNeighbours(i,gap));
  for(let k=G.off[i];k<G.off[i+1];k++) out.push(G.nb[k]);
  if(ties){ for(let k=G.toff[i];k<G.toff[i+1];k++) out.push(G.tnb[k]); const R=reverseTies(); for(let k=R.off[i];k<R.off[i+1];k++) out.push(R.nb[k]); }
  return out;
}
// Same pipe size: AER records the same NPS with different rounding (914 vs 914.4, 609.6 vs 610, 323.8 vs 323.9).
const sameOD=(a,b)=>a===b||(a!=null&&b!=null&&Math.abs(a-b)<=Math.max(1,0.01*Math.max(a,b)));
function traceRun(start,o){
  const s=IDX.seg, ok=j=>(!o.op||s.op[j]===s.op[start])&&(!o.od||sameOD(s.od[j],s.od[start]))&&(!o.sub||s.sub[j]===s.sub[start])&&(!o.active||["Operating","Permitted"].includes(IDX.stCodes[s.st[j]]));
  const seen=new Set([start]), q=[start];
  while(q.length&&seen.size<5000){ const i=q.pop(); for(const j of neighbours(i,o.ties,o.gap||25)) if(!seen.has(j)&&ok(j)){seen.add(j);q.push(j);} }
  return [...seen];
}
function branchesOf(run){ const inRun=new Set(run), b=new Set(); for(const i of run) for(const j of neighbours(i,true)) if(!inRun.has(j)) b.add(j); return [...b]; }
const keysOf=ids=>ids.map(i=>`${IDX.seg.lic[i]}-${IDX.seg.line[i]}`);
function bboxOf(ids){ const s=IDX.seg.bb; let b=[180,90,-180,-90]; for(const i of ids) b=[Math.min(b[0],s[4*i]/1e4),Math.min(b[1],s[4*i+1]/1e4),Math.max(b[2],s[4*i+2]/1e4),Math.max(b[3],s[4*i+3]/1e4)]; return b; }
function summaryChips(ids){
  const s=IDX.seg, lics=new Map(), facs=new Map(), ods=new Map(), subs=new Map(); let km=0;
  for(const i of ids){ km+=segLen(i); lics.set(s.lic[i],(lics.get(s.lic[i])||0)+1); if(s.od[i]) ods.set(s.od[i],(ods.get(s.od[i])||0)+1); const sb=IDX.subCodes[s.sub[i]]; if(sb) subs.set(sb,(subs.get(sb)||0)+1);
    if(hasV3()) for(const side of [0,1]){const e=endInfo(i,side); if(e.fac&&e.fac.named){const x=facs.get(e.fac.fi)||{n:0,f:e.fac}; x.n++; facs.set(e.fac.fi,x);}} }
  return {km,lics,facs,ods,subs};
}
let runSeq=0;
// Lines that join the run's ends but were left out by the trace settings, grouped by reason.
function whyStops(start,run,o){
  const s=IDX.seg, inRun=new Set(run), seen=new Set(), groups=new Map();
  const add=(why,j,hint)=>{ let g=groups.get(why); if(!g){g={why,hint,ids:[]}; groups.set(why,g);} g.ids.push(j); };
  for(const i of run) for(const j of neighbours(i,false,o.gap||25)){ if(inRun.has(j)||seen.has(j)) continue; seen.add(j);
    if(o.op&&s.op[j]!==s.op[start]) add(`Different operator: ${IDX.ops[s.op[j]]}`,j,"Same operator");
    else if(o.od&&!sameOD(s.od[j],s.od[start])) add(`Different diameter: ${s.od[j]??"?"} mm`,j,"Same diameter");
    else if(o.sub&&s.sub[j]!==s.sub[start]) add(`Different substance: ${IDX.subCodes[s.sub[j]]||"—"}`,j,"Same substance");
    else if(o.active&&!["Operating","Permitted"].includes(IDX.stCodes[s.st[j]])) add(`${IDX.stCodes[s.st[j]]} (not active)`,j,"Active lines only"); }
  return [...groups.values()].sort((a,b)=>b.ids.length-a.ids.length);
}
async function showRun(start){
  resetGo();
  const my=++runSeq;
  if((traceOpts.gap||25)>25&&!(ENDS&&ENDS.arch===archive)){
    if(!hasGeom()){ traceOpts={...traceOpts,gap:25}; }
    else { showHits("Connected run","Preparing gap bridging (once per visit)…",[],null,null," "); hitsEl.querySelector(".hitlist").innerHTML=`<div class="hitmore">Reading line ends… <b id="endsProg">${endsProgress}%</b></div>`;
      try{ if(!await buildEnds()) traceOpts={...traceOpts,gap:25}; }catch(e){ traceOpts={...traceOpts,gap:25}; }
      if(my!==runSeq) return; resetGo(); }
  }
  const o=traceOpts, run=traceRun(start,o), s=IDX.seg, br=branchesOf(run);
  setSelection(selKeys(keysOf(run).slice(0,3000))); setBranches(NONE);
  fit(bboxOf(run),15);
  const S=summaryChips(run), startKey=`${s.lic[start]}-${s.line[start]}`, curName=segName(start);
  const card=document.createElement("div"); card.className="lc";
  const cb=(k,l)=>`<label><input type="checkbox" data-o="${k}" ${o[k]?"checked":""}>${l}</label>`;
  card.innerHTML=`
    <div class="opts">${cb("op","Same operator")}${cb("od","Same diameter")}${cb("sub","Same substance")}${cb("active","Active lines only")}${cb("ties","Include mid-line tie-ins")}</div>
    <div class="kprow" style="margin:-2px 0 10px"><label class="muted">Bridge gaps up to</label><select data-o="gap">${[[25,"25 m (exact joins)"],[100,"100 m"],[250,"250 m"],[1000,"1 km"]].map(([v,l])=>`<option value="${v}" ${(o.gap||25)===v?"selected":""}>${l}</option>`).join("")}</select></div>
    <div class="nm"><input placeholder="Name this run, e.g. North Line" value="${esc(curName)}"><button class="btn sm">Name ${run.length} line${run.length===1?"":"s"}</button></div>
    <div class="grid">
      <span>Segments</span><span>${run.length.toLocaleString()}${run.length>=5000?" (stopped at 5,000)":""}</span>
      <span>Total length</span><span>${S.km.toLocaleString(undefined,{maximumFractionDigits:1})} km</span>
      <span>Diameter</span><span>${[...S.ods.keys()].sort((a,b)=>b-a).map(d=>`${d} mm`).join(", ")||"—"}</span>
      <span>Substance</span><span>${esc([...S.subs.keys()].join(", ")||"—")}</span>
    </div>
    <div class="lbl">Licences in this run</div>
    <div class="chips">${[...S.lics.entries()].sort((a,b)=>b[1]-a[1]).slice(0,12).map(([l,n])=>`<span class="click" data-lic="${esc(l)}">${esc(l)} · ${n}</span>`).join("")}</div>
    ${S.facs.size?`<div class="lbl">Named facilities along it (≈)</div><div class="chips">${[...S.facs.values()].sort((a,b)=>b.n-a.n).slice(0,10).map(x=>`<span class="click" data-fi="${x.f.fi}" title="${esc(facTip(x.f))}">${esc(x.f.name)}</span>`).join("")}</div>`:""}
    <div class="lbl">Why the run stops</div><div class="why"></div>
    <div class="kpwrap"></div>
    <div class="acts"><button class="btn ghost sm" data-a="br">${br.length?`Show ${br.length} connected branch${br.length===1?"":"es"}`:"No other lines connect"}</button><button class="btn ghost sm" data-a="copy">Copy table</button></div>
    <div class="warn">Joins are found where line ends sit within ${IDX.G.tol} m of each other in AER's mapping. That's a strong hint, not proof of a physical connection. Mid-line tie-ins are less certain (parallel lines in a shared corridor can look joined).</div>`;
  card.querySelectorAll("[data-o]").forEach(el=>el.onchange=()=>{traceOpts={...traceOpts,[el.dataset.o]:el.tagName==="SELECT"?+el.value:el.checked}; store.set("pipelines.trace",traceOpts); showRun(start);});
  { const W=whyStops(start,run,o), el=card.querySelector(".why");
    el.innerHTML=W.length?W.slice(0,5).map((g,k)=>`<a data-w="${k}"><span>${esc(g.why)}</span><small>${g.ids.length} line${g.ids.length===1?"":"s"} · untick “${g.hint}”</small></a>`).join("")
      :`<div class="muted" style="font-size:12.5px">${run.length>=5000?"Stopped at the 5,000-segment limit. Tighten the settings.":`No other AER line ends within ${o.gap||25} m of this run's ends.${(o.gap||25)<1000?" Try a larger gap.":""} The pipeline may continue outside AER data (e.g. a federally regulated section) or into the middle of another line (tick “Include mid-line tie-ins”).`}</div>`;
    el.querySelectorAll("[data-w]").forEach(a=>a.onclick=()=>{ const g=W[+a.dataset.w]; const on=a.classList.toggle("on"); el.querySelectorAll("[data-w]").forEach(x=>{if(x!==a) x.classList.remove("on");}); setBranches(on?selKeys(keysOf(g.ids)):NONE); if(on) fit(bboxOf([...run,...g.ids]),15); }); }
  const inp=card.querySelector(".nm input"), save=()=>{ setLineNames(run,inp.value); showRun(start); };
  card.querySelector(".nm button").onclick=save; inp.onkeydown=e=>{if(e.key==="Enter") save();};
  card.querySelectorAll("[data-lic]").forEach(el=>el.onclick=()=>openLicence(el.dataset.lic));
  card.querySelectorAll("[data-fi]").forEach(el=>el.onclick=()=>goFacility(+el.dataset.fi));
  const bb=card.querySelector('[data-a="br"]'); let brOn=false;
  if(!br.length) bb.disabled=true;
  bb.onclick=()=>{ brOn=!brOn; setBranches(brOn?selKeys(keysOf(br).slice(0,3000)):NONE); bb.textContent=brOn?`Hide ${br.length} branch${br.length===1?"":"es"}`:`Show ${br.length} connected branch${br.length===1?"":"es"}`; if(brOn) fit(bboxOf([...run,...br]),15); };
  card.querySelector('[data-a="copy"]').onclick=e=>copyTable(run,e.target);
  showHits(curName?`${curName}`:`Connected run from ${startKey}`,`${curName?`From ${startKey} · `:""}${IDX.ops[s.op[start]]} · ${run.length} segment${run.length===1?"":"s"} · ${S.km.toLocaleString(undefined,{maximumFractionDigits:1})} km`,run.map(i=>({i,f:false,t:false})),null,card);
  kpSection(card.querySelector(".kpwrap"),run,start,curName||startKey,{gap:o.gap||25});
  setChip("sel",`Run from ${startKey}`,()=>{setSelection(NONE);setBranches(NONE);});
}
function showNamed(name){
  resetGo();
  const keys=namedGroups().get(name)||[], ids=idsForKeys(keys);
  if(!ids.length){ setChip("place",`“${name}” isn't in the current data`,()=>{}); return; }
  setSelection(selKeys(keysOf(ids).slice(0,3000))); fit(bboxOf(ids),15);
  const S=summaryChips(ids);
  const card=document.createElement("div"); card.className="lc";
  card.innerHTML=`<div class="nm"><input value="${esc(name)}"><button class="btn sm">Rename</button><button class="btn ghost sm" data-a="del">Remove name</button></div>
    <div class="grid"><span>Lines</span><span>${ids.length.toLocaleString()}</span><span>Total length</span><span>${S.km.toLocaleString(undefined,{maximumFractionDigits:1})} km</span>
    <span>Licences</span><span>${[...S.lics.keys()].slice(0,8).join(", ")}${S.lics.size>8?"…":""}</span></div>
    <div class="kpwrap"></div>
    <div class="acts"><button class="btn ghost sm" data-a="copy">Copy table</button></div>`;
  const inp=card.querySelector(".nm input");
  card.querySelector(".nm .btn:not(.ghost)").onclick=()=>{ const nn=inp.value.trim(); for(const k of keys){ if(nn) NAMES[k]=nn; else delete NAMES[k]; } store.set("pipelines.names",NAMES); renderNames(); if(nn) showNamed(nn); else resetGo(); };
  const del=card.querySelector('[data-a="del"]'); del.onclick=()=>{ if(!del.dataset.armed){del.dataset.armed=1;del.textContent="Click again to remove";return;} for(const k of keys) delete NAMES[k]; store.set("pipelines.names",NAMES); renderNames(); resetGo(); };
  card.querySelector('[data-a="copy"]').onclick=e=>copyTable(ids,e.target);
  showHits(name,`${ids.length} line${ids.length===1?"":"s"} · ${S.km.toLocaleString(undefined,{maximumFractionDigits:1})} km · your name`,ids.map(i=>({i,f:false,t:false})),null,card);
  if(IDX.G) kpSection(card.querySelector(".kpwrap"),ids,ids[0],name,{gap:1000});
  setChip("sel",name,()=>setSelection(NONE));
}
function copyTable(ids,btn){
  const s=IDX.seg, v3=hasV3();
  const head="Licence-line\tName\tOperator\tStatus\tSubstance\tOD mm\tLength km\tFrom\tFrom LSD\tTo\tTo LSD\tLicensed";
  const rows=ids.map(i=>{const a=v3?endInfo(i,0):{loc:s.from[i]}, b=v3?endInfo(i,1):{loc:s.to[i]};
    return [`${s.lic[i]}-${s.line[i]}`,segName(i),IDX.ops[s.op[i]],IDX.stCodes[s.st[i]],IDX.subCodes[s.sub[i]],s.od[i]??"",segLen(i)||"",v3?endShort(a):"",a.loc,v3?endShort(b):"",b.loc,v3?fmtDate(s.app[i]):""].join("\t");});
  navigator.clipboard.writeText([head,...rows].join("\n")).then(()=>btn.textContent="Copied ✓",()=>btn.textContent="Copy failed");
}
function showLicenceCard(lic){
  const s=IDX.seg, ids=IDX.byLic.get(licKey(lic))||[], r=IDX.lic[IDX.licIdx.get(lic)];
  const op=r?IDX.ops[r[1]]:"", name=nameOf(lic), v3=hasV3();
  let km=0; const kmSt={}, subs={}, flds={}, facs=new Map(), origs=new Map(); let app0=0,app1=0,ly=0;
  for(const i of ids){
    const L=segLen(i); km+=L; const st=IDX.stCodes[s.st[i]]; kmSt[st]=(kmSt[st]||0)+L;
    const sb=IDX.subCodes[s.sub[i]]; if(sb) subs[sb]=(subs[sb]||0)+1;
    if(v3){
      const fc=IDX.codes.fld[s.fc[i]]; if(fc) flds[fc]=(flds[fc]||0)+1;
      const a=s.app[i]; if(a){app0=app0?Math.min(app0,a):a; app1=Math.max(app1,a);} ly=Math.max(ly,s.ly[i]||0);
      for(const side of [0,1]){const e=endInfo(i,side); if(e.fac&&e.fac.named){const x=facs.get(e.fac.fi)||{n:0,f:e.fac}; x.n++; facs.set(e.fac.fi,x);}}
      const o=s.orig&&s.orig[i]; if(o){const ol=o.split("-")[0]; if(licKey(ol)!==licKey(lic)) origs.set(ol,(origs.get(ol)||0)+1);}
    }
  }
  const pct=v=>km?100*v/km:0, top=(o,n)=>Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,n);
  const card=document.createElement("div"); card.className="lc";
  card.innerHTML=`
    <div class="nm"><input placeholder="Name this pipeline, e.g. Athabasca Pipeline" value="${esc(name==="—"?"":name)}"><button class="btn sm">${name?"Rename":"Save name"}</button></div>
    <div class="grid">
      <span>Lines</span><span>${ids.length.toLocaleString()}</span>
      <span>Total length</span><span>${km.toLocaleString(undefined,{maximumFractionDigits:1})} km</span>
      ${v3?`<span>Licensed</span><span>${app0?(app0===app1?fmtDate(app0):`${fmtDate(app0)} to ${fmtDate(app1)}`):"—"}</span>
      <span>Field centre</span><span>${esc(top(flds,3).map(x=>x[0]).join(", ")||"—")}</span>
      <span>Last activity year</span><span>${ly||"—"}</span>`:""}
    </div>
    <div class="lbl">Length by status</div>
    <div class="bar">${Object.keys(STATUS_COL).filter(k=>kmSt[k]).map(k=>`<i style="width:${pct(kmSt[k])}%;background:${STATUS_COL[k]}"></i>`).join("")}</div>
    <div class="legend">${Object.keys(STATUS_COL).filter(k=>kmSt[k]).map(k=>`<span><i style="background:${STATUS_COL[k]}"></i>${k} ${kmSt[k].toLocaleString(undefined,{maximumFractionDigits:1})} km</span>`).join("")}</div>
    <div class="lbl">Substances</div>
    <div class="chips">${top(subs,8).map(([k,n])=>`<span>${esc(k)} · ${n}</span>`).join("")||"<span>—</span>"}</div>
    ${v3&&facs.size?`<div class="lbl">Connects to (named facilities ≈)</div><div class="chips">${[...facs.values()].sort((a,b)=>b.n-a.n).slice(0,10).map(x=>`<span class="click" data-fi="${x.f.fi}" title="${esc(facTip(x.f))}">${esc(x.f.name)}</span>`).join("")}</div>`:""}
    ${v3&&origs.size?`<div class="lbl">Lines originally licensed under</div><div class="chips">${[...origs.entries()].sort((a,b)=>b[1]-a[1]).slice(0,10).map(([l,n])=>`<span class="click" data-lic="${esc(l)}">${esc(l)} · ${n} line${n>1?"s":""}</span>`).join("")}</div>`:""}
    <div class="acts"><button class="btn ghost sm" data-a="map">Show on map</button><button class="btn ghost sm" data-a="copy">Copy table</button></div>`;
  const inp=card.querySelector(".nm input");
  const save=()=>{setName(lic,inp.value); showLicenceCard(lic);};
  card.querySelector(".nm button").onclick=save; inp.onkeydown=e=>{if(e.key==="Enter") save();};
  card.querySelectorAll("[data-fi]").forEach(el=>el.onclick=()=>goFacility(+el.dataset.fi));
  card.querySelectorAll("[data-lic]").forEach(el=>el.onclick=()=>openLicence(el.dataset.lic));
  card.querySelector('[data-a="map"]').onclick=()=>{ if(r){setSelection(["==",["get","lic"],r[0]]); fit([r[2],r[3],r[4],r[5]],14);} };
  card.querySelector('[data-a="copy"]').onclick=e=>{
    const head="Licence-line\tName\tOperator\tStatus\tSubstance\tOD mm\tLength km\tFrom\tFrom LSD\tTo\tTo LSD\tLicensed";
    const rows=ids.map(i=>{const a=v3?endInfo(i,0):{label:"",loc:s.from[i]}, b=v3?endInfo(i,1):{label:"",loc:s.to[i]};
      return [`${s.lic[i]}-${s.line[i]}`,name,IDX.ops[s.op[i]],IDX.stCodes[s.st[i]],IDX.subCodes[s.sub[i]],s.od[i]??"",segLen(i)||"",v3?endShort(a):"",a.loc,v3?endShort(b):"",b.loc,v3?fmtDate(s.app[i]):""].join("\t");});
    navigator.clipboard.writeText([head,...rows].join("\n")).then(()=>e.target.textContent="Copied ✓",()=>e.target.textContent="Copy failed");
  };
  showHits(name||`Licence ${lic}`,`${name?`Licence ${lic} · `:""}${op} · ${ids.length} line${ids.length===1?"":"s"}`,ids.map(i=>({i,f:false,t:false})),null,card);
}
function setOperator(i){
  clearPlace(); hideHits();
  setOpFilter([IDX.ops[i]],IDX.ops[i],true);
}
function goPoint(ll,label){
  resetGo();
  const e=document.createElement("div"); e.className="pin";
  pin=new maplibregl.Marker({element:e,anchor:"bottom-left",offset:[-2,2]}).setLngLat(ll).addTo(map);
  map.flyTo({center:ll,zoom:Math.max(map.getZoom(),14),duration:900});
  const k=DLS.fromLL(ll[0],ll[1]);
  pointPopup=new maplibregl.Popup({offset:18,maxWidth:"300px",focusAfterOpen:false}).setLngLat(ll).setHTML(`<div class="pp"><h3>${esc(label)}</h3><table><tr><td>Lat, long</td><td>${ll[1].toFixed(5)}, ${ll[0].toFixed(5)}</td></tr>${k?`<tr><td>≈ LSD</td><td>${DLS.label(k)}</td></tr>`:""}</table><div class="btns"><button class="btn sm" data-gd="1">Ground disturbance check here</button><button class="btn ghost sm copy" data-copy="${ll[1].toFixed(6)}, ${ll[0].toFixed(6)}">Copy coordinates</button></div></div>`).addTo(map);
  wireCopy();
  pointPopup.getElement().querySelector("[data-gd]").onclick=()=>gdFromPoint(ll,label);
  setChip("place",label,clearPlace);
}
function goDLS(k){
  resetGo();
  const ring=DLS.polygon(k);
  if(ring){
    map.getSource("dls").setData({type:"Feature",geometry:{type:"Polygon",coordinates:[ring]}});
    const xs=ring.map(p=>p[0]), ys=ring.map(p=>p[1]);
    const bb=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
    const e=document.createElement("div"); e.className="dlslabel"; e.textContent=`≈ ${DLS.label(k)}`;
    dlsLabel=new maplibregl.Marker({element:e,anchor:"bottom"}).setLngLat([(bb[0]+bb[2])/2,bb[3]]).addTo(map);
    let fb=bb;
    const m=IDX&&IDX.seg?matchDLS(k):[];
    if(m.length&&m.length<=400){ for(const h of m){const s=IDX.seg.bb,i=h.i; fb=[Math.min(fb[0],s[4*i]/1e4),Math.min(fb[1],s[4*i+1]/1e4),Math.max(fb[2],s[4*i+2]/1e4),Math.max(fb[3],s[4*i+3]/1e4)];}
      // don't zoom out to a long line's far end: cap the view at ~3x the DLS box
      const w=bb[2]-bb[0],h=bb[3]-bb[1]; fb=[Math.max(fb[0],bb[0]-w),Math.max(fb[1],bb[1]-h),Math.min(fb[2],bb[2]+w),Math.min(fb[3],bb[3]+h)]; }
    fit(fb,{lsd:15,qtr:14,sec:13.5,twp:11.5}[k.kind]);
    if(IDX&&IDX.seg){
      const what={lsd:"LSD",qtr:"Quarter section",sec:"Section",twp:"Township"}[k.kind];
      setSelection(selKeys(m.slice(0,3000).map(h=>`${IDX.seg.lic[h.i]}-${IDX.seg.line[h.i]}`)));
      const pre=document.createElement("div"); pre.className="lc"; pre.innerHTML=`<button class="btn ghost sm" style="width:100%">Ground disturbance check for this ${what.toLowerCase()} (+30 m)</button>`;
      pre.querySelector("button").onclick=()=>gdFromDLS(k);
      showHits(`${what} ${DLS.label(k)}`,`${m.length.toLocaleString()} line${m.length===1?"":"s"} start or end here · outline is approximate`,m,k,pre);
    }
    setChip("place",`≈ ${DLS.label(k)}`,()=>{clearPlace();setSelection(NONE);hideHits();});
  }
}
/* ---- results list ---- */
function hideHits(){hitsEl.classList.remove("on");hitsEl.innerHTML=""; kpClear(); const r=$("kpread"); if(r) r.style.display="none";}
function renderHitRows(listEl,list,empty){
  const MAX=300; listEl.innerHTML="";
  const rows=list.slice(0,MAX).map(h=>({...segRow(h.i),fm:h.f,tm:h.t,dd:h.d,ex:h.extra}));
  if(list.some(h=>h.d!=null)) rows.sort((a,b)=>a.dd-b.dd);
  else rows.sort((a,b)=>(INACTIVE.includes(a.st)-INACTIVE.includes(b.st))||a.lic.localeCompare(b.lic,undefined,{numeric:true})||a.line.localeCompare(b.line,undefined,{numeric:true}));
  if(!rows.length) listEl.innerHTML=empty===" "?"":`<div class="hitmore">${esc(empty||"No AER pipeline starts or ends here. Lines may still cross it. Use the ground disturbance check below to find every line within 30 m.")}</div>`;
  for(const r of rows){
    const d=document.createElement("div"); d.className="hit";
    const fr=r.fm?`<mark>${esc(r.from)}</mark>`:esc(r.from), to=r.tm?`<mark>${esc(r.to)}</mark>`:esc(r.to);
    const nm=nameOf(r.lic,r.line)?` <span class="ntag">${esc(nameOf(r.lic,r.line))}</span>`:"";
    if(hasV3()){
      const a=endInfo(r.i,0), b=endInfo(r.i,1);
      const side=(e,locHtml,hl)=>`${hl&&e.fac?`<mark>${esc(endShort(e))}</mark>`:esc(endShort(e))} ${locHtml}`;
      d.innerHTML=`<span class="dot" style="background:${STATUS_COL[r.st]||"#999"}"></span><div class="a">${esc(segKey(r))}${nm} <span>· ${esc(r.op)}</span></div><div class="b">${r.ex?`<b class="dist">${esc(r.ex)}</b> · `:""}${esc(r.st)} · ${esc(r.sub||"—")}${r.od?` · ${r.od} mm`:""}${segLen(r.i)?` · ${segLen(r.i)} km`:""}</div><div class="c">${side(a,fr,r.fm)} → ${side(b,to,r.tm)}</div>`;
    } else
    d.innerHTML=`<span class="dot" style="background:${STATUS_COL[r.st]||"#999"}"></span><div class="a">${esc(segKey(r))}${nm} <span>· ${esc(r.op)}</span></div><div class="b">${r.ex?`<b class="dist">${esc(r.ex)}</b> · `:""}${esc(r.st)} · ${esc(r.sub||"—")}${r.od?` · ${r.od} mm`:""} · ${fr} → ${to}</div>`;
    d.onclick=()=>{ listEl.querySelectorAll(".hit").forEach(x=>x.classList.toggle("on",x===d)); setSelection(["all",["==",["get","lic"],r.lic],["==",["get","line"],r.line]]); afterMove(()=>showSegPopupByKey(r)); fit(r.bb,15); };
    listEl.appendChild(d);
  }
  if(list.length>MAX){const m=document.createElement("div");m.className="hitmore";m.textContent=`Showing ${MAX} of ${list.length.toLocaleString()}. All of them are highlighted on the map.`;listEl.appendChild(m);}
}
function showHits(title,meta,list,k,pre,empty){
  kpClear(); const kr=$("kpread"); if(kr) kr.style.display="none";
  hitsEl.innerHTML=`<div class="hitcard"><header><div class="h"><div class="k">${esc(title)}</div><div class="m">${esc(meta)}</div></div><button class="x" title="Close">×</button></header><div class="hitlist"></div></div>`;
  const listEl=hitsEl.querySelector(".hitlist");
  if(pre) hitsEl.querySelector(".hitcard header").after(pre);
  renderHitRows(listEl,list,empty);
  hitsEl.querySelector(".x").onclick=()=>{hideHits(); setSelection(NONE); clearPlace(); gdClearMap(); GD.result=null; routeClear(); for(const c of ["place","sel","gd"]) if(chips[c]){chips[c].remove();delete chips[c];}};
  hitsEl.classList.add("on");
}
const chips={};
function setChip(k,txt,onClear){
  if(chips[k]) chips[k].remove();
  const c=document.createElement("div"); c.className="chip"; c.innerHTML=`<span></span><button title="Clear">×</button>`;
  c.firstChild.textContent=txt;
  c.querySelector("button").onclick=()=>{onClear();c.remove();delete chips[k];};
  $("chips").appendChild(c); chips[k]=c;
}

/* ================= Identify ================= */
const LAYERS=["pl-active","pl-inactive"];
function hitsAt(pt){
  if(!map.getLayer("pl-active")) return [];
  const f=map.queryRenderedFeatures([[pt.x-5,pt.y-5],[pt.x+5,pt.y+5]],{layers:LAYERS});
  const seen=new Set(), out=[];
  for(const x of f){const k=x.properties.lic+"-"+x.properties.line; if(!seen.has(k)){seen.add(k);out.push(x);}}
  return out;
}
const sameLine=p=>["all",["==",["get","lic"],p.lic],["==",["get","line"],p.line]];
map.on("mousemove",e=>{
  if(GD.drawing){ map.getCanvas().style.cursor="crosshair"; return; }
  const h=hitsAt(e.point);
  map.getCanvas().style.cursor=(h.length||userHitsAt(e.point).length)?"pointer":"";
  if(map.getLayer("pl-hover")) map.setFilter("pl-hover",h.length?sameLine(h[0].properties):NONE);
});
let popup=null;
const num=(v,u,d=1)=>v!=null&&v!==""?`${(+v).toLocaleString(undefined,{maximumFractionDigits:d})} ${u}`:"—";
function popupHTML(list,i,ll){
  const p=list[i].properties;
  const si=IDX&&IDX.keyIdx?IDX.keyIdx.get(`${p.lic}-${p.line}`):undefined;
  if(si!=null&&hasV3()) return popupHTMLv3(list,i,ll,si);
  let h=`<div class="pp"><h3>${esc(p.lic)}-${esc(p.line)}</h3><table>
   <tr><td>Operator</td><td>${esc(p.co)}</td></tr>
   <tr><td>Status</td><td><span style="color:${STATUS_COL[p.st]||"inherit"}">●</span> ${esc(p.st)}</td></tr>
   <tr><td>Substance</td><td>${esc(p.sub)}</td></tr>
   <tr><td>Outside dia.</td><td>${num(p.od,"mm")}</td></tr>
   <tr><td>Material</td><td>${esc(p.mat)}</td></tr>
   <tr><td>MAOP</td><td>${num(p.maop,"kPa",0)}</td></tr>
   <tr><td>H₂S</td><td>${num(p.h2s,"mol/kmol",2)}</td></tr>
   <tr><td>Length</td><td>${num(p.len,"km",2)}</td></tr>
   <tr><td>From</td><td>${esc(p.from)}</td></tr>
   <tr><td>To</td><td>${esc(p.to)}</td></tr>
   <tr><td>Segment ID</td><td>${esc(p.id)}</td></tr></table>`;
  if(list.length>1){
    h+=`<div class="more">${list.length} lines here:`;
    list.forEach((x,j)=>{ if(j!==i) h+=`<a data-j="${j}">${esc(x.properties.lic)}-${esc(x.properties.line)} · ${esc(x.properties.st)} · ${esc(x.properties.sub)}</a>`; });
    h+=`</div>`;
  }
  return h+`<button class="btn ghost sm copy" data-copy="${esc(`${p.lic}-${p.line}\t${p.co}\t${p.st}\t${p.sub}\t${p.od??""} mm\t${p.from??""}\t${p.to??""}\t${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}`)}">Copy details</button></div>`;
}
function popupHTMLv3(list,i,ll,si){
  const p=list[i].properties, s=IDX.seg, C=IDX.codes, name=nameOf(p.lic,p.line);
  const a=endInfo(si,0), b=endInfo(si,1);
  const endRow=(lbl,e)=>`<tr><td>${lbl}</td><td><a class="goend" data-side="${lbl==="To"?1:0}" data-si="${si}" title="Zoom to this end">${esc(e.label)} · ${esc(e.loc)}</a>${e.fac?`<div class="fac">${esc(e.fac.named?e.fac.name:e.fac.sub)} <span class="approx" title="${esc(facTip(e.fac))}">≈</span></div>`:""}</td></tr>`;
  const sub2=C.sub2[s.sub2[si]], env=C.env[s.env[si]], cls=C.cls[s.cls[si]], grd=C.grd[s.grd[si]], jt=C.jt[s.jt[si]], o=s.orig&&s.orig[si];
  const pipe=[p.od?`${p.od} mm`:"", s.wt[si]?`× ${s.wt[si]} mm wall`:"", p.mat||"", grd&&grd!=="0"?`grade ${grd}`:""].filter(Boolean).join(" ");
  let h=`<div class="pp"><h3>${name?esc(name):`${esc(p.lic)}-${esc(p.line)}`}</h3>${name?`<div class="sub">${esc(p.lic)}-${esc(p.line)}</div>`:""}
   <div class="desc">${esc(describe(si))}</div><table>
   ${kpRowFor(ll)}
   <tr><td>Operator</td><td>${esc(p.co)}</td></tr>
   <tr><td>Status</td><td><span style="color:${STATUS_COL[p.st]||"inherit"}">●</span> ${esc(p.st)}</td></tr>
   <tr><td>Substance</td><td>${esc(p.sub)}${sub2?` + ${esc(sub2)}`:""}</td></tr>
   <tr><td>Pipe</td><td>${esc(pipe||"—")}</td></tr>
   ${jt?`<tr><td>Joints</td><td>${esc(jt)}</td></tr>`:""}
   <tr><td>MAOP</td><td>${num(p.maop,"kPa",0)}</td></tr>
   <tr><td>H₂S</td><td>${num(p.h2s,"mol/kmol",2)}</td></tr>
   <tr><td>Length</td><td>${num(p.len,"km",2)}</td></tr>
   ${endRow("From",a)}${endRow("To",b)}
   <tr><td>Field centre</td><td>${esc(C.fld[s.fc[si]]||"—")}</td></tr>
   <tr><td>Licensed</td><td>${fmtDate(s.app[si])}${s.ly[si]?` · last activity ${s.ly[si]}`:""}</td></tr>
   ${env?`<tr><td>Crossing</td><td>${esc(env)}</td></tr>`:""}
   ${cls?`<tr><td>Class location</td><td>${esc(cls)}</td></tr>`:""}
   ${s.hdd[si]?`<tr><td>HDD</td><td>Yes</td></tr>`:""}
   ${o?`<tr><td>Originally</td><td>${esc(o)}</td></tr>`:""}
   <tr><td>Segment ID</td><td>${esc(p.id)}</td></tr></table>`;
  if(a.fac||b.fac) h+=`<div class="fnote">≈ facility matched by location to AER's facility list. Hover ≈ for distance.</div>`;
  if(list.length>1){
    h+=`<div class="more">${list.length} lines here:`;
    list.forEach((x,j)=>{ if(j!==i){const k=IDX.keyIdx.get(`${x.properties.lic}-${x.properties.line}`); h+=`<a data-j="${j}">${esc(x.properties.lic)}-${esc(x.properties.line)} · ${esc(x.properties.st)} · ${esc(k!=null?describe(k):x.properties.sub)}</a>`;} });
    h+=`</div>`;
  }
  const tsv=[`${p.lic}-${p.line}`,name,p.co,p.st,p.sub,p.od??"",describe(si),`${a.label} ${a.loc}`,`${b.label} ${b.loc}`,`${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}`].join("\t");
  return h+`<div class="btns">${IDX.G?`<button class="btn sm" data-trace="${si}">Trace connected</button>`:""}<button class="btn ghost sm" data-lic="${esc(p.lic)}">Licence card</button><button class="btn ghost sm copy" data-copy="${esc(tsv)}">Copy</button></div></div>`;
}
function wireCopy(){
  document.querySelectorAll(".maplibregl-popup .copy").forEach(cb=>cb.onclick=()=>navigator.clipboard.writeText(cb.dataset.copy).then(()=>cb.textContent="Copied ✓",()=>cb.textContent="Copy failed"));
}
function showPopup(list,i,lngLat){
  setSelection(sameLine(list[i].properties));
  if(popup) popup.remove();
  popup=new maplibregl.Popup({maxWidth:"360px",focusAfterOpen:false}).setLngLat(lngLat).setHTML(popupHTML(list,i,lngLat)).addTo(map);
  popup.getElement().querySelectorAll("a[data-j]").forEach(a=>a.onclick=()=>showPopup(list,+a.dataset.j,lngLat));
  popup.getElement().querySelectorAll(".goend").forEach(a=>a.onclick=()=>zoomToEnd(+a.dataset.si,+a.dataset.side));
  const tb=popup.getElement().querySelector("button[data-trace]"); if(tb) tb.onclick=()=>showRun(+tb.dataset.trace);
  const lb=popup.getElement().querySelector("button[data-lic]"); if(lb) lb.onclick=()=>{ const l=lb.dataset.lic; showLicenceCard(l); setChip("sel",`Licence ${l}`,()=>setSelection(NONE)); setSelection(["==",["get","lic"],l]); };
  wireCopy();
}
function showSegPopupByKey(r,center){
  // find the rendered feature for this line to show the full popup
  const f=map.queryRenderedFeatures({layers:LAYERS,filter:sameLine(r)});
  if(!f.length) return;
  const g=f[0].geometry, cs=g.type==="LineString"?g.coordinates:g.coordinates[0];
  const mid=cs[Math.floor(cs.length/2)];
  showPopup([f[0]],0,new maplibregl.LngLat(mid[0],mid[1]));
}
map.on("click",e=>{ if(gdCapture(e)) return; const h=hitsAt(e.point);
  if(h.length){ showPopup(h.slice(0,10),0,e.lngLat); const u=userHitsAt(e.point); if(u.length&&popup){ const f=u[0], L=ULAYERS.find(x=>x.id===f.properties.lid); const box=document.createElement("div"); box.className="ulnote"; box.innerHTML=`Your layer: <b>${esc(f.properties.name||L&&L.name||"")}</b> <a>open</a>`; box.querySelector("a").onclick=()=>showUserPopup(f,e.lngLat); const c=popup.getElement().querySelector(".pp"); if(c) c.prepend(box); } return; }
  const u=userHitsAt(e.point); if(u.length) showUserPopup(u[0],e.lngLat); });
loadData();
