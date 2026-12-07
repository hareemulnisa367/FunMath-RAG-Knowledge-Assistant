# FunMath Academy · RAG Knowledge Assistant

A retrieval-augmented generation (RAG) assistant that answers students' questions about the **Cambridge O Level Mathematics (4024)** and **AS & A Level Mathematics (9709)** syllabuses. Every answer is grounded in the uploaded PDFs and cites the **document and page number** it came from. If the documents don't cover a question, the assistant says so instead of guessing.

Built with **n8n** (one workflow), **Google Gemini** (embeddings + answers), **Qdrant Cloud** (vector search) and **n8n Data Tables**, plus a small web dashboard.

![Ask FunMath chat](screenshots/dashboard-chat.png)

---

## Features

**Document ingestion**
- PDF upload through a secured webhook, with file-type, size and subject validation
- SHA-256 fingerprint: an identical file is never stored twice
- Re-uploading a changed version of a document replaces its old chunks automatically
- Text extracted **page by page**, so every chunk keeps its page number
- Gemini embeddings (`gemini-embedding-001`, 768 dimensions) stored in Qdrant
- A document registry in n8n Data Tables (pages, chunks, status)

**Question answering**
- Semantic search in Qdrant, with an optional subject filter (4024 / 9709)
- A score threshold: weak matches get an honest "not enough information" reply
- Answers use **only** the retrieved passages, with inline citations like `[S1, S2]`
- Follow-up questions ("Can I use a calculator in **that** paper?") are rewritten into standalone questions using the chat history
- Unanswered questions are logged, so you can see which documents are missing

**Management**
- List and delete documents
- 👍 / 👎 feedback on answers
- An Insights endpoint for unanswered questions and feedback statistics
- Clear JSON error responses (400 / 409 / 422 / 502) instead of silent failures

---

## Architecture

```mermaid
flowchart LR
    D[Dashboard<br/>index.html] -- X-API-Key --> W{{n8n webhooks}}
    W --> C[RAG Config + Router]
    C --> I[Ingest]
    C --> A[Ask]
    C --> L[List / Delete / Feedback]
    W --> S[Insights]
    I -- embed --> G[(Gemini API)]
    A -- embed + answer --> G
    I -- store chunks --> Q[(Qdrant Cloud)]
    A -- search --> Q
    I & L & S -- registry, logs --> T[(n8n Data Tables)]
```

**Ingestion:** Validate → SHA-256 → Extract text per page → Duplicate / update check → Chunk (1,200 characters, 200 overlap) → Embed in batches of 20 → Upsert to Qdrant → Registry row

**Answering:** Validate → Rewrite follow-up → Embed question → Qdrant search (top 5) → Threshold (0.55) → Grounded Gemini answer → Keep only the sources actually cited

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| POST | `/rag/ingest` | Upload a PDF (multipart: `file`, `title`, `subject_code`) |
| POST | `/rag/ask` | Ask a question (`question`, `subject_code?`, `session_id?`, `history?`) |
| GET | `/rag/documents` | List the knowledge base |
| POST | `/rag/delete` | Delete a document (`document_id`) |
| POST | `/rag/feedback` | Rate an answer (`rating: up \| down`) |
| GET | `/rag/insights` | Unanswered questions + feedback stats |

All endpoints require the `X-API-Key` header. Full request and response examples: [docs/API.md](docs/API.md).

---

## Test results (real data)

| Test | Result |
|---|---|
| Ingest 4024 syllabus | 49 pages → 86 chunks ✅ |
| Ingest 9709 syllabus | 62 pages → 132 chunks ✅ (paced for the free Gemini tier) |
| Upload the same file again | 409 Duplicate, nothing stored ✅ |
| "What papers do 4024 students take?" | 2 papers, 2 hours each, cited pages 48 and 9 ✅ |
| Follow-up "Can I use a calculator in the first one?" | Rewritten to "…in Paper 1?" → "No" ✅ |
| "Which topics are in Pure Mathematics 1?" | 8 topics from 9709 page 9 only (subject filter) ✅ |
| "Boiling point of mercury?" (off-topic) | "Not enough information", logged (best score 0.458) ✅ |

Relevant questions scored **0.73 to 0.80**. Unrelated ones scored about **0.46**, so a **0.55** threshold separates them clearly.

---

## Quick start

1. Create a free **Qdrant Cloud** cluster and a collection (`size 768`, `Cosine`) with keyword indexes on `document_id`, `subject_code` and `file_hash`.
2. Create three **n8n Data Tables**: `rag_documents`, `rag_unanswered`, `rag_feedback`.
3. Import [`workflow/RAG_Knowledge_Assistant_template.json`](workflow/RAG_Knowledge_Assistant_template.json) into n8n.
4. Add the credentials, set `qdrant_url` in the **RAG Config** node, select the tables, then **Publish**.
5. Open `dashboard/index.html`, go to **Settings**, and paste your webhook address and key.

Step-by-step instructions with screenshots: **[docs/SETUP.md](docs/SETUP.md)**

## Dashboard

A single-page dashboard (plain HTML/CSS/JS, no build step) in the same design as the FunMath Academy Email Desk:

| Page | What it does |
|---|---|
| 💬 Ask FunMath | Chat with subject filter, citations, page numbers, follow-ups, 👍/👎 |
| 📚 Knowledge base | Drag-and-drop PDF upload, document table, delete |
| 📊 Insights | Questions the documents couldn't answer + feedback |
| ⚙️ Settings | Webhook address and key, stored only in the browser |

![Knowledge base](screenshots/dashboard-knowledge-base.png)
![Insights](screenshots/dashboard-insights.png)
![n8n workflow](screenshots/n8n-workflow.png)

The key is **never** written into the files, so the dashboard code is safe to share.

---

## Project structure

```
workflow/   n8n workflow (importable JSON, no credentials or private IDs)
dashboard/  index.html, app.js, styles.css, logo.svg
docs/       SETUP.md (installation), API.md (endpoint reference)
screenshots/
```

## Limitations

- Text-based PDFs only. Scanned or image-only pages produce no text (the API returns 422).
- The free Gemini tier allows 100 embeddings per minute, so large PDFs take a few minutes to ingest.
- n8n runs locally in this version, so the dashboard works on the same computer. Public access needs a hosted n8n.
- Answers depend on what the documents contain. Unanswered questions show what to add next.

## Tech stack

n8n 2.44.6 · Google Gemini API (`gemini-embedding-001`, `gemini-flash-lite-latest`) · Qdrant Cloud (free tier) · n8n Data Tables · HTML/CSS/JavaScript

## Author

**Hareem Un Nisa**, Mathematics & Physics tutor and founder of FunMath Academy (O Level and A Level Mathematics).
