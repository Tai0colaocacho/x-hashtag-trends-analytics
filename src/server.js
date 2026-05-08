'use strict';
const http = require('http');
const fs   = require('fs');
const path = require('path');
const { processStream } = require('./streamProcessor');

const PORT      = 3000;
const HTML_PATH = path.join(__dirname, '../public/index.html');

// Try multiple known locations for the CSV
const CSV_CANDIDATES = [
  '/mnt/user-data/uploads/sentiment140.csv',
  path.join(__dirname, '../data/sentiment140.csv'),
];
const getCsvPath = () => CSV_CANDIDATES.find(p => fs.existsSync(p)) || null;

let state = { status:'idle', progress:0, totalRows:1_600_000, results:null, error:null, startTime:null, latestCheckpoint:null };
const sseClients = new Set();

function broadcast(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) { try { res.write(msg); } catch {} }
}

http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  if (req.method==='OPTIONS') { res.writeHead(204); res.end(); return; }

  if (url==='/' || url==='/index.html') {
    try { res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}); res.end(fs.readFileSync(HTML_PATH,'utf8')); }
    catch { res.writeHead(500); res.end('Dashboard not found'); }
    return;
  }

  if (url==='/api/events') {
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Accel-Buffering':'no'});
    res.write(`event: connected\ndata: {}\n\n`);
    res.write(`event: status\ndata: ${JSON.stringify({status:state.status,progress:state.progress})}\n\n`);
    if (state.latestCheckpoint) res.write(`event: checkpoint\ndata: ${JSON.stringify(state.latestCheckpoint)}\n\n`);
    sseClients.add(res);
    req.on('close', ()=>sseClients.delete(res));
    return;
  }

  if (url==='/api/status') {
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({status:state.status,progress:state.progress,totalRows:state.totalRows,elapsed:state.startTime?Date.now()-state.startTime:0}));
    return;
  }

  if (url==='/api/results') {
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify(state.results||{error:'No results yet'}));
    return;
  }

  if (url==='/api/run' && req.method==='POST') {
    if (state.status==='running') { res.writeHead(409,{'Content-Type':'application/json'}); res.end(JSON.stringify({error:'Already running'})); return; }
    const csvPath = getCsvPath();
    if (!csvPath) { res.writeHead(404,{'Content-Type':'application/json'}); res.end(JSON.stringify({error:'sentiment140.csv not found'})); return; }

    state = {...state, status:'running', progress:0, results:null, error:null, startTime:Date.now()};
    broadcast('status',{status:'running',progress:0});
    res.writeHead(200,{'Content-Type':'application/json'}); res.end(JSON.stringify({ok:true}));

    processStream(csvPath,
      (cp) => {
        state.latestCheckpoint=cp; state.progress=cp.rowsProcessed;
        broadcast('checkpoint',cp);
        broadcast('status',{status:'running',progress:cp.rowsProcessed});
        const elapsed=((Date.now()-state.startTime)/1000).toFixed(1);
        console.log(`  ✓ ${cp.rowsProcessed.toLocaleString().padStart(9)} rows | tags:${cp.hashtagsTotal.toLocaleString().padStart(6)} | unique:${cp.uniqueHashtags} | err:${cp.avgRelError.toFixed(2)}% | ${elapsed}s`);
      },
      (rows) => { state.progress=rows; broadcast('progress',{rows,total:state.totalRows}); }
    ).then(results => {
      state.status='done'; state.results=results; state.progress=results.totalRowsProcessed;
      broadcast('done',results); broadcast('status',{status:'done',progress:results.totalRowsProcessed});
      console.log(`\n✅ Done in ${((Date.now()-state.startTime)/1000).toFixed(1)}s`);
      console.log(`   Rows: ${results.totalRowsProcessed.toLocaleString()}`);
      console.log(`   Hashtags: ${results.totalHashtagOccurrences.toLocaleString()}`);
      console.log(`   CMS Memory: ${results.cmsConfig?.memoryStats?.kb} KB`);
    }).catch(err => {
      state.status='error'; state.error=err.message;
      broadcast('error',{message:err.message}); console.error('❌',err);
    });
    return;
  }

  res.writeHead(404,{'Content-Type':'application/json'}); res.end(JSON.stringify({error:'Not found'}));
}).listen(PORT, () => {
  const csvPath = getCsvPath();
  console.log('\n🚀 Hashtag Trends — Count-Min Sketch · Sentiment140');
  console.log('═'.repeat(52));
  console.log(`   URL     : http://localhost:${PORT}`);
  console.log(`   CSV     : ${csvPath||'⚠️  NOT FOUND'}`);
  console.log(`   CMS     : ε=0.005, δ=0.01 → ~10.6 KB (max 1024 KB)`);
  console.log('═'.repeat(52)+'\n');
});
