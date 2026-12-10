import os
from datetime import datetime, timezone
import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(title="BTC AI Analyzer API", version="0.1.0")
origins = [x.strip() for x in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"], allow_headers=["Content-Type"])

class AlertSettings(BaseModel):
    hourly_drop: float = Field(3, ge=0, le=100)
    daily_drop: float = Field(5, ge=0, le=100)
    bottom_score: int = Field(70, ge=0, le=100)

@app.get("/health")
async def health(): return {"status": "ok", "time": datetime.now(timezone.utc).isoformat()}

@app.get("/market/ticker")
async def ticker():
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            response = await client.get("https://public.bitbank.cc/btc_jpy/ticker")
            response.raise_for_status()
            return response.json()["data"]
    except (httpx.HTTPError, KeyError) as exc:
        raise HTTPException(503, "bitbankからデータを取得できません") from exc

@app.post("/settings/validate")
async def validate_settings(settings: AlertSettings): return settings
