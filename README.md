# Top-K Heavy Hitters — Hashtag Trends với Count-Min Sketch

**Môn học:** Cơ sở dữ liệu phân tán  
**Chủ đề:** Quản lý dữ liệu luồng · Truy vấn phần tử phổ biến · Truy vấn Top-K  
**Thuật toán:** Count-Min Sketch (probabilistic data structure)  
**Dataset:** Sentiment140 — 1,600,000 tweets thực từ Twitter (2009)

---

## Cấu trúc dự án

```
hashtag-trends/
├── src/
│   ├── countMinSketch.js    # Cấu trúc dữ liệu CMS — lõi xác suất
│   ├── streamProcessor.js   # Đọc stream CSV, extract hashtag, checkpoint
│   └── server.js            # HTTP server + SSE real-time
├── public/
│   └── index.html           # Dashboard — biểu đồ sai số, Top-K, bộ nhớ
├── package.json
└── README.md
```

**Cách chạy:**

```bash
# Đặt dataset vào thư mục data/
cp /path/to/sentiment140.csv data/

# Khởi động
node src/server.js

# Mở trình duyệt → http://localhost:3000
# Nhấn "Run Stream Analysis"
```

---

## Dataset — Sentiment140

### Nguồn gốc

Sentiment140 là dataset nghiên cứu được tạo bởi Go, Bhayani và Huang (Stanford, 2009), thu thập từ Twitter API trong khoảng thời gian **tháng 4–6 năm 2009**. Dataset được dùng phổ biến cho bài toán phân tích cảm xúc (sentiment analysis) trên mạng xã hội.

Tải về tại: [https://www.kaggle.com/datasets/kazanova/sentiment140](https://www.kaggle.com/datasets/kazanova/sentiment140)

### Thông số kỹ thuật

| Thuộc tính | Giá trị |
|---|---|
| Kích thước file | 228 MB |
| Tổng số dòng | 1,600,000 |
| Encoding | **latin-1** (không phải UTF-8 — chứa ký tự đặc biệt) |
| Dấu phân cách | Dấu phẩy `,` |
| Phân phối nhãn | Cân bằng: 800,000 Negative + 800,000 Positive |
| Header | **Không có** — cột được đặt tên thủ công khi đọc |

### Cấu trúc các cột

```
"0","1467810369","Mon Apr 06 22:19:45 PDT 2009","NO_QUERY","_TheSpecialOne_","@switchfoot - Awww, that's a bummer."
  ^       ^                   ^                      ^              ^                        ^
  |       |                   |                      |              |                        |
[0]    [1]                 [2]                    [3]           [4]                      [5]
sentiment  tweet_id           date                 query         username               text
```

| Cột | Tên | Kiểu | Mô tả |
|-----|-----|------|-------|
| `[0]` | `sentiment` | int | Nhãn cảm xúc: `0` = Negative, `4` = Positive |
| `[1]` | `tweet_id` | int | ID duy nhất của tweet (Twitter Snowflake ID) |
| `[2]` | `date` | string | Thời gian đăng theo múi giờ PDT, vd: `Mon Apr 06 22:19:45 PDT 2009` |
| `[3]` | `query` | string | Từ khoá tìm kiếm dùng để thu thập tweet; luôn là `NO_QUERY` trong dataset này |
| `[4]` | `username` | string | Tên tài khoản Twitter, không có dấu `@` |
| `[5]` | `text` | string | Nội dung tweet gốc — **đây là cột chứa hashtag** |

### Ví dụ dòng thực tế

**Dòng không có hashtag** (phần lớn dataset — 97.76%):
```
"0","1467810672","Mon Apr 06 22:19:49 PDT 2009","NO_QUERY","scotthamilton",
"is upset that he can't update his Facebook by texting it... and might cry as a result"
```

**Dòng có một hashtag:**
```
"0","1467858988","Mon Apr 06 22:27:05 PDT 2009","NO_QUERY","tchviolin",
"I activated my Selfcontrol block early, meaning I can't check emails. #fb"
```

**Dòng có nhiều hashtag:**
```
"0","1468340698","Mon Apr 06 22:39:04 PDT 2009","NO_QUERY","RetraceLady",
"Morning! Oh no, more of them? #terremoto #earthquake #italy"
```

### Thống kê hashtag trong dataset

| Chỉ số | Giá trị |
|--------|---------|
| Số dòng chứa ít nhất 1 hashtag | 35,847 (2.24%) |
| Tổng số lượt xuất hiện hashtag | 44,067 |
| Số hashtag unique | 12,091 |
| Trung bình tag/dòng có tag | 1.23 |

**Top 10 hashtag phổ biến nhất (ground truth):**

| Rank | Hashtag | Số lần xuất hiện | Ý nghĩa |
|------|---------|-----------------|---------|
| 1 | `#followfriday` | 2,640 | Trending mỗi thứ Sáu — giới thiệu người nên follow |
| 2 | `#fb` | 1,786 | Cross-post từ Facebook sang Twitter |
| 3 | `#ff` | 985 | Viết tắt của `#followfriday` |
| 4 | `#squarespace` | 941 | Chiến dịch quảng cáo podcast sponsored |
| 5 | `#iranelection` | 518 | Sự kiện bầu cử Iran 2009 — trending toàn cầu |
| 6 | `#seb` | 499 | Sebastian Vettel — F1 |
| 7 | `#musicmonday` | 422 | Trending thứ Hai — chia sẻ nhạc |
| 8 | `#fail` | 363 | Biểu thị sự thất bại, phổ biến thời kỳ đầu Twitter |
| 9 | `#asot400` | 333 | A State of Trance 400 — sự kiện âm nhạc |
| 10 | `#iphone` | 318 | Thảo luận về sản phẩm Apple |

Phân phối hashtag tuân theo **Zipf's Law** — một số ít hashtag chiếm phần lớn lượt xuất hiện, phần còn lại trải dài theo đuôi dài (long tail). Đây là đặc tính tự nhiên của dữ liệu mạng xã hội, cũng là lý do Count-Min Sketch phát huy hiệu quả tốt trên dataset này.

---

## Quy trình tạo hashtag từ dataset

Hashtag **không tồn tại dưới dạng cột riêng** trong Sentiment140. Toàn bộ quá trình extract được thực hiện trong `streamProcessor.js` theo pipeline sau:

### Bước 1 — Đọc file theo stream (không load toàn bộ vào RAM)

```
sentiment140.csv (228 MB)
        │
        ▼  fs.createReadStream()
   Binary chunks (Buffer)
        │
        ▼  chunk.toString('latin1')   ← bắt buộc latin-1, không phải UTF-8
   Text chunks
        │
        ▼  tách theo ký tự '\n'
   Từng dòng CSV
```

Lý do dùng `latin-1`: file chứa các ký tự mã hoá 8-bit (ký tự Latin mở rộng, dấu câu đặc biệt) — nếu decode bằng UTF-8 sẽ bị lỗi `invalid byte sequence` hoặc mất ký tự.

### Bước 2 — Parse CSV lấy cột text

Mỗi dòng có dạng: `"val0","val1","val2","val3","val4","text nội dung tweet"`

Do cột `text` (cột cuối — index 5) có thể chứa dấu phẩy bên trong nội dung tweet, không thể dùng `split(',')` thông thường. Thay vào đó, tìm chính xác 5 dấu phẩy đầu tiên:

```javascript
// Tìm 5 dấu phẩy đầu để xác định ranh giới cột [0]..[4]
const idx = [];
for (let i = 0, c = 0; i < line.length && c < 5; i++) {
    if (line[i] === ',') { idx.push(i); c++; }
}
// Mọi thứ sau dấu phẩy thứ 5 là nội dung text
const text = line.slice(idx[4] + 1);
```

### Bước 3 — Extract hashtag bằng Regex

```javascript
const HASHTAG_RE = /#\w+/gi;
const tags = text.match(HASHTAG_RE);
// gi: global (tất cả matches) + case-insensitive
```

Pattern `#\w+` bắt một dấu `#` theo sau bởi một hoặc nhiều ký tự `[a-zA-Z0-9_]`. Kết quả được **normalize về lowercase** để đảm bảo `#FF` và `#ff` và `#Ff` đều được đếm chung:

```javascript
for (const raw of tags) {
    const tag = raw.toLowerCase();   // "#FollowFriday" → "#followfriday"
    cms.update(tag);
    exact.update(tag);
    seenHashtags.add(tag);
}
```

### Bước 4 — Nạp song song vào hai cấu trúc dữ liệu

Với mỗi hashtag extract được, hệ thống cập nhật **đồng thời**:

```
hashtag "#followfriday"
        │
        ├──→ Count-Min Sketch (CMS)
        │    - Cập nhật d=5 cells trong ma trận
        │    - Bộ nhớ cố định: 10.63 KB
        │    - Mục đích: ước tính xác suất (approximate)
        │
        └──→ Exact HashMap
             - map.set(tag, count + 1)
             - Bộ nhớ tăng dần: O(unique tags)
             - Mục đích: ground truth để đo sai số
```

### Bước 5 — Checkpoint tại 9 mốc

Tại mỗi mốc số dòng đã đọc, hệ thống dừng lại để so sánh:

```
Checkpoint tại: 50k → 200k → 400k → 600k → 800k → 1M → 1.2M → 1.4M → 1.6M (rows)

Tại mỗi checkpoint:
  1. Lấy Top-5 từ Exact HashMap  (ground truth)
  2. Query CMS cho từng hashtag trong Top-5
  3. Tính sai số tuyệt đối: absError = approxCount - exactCount
  4. Tính sai số tương đối: relError = absError / exactCount × 100%
  5. Ghi nhận: theoreticalError = ε × totalHashtagsInserted
  6. Broadcast qua SSE → Dashboard cập nhật real-time
```

### Luồng tổng thể

```
sentiment140.csv (228 MB, 1.6M dòng)
         │
         │  fs.createReadStream() — đọc theo chunk, không load hết RAM
         ▼
     Buffer chunk (binary)
         │
         │  .toString('latin1') — decode đúng encoding
         ▼
     Text chunk
         │
         │  tách '\n' → từng dòng
         ▼
     Một dòng CSV
         │
         │  tìm 5 dấu phẩy → slice → lấy cột text (index 5)
         ▼
     Nội dung tweet (string)
         │
         │  text.match(/#\w+/gi) → mảng hashtags
         │  .toLowerCase()       → chuẩn hóa chữ thường
         ▼
     ["#followfriday", "#fb", ...]
         │
         ├──→ cms.update(tag)          → ma trận d×w Int32Array
         ├──→ exact.update(tag)        → Map<string, number>
         └──→ seenHashtags.add(tag)    → Set<string> (danh sách candidates)
                                                │
                              tại 9 checkpoints ▼
                         cms.topK(candidates, 5) vs exact.topK(5)
                                                │
                              SSE broadcast → Dashboard
```

---

## Count-Min Sketch

### Cấu trúc dữ liệu

Ma trận **d × w** ô đếm (Int32Array), với:

| Tham số | Công thức | Giá trị |
|---------|-----------|---------|
| ε (epsilon) | sai số tối đa mong muốn | `0.005` |
| δ (delta) | xác suất vượt sai số | `0.01` |
| Width w | `⌈e / ε⌉` | **544 cột** |
| Depth d | `⌈ln(1/δ)⌉` | **5 hàng** |
| Tổng ô | `d × w` | 2,720 ô |
| Bộ nhớ | `d × w × 4 bytes` | **10.63 KB** ✅ |

### Đảm bảo toán học

```
P( f̂(x) − f(x) > ε × N ) ≤ δ
```

Trong đó `N` là tổng số hashtag đã insert (`totalInserted`), không phải số dòng. Với dataset này: `N ≈ 44,067` → sai số tối đa lý thuyết `= 0.005 × 44,067 ≈ 220 occurrences`.

CMS **chỉ overcount, không bao giờ undercount** — đây là thuộc tính bảo đảm quan trọng của thuật toán.

### So sánh bộ nhớ

| Cấu trúc | Bộ nhớ | Phụ thuộc vào N? |
|----------|--------|-----------------|
| Count-Min Sketch | **10.63 KB** (cố định) | Không — hằng số |
| Exact HashMap | ~726 KB (ước tính) | Có — O(unique tags) |
| Tiết kiệm | **~68 lần** | |

---

## Tính chất Streaming và Distributed

### Streaming

- File 228 MB được đọc theo từng chunk nhỏ, **không load toàn bộ vào RAM**
- Bộ nhớ CMS cố định 10.63 KB dù stream có vô hạn phần tử
- Phù hợp với mô hình **one-pass** — mỗi phần tử chỉ xử lý đúng một lần

### Distributed — tính chất mergeable

Đây là lý do CMS phù hợp với hệ thống phân tán. Hai node xử lý hai partition dữ liệu khác nhau, mỗi node duy trì một sketch riêng. Để merge:

```
CMS_merged[i][j] = CMS_A[i][j] + CMS_B[i][j]     (cộng từng ô — element-wise add)
```

Sketch sau khi merge cho kết quả **tương đương** như thể một node xử lý toàn bộ dữ liệu, mà không cần chia sẻ raw data giữa các node.

---

## API

| Method | Endpoint | Mô tả |
|--------|----------|-------|
| `GET` | `/` | Dashboard UI |
| `POST` | `/api/run` | Bắt đầu xử lý stream |
| `GET` | `/api/status` | Trạng thái và tiến độ |
| `GET` | `/api/events` | SSE — cập nhật real-time |
| `GET` | `/api/results` | Kết quả JSON đầy đủ sau khi xong |

---

*Pure Node.js — không có external dependency — chỉ dùng built-in modules*
