# System Design Document · โจทย์ 3 · InvoiceFlow

> **โปรเจกต์:** InvoiceFlow — อ่านใบแจ้งหนี้และตรวจยอด (แทร็ก B: `Qwen/Qwen3-VL-2B-Instruct` + LoRA · vLLM · NGINX)  
> **ค่าประจำข้อ:** เลขผู้สอบ `21` · ป้ายเครื่อง `hw-21b-<nonce6>` (ยังไม่ได้รับ nonce)  
> **อ้างอิง:** โจทย์กลาง `05_Final_Homework/README.md` · ไฟล์โจทย์ `05_Final_Homework/problems/03_invoiceflow.md` · [REQUIREMENTS.md](REQUIREMENTS.md)

---

## 1. แผนภาพ (Mermaid 4 ภาพ)

### 1.1 Architecture

ระบบ 2 ฝั่งคุยกันด้วย HTTP โดยตรง ไม่มีโบรกเกอร์ข้อความ · เครื่องเราเก็บฐานข้อมูล Outbox และกติกาทั้งหมด · ฝั่ง GPU (หรือ mock) ส่งกลับเฉพาะผลของโมเดล · Dispatcher เป็นฝ่ายเรียก NGINX เสมอ เพราะเครื่องเช่าเรียกกลับมาไม่ได้

```mermaid
flowchart LR
    subgraph Local["เครื่องเรา - docker compose"]
        U["เบราว์เซอร์ 3 บทบาท"]
        W["web - Next.js พอร์ต 3430<br>Auth / Submit / Rules R1-R4 / Results / Report / Telemetry"]
        D["Dispatcher ใน service web<br>G4 ด่วน 4 ต่อ ปกติ 1 / G5 ลองซ้ำ 3 ครั้ง"]
        PG[("db - PostgreSQL<br>users / batches / items เป็น Outbox / overrides")]
        U -->|"HTTP 3430"| W
        W <-->|"SQL transaction"| PG
        D <-->|"FOR UPDATE SKIP LOCKED"| PG
    end

    subgraph Mock["โหมดจำลอง AI_MODE=mock"]
        MN["nginx 1.27 พอร์ต 8080<br>least_conn + failover + log hw"]
        M0["mock-ai-0<br>ตอบจากชื่อไฟล์"]
        M1["mock-ai-1<br>ตอบจากชื่อไฟล์"]
        MN -->|"least_conn"| M0
        MN -->|"least_conn"| M1
    end

    subgraph Gpu["เครื่องเช่า 1 โหนด x 2 GPU - AI_MODE=gpu"]
        GN["NGINX 1.27 พอร์ต 8080<br>ตรวจ Bearer key / least_conn / passive failover"]
        V0["vLLM GPU 0 - 127.0.0.1 พอร์ต 8001<br>Qwen3-VL-2B + LoRA"]
        V1["vLLM GPU 1 - 127.0.0.1 พอร์ต 8002<br>Qwen3-VL-2B + LoRA"]
        GN -->|"least_conn / proxy_buffering off"| V0
        GN -->|"least_conn / proxy_buffering off"| V1
    end

    D -->|"POST /v1/chat/completions"| MN
    D -->|"POST /v1/chat/completions + Bearer key"| GN
```

### 1.2 ER Diagram

ตาราง `items` ทำหน้าที่เป็น Outbox ในตัว (1 แถว = 1 ใบแจ้งหนี้)

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : "has"
    USERS ||--o{ BATCHES : "submits"
    USERS ||--o{ ITEM_OVERRIDES : "overrides"
    BATCHES ||--|{ ITEMS : "contains"
    ITEMS ||--o{ ITEM_OVERRIDES : "history"

    USERS {
        uuid id PK
        text username UK
        text password_hash
        text role "staff or reviewer or admin"
        text unit "U1 or U2 or null"
    }
    SESSIONS {
        text token PK
        uuid user_id FK
        timestamptz expires_at
    }
    BATCHES {
        uuid id PK
        uuid submitted_by FK
        text unit "U1 or U2"
        boolean urgent
        int item_count
        timestamptz created_at
    }
    ITEMS {
        uuid id PK
        uuid batch_id FK
        text unit "U1 or U2"
        boolean urgent
        bigint enqueue_order UK "FIFO order"
        text file_name "data-item"
        text file_path
        int size_bytes
        text status "QUEUED PROCESSING OK WARN ALERT INVALID ERROR"
        text original_status "first final status"
        bigint dispatch_seq "data-seq first pickup"
        int attempts "0 to 3"
        text invoice_no
        text invoice_date
        text seller
        text client
        bigint net_c
        bigint vat_c
        bigint gross_c
        int conf_pct "0 to 100"
        int m_missing "M"
        bigint d_diff "D or null"
        text raw_text "model raw.text"
        jsonb raw_logprobs
        text x_upstream
        text request_id
        text error_message
        timestamptz created_at
        timestamptz completed_at
    }
    ITEM_OVERRIDES {
        uuid id PK
        uuid item_id FK
        text prev_status
        text new_status
        text reason
        uuid overridden_by FK
        timestamptz created_at
    }
    UPSTREAM_STATS {
        text upstream PK "same as X-Upstream"
        int response_count
        boolean last_ok
        timestamptz last_response_at
    }
    SYSTEM_STATE {
        text key PK "dispatcher_paused urgent_streak last_dispatch_seq"
        text value
    }
```

### 1.3 Sequence Diagram (เส้นทางของ 1 ชุด)

```mermaid
sequenceDiagram
    actor S as พนักงานบัญชี staff1 หรือ staff2
    participant W as web Next.js 3430
    participant DB as PostgreSQL Outbox
    participant D as Dispatcher
    participant N as NGINX 8080 least_conn
    participant M as vLLM GPU 0 / 1 หรือ mock-ai-0 / 1
    actor R as ผู้จัดการบัญชี reviewer1

    S->>W: 1 POST /api/batches ไฟล์ภาพ + urgent
    W->>W: 2 ตรวจ G12 สิทธิ์ / G1 1-30 / G2 JPG PNG ไม่เกิน 5 MB / G3 ด่วนไม่เกิน 5
    W->>DB: 3 BEGIN + LOCK แล้วนับ P ตรวจ G6
    alt P + n มากกว่า 200 และเป็นชุดปกติ
        DB-->>W: ROLLBACK
        W-->>S: 429 + Retry-After
    else ผ่าน
        DB-->>W: INSERT items สถานะ QUEUED แล้ว COMMIT
        W-->>S: 201 รับทั้งชุด
    end
    loop จนคิวว่าง และ dispatcher ไม่ถูกหยุด
        D->>DB: 4 หยิบ 1 แถวตาม G4 ด้วย SKIP LOCKED ตั้ง PROCESSING และ attempts + 1
        D->>N: 5 POST /v1/chat/completions + Bearer key + ภาพ base64
        N->>M: 6 least_conn
        M-->>N: JSON 7 ช่อง + logprobs
        N-->>D: 7 ผล + X-Upstream + X-Request-Id
        alt HTTP 200 และแปลง JSON ได้
            D->>D: 8 แปลงเป็นเซนต์ / คิด M D conf_pct / R1-R4 + G7
            D->>DB: 9 บันทึก status original_status answer raw header
        else ไม่สำเร็จ
            D->>DB: 10 G5 attempts น้อยกว่า 3 คืน QUEUED หรือครบ 3 เป็น ERROR
        end
    end
    S->>W: 11 เปิด /results
    W->>DB: SELECT เฉพาะ unit ของผู้ใช้
    W-->>S: result-row พร้อม data-*
    R->>W: 12 แก้ผล หรือเปิด /report
    W->>DB: INSERT item_overrides / รวมยอดรายวันตาม Asia/Bangkok
    W-->>R: สถานะใหม่ / report-row
```

### 1.4 State Diagram (วงจรสถานะของ 1 รายการ)

```mermaid
stateDiagram-v2
    [*] --> QUEUED : รับทั้งชุดผ่าน G1 G2 G3 G6
    QUEUED --> PROCESSING : Dispatcher หยิบตาม G4 และเพิ่ม attempts
    PROCESSING --> QUEUED : ล้มเหลวครั้งที่ 1 หรือ 2 คง seq เดิม
    PROCESSING --> ERROR : ล้มเหลวครั้งที่ 3 answer เป็น null
    PROCESSING --> INVALID : R4 gross_c เป็น null หรือไม่เกิน 0
    PROCESSING --> ALERT : R1 D มากกว่า 1 หรือ R3 M ตั้งแต่ 2
    PROCESSING --> WARN : R2 ยอดสูง หรือ R3 M เท่ากับ 1 โดยไม่มี ALERT
    PROCESSING --> OK : ไม่เข้ากติกาใด
    OK --> WARN : G8 ผู้ตรวจทานแก้ผล
    WARN --> OK : G8 ผู้ตรวจทานแก้ผล
    ALERT --> OK : G8 ผู้ตรวจทานแก้ผล
    INVALID --> ALERT : G8 ผู้ตรวจทานแก้ผล
    note right of PROCESSING
        สถานะสุดท้ายแรกเก็บใน original_status
        ลำดับ INVALID มาก่อน ALERT มาก่อน WARN มาก่อน OK ตาม G7
    end note
```

หมายเหตุ: เส้น G8 ในภาพเป็นตัวอย่าง · ผู้ตรวจทานแก้จากสถานะสุดท้ายใดก็ได้ (`OK` `WARN` `ALERT` `INVALID` `ERROR`) ไปเป็น `OK` `WARN` `ALERT` หรือ `INVALID`

---

## 2. API Contract ระหว่าง Dispatcher ↔ NGINX (แทร็ก B · OpenAI-compatible)

Contract เดียวกันทั้ง `AI_MODE=gpu` (vLLM) และ `AI_MODE=mock` (`mock-ai-0` / `mock-ai-1`) · `AI_BASE_URL` และ `AI_API_KEY` อ่านจาก `.env`

### 2.1 Endpoint บน NGINX พอร์ต `8080`

| Method · Path | Auth | หน้าที่ |
|---|---|---|
| `POST /v1/chat/completions` | `Authorization: Bearer <AI_API_KEY>` | ส่งภาพใบแจ้งหนี้ 1 ภาพ รับ JSON 7 ช่อง + logprobs |
| `GET /v1/models` | `Authorization: Bearer <AI_API_KEY>` | ตรวจความพร้อมของ upstream |

### 2.2 Request

**Headers**

| Header | ค่า | หมายเหตุ |
|---|---|---|
| `Content-Type` | `application/json` | |
| `Authorization` | `Bearer <AI_API_KEY>` | NGINX ตรวจทุกคำขอ ผิดหรือไม่มี → 401 ไม่ส่งต่อ upstream |
| `X-Item-Id` | uuid ของรายการ | ให้ mock นับครั้งของ `fail2` · vLLM ไม่สนใจ |
| `X-Item-Filename` | ชื่อไฟล์เดิม | ให้ mock อ่านรูปแบบจำลอง · vLLM ไม่สนใจ |
| `X-Item-Attempt` | `1` · `2` · `3` | ครั้งที่ของรายการ |

**Body** (prompt ชุดเดียวกับ `results/train/prompt.md` ใช้ทั้ง Baseline · โมเดลที่เทรน · Serving)

```json
{
  "model": "invoiceflow-vlm",
  "temperature": 0,
  "max_tokens": 256,
  "stream": false,
  "logprobs": true,
  "top_logprobs": 1,
  "messages": [
    {
      "role": "system",
      "content": "You read one invoice image. Reply with exactly one JSON object and nothing else, keys in this order: {\"invoice_no\": \"...\", \"invoice_date\": \"...\", \"seller\": \"...\", \"client\": \"...\", \"net\": \"...\", \"vat\": \"...\", \"gross\": \"...\"}. Copy amounts exactly as printed. Use null for any field you cannot read."
    },
    {
      "role": "user",
      "content": [
        { "type": "image_url", "image_url": { "url": "data:image/jpeg;base64,<ภาพย่อด้วย image_size>" } },
        { "type": "text", "text": "Extract the invoice header and summary totals as JSON." }
      ]
    }
  ]
}
```

ข้อความ prompt ข้างบนเป็นร่าง · ข้อความจริงกำหนดในระยะ M และบันทึกที่ `results/train/prompt.md` · Dispatcher ใช้ `stream: false` (สมมติฐาน: เว็บต้องการผลครบก่อนคิดสถานะ) ส่วน `loadgen` ใช้ `stream: true` + `stream_options: {"include_usage": true}` ตาม README

### 2.3 Response (HTTP 200)

**Headers ที่ NGINX แนบทุกคำตอบ (`add_header ... always`)**

| Header | ค่า |
|---|---|
| `X-Request-Id` | `$request_id` (32 ตัวฐาน 16) → เก็บเป็น `request_id` / `data-request-id` |
| `X-Upstream` | `$upstream_addr` เช่น `127.0.0.1:8001` → เก็บเป็น `x_upstream` / `data-upstream` |

```json
{
  "id": "chatcmpl-...",
  "model": "invoiceflow-vlm",
  "choices": [
    {
      "index": 0,
      "message": {
        "role": "assistant",
        "content": "{\"invoice_no\": \"40378170\", \"invoice_date\": \"10/15/2012\", \"seller\": \"Patel, Thompson and Montgomery\", \"client\": \"Jackson, Odonnell and Jackson\", \"net\": \"$ 8 250,00\", \"vat\": \"$ 575,67\", \"gross\": \"$ 8 825,67\"}"
      },
      "logprobs": {
        "content": [
          { "token": "{\"", "logprob": -0.0001 },
          { "token": "...", "logprob": -0.0100 },
          { "token": "$", "logprob": -0.0050 },
          { "token": " 8", "logprob": -0.0102 },
          { "token": " 825", "logprob": -0.0089 },
          { "token": ",67", "logprob": -0.0074 },
          { "token": "\"}", "logprob": -0.0001 }
        ]
      },
      "finish_reason": "stop"
    }
  ],
  "usage": { "prompt_tokens": 1450, "completion_tokens": 96, "total_tokens": 1546 }
}
```

### 2.4 การแปลงคำตอบ → `answer`

1. `JSON.parse(choices[0].message.content)` · แปลงไม่ได้หรือไม่ใช่ object → ความพยายามล้มเหลว (G5) · ครบ 3 ครั้ง → `answer = null` `ERROR`
2. ข้อความ 4 ช่อง: `trim()` · ว่าง → `null`
3. ยอดเงิน (ไฟล์โจทย์บรรทัด 166): ตัด `$` และช่องว่างทุกตัว → `,` เป็นจุดทศนิยม → × 100 ปัดเป็นจำนวนเต็ม · แปลงไม่ได้ = `null` · ตัวอย่าง `"$ 8 825,67"` → `882567`
4. `conf_pct`: ต่อ `token` จาก `logprobs.content` พร้อม offset · หาช่วงของค่าช่อง `gross` ด้วย `/"gross"\s*:\s*("([^"]*)"|null)/` (ไม่รวมเครื่องหมายคำพูด) · รวม `logprob` ของ token ที่ทับช่วงนั้น · `conf_pct = floor(exp(sum) × 100)` จำกัด 0–100 · ไม่มี logprobs → ความพยายามล้มเหลว
5. M = จำนวน `null` ใน 4 ช่องหัวใบ · D = |net_c + vat_c − gross_c| เมื่อทั้ง 3 ไม่เป็น `null` → R1–R4 + G7

### 2.5 รหัสข้อผิดพลาด

| รหัส / เหตุ | เกิดที่ | Dispatcher ทำอะไร |
|---|---|---|
| `401` | NGINX: key ไม่มีหรือผิด | ล้มเหลว นับ attempt (ปกติไม่ควรเกิด · แสดงใน error_message) |
| `500` | upstream (mock: `poison` ทุกครั้ง · `fail2` 2 ครั้งแรก) | ล้มเหลว ลองซ้ำตาม G5 |
| `502` · `503` · `504` | NGINX: upstream ทุกตัวล่ม/หมดเวลา | ล้มเหลว ลองซ้ำตาม G5 |
| timeout > 60 วินาที | ฝั่ง Dispatcher (`AbortController`) | ยกเลิก นับล้มเหลว |
| เชื่อมต่อไม่ได้ | เครือข่าย | นับล้มเหลว |
| `200` แต่ JSON เสีย / ไม่มี logprobs | upstream | นับล้มเหลว (สมมติฐาน A-2 ใน REQUIREMENTS) |

### 2.6 NGINX

```nginx
log_format hw '$request_id|$msec|$upstream_addr|$upstream_response_time|$request_time|$status|$request_method|$uri|hw-21b-<nonce6>';
upstream vlm {
    least_conn;
    server 127.0.0.1:8001 max_fails=1 fail_timeout=30s;   # GPU 0 CUDA_VISIBLE_DEVICES=0
    server 127.0.0.1:8002 max_fails=1 fail_timeout=30s;   # GPU 1 CUDA_VISIBLE_DEVICES=1
}
server {
    listen 8080;
    if ($http_authorization != "Bearer <AI_API_KEY>") { return 401; }
    proxy_buffering off;
    proxy_read_timeout 60s;
    proxy_next_upstream error timeout http_502 http_503 http_504 non_idempotent;
    add_header X-Request-Id $request_id always;
    add_header X-Upstream   $upstream_addr always;
    location /v1/ { proxy_pass http://vlm; }
}
```

ค่า `max_fails` / `fail_timeout` เป็นค่าเริ่มต้นของบทเรียน (README บรรทัด 268) ค่าที่ใช้จริงรายงานใน `SERVING.md` · โหมดจำลองใช้ upstream `mock-ai-0` / `mock-ai-1` และเขียนล็อกที่ `hw/app/logs/nginx_access.log`

---

## 3. การออกแบบ Outbox และ Dispatcher (G3 · G4 · G5 · G6)

### 3.1 รับชุดแบบ atomic — G1 · G2 · **G3** · **G6**

`POST /api/batches` (เฉพาะ `staff1` / `staff2` · หน่วยงานมาจาก session ไม่รับจาก client)

1. **ตรวจก่อนเปิด transaction** (ผิด → HTTP 422 + ข้อความ · ไม่บันทึกอะไร)
   - G1: `1 <= files.length <= 30`
   - G2: ทุกไฟล์ magic bytes เป็น JPG (`FF D8 FF`) หรือ PNG (`89 50 4E 47 0D 0A 1A 0A`) และ `size <= 5 * 1024 * 1024`
   - **G3:** `urgent === true` ต้อง `files.length <= 5` · 6 ขึ้นไป → ปฏิเสธทั้งชุด
2. **Transaction**
   ```sql
   BEGIN;
   LOCK TABLE items IN SHARE ROW EXCLUSIVE MODE;          -- กันสองคำขอนับ P พร้อมกัน
   SELECT count(*) AS p FROM items
    WHERE urgent = false AND status IN ('QUEUED','PROCESSING');   -- G6 นับทั้ง U1 และ U2
   ```
   - **G6** (เฉพาะชุดปกติ): ถ้า `p + n > 200` → `ROLLBACK` → HTTP **429** + `Retry-After: max(60, ceil((p + n - 200) / 8) * 60)` · ตัวอย่าง P + n = 201 → 60 · 208 → 60 · 209 → 120
   - ชุดด่วนข้ามขั้น G6 ทั้งหมด (ไม่นับใน P และไม่ถูก 429)
   - ผ่าน → `INSERT batches` + `INSERT items` (`status='QUEUED'`, `attempts=0`, `dispatch_seq=NULL`, `enqueue_order` จาก sequence ตามลำดับไฟล์) → `COMMIT` → HTTP 201
3. ไฟล์ภาพเขียนลงดิสก์หลังผ่านขั้น 1 · ถ้า transaction ล้มให้ลบไฟล์ที่เขียน

### 3.2 หยิบงานตาม 4 : 1 — **G4**

Dispatcher เป็น loop ในโปรเซส `web` มี worker พร้อมกัน 4 ตัว (ชุด 30 รายการ × 200 ms ÷ 4 ≈ 1.5 วินาที ผ่าน NFR-07) · ขั้น **pick** ทำแบบ serialize ใน transaction สั้น ส่วนขั้น **เรียก HTTP** ทำขนานกัน

```sql
BEGIN;
SELECT pg_advisory_xact_lock(4201);                         -- pick ทีละ worker · API pause ใช้ lock เดียวกัน
-- ถ้า system_state.dispatcher_paused = 'true' → COMMIT แล้วรอ
-- (ก) แถวรอลองซ้ำก่อน: dispatch_seq IS NOT NULL AND status='QUEUED'  (ไม่นับใน G4)
-- (ข) แถวใหม่:
SELECT id FROM items
 WHERE status = 'QUEUED' AND dispatch_seq IS NULL AND urgent = :pick_urgent
 ORDER BY enqueue_order
 FOR UPDATE SKIP LOCKED
 LIMIT 1;
```

ตัดสิน `:pick_urgent`:

| สภาพคิว | `urgent_streak` | หยิบ |
|---|---|---|
| มีด่วนรอ และมีปกติรอ | < 4 | ด่วน แล้ว `urgent_streak += 1` |
| มีด่วนรอ และมีปกติรอ | = 4 | **ปกติ** แล้ว `urgent_streak = 0` |
| มีด่วนรอ ไม่มีปกติรอ | ใดก็ได้ | ด่วน (`urgent_streak += 1` ไม่จำกัด) |
| ไม่มีด่วนรอ | ใดก็ได้ | ปกติ แล้ว `urgent_streak = 0` |

- หยิบครั้งแรก: `last_dispatch_seq += 1` → `dispatch_seq` (เริ่ม 1 · reset แล้วกลับเป็น 0) · ตัวนับและแถวอยู่ใน transaction เดียวกัน rollback พร้อมกัน
- ตั้ง `status='PROCESSING'`, `attempts = attempts + 1` → `COMMIT` → ส่ง HTTP
- ตรวจกับ V9 (ปกติ 10 · ด่วน 5 + 5): `data-seq` 1–4 ด่วน · 5 ปกติ #1 · 6–9 ด่วน · 10 ปกติ #2 · 11–12 ด่วน · 13–20 ปกติ #3–#10 → ด่วนทั้ง 10 ถูกหยิบก่อนปกติ #3

### 3.3 ลองซ้ำ 3 ครั้ง — **G5**

- เรียก NGINX ด้วย timeout 60 วินาที (`AbortController`) · อ่าน `X-Upstream` / `X-Request-Id` จาก header (ไม่สร้างเอง)
- **สำเร็จ** (HTTP 200 + แปลง JSON และ logprobs ได้): คิด `answer` → R1–R4 + G7 → บันทึก `status`, `original_status`, ช่องข้อมูล, `raw_text`, `raw_logprobs`, header, `completed_at`
- **ล้มเหลว**:
  - `attempts < 3` → `status='QUEUED'` คง `dispatch_seq` · รอบถัดไปหยิบผ่านทาง (ก) ใน 3.2
  - `attempts >= 3` → `status='ERROR'`, `original_status='ERROR'`, ช่อง `answer` เป็น `NULL` · **ไม่มีครั้งที่ 4** เพราะเงื่อนไขหยิบ (ก) มีเฉพาะ `status='QUEUED'` และ `attempts` ไม่ถูกเพิ่มเกิน 3 (`CHECK (attempts BETWEEN 0 AND 3)`)
- ผู้ส่งงานส่งภาพเดิมใหม่ได้เป็นรายการใหม่
- อัปเดต `upstream_stats` ทุกครั้งที่ได้ HTTP response (รวม error) สำหรับ `/telemetry`

### 3.4 สถานะ `up` / `down` ของ `/telemetry`

- 1 แถวต่อ upstream ที่ตั้งค่าไว้ (2 แถว) แม้ยังไม่มีคำตอบ
- `data-state="down"` เมื่อคำขอล่าสุดไป upstream นั้นล้มเหลว หรือไม่มีคำตอบจาก upstream นั้นใน 30 วินาทีล่าสุดขณะที่ upstream อื่นมี · อื่น ๆ `up`
- `data-count` = จำนวนคำตอบตั้งแต่ reset

---

## 4. ข้อกำหนดของเว็บเพื่อการตรวจ (ครบ 5 ส่วน)

> จาก README หัวข้อ "ข้อกำหนดของเว็บเพื่อการตรวจ" (บรรทัด 725–808) ปรับเฉพาะโจทย์ InvoiceFlow

### ส่วนที่ 1 · การเปิดระบบ

```bash
cd hw/app
cp .env.example .env
docker compose up -d --build
```

- `GET http://127.0.0.1:3430/api/health` → 200 `{"status":"ok"}` ภายใน **600 วินาที** โดยไม่แก้ไฟล์ใด
- `.env.example`: `AI_MODE=mock` · `AI_BASE_URL=http://nginx:8080` · `AI_API_KEY=hw-mock-key` · `AI_MODEL=invoiceflow-vlm` · `ENABLE_TEST_API=1` · `TEST_KEY=hw-test-key` · `BUG_MODE=0` · `MOCK_DELAY_MS=200` · `STUDENT_TAG=hw-21b-<nonce6>`
- service: **`web` · `db` · `nginx` · `mock-ai-0` · `mock-ai-1`** (Dispatcher อยู่ใน `web`)
- NGINX โหมดจำลอง: `least_conn` + Failover + `log_format hw` → `hw/app/logs/nginx_access.log` (bind mount)
- ชุด 30 รายการได้สถานะสุดท้ายครบภายใน **60 วินาที**

### ส่วนที่ 2 · บัญชีทดสอบ

รหัสผ่านทุกบัญชี `Hw-test-pass` (โหมดจำลองเท่านั้น · seed อัตโนมัติ คงอยู่หลัง reset)

| ชื่อผู้ใช้ | บทบาท | หน่วยงาน | ในเรื่องนี้ |
|---|---|---|---|
| `staff1` | ผู้ส่งงาน | `U1` | พนักงานบัญชีแผนกจัดซื้อ |
| `staff2` | ผู้ส่งงาน | `U2` | พนักงานบัญชีแผนกคลังสินค้า |
| `reviewer1` | ผู้ตรวจทาน | ทุกหน่วยงาน | ผู้จัดการบัญชี |
| `admin1` | ผู้ดูแลระบบ | — | เจ้าหน้าที่ไอที |

### ส่วนที่ 3 · ตัวประมวลผลจำลองและ API สำหรับทดสอบ

**`mock-ai-0` / `mock-ai-1`** — API contract เดียวกับ vLLM (ส่วนที่ 2) · หน่วง `MOCK_DELAY_MS` ms ต่อรายการ · อ่านชื่อไฟล์จาก `X-Item-Filename`

1. ชื่อไฟล์มี `poison` → HTTP 500 ทุกครั้ง · มี `fail2` → HTTP 500 ในครั้งที่ 1–2 (`X-Item-Attempt`) ครั้งที่ 3 ตอบปกติ
2. ตัดนามสกุล แล้วจับ `^n(\d+)_v(\d+)_g(\d+)_m([0-4])(?:_.*)?$` (ไฟล์โจทย์บรรทัด 215–217):
   - `net`/`vat`/`gross` = ข้อความรูปแบบใบจริงที่แปลงกลับได้ค่าเดิม เช่น `10700` → `"$ 107,00"` · `1000000` → `"$ 10 000,00"`
   - `g0` → `"gross": null`
   - `m<M>` → M ช่องแรกตามลำดับ `invoice_no` → `invoice_date` → `seller` → `client` เป็น `null` ที่เหลือเป็น `"MOCK"`
   - logprobs: token ของค่า `gross` มี `logprob` รวม = ln(0.905) → `conf_pct` = 90
3. ชื่อแบบอื่น (เช่น `scan.jpg`) → ใช้ `n10000_v700_g10700_m0` → `OK`
4. มีส่วนต่อท้ายได้ เช่น `n10000_v700_g10700_m0_a.jpg`

**Test API** (เมื่อ `ENABLE_TEST_API=1` และ header `X-Test-Key: hw-test-key` · ไม่ตรง → 403)

| API | ผล |
|---|---|
| `POST /api/test/reset` | ล้างรายการ ผล ประวัติแก้ผล และรายงาน คงบัญชี · reset `upstream_stats` · `dispatcher_paused=false` · `urgent_streak=0` · `last_dispatch_seq=0` |
| `POST /api/test/dispatcher` body `{"paused": true}` / `{"paused": false}` | หยุด/เปิด Dispatcher (ใช้ทดสอบ G4 และ G6) |

### ส่วนที่ 4 · หน้าเว็บและ data-testid

| หน้า | เส้นทาง | `data-testid` |
|---|---|---|
| เข้าสู่ระบบ | `/login` | `login-username` · `login-password` · `login-submit` · `login-error` |
| ส่งงาน | `/submit` | `submit-files` (`<input type="file" multiple accept="image/jpeg,image/png">`) · `submit-urgent` · `submit-send` · `submit-error` |
| ผล | `/results` | `result-row` · ปุ่ม `override-open` (เฉพาะ `reviewer1`) |
| แก้ผล | กล่องโต้ตอบ | `override-status` (select: `OK` `WARN` `ALERT` `INVALID`) · `override-reason` · `override-submit` · `override-error` |
| รายงานรายวัน | `/report` | `report-date` (`type=date`) · `report-row` · `report-export-csv` |
| สถานะระบบ | `/telemetry` | `telemetry-pending` · `upstream-row` |
| ทุกหน้า | ท้ายหน้า | `build-stamp`: `STUDENT_TAG` · `AI_MODE` · commit สั้น · เวลา UTC (โหมด GPU + instance id ของ Vast.ai) |

| องค์ประกอบ | แอตทริบิวต์ |
|---|---|
| `result-row` | `data-item` (ชื่อไฟล์) · `data-unit` · `data-urgent` (`true`/`false`) · `data-status` · `data-original-status` · `data-seq` (ว่างเมื่อยังไม่ถูกหยิบ) · `data-attempts` (0–3) · `data-upstream` · `data-request-id` |
| `report-row` | `data-unit` · `data-ok-rate` (เช่น `80.0` หรือ `NA`) · `data-alert` (`red` เมื่อ < 80.0 / `none`) · `data-total` · `data-n-ok` · `data-n-warn` · `data-n-alert` · `data-n-invalid` · `data-n-error` |
| `upstream-row` | `data-upstream` (ค่าเดียวกับ `X-Upstream`) · `data-state` (`up`/`down`) · `data-count` |

- `/results` ไม่แบ่งหน้า (≥ 300 แถว) ใหม่อยู่บน · แสดงเลขที่ วันที่ ผู้ขาย ผู้ซื้อ ยอด 3 ช่อง (ดอลลาร์) M D `conf_pct`
- `/report` เปิดเป็นวันนี้ตาม Asia/Bangkok · `total` = `OK + WARN + ALERT + INVALID + ERROR`
- คำขอที่ถูกปฏิเสธแสดง `submit-error` / `override-error` และไม่บันทึกรายการใดในชุด · G6 ตอบ 429 + `Retry-After` ที่ API ส่งชุด
- ไม่มีสิทธิ์ → พากลับ `/login` หรือ 403

### ส่วนที่ 5 · สิ่งที่ชุดทดสอบของผู้สอนตรวจ (หมวด V · 22 คะแนน)

| รหัส | ตรวจ (ค่าของโจทย์นี้) | กติกา | คะแนน |
|---|---|---|---:|
| V1 | เปิดระบบ · `/api/health` · ล็อกอิน 4 บัญชี · รหัสผิดเข้าไม่ได้ · `n10000_v700_g10700_m0.jpg` → `OK` | — | 1 |
| V2 | D 0 · 1 · 2 → `OK` · `OK` · `ALERT` | R1 | 2 |
| V3 | `gross_c` 999,999 · 1,000,000 · 1,000,001 → `OK` · `WARN` · `WARN` | R2 | 2 |
| V4 | M 0 · 1 · 2 → `OK` · `WARN` · `ALERT` | R3 | 2 |
| V5 | `n0_v0_g0_m0` · `n1_v0_g1_m0` · `n2_v0_g2_m0` → `INVALID` · `OK` · `OK` | R4 | 2 |
| V6 | `n934579_v65421_g1000000_m2` → `ALERT` · `n10000_v700_g0_m2` → `INVALID` | G7 | 1 |
| V7 | ชุด 30 รับ / 31 ปฏิเสธ · ไฟล์ 5,242,880 รับ / 5,242,881 ปฏิเสธ | G1 · G2 | 1 |
| V8 | ด่วน 5 รับ / 6 ปฏิเสธ · `data-urgent` ถูก | G3 | 1 |
| V9 | หยุด → ปกติ 10 + ด่วน 5 + 5 → เปิด → `data-seq` ไม่มีด่วนติดกันเกิน 4 ขณะมีปกติรอ และด่วนทั้งหมดก่อนปกติ #3 | G4 | 1 |
| V10 | `fail2` ผลปกติ `data-attempts=3` · `poison` `ERROR` `data-attempts=3` · รายการอื่นครบ | G5 | 1 |
| V11 | หยุด → ค้าง 200 รับ · รายการที่ 201 → 429 + `Retry-After: 60` · ชุดด่วนยังรับ | G6 | 1 |
| V12 | สิทธิ์แก้ผล · เหตุผล 9 / 10 / 11 · สถานะเดิมยังอยู่ | G8 | 1 |
| V13 | อัตราปกติและสีแดงที่ 79.9 / 80.0 / 80.1 · ไม่นับ `INVALID` · เปลี่ยนตามการแก้ผล (1) · CSV ตรง `report-row` (1) | G9 · G10 · G11 | 2 |
| V14 | `staff2` ไม่เห็น `U1` · `admin1` ส่งงาน/แก้ผลไม่ได้ · `staff1` เปิด `/telemetry` ไม่ได้ | G12 | 1 |
| V15 | ส่ง 30 รายการ → `upstream-row` 2 แถว `data-count` > 0 ทั้งคู่ · `nginx_access.log` มี upstream 2 ที่อยู่ | — | 1 |
| V16 | `docker compose stop mock-ai-1` → รอ 10 วินาที → ส่ง 20 → ไม่ใช่ `ERROR` ครบ 20 | — | 1 |
| V17 | `BUG_MODE=1` → ชุดทดสอบไม่ผ่าน ≥ 3 กติกาในกลุ่ม R1–R4 และ G3–G6 (ดู `BUGS-SECRET.md`) | — | 1 |

V2–V5: ถูกครบ 3 จุดได้ 2 · ผิด 1 จุดได้ 1 · ผิดตั้งแต่ 2 จุดได้ 0 · V13 ได้ส่วนละ 1 · ข้ออื่นต้องผ่านทุกเงื่อนไขในแถว
