# Setup guide

Time needed: about 30–40 minutes. Tested on **n8n 2.44.6** (self-hosted, Windows 11).

## What you need

| Service | Plan | Used for |
|---|---|---|
| n8n | self-hosted or cloud | the workflow |
| Google AI Studio | free API key | Gemini embeddings and answers |
| Qdrant Cloud | free cluster (1 GB) | storing and searching chunks |

---

## 1. Qdrant Cloud

1. Sign up at **cloud.qdrant.io**, choose **Create Cluster → Free**, and pick the region closest to you.
2. Copy the **API key** (shown once) and the **cluster endpoint**.
3. Open **Access Cluster → Console** and run these, one at a time:

```
PUT collections/funmath_knowledge
{ "vectors": { "size": 768, "distance": "Cosine" } }
```
```
PUT collections/funmath_knowledge/index
{ "field_name": "document_id", "field_schema": "keyword" }
```
```
PUT collections/funmath_knowledge/index
{ "field_name": "subject_code", "field_schema": "keyword" }
```
```
PUT collections/funmath_knowledge/index
{ "field_name": "file_hash", "field_schema": "keyword" }
```

4. Check with `GET collections/funmath_knowledge`: `size: 768` and three keyword fields under `payload_schema`.

> The indexes are required. Qdrant's strict mode refuses filters on fields that have no index.

## 2. n8n Data Tables

In n8n, go to **Data tables → Create data table** (From scratch). Type column names by hand, with no spaces.

| Table | Columns (string unless marked #number) |
|---|---|
| `rag_documents` | document_id, title, subject_code, file_name, file_hash, page_count #, chunk_count #, status |
| `rag_unanswered` | session_id, question, subject_code, top_score # |
| `rag_feedback` | session_id, question, answer, rating, comment |

## 3. Credentials (n8n → Credentials → Create credential)

| Credential | Type | Fields |
|---|---|---|
| **RAG Key** | Header Auth | Name `X-API-Key`, Value = a long random string you make up |
| **Qdrant** | Header Auth | Name `api-key`, Value = your Qdrant API key |
| **Gemini** | Google Gemini (PaLM) API | your Google AI Studio key |

A random key in Windows PowerShell:
```powershell
-join ((48..57)+(65..90)+(97..122) | Get-Random -Count 40 | ForEach-Object {[char]$_})
```

## 4. Import and configure the workflow

1. **Create workflow → ⋯ → Import from File →** `workflow/RAG_Knowledge_Assistant_template.json`
2. Open **RAG Config** and set:
   ```js
   qdrant_url: 'https://YOUR-CLUSTER.REGION.aws.cloud.qdrant.io:6333',
   ```
   Other settings (models, `top_k`, `score_threshold`, chunk size, subjects, the assistant's role) are explained in the same node.
3. Select credentials:
   - 6 webhooks → **RAG Key**
   - 5 "Qdrant:" nodes → **Qdrant**
   - 4 "Gemini:" nodes → **Gemini**
4. Select the table in all 8 Data Table nodes. In **Registry: Remove Old Row** and **Registry: Delete Row**, re-pick the column **document_id** and the condition **Equals**.
5. **Save**, then **Publish**.

## 5. Dashboard

1. Open `dashboard/index.html` in your browser.
2. Go to **Settings**:
   - Webhook address: `http://localhost:5678/webhook` (or your n8n URL + `/webhook`)
   - Key: your RAG Key value
3. Click **Save & test connection**. The status in the bottom-left should say "Connected to n8n".

## 6. First test

Upload a PDF in **Knowledge base**, or use the command line (Windows):

```
curl.exe -X POST "http://localhost:5678/webhook/rag/ingest" -H "X-API-Key: YOUR_KEY" -F "file=@C:\path\to\syllabus.pdf" -F "title=O Level Mathematics 4024 Syllabus" -F "subject_code=4024"
```

Then ask a question in **Ask FunMath**.

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `Authorization data is wrong!` | Webhook uses a different key | Select the same Header Auth credential on every webhook |
| `webhook ... is not registered` | Workflow not published | Publish it, or use `/webhook-test` while testing in the editor |
| `Quota exceeded ... embed_content_free_tier_requests` | Free Gemini limit (100/min) | Keep **Batch Interval** at 15000 ms in *Gemini: Embed Chunks* |
| `Service unavailable` / 503 | Gemini overloaded | Retry; or use `gemini-flash-lite-latest` |
| Data Table column list shows only id, createdAt, updatedAt | Table not really selected | Pick another table, then pick the right one again |
| 403 in the Qdrant Console | Console lost the key | Click the 🔑 icon and paste the Qdrant API key |
| Free Qdrant cluster paused | Unused for a while | Log in to Qdrant Cloud and resume it; data is kept |
