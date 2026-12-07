# API reference

Base URL: `http://localhost:5678/webhook` (published workflow). While testing in the n8n editor, use `/webhook-test`.

Every request needs the header:
```
X-API-Key: <your RAG key>
```
Missing or wrong key → n8n replies `403 Authorization data is wrong!`

---

## POST /rag/ingest

Upload a PDF as `multipart/form-data`.

| Field | Required | Notes |
|---|---|---|
| `file` | ✅ | PDF, max 25 MB, text-based |
| `subject_code` | ✅ | `4024`, `9709` or `general` (configurable) |
| `title` | – | defaults to the file name |
| `document_id` | – | defaults to `subject_code-title` as a slug |

**201 Created**
```json
{ "success": true, "action": "created",
  "document": { "document_id": "4024-o-level-mathematics-4024-syllabus", "title": "O Level Mathematics 4024 Syllabus",
    "subject_code": "4024", "file_name": "Syllabus-4024.pdf", "file_hash": "6a5038ae…", "page_count": 49, "chunk_count": 86, "status": "indexed" } }
```
`action` is `"updated"` when a new version of an existing `document_id` replaced its old chunks.

| Status | When |
|---|---|
| 400 | No file, not a PDF, too large, or invalid `subject_code` |
| 409 | The exact same file (same SHA-256) is already stored |
| 422 | The PDF can't be read or has no extractable text |
| 502 | Gemini or Qdrant failed (the message gives the reason, e.g. quota) |

## POST /rag/ask

```json
{ "question": "Can I use a calculator in the first one?",
  "subject_code": "4024",
  "session_id": "test-1",
  "history": [
    { "role": "user", "content": "What papers do students take for O Level 4024?" },
    { "role": "assistant", "content": "Paper 1 (Non-calculator) and Paper 2 (Calculator)…" } ] }
```
`subject_code` and `history` are optional. The last 6 history turns are used.

**200 – answered**
```json
{ "success": true, "answered": true, "answer_id": "a-mxbvsokfkadh5t", "session_id": "test-1",
  "question": "Can I use a calculator in the first one?",
  "standalone_question": "Can I use a calculator in O Level Mathematics 4024 Paper 1?",
  "answer": "No, you cannot use a calculator in Paper 1 [S1, S2]. Paper 1 is the non-calculator paper…",
  "sources": [
    { "ref": "S1", "document_id": "4024-o-level-mathematics-4024-syllabus", "document_title": "O Level Mathematics 4024 Syllabus", "subject_code": "4024", "page_number": 36, "score": 0.802 },
    { "ref": "S2", "document_id": "4024-o-level-mathematics-4024-syllabus", "document_title": "O Level Mathematics 4024 Syllabus", "subject_code": "4024", "page_number": 9, "score": 0.77 } ] }
```

**200 – not covered by the documents** (also logged to `rag_unanswered`)
```json
{ "success": true, "answered": false, "session_id": "test-2",
  "answer": "I couldn't find enough information in the knowledge base to answer that…", "sources": [] }
```

Errors: `400` invalid question (fewer than 3 or more than 1,000 characters), `502` Gemini or Qdrant failure.

## GET /rag/documents

```json
{ "success": true, "count": 2, "documents": [
  { "document_id": "9709-as-and-a-level-mathematics-9709-syllabus", "title": "AS and A Level Mathematics 9709 Syllabus",
    "subject_code": "9709", "file_name": "…pdf", "page_count": 62, "chunk_count": 132, "status": "indexed",
    "uploaded_at": "2026-12-06T…Z", "updated_at": "2026-12-06T…Z" } ] }
```

## POST /rag/delete

```json
{ "document_id": "4024-o-level-mathematics-4024-syllabus" }
```
`200` `{ "success": true, … }` · `404` not in the registry (matching chunks are still removed) · `400` missing or invalid ID.

## POST /rag/feedback

```json
{ "session_id": "test-1", "question": "…", "answer": "…", "rating": "up", "comment": "Clear and correct" }
```
`201` `{ "success": true, "message": "Thank you for your feedback!" }` · `400` if `rating` is not `up` or `down`.

## GET /rag/insights

```json
{ "success": true,
  "stats": { "unanswered_count": 1, "feedback_up": 2, "feedback_down": 0 },
  "unanswered": [ { "question": "What is the boiling point of mercury in Kelvin?", "subject_code": "4024", "top_score": 0.458, "created_at": "…" } ],
  "feedback": [ { "question": "…", "rating": "up", "comment": "Clear and correct", "created_at": "…" } ] }
```
