"""Who gets the agent, and who is asked "How do you want to work?".

Checked on every message, not only when home loads.
The ``creator_agent`` feature flag switches the whole thing off per platform from /admin.
"""

from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from .. import feature_flags
from .loop import agent_configured

DEFAULT_DAILY_TURNS = 150
DEFAULT_ONBOARDING_SINCE = "2026-11-24T00:00:00+00:00"


def daily_turn_limit() -> int:
    try:
        return max(1, int(os.getenv("AGENT_DAILY_TURN_LIMIT", str(DEFAULT_DAILY_TURNS))))
    except ValueError:
        return DEFAULT_DAILY_TURNS


def onboarding_since() -> datetime:
    raw = os.getenv("AGENT_ONBOARDING_SINCE") or DEFAULT_ONBOARDING_SINCE
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        parsed = datetime.fromisoformat(DEFAULT_ONBOARDING_SINCE)
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


async def agent_access(
    db: AsyncSession, user_id: str, team_id: Optional[str], platform: feature_flags.Platform
) -> dict:
    """``{"available", "reason", "access", "trial", "plan"}``."""
    del team_id
    if not await feature_flags.is_enabled(db, feature_flags.CREATOR_AGENT, platform=platform, user_id=user_id):
        return {"available": False, "reason": "disabled", "access": None, "trial": None, "plan": None}
    if not agent_configured():
        return {"available": False, "reason": "not_configured", "access": None, "trial": None, "plan": None}
    return {"available": True, "reason": None, "access": "full", "trial": None, "plan": None}


async def offer_choice(db: AsyncSession, user_id: str, access: dict, mode: Optional[str]) -> bool:
    """Whether home asks "How do you want to work?" (only before a choice was saved)."""
    if mode is not None or access.get("reason") in {"disabled", "not_configured"}:
        return False
    if access.get("access") == "full":
        return True
    row = (await db.execute(text('SELECT "createdAt" AS created FROM users WHERE id = :id'), {"id": user_id})).fetchone()
    created = getattr(row, "created", None) if row else None
    if created is None:
        return False
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    return created >= onboarding_since()


async def home_mode(db: AsyncSession, user_id: str) -> Optional[str]:
    row = (await db.execute(text("SELECT home_mode FROM users WHERE id = :id"), {"id": user_id})).fetchone()
    value = getattr(row, "home_mode", None) if row else None
    return value if value in {"agent", "manual"} else None


async def first_name(db: AsyncSession, user_id: str) -> Optional[str]:
    row = (await db.execute(text("SELECT name FROM users WHERE id = :id"), {"id": user_id})).fetchone()
    name = (getattr(row, "name", None) or "").strip()
    return name.split()[0][:40] if name else None
