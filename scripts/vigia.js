// New call reports since the last run (seen ids in the OS temp dir). Read-only. node scripts/vigia.js
const fs=require('fs'),path=require('path');const ROOT=require('path').join(__dirname,'..');
const key=fs.readFileSync(ROOT+'/scripts/.release-key','utf8').trim();const SEEN=require('path').join(require('os').tmpdir(),'bando-vigia.seen.json');
const seen=new Set(fs.existsSync(SEEN)?JSON.parse(fs.readFileSync(SEEN,'utf8')):[]);const first=!seen.size;
(async()=>{const j=await (await fetch('https://bando.ej061222.workers.dev/api/admin',{method:'POST',headers:{'x-release-key':key,'content-type':'application/json'},body:JSON.stringify({op:'reports',limit:200})})).json();
const names={};for(const r of j.reports)Object.assign(names,r.names||{});const nm=(id)=>names[id]||String(id).slice(0,6);
const fresh=j.reports.filter(r=>!seen.has(r.id)&&(!first||Date.now()-r.ts<3*3600e3)).reverse();
for(const r of fresh){const d=r.data||{};const vin=[];const gaps=[];
 for(const p of d.peers||[])for(const x of p.in||[]){if(x.kind==='video')vin.push(`${nm(x.uid||p.uid)}:${x.what}:${x.fps??'?'}fps fz${x.freezeMs??'-'}`);if(x.kind==='audio'&&x.gapMs!=null)gaps.push(`${nm(x.uid||p.uid)}:${x.gapMs}ms/${x.gaps}`);}
 console.log(`${new Date(r.ts).toLocaleTimeString('pt-BR')} ${r.trigger} ${r.user.name} v${d.ver} ${d.mode} n${d.n} cam:${d.cam?1:0} why:${JSON.stringify(d.why||{}).slice(0,110)}`);
 console.log(`   leak.me:${d.leak?.me?.pct??'-'}% out.r1s:${d.pcAudio?.out?.r1s??'-'} cpu:${d.pc?.cpu??'-'} av1:${JSON.stringify(d.pc?.av1??'-')} live:${JSON.stringify(d.live??'-').slice(0,80)} video_in:[${vin.join(' ')}] gaps:[${gaps.slice(0,6).join(' ')}]`);}
for(const r of j.reports)seen.add(r.id);fs.writeFileSync(SEEN,JSON.stringify([...seen]));
console.log(`-- ${fresh.length} novo(s); versões no total: ${JSON.stringify(j.reports.reduce((a,r)=>(a[r.data?.ver]=(a[r.data?.ver]||0)+1,a),{}))}`);})().catch(e=>console.log('erro',e.message));
