# 📊 Hashtag Trends — Count-Min Sketch · Sentiment140

> Đồ án cuối kỳ · Cơ sở dữ liệu phân tán  
> Topic: Quản lý dữ liệu luồng & Truy vấn Top-K phần tử phổ biến

---

## 📁 Cấu trúc dự án

```
hashtag-trends/
├── src/
│   ├── countMinSketch.js    # CMS implementation (pure JS, không dependency)
│   ├── streamProcessor.js   # Stream reader + checkpoint engine
│   └── server.js            # HTTP server + SSE (Server-Sent Events)
├── public/
│   └── index.html           # Dashboard UI (SVG charts, real-time)
├── package.json
└── README.md
```

> **Dataset**: đặt file `sentiment140.csv` (228 MB) vào thư mục `data/`  
> Server tự tìm theo thứ tự: `data/sentiment140.csv` → `/mnt/user-data/uploads/sentiment140.csv`

---

## 🚀 Cách chạy

```bash
# Đặt sentiment140.csv vào data/
cp /path/to/sentiment140.csv data/

# Khởi động server
node src/server.js

# Mở browser
# http://localhost:3000 → Click "Run Stream Analysis"
```

---

## 🗂️ Dataset — Sentiment140

| Thuộc tính | Giá trị |
|---|---|
| File | `sentiment140.csv` (228 MB) |
| Số dòng | 1,600,000 tweets |
| Encoding | latin-1 |
| Format CSV | `sentiment, id, date, query, user, text` |
| Hashtag occurrences | ~44,067 |
| Unique hashtags | ~12,091 |
| Mật độ hashtag | ~2.75% số dòng |
| Top hashtag | `#followfriday` (2,640 lần) |

Hashtag được **extract bằng regex** `#\w+` từ cột `text` — không có sẵn trong cột riêng.

---

## 🏗️ Kiến trúc hệ thống

```
sentiment140.csv (228 MB, 1.6M rows)
         │
         ▼  readline stream — latin-1, từng dòng
┌─────────────────────────────────────────────────────┐
│               Stream Processor                       │
│                                                      │
│  regex extract #hashtag từ cột text                  │
│         │                                            │
│         ▼                                            │
│  ┌──────────────────┐   ┌─────────────────────────┐ │
│  │ Count-Min Sketch │   │ Exact HashMap            │ │
│  │ ε=0.005, δ=0.01  │   │ (ground truth)           │ │
│  │ 10.6 KB — cố định│   │ ~726 KB — tuyến tính    │ │
│  └──────────────────┘   └─────────────────────────┘ │
│         │                         │                  │
│         └──── so sánh tại 9 checkpoint ─────────────┘│
│              (50k→200k→400k→600k→800k→1M→1.2M→1.4M→1.6M rows)
└─────────────────────────────────────────────────────┘
         │
         ▼ Server-Sent Events (SSE)
┌─────────────────┐
│  Dashboard UI   │  real-time charts, error analysis
│  localhost:3000 │
└─────────────────┘
```

---

## 🔧 Count-Min Sketch — Lý thuyết

### Cấu trúc dữ liệu

Ma trận **d × w** số nguyên (Int32Array):

| Tham số | Công thức | Giá trị (ε=0.005, δ=0.01) |
|---------|-----------|--------------------------|
| Width w | `⌈e/ε⌉`   | 544 columns |
| Depth d | `⌈ln(1/δ)⌉` | 5 rows (hash functions) |
| Bộ nhớ  | `d × w × 4 bytes` | **10.63 KB** ✅ (giới hạn 1MB) |

### Đảm bảo toán học

```
P(f̂(x) - f(x) > ε·N) ≤ δ
```

- `f(x)` — tần suất thực (exact count từ HashMap)
- `f̂(x)` — ước tính từ CMS (approximate)
- CMS **chỉ overcount, không undercount** → đảm bảo upper bound
- Sai số tối đa lý thuyết: `ε × N_hashtags = 0.005 × 44,067 ≈ 220 occurrences`

### Hash function

```
h_i(key) = (Σ key[j] × a_i^j + b_i) mod w     (i = 0..4)
```

Polynomial rolling hash với 5 bộ hằng số nguyên tố `(a_i, b_i)` độc lập.

---

## 📊 Kết quả thực nghiệm

### Top-5 Heavy Hitters (full 1.6M rows)

| Rank | Hashtag | Exact Count | CMS Approx | Rel. Error |
|------|---------|-------------|------------|------------|
| 1 | `#followfriday` | 2,640 | ~2,670 | ~1.1% |
| 2 | `#fb` | 1,786 | ~1,805 | ~1.1% |
| 3 | `#ff` | 985 | ~1,011 | ~2.6% |
| 4 | `#squarespace` | 941 | ~967 | ~2.8% |
| 5 | `#1` | 519 | ~548 | ~5.6% |

**Top-5 accuracy: 100%** (thứ tự khớp hoàn toàn)  
**Avg relative error: ~2.6%** (lý thuyết đảm bảo < ε = 0.5% × N)

### So sánh bộ nhớ

| Cấu trúc | Bộ nhớ | Tăng theo N? |
|----------|--------|-------------|
| Count-Min Sketch | **10.63 KB** (cố định) | ❌ Không |
| Exact HashMap | ~726 KB (biến thiên) | ✅ O(unique tags) |
| Tiết kiệm | **~68×** | |

---

## 🔑 Tính chất Streaming & Distributed

### Streaming (dữ liệu luồng)
- Đọc từng dòng qua Node.js `readline` — **không load toàn bộ 228 MB vào RAM**
- Bộ nhớ CMS cố định 10.63 KB bất kể volume → phù hợp infinite stream
- Checkpoint tại 9 mốc để theo dõi sai số theo thời gian thực

### Distributed (phân tán)
CMS có tính chất **mergeable** — hai node xử lý partition khác nhau:

```
CMS_merged[i][j] = CMS_A[i][j] + CMS_B[i][j]   (element-wise add)
```

→ Mỗi node duy trì sketch local → định kỳ merge về coordinator  
→ **Không cần chia sẻ raw data**, đảm bảo privacy và giảm network traffic

---

## 🔌 API Endpoints

| Method | Path | Mô tả |
|--------|------|-------|
| `GET` | `/` | Dashboard UI |
| `POST` | `/api/run` | Bắt đầu xử lý stream |
| `GET` | `/api/status` | Trạng thái hiện tại |
| `GET` | `/api/events` | SSE real-time stream |
| `GET` | `/api/results` | Kết quả JSON đầy đủ |

---

*Pure Node.js · Zero external dependencies · Built-in modules only*
