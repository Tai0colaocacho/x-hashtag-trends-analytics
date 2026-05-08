/**
 * Dataset Generator — Twitter Hashtags Stream
 * Tạo 120,000 dòng dữ liệu hashtag với phân phối Zipf (thực tế mạng xã hội)
 * Zipf law: tần suất của item hạng r ~ 1/r
 */

const fs = require('fs');
const path = require('path');

// ──────────────────────────────────────────
// Danh sách hashtags với nhóm chủ đề
// ──────────────────────────────────────────
const HASHTAGS = [
  // 🔥 Nhóm Hot (top heavy hitters — sẽ xuất hiện nhiều nhất)
  '#AI', '#MachineLearning', '#BigData', '#DataScience', '#Python',
  '#CloudComputing', '#DeepLearning', '#ChatGPT', '#TechNews', '#Coding',

  // 📊 Nhóm trung bình
  '#Blockchain', '#IoT', '#CyberSecurity', '#WebDev', '#JavaScript',
  '#DataEngineering', '#NLP', '#ComputerVision', '#MLOps', '#DevOps',
  '#OpenSource', '#Linux', '#Docker', '#Kubernetes', '#API',
  '#SQL', '#NoSQL', '#MongoDB', '#PostgreSQL', '#Redis',

  // 🌐 Nhóm thấp (long tail)
  '#NodeJS', '#ReactJS', '#VueJS', '#Angular', '#TypeScript',
  '#Go', '#Rust', '#Java', '#Scala', '#Spark',
  '#Hadoop', '#Kafka', '#Airflow', '#dbt', '#Tableau',
  '#PowerBI', '#Looker', '#Databricks', '#Snowflake', '#AWS',
  '#Azure', '#GCP', '#Serverless', '#Microservices', '#GraphQL',
  '#REST', '#gRPC', '#WebAssembly', '#EdgeComputing', '#Quantum',
  '#AR', '#VR', '#Metaverse', '#NFT', '#Web3',
  '#Fintech', '#HealthTech', '#EdTech', '#AgriTech', '#CleanTech',
  '#Robotics', '#Drones', '#SelfDriving', '#5G', '#NetworkSecurity',
  '#ZeroTrust', '#SIEM', '#SOAR', '#Compliance', '#GDPR',
  '#DataPrivacy', '#Ethics', '#BiasInAI', '#ExplainableAI', '#FairML',
  '#TinyML', '#FederatedLearning', '#ReinforcementLearning', '#GAN', '#Transformer',
  '#BERT', '#GPT', '#LLM', '#Prompt', '#FineTuning',
  '#DataLake', '#DataWarehouse', '#ETL', '#ELT', '#DataMesh',
  '#DataGovern', '#DataQuality', '#DataLineage', '#DataCatalog', '#Observability',
  '#SRE', '#SLA', '#IncidentResponse', '#PostMortem', '#Chaos',
  '#Testing', '#TDD', '#BDD', '#CI', '#CD',
  '#Agile', '#Scrum', '#Kanban', '#OKR', '#Startups',
];

// ──────────────────────────────────────────
// Zipf distribution generator
// ──────────────────────────────────────────
function buildZipfWeights(n, s = 1.1) {
  // P(rank r) ∝ 1 / r^s  →  phân phối đuôi dài thực tế
  const weights = [];
  let total = 0;
  for (let r = 1; r <= n; r++) {
    const w = 1 / Math.pow(r, s);
    weights.push(w);
    total += w;
  }
  // Normalize thành CDF
  const cdf = [];
  let cum = 0;
  for (const w of weights) {
    cum += w / total;
    cdf.push(cum);
  }
  return cdf;
}

function sampleZipf(cdf) {
  const r = Math.random();
  let lo = 0, hi = cdf.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cdf[mid] < r) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// ──────────────────────────────────────────
// Generate dataset
// ──────────────────────────────────────────
const TOTAL_ROWS = 120_000;
const OUTPUT_FILE = path.join(__dirname, 'twitter_hashtags.csv');

console.log('⏳ Đang tạo dataset...');
console.log(`   Số dòng   : ${TOTAL_ROWS.toLocaleString()}`);
console.log(`   Hashtags  : ${HASHTAGS.length} unique tags`);
console.log(`   Phân phối : Zipf (s=1.1) — mô phỏng mạng xã hội thực tế`);
console.log('');

const cdf = buildZipfWeights(HASHTAGS.length);

const stream = fs.createWriteStream(OUTPUT_FILE, { encoding: 'utf8' });
stream.write('tweet_id,timestamp,hashtag,user_id,retweet_count\n');

const startTime = Date.now();
const batchSize = 10_000;

// Tweet ID bắt đầu từ 1_700_000_000 (giả lập Twitter snowflake IDs)
let tweetBase = 1_700_000_000;

// Thống kê để verify
const exactCounts = {};

for (let i = 0; i < TOTAL_ROWS; i++) {
  const idx = sampleZipf(cdf);
  const hashtag = HASHTAGS[idx];

  // Thống kê chính xác
  exactCounts[hashtag] = (exactCounts[hashtag] || 0) + 1;

  // Giả lập timestamp (spread over 30 ngày gần đây)
  const msAgo = Math.floor(Math.random() * 30 * 24 * 3600 * 1000);
  const ts = new Date(Date.now() - msAgo).toISOString();

  const tweetId = tweetBase + i;
  const userId = `user_${Math.floor(Math.random() * 500_000)}`;
  const rt = Math.floor(Math.random() * 1000);

  stream.write(`${tweetId},${ts},${hashtag},${userId},${rt}\n`);

  if ((i + 1) % batchSize === 0) {
    const pct = (((i + 1) / TOTAL_ROWS) * 100).toFixed(0);
    process.stdout.write(`\r   Tiến độ: ${pct}% (${(i + 1).toLocaleString()} dòng)`);
  }
}

stream.end(() => {
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
  const fileSizeKB = (fs.statSync(OUTPUT_FILE).size / 1024).toFixed(1);

  console.log(`\n\n✅ Dataset đã tạo xong!`);
  console.log(`   File      : ${OUTPUT_FILE}`);
  console.log(`   Kích thước: ${fileSizeKB} KB`);
  console.log(`   Thời gian : ${elapsed}s`);

  // In Top-10 exact để verify
  const sorted = Object.entries(exactCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  console.log('\n📊 Top-10 chính xác (ground truth):');
  sorted.forEach(([tag, cnt], i) => {
    const bar = '█'.repeat(Math.floor(cnt / 500));
    console.log(`   ${String(i + 1).padStart(2)}. ${tag.padEnd(20)} ${String(cnt).padStart(6)} ${bar}`);
  });

  // Lưu ground truth để so sánh sau
  const groundTruth = Object.entries(exactCounts)
    .sort((a, b) => b[1] - a[1]);
  fs.writeFileSync(
    path.join(__dirname, 'ground_truth.json'),
    JSON.stringify({ total: TOTAL_ROWS, counts: groundTruth }, null, 2)
  );
  console.log('\n💾 Ground truth lưu tại: data/ground_truth.json');
});
