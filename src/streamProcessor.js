/**
 * Stream Processor — Sentiment140 (Twitter real dataset)
 * =======================================================
 * Format CSV: sentiment,id,date,query,user,text
 * Encoding  : latin-1 (file chứa ký tự non-UTF8)
 * Hashtag   : extract bằng regex #\w+ từ cột text
 *
 * Checkpoints tại: 50k, 200k, 400k, 600k, 800k, 1M, 1.2M, 1.4M, 1.6M rows
 * (Đơn vị: số DÒNG đọc — hashtag occurrences ít hơn nhiều vì mật độ ~2.75%)
 */
'use strict';

const fs       = require('fs');
const CountMinSketch = require('./countMinSketch');

// Checkpoints theo số DÒNG đọc (rows processed)
const CHECKPOINTS = [50_000, 200_000, 400_000, 600_000, 800_000, 1_000_000, 1_200_000, 1_400_000, 1_600_000];
const TOP_K = 5;
const HASHTAG_RE = /#\w+/gi;

class ExactCounter {
  constructor() { this.map = new Map(); this.total = 0; }
  update(key)   { this.map.set(key, (this.map.get(key)||0)+1); this.total++; }
  query(key)    { return this.map.get(key)||0; }
  topK(K=5)     {
    return [...this.map.entries()]
      .sort((a,b)=>b[1]-a[1]).slice(0,K)
      .map(([hashtag,exactCount])=>({hashtag,exactCount}));
  }
  memoryEstimate() { return this.map.size * 60; } // ~60 bytes/entry
}

/**
 * Xử lý Sentiment140 CSV theo stream
 * @param {string}   csvPath
 * @param {function} onCheckpoint(cpData)
 * @param {function} onProgress(rows, totalRows)
 */
async function processStream(csvPath, onCheckpoint, onProgress) {
  const cms   = new CountMinSketch(0.005, 0.01); // ε=0.5% đủ cho dataset thực
  const exact = new ExactCounter();
  const seenHashtags = new Set();

  const results = {
    checkpoints: [],
    finalTopK_exact: [],
    finalTopK_approx: [],
    cmsConfig: null,
    totalRowsProcessed: 0,
    totalHashtagOccurrences: 0
  };

  const TOTAL_ROWS = 1_600_000;

  return new Promise((resolve, reject) => {
    // Dùng latin-1 encoding để xử lý đúng ký tự đặc biệt
    const fileStream = fs.createReadStream(csvPath);
    let buffer = '';
    let rowCount = 0;
    let cpIndex  = 0;
    let nextCP   = CHECKPOINTS[0];

    function processLine(line) {
      if (!line.trim()) return;
      rowCount++;

      // Parse CSV: 6 fields — text là field cuối
      // Dùng split với limit để giữ text nguyên cả dấu phẩy bên trong
      const idx = [];
      for (let i=0, c=0; i<line.length && c<5; i++) {
        if (line[i]===',') { idx.push(i); c++; }
      }
      if (idx.length < 5) return;
      const text = line.slice(idx[4]+1);

      // Extract hashtags
      const tags = text.match(HASHTAG_RE);
      if (tags) {
        for (const raw of tags) {
          const tag = raw.toLowerCase();
          cms.update(tag);
          exact.update(tag);
          seenHashtags.add(tag);
        }
      }

      // Checkpoint
      if (rowCount >= nextCP && cpIndex < CHECKPOINTS.length) {
        const exactTop   = exact.topK(TOP_K);
        const candidates = [...seenHashtags];
        const approxTop  = cms.topK(candidates, TOP_K);

        const errorAnalysis = exactTop.map(({hashtag:tag, exactCount}) => {
          const approx   = cms.query(tag);
          const absError = approx - exactCount;
          const relError = exactCount > 0 ? (absError/exactCount)*100 : 0;
          return { tag, exactCount, approxCount: approx, absError, relError: +relError.toFixed(4) };
        });

        const avgRelError = errorAnalysis.reduce((s,e)=>s+Math.abs(e.relError),0) / errorAnalysis.length;

        const cpData = {
          rowsProcessed : rowCount,
          hashtagsTotal : exact.total,
          uniqueHashtags: seenHashtags.size,
          exactTop,
          approxTop,
          errorAnalysis,
          avgRelError     : +avgRelError.toFixed(4),
          theoreticalError: cms.theoreticalErrorBound(),
          cmsMemoryKB     : parseFloat(cms.memoryStats().kb),
          exactMemoryKB   : parseFloat((exact.memoryEstimate()/1024).toFixed(2)),
          timestamp       : Date.now()
        };

        results.checkpoints.push(cpData);
        if (typeof onCheckpoint === 'function') onCheckpoint(cpData);

        cpIndex++;
        nextCP = CHECKPOINTS[cpIndex] || Infinity;
      }

      // Progress callback mỗi 50k dòng
      if (rowCount % 50_000 === 0 && typeof onProgress === 'function') {
        onProgress(rowCount, TOTAL_ROWS);
      }
    }

    fileStream.on('data', (chunk) => {
      // Decode latin-1 manually
      const str = Buffer.isBuffer(chunk)
        ? chunk.toString('latin1')
        : chunk;
      buffer += str;
      const lines = buffer.split('\n');
      buffer = lines.pop(); // keep incomplete last line
      for (const line of lines) processLine(line);
    });

    fileStream.on('end', () => {
      if (buffer.trim()) processLine(buffer);
      results.totalRowsProcessed     = rowCount;
      results.totalHashtagOccurrences = exact.total;
      results.finalTopK_exact        = exact.topK(TOP_K);
      results.finalTopK_approx       = cms.topK([...seenHashtags], TOP_K);
      results.cmsConfig              = cms.toJSON();
      results.exactUniqueCount       = exact.map.size;
      results.exactMemoryKB          = parseFloat((exact.memoryEstimate()/1024).toFixed(2));
      resolve(results);
    });

    fileStream.on('error', reject);
  });
}

module.exports = { processStream, ExactCounter };
