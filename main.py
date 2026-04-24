"""
main.py — FastAPI Backend for Bionic Inbox
Handles Nylas webhooks, agent orchestration, HITL staging, and approval.
"""

import os
import sqlite3
import json
import hmac
import hashlib
from datetime import datetime, timezone
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, Request, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from dotenv import load_dotenv

load_dotenv()

from bionic_agent import BionicAgent, AgentDraftOutput


# ---------------------------------------------------------------------------
# Database
# ---------------------------------------------------------------------------

DB_PATH = os.getenv("DB_PATH", "bionic_inbox.db")


def init_db():
    con = sqlite3.connect(DB_PATH)
    con.execute("""
        CREATE TABLE IF NOT EXISTS staging_drafts (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            created_at      TEXT    NOT NULL,
            status          TEXT    NOT NULL DEFAULT 'pending',
            email_subject   TEXT    NOT NULL,
            email_body      TEXT    NOT NULL,
            sender          TEXT    NOT NULL DEFAULT '',
            draft_body      TEXT    NOT NULL,
            file_ids        TEXT    NOT NULL DEFAULT '[]',
            reasoning       TEXT    NOT NULL,
            nylas_thread_id TEXT,
            nylas_message_id TEXT
        )
    """)
    con.commit()
    con.close()


def get_db():
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    return con


# ---------------------------------------------------------------------------
# Lifespan
# ---------------------------------------------------------------------------

@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    app.state.agent = BionicAgent()
    yield


app = FastAPI(title="Bionic Inbox API", version="1.0.0", lifespan=lifespan)

FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:3000")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_URL, "http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class NylasWebhookPayload(BaseModel):
    subject: str = ""
    body: str = ""
    sender: str = ""
    thread_id: str | None = None
    message_id: str | None = None


class SimulateEmailRequest(BaseModel):
    subject: str
    body: str
    sender: str = "demo@example.com"
    thread_id: str | None = None


class ApprovalRequest(BaseModel):
    draft_id: int
    action: str = Field(..., pattern="^(approved|rejected)$")


class StagingDraft(BaseModel):
    id: int
    created_at: str
    status: str
    email_subject: str
    email_body: str
    sender: str
    draft_body: str
    file_ids: list[str]
    reasoning: str
    nylas_thread_id: str | None
    nylas_message_id: str | None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def row_to_draft(row) -> StagingDraft:
    return StagingDraft(
        id=row["id"],
        created_at=row["created_at"],
        status=row["status"],
        email_subject=row["email_subject"],
        email_body=row["email_body"],
        sender=row["sender"],
        draft_body=row["draft_body"],
        file_ids=json.loads(row["file_ids"]),
        reasoning=row["reasoning"],
        nylas_thread_id=row["nylas_thread_id"],
        nylas_message_id=row["nylas_message_id"],
    )


def run_agent_and_store(
    agent: BionicAgent,
    subject: str,
    body: str,
    sender: str = "",
    thread_id: str | None = None,
    message_id: str | None = None,
) -> int:
    draft: AgentDraftOutput = agent.run(subject=subject, body=body, sender=sender)
    con = get_db()
    cur = con.execute(
        """
        INSERT INTO staging_drafts
            (created_at, status, email_subject, email_body, sender,
             draft_body, file_ids, reasoning, nylas_thread_id, nylas_message_id)
        VALUES (?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            datetime.now(timezone.utc).isoformat(),
            subject,
            body,
            sender,
            draft.draft_body,
            json.dumps(draft.found_file_ids),
            draft.reasoning,
            thread_id,
            message_id,
        ),
    )
    draft_id = cur.lastrowid
    con.commit()
    con.close()
    return draft_id


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@app.get("/health")
async def health():
    return {"status": "ok", "service": "Bionic Inbox API", "version": "1.0.0"}


@app.post("/webhook/email", status_code=201)
async def nylas_webhook(request: Request):
    """
    Receives raw Nylas v3 webhook. Verifies signature and processes new emails.
    """
    raw_body = await request.body()

    # Verify Nylas webhook signature if secret is set
    nylas_secret = os.getenv("NYLAS_WEBHOOK_SECRET")
    if nylas_secret:
        sig = request.headers.get("x-nylas-signature", "")
        expected = hmac.new(
            nylas_secret.encode(),
            raw_body,
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(sig, expected):
            raise HTTPException(status_code=401, detail="Invalid webhook signature")

    try:
        payload: dict[str, Any] = json.loads(raw_body)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    # Handle Nylas v3 webhook structure
    trigger = payload.get("type", "")
    if trigger not in ("message.created", "message.updated", ""):
        return {"message": f"Ignored trigger type: {trigger}"}

    obj = payload.get("data", {}).get("object", payload)

    subject = obj.get("subject", "No Subject")
    body_raw = obj.get("body", obj.get("snippet", ""))
    thread_id = obj.get("thread_id")
    message_id = obj.get("id")
    sender_list = obj.get("from", [{}])
    sender = sender_list[0].get("email", "") if isinstance(sender_list, list) else ""

    agent: BionicAgent = request.app.state.agent
    draft_id = run_agent_and_store(agent, subject, body_raw, sender, thread_id, message_id)

    return {"draft_id": draft_id, "status": "pending"}


@app.post("/simulate", status_code=201)
async def simulate_email(req: SimulateEmailRequest, request: Request):
    """
    Send a test email without Nylas — perfect for demos.
    """
    agent: BionicAgent = request.app.state.agent
    draft_id = run_agent_and_store(
        agent, req.subject, req.body, req.sender, req.thread_id
    )
    con = get_db()
    row = con.execute("SELECT * FROM staging_drafts WHERE id = ?", (draft_id,)).fetchone()
    con.close()
    return row_to_draft(row)


@app.get("/drafts", response_model=list[StagingDraft])
async def list_drafts(status: str = "pending", limit: int = 50):
    con = get_db()
    rows = con.execute(
        "SELECT * FROM staging_drafts WHERE status = ? ORDER BY created_at DESC LIMIT ?",
        (status, limit),
    ).fetchall()
    con.close()
    return [row_to_draft(r) for r in rows]


@app.get("/drafts/{draft_id}", response_model=StagingDraft)
async def get_draft(draft_id: int):
    con = get_db()
    row = con.execute("SELECT * FROM staging_drafts WHERE id = ?", (draft_id,)).fetchone()
    con.close()
    if not row:
        raise HTTPException(status_code=404, detail="Draft not found")
    return row_to_draft(row)


@app.post("/drafts/{draft_id}/approve")
async def approve_draft(draft_id: int, req: ApprovalRequest, request: Request):
    """
    HITL approval. Approved drafts trigger Nylas send if configured.
    """
    con = get_db()
    row = con.execute("SELECT * FROM staging_drafts WHERE id = ?", (draft_id,)).fetchone()
    if not row:
        con.close()
        raise HTTPException(status_code=404, detail="Draft not found")

    draft = row_to_draft(row)
    if draft.status != "pending":
        con.close()
        raise HTTPException(status_code=400, detail=f"Draft is already {draft.status}")

    con.execute(
        "UPDATE staging_drafts SET status = ? WHERE id = ?",
        (req.action, draft_id),
    )
    con.commit()
    con.close()

    if req.action == "approved":
        nylas_key = os.getenv("NYLAS_API_KEY")
        nylas_grant = os.getenv("NYLAS_GRANT_ID")

        if nylas_key and nylas_grant:
            try:
                from nylas import Client
                nylas_client = Client(api_key=nylas_key)
                nylas_client.messages.send(
                    nylas_grant,
                    request_body={
                        "subject": f"Re: {draft.email_subject}",
                        "body": draft.draft_body,
                        "reply_to_message_id": draft.nylas_message_id,
                    },
                )
                return {"message": "Draft approved and email sent via Nylas.", "draft_id": draft_id}
            except Exception as e:
                return {"message": f"Draft approved but Nylas send failed: {str(e)}", "draft_id": draft_id}
        else:
            return {"message": "Draft approved (Nylas not configured — set NYLAS_API_KEY and NYLAS_GRANT_ID to enable sending).", "draft_id": draft_id}

    return {"message": "Draft rejected and archived.", "draft_id": draft_id}


@app.delete("/drafts/{draft_id}")
async def delete_draft(draft_id: int):
    con = get_db()
    con.execute("DELETE FROM staging_drafts WHERE id = ?", (draft_id,))
    con.commit()
    con.close()
    return {"message": f"Draft {draft_id} deleted."}


@app.get("/stats")
async def stats():
    con = get_db()
    pending  = con.execute("SELECT COUNT(*) FROM staging_drafts WHERE status='pending'").fetchone()[0]
    approved = con.execute("SELECT COUNT(*) FROM staging_drafts WHERE status='approved'").fetchone()[0]
    rejected = con.execute("SELECT COUNT(*) FROM staging_drafts WHERE status='rejected'").fetchone()[0]
    con.close()
    return {"pending": pending, "approved": approved, "rejected": rejected, "total": pending + approved + rejected}
