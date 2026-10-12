// Durable Object usage per day (or per hour, last 7 days) from Cloudflare's GraphQL, with this PC's wrangler
// login (same as scripts/painel.js): rows written/read and requests against the free tier's 100k a day.
// Usage: node scripts/do-uso.js [day|hour]
const fs=require('fs'),os=require('os'),path=require('path'),{execSync}=require('child_process');
const web=path.join(__dirname,'..','web');
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
const who=execSync('npx wrangler whoami',{cwd:web,env,encoding:'utf8',shell:true,stdio:['ignore','pipe','ignore']});
const account=(who.match(/\b[0-9a-f]{32}\b/)||[])[0];
const cfg=[path.join(process.env.APPDATA||'','xdg.config','.wrangler','config','default.toml'),path.join(os.homedir(),'.wrangler','config','default.toml'),path.join(os.homedir(),'.config','.wrangler','config','default.toml')].find(f=>fs.existsSync(f));
const token=/oauth_token = "([^"]+)"/.exec(fs.readFileSync(cfg,'utf8'))[1];
const mode=process.argv[2]||'day';
const since=new Date(Date.now()-(mode==="day"?30:7)*86400000);
const q=mode==='day'
 ?`{viewer{accounts(filter:{accountTag:"${account}"}){g:durableObjectsPeriodicGroups(limit:100,filter:{date_geq:"${since.toISOString().slice(0,10)}"},orderBy:[date_ASC]){sum{rowsRead rowsWritten}dimensions{date}} r:durableObjectsInvocationsAdaptiveGroups(limit:100,filter:{date_geq:"${since.toISOString().slice(0,10)}"},orderBy:[date_ASC]){sum{requests}dimensions{date}}}}}`
 :`{viewer{accounts(filter:{accountTag:"${account}"}){g:durableObjectsPeriodicGroups(limit:1000,filter:{datetimeHour_geq:"${since.toISOString().slice(0,13)}:00:00Z"},orderBy:[datetimeHour_ASC]){sum{rowsWritten}dimensions{datetimeHour}} r:durableObjectsInvocationsAdaptiveGroups(limit:1000,filter:{datetimeHour_geq:"${since.toISOString().slice(0,13)}:00:00Z"},orderBy:[datetimeHour_ASC]){sum{requests}dimensions{datetimeHour}}}}}`;
fetch('https://api.cloudflare.com/client/v4/graphql',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({query:q})}).then(r=>r.json()).then(j=>{
 if(j.errors)return console.log(JSON.stringify(j.errors));
 const a=j.data.viewer.accounts[0];
 if(mode==='day'){const req=Object.fromEntries((a.r||[]).map(x=>[x.dimensions.date,x.sum.requests]));for(const x of a.g)console.log(x.dimensions.date,'escritas',x.sum.rowsWritten,'lidas',x.sum.rowsRead,'req',req[x.dimensions.date]||0);}
 else{const req=Object.fromEntries((a.r||[]).map(x=>[x.dimensions.datetimeHour,x.sum.requests]));for(const x of a.g)console.log(x.dimensions.datetimeHour.slice(5,13),'w',x.sum.rowsWritten,'req',req[x.dimensions.datetimeHour]||0);}
});
