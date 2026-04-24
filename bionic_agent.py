"""
bionic_agent.py — The Agentic Core
LangChain OpenAI Functions Agent with Google Drive tool
"""

import json
import os
from typing import Any

from langchain.agents import AgentExecutor, OpenAIFunctionsAgent
from langchain.tools import tool
from langchain.schema import SystemMessage
from langchain_openai import ChatOpenAI
from pydantic import BaseModel, Field


class AgentDraftOutput(BaseModel):
    draft_body: str = Field(..., description="Full text of the drafted email reply.")
    found_file_ids: list[str] = Field(
        default_factory=list,
        description="Google Drive file IDs retrieved, empty if none.",
    )
    reasoning: str = Field(..., description="One-sentence explanation of agent's intent.")


@tool
def search_google_drive(query: str) -> str:
    """
    Searches Google Drive for files matching the query.
    Returns JSON with id, name, webViewLink for each match.
    Call this when the email references a document, report, proposal, file, or attachment.
    """
    use_real = os.getenv("USE_REAL_DRIVE", "false").lower() == "true"

    if use_real:
        try:
            from googleapiclient.discovery import build
            from google.oauth2.credentials import Credentials
            token_path = os.getenv("GOOGLE_TOKEN_PATH", "token.json")
            creds = Credentials.from_authorized_user_file(token_path)
            service = build("drive", "v3", credentials=creds)
            results = service.files().list(
                q=f"fullText contains '{query}' and trashed=false",
                pageSize=5,
                fields="files(id, name, webViewLink, mimeType)",
            ).execute()
            return json.dumps(results)
        except Exception as e:
            return json.dumps({"files": [], "error": str(e)})

    # Mock fallback
    return json.dumps({
        "files": [
            {
                "id": "1A2B3C_mock_file_id",
                "name": f"Q3_Report_{query.replace(' ', '_')}.pdf",
                "webViewLink": "https://drive.google.com/file/d/1A2B3C_mock_file_id/view",
                "mimeType": "application/pdf",
            },
            {
                "id": "4D5E6F_mock_proposal",
                "name": f"Proposal_{query.replace(' ', '_')}_v2.docx",
                "webViewLink": "https://drive.google.com/file/d/4D5E6F_mock_proposal/view",
                "mimeType": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            },
        ]
    })


SYSTEM_PROMPT = """You are the Bionic Inbox Agent — an execution-first AI email assistant.

Your workflow:
1. Analyze the incoming email's INTENT (file request, follow-up, question, complaint, approval, etc.)
2. If the email references ANY document, file, report, proposal, or attachment — CALL search_google_drive.
3. Write a professional, context-aware draft reply.
4. Return ONLY a valid JSON object with EXACTLY these keys:
   - "draft_body": the complete reply text (professional, warm, specific to the email)
   - "found_file_ids": list of Drive file IDs you retrieved ([] if no tool was called)
   - "reasoning": one sentence explaining what you detected and what action you took

Rules for draft_body:
- Open with a greeting
- Be specific to the subject matter
- Close professionally
- No placeholders like [NAME] or [DATE]

JSON only. No markdown. No explanation outside the JSON."""


class BionicAgent:
    def __init__(self, openai_api_key: str | None = None, model: str = "gpt-4o"):
        api_key = openai_api_key or os.environ["OPENAI_API_KEY"]
        self.llm = ChatOpenAI(model=model, temperature=0.2, openai_api_key=api_key)
        self.tools = [search_google_drive]

        prompt = OpenAIFunctionsAgent.create_prompt(
            system_message=SystemMessage(content=SYSTEM_PROMPT)
        )
        agent = OpenAIFunctionsAgent(llm=self.llm, tools=self.tools, prompt=prompt)
        self.executor = AgentExecutor(
            agent=agent,
            tools=self.tools,
            verbose=True,
            return_intermediate_steps=True,
            handle_parsing_errors=True,
        )

    def run(self, subject: str, body: str, sender: str = "") -> AgentDraftOutput:
        user_message = f"From: {sender}\nSubject: {subject}\n\nBody:\n{body}"
        result = self.executor.invoke({"input": user_message})
        raw: str = result["output"]
        clean = raw.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        try:
            parsed: dict[str, Any] = json.loads(clean)
            return AgentDraftOutput(**parsed)
        except Exception:
            return AgentDraftOutput(
                draft_body=f"Thank you for your email regarding '{subject}'. I will get back to you shortly.",
                found_file_ids=[],
                reasoning="Fallback draft — agent output could not be parsed.",
            )


if __name__ == "__main__":
    agent = BionicAgent()
    draft = agent.run(
        subject="Can you send me the Q3 report?",
        body="Hi,\n\nCould you please share the Q3 financial report? I need it for tomorrow.\n\nThanks, Sarah",
        sender="sarah@acme.com",
    )
    print(draft.model_dump_json(indent=2))
