"use strict";
/* The AER pipeline archive (PMTiles) is hosted once, in the Terraform repository, split into parts because
   GitHub Pages limits file size. SlopeWalk reads the same copy. Each read is an HTTP range request, so a
   visitor downloads only the search index and the map tiles they look at. */
class HostedArchive{
  constructor(key,parts,version,on){
    this.key=key; this.version=version; this.on=on||{}; this.parts=[]; let at=0;
    for(const p of parts){ this.parts.push({url:p.url,start:at,end:at+p.size}); at+=p.size; }
    this.total=at;
  }
  static async open(manifestUrl,on){
    const r=await fetch(manifestUrl,{cache:"no-cache",signal:AbortSignal.timeout(20000)});
    if(!r.ok) throw new Error(`the pipeline data isn't reachable (HTTP ${r.status})`);
    const m=await r.json();
    return new HostedArchive(manifestUrl,m.parts.map(p=>({url:new URL(p.url,manifestUrl).href,size:p.size})),m.sha256_16||String(m.total),on);
  }
  getKey(){ return this.key; }
  async getBytes(offset,length,signal){
    const big=length>1e6, key=`${this.version}:${offset}:${length}`;   // the search index: kept in the browser between visits
    if(big&&this.on.cacheGet){ const hit=await this.on.cacheGet(key); if(hit&&hit.byteLength===length) return {data:hit}; }
    const end=Math.min(offset+length,this.total), out=new Uint8Array(Math.max(0,end-offset)); let got=0;
    await Promise.all(this.parts.filter(p=>p.end>offset&&p.start<end).map(async p=>{
      const a=Math.max(offset,p.start)-p.start, b=Math.min(end,p.end)-p.start;
      for(let k=0;;k++){
        let mine=0;
        try{ await this.readInto(p.url,a,b,out,p.start+a-offset,signal,n=>{ mine+=n; got+=n; if(this.on.bytes) this.on.bytes(n); if(big&&this.on.progress) this.on.progress(got/length); }); return; }
        catch(e){ got-=mine; if(k>=2||(signal&&signal.aborted)) throw e; await new Promise(r=>setTimeout(r,400*(k+1))); }
      }
    }));
    if(big&&this.on.cacheSet) this.on.cacheSet(key,out.buffer.slice(0));
    return {data:out.buffer};
  }
  async readInto(url,a,b,out,at,signal,onBytes){
    // give up when nothing arrives for 25 s, not after a fixed total time: the index is 17 MB on a slow line
    const ac=new AbortController(); let timer; const arm=()=>{ clearTimeout(timer); timer=setTimeout(()=>ac.abort(new Error("the connection timed out")),25000); };
    const stop=()=>ac.abort(signal.reason); if(signal){ if(signal.aborted) stop(); else signal.addEventListener("abort",stop,{once:true}); }
    let reader=null;
    try{
      arm(); const r=await fetch(url,{headers:{Range:`bytes=${a}-${b-1}`},signal:ac.signal});
      if(r.status!==206&&r.status!==200) throw new Error(`HTTP ${r.status}`);
      const cr=r.headers.get("Content-Range"); if(r.status===206&&cr&&!cr.startsWith(`bytes ${a}-`)) throw new Error("unexpected range");
      let skip=r.status===200?a:0, n=0; reader=r.body.getReader();
      while(n<b-a){ const {value,done}=await reader.read(); if(done) break; arm();
        const from=Math.min(skip,value.length); skip-=from; const part=value.subarray(from,from+(b-a)-n);
        if(part.length){ out.set(part,at+n); n+=part.length; onBytes(part.length); } }
      if(n!==b-a) throw new Error("the download was cut short");
    } finally { clearTimeout(timer); if(signal) signal.removeEventListener("abort",stop); if(reader) reader.cancel().catch(()=>{}); }
  }
}
