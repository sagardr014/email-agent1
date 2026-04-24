# 🧠 Bionic Inbox

Execution-first AI email agent with Human-in-the-Loop approval.

**Stack**: FastAPI · LangChain · OpenAI Functions · Next.js 14 · SQLite  
**Deploy**: Render (backend) + Render Static Site (frontend)

---

## Project structure

```
bionic-inbox/
├── backend/
│   ├── bionic_agent.py     # LangChain agent + Google Drive tool
│   ├── main.py             # FastAPI webhook handler + HITL endpoints
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/app/
│   │   ├── page.tsx        # Staging dashboard
│   │   ├── page.module.css
│   │   ├── layout.tsx
│   │   └── globals.css
│   ├── package.json
│   └── .env.example
└── README.md
```

---

## Local development

### Backend
```bash
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # fill in OPENAI_API_KEY
uvicorn main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
cp .env.example .env.local   # set NEXT_PUBLIC_API_URL=http://localhost:8000
npm run dev
```

Open http://localhost:3000 — use the simulator panel to fire test emails.

---

## Deploying to Render

### 1. Backend (Web Service)

| Field | Value |
|---|---|
| Root directory | `backend` |
| Build command | `pip install -r requirements.txt` |
| Start command | `uvicorn main:app --host 0.0.0.0 --port $PORT` |
| Runtime | Python 3.11 |

**Environment variables to set in Render dashboard:**
- `OPENAI_API_KEY` — your OpenAI key
- `NYLAS_API_KEY` — optional, enables real email sending
- `NYLAS_GRANT_ID` — optional
- `FRONTEND_URL` — your Render frontend URL (for CORS)

### 2. Frontend (Static Site)

| Field | Value |
|---|---|
| Root directory | `frontend` |
| Build command | `npm install && npm run build` |
| Publish directory | `frontend/.next` |
| Runtime | Node |

**Environment variables:**
- `NEXT_PUBLIC_API_URL` — your Render backend URL

---

## How the agent works

1. Email arrives → POST `/webhook/email` (or `/simulate` for demos)
2. `BionicAgent.run()` sends subject+body to GPT-4o via LangChain
3. GPT-4o decides whether to call `search_google_drive` tool (function calling)
4. Agent returns strict JSON: `{ draft_body, found_file_ids, reasoning }`
5. Draft stored in SQLite with status `pending`
6. Dashboard shows original email vs AI draft side-by-side
7. Human clicks Approve → POST `/drafts/{id}/approve` → Nylas sends email

---

## Nylas webhook (real emails)

```bash
# Register your deployed backend URL as a Nylas webhook
curl -X POST https://api.us.nylas.com/v3/webhooks \
  -H "Authorization: Bearer $NYLAS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "trigger_types": ["message.created"],
    "webhook_url": "https://your-backend.onrender.com/webhook/email"
  }'
```
