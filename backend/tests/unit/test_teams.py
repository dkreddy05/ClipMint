"""Unit tests for multi-tenant Team workspaces, auth, isolation, concurrency, and email."""

import hashlib
import hmac
import time
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException
from starlette.requests import Request

from src.api.routes import social as social_routes
from src.api.routes import tasks as task_routes
from src.auth_headers import (
    AuthContext,
    get_signed_identity,
    resolve_auth_context,
)
from src.config import Config
from src.services.team_email_service import build_team_invitation_email
from src.workers.video_admission import _concurrency_limit, _slot_owner


def _request(headers: dict[str, str]) -> Request:
    return Request(
        {
            "type": "http",
            "method": "GET",
            "path": "/",
            "headers": [
                (k.lower().encode("utf-8"), v.encode("utf-8"))
                for k, v in headers.items()
            ],
        }
    )


def _signed_headers(secret: str, user_id: str, team_id: str | None = None) -> dict[str, str]:
    ts = str(int(time.time()))
    payload = f"{user_id}:{team_id}:{ts}" if team_id else f"{user_id}:{ts}"
    sig = hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    out = {
        "x-clipmint-user-id": user_id,
        "x-clipmint-ts": ts,
        "x-clipmint-signature": sig,
    }
    if team_id:
        out["x-clipmint-team-id"] = team_id
    return out


# ---------------------------------------------------------------------------
# 1. Signed Team Header Verification & API Key Membership Lookup
# ---------------------------------------------------------------------------


def test_signed_team_header_accepts_valid_and_rejects_tampering():
    secret = "test-team-signing-secret"
    config = Config()
    config.backend_auth_secret = secret
    config.allow_unsigned_backend_auth = False

    headers = _signed_headers(secret, "user-1", "team-alpha")
    user_id, team_id = get_signed_identity(_request(headers), config)
    assert user_id == "user-1"
    assert team_id == "team-alpha"

    tampered = dict(headers, **{"x-clipmint-team-id": "team-beta"})
    with pytest.raises(HTTPException) as exc:
        get_signed_identity(_request(tampered), config)
    assert exc.value.status_code == 401

    legacy = _signed_headers(secret, "user-1", None)
    assert get_signed_identity(_request(legacy), config) == ("user-1", None)


@pytest.mark.asyncio
async def test_resolve_auth_context_verifies_active_team_membership(monkeypatch):
    secret = "test-team-signing-secret"
    config = Config()
    config.backend_auth_secret = secret
    config.allow_unsigned_backend_auth = False
    monkeypatch.setattr("src.auth_headers.extract_api_key", lambda _req: None)
    monkeypatch.setattr(
        "src.repositories.team_repository.TeamRepository.get_member_role",
        AsyncMock(return_value="admin"),
    )

    ctx = await resolve_auth_context(_request(_signed_headers(secret, "user-1", "team-alpha")), object(), config)  # type: ignore[arg-type]
    assert ctx == AuthContext(user_id="user-1", team_id="team-alpha", team_role="admin", via_api_key=False)

    monkeypatch.setattr(
        "src.repositories.team_repository.TeamRepository.get_member_role",
        AsyncMock(return_value=None),
    )
    with pytest.raises(HTTPException) as exc:
        await resolve_auth_context(_request(_signed_headers(secret, "user-1", "team-alpha")), object(), config)  # type: ignore[arg-type]
    assert exc.value.status_code == 403


@pytest.mark.asyncio
async def test_resolve_auth_context_verifies_team_api_key_membership(monkeypatch):
    config = Config()
    monkeypatch.setattr("src.auth_headers.extract_api_key", lambda _req: "sk_live_test")
    monkeypatch.setattr(
        "src.repositories.api_key_repository.ApiKeyRepository.resolve_key_context",
        AsyncMock(return_value={"user_id": "user-1", "team_id": "team-alpha"}),
    )
    monkeypatch.setattr(
        "src.repositories.team_repository.TeamRepository.get_member_role",
        AsyncMock(return_value="member"),
    )

    ctx = await resolve_auth_context(_request({}), object(), config)  # type: ignore[arg-type]
    assert ctx == AuthContext(user_id="user-1", team_id="team-alpha", team_role="member", via_api_key=True)

    monkeypatch.setattr(
        "src.repositories.team_repository.TeamRepository.get_member_role",
        AsyncMock(return_value=None),
    )
    with pytest.raises(HTTPException) as exc:
        await resolve_auth_context(_request({}), object(), config)  # type: ignore[arg-type]
    assert exc.value.status_code == 403


# ---------------------------------------------------------------------------
# 2. Cross-Team Tenant Isolation (Tasks & Social Roles)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_task_tenant_isolation_blocks_outsiders_and_cross_team_keys(monkeypatch):
    team_task = {"id": "t-1", "user_id": "owner-1", "team_id": "team-alpha", "status": "completed"}
    personal_task = {"id": "t-2", "user_id": "owner-1", "team_id": None, "status": "completed"}

    monkeypatch.setattr(
        "src.api.routes.tasks.TeamRepository.is_member",
        AsyncMock(return_value=True),
    )
    teammate_ctx = AuthContext(user_id="editor-2", team_id="team-alpha", team_role="member")
    assert await task_routes._can_access_task(teammate_ctx, object(), team_task) is True  # type: ignore[arg-type]

    monkeypatch.setattr(
        "src.api.routes.tasks.TeamRepository.is_member",
        AsyncMock(return_value=False),
    )
    outsider_ctx = AuthContext(user_id="outsider", team_id=None)
    assert await task_routes._can_access_task(outsider_ctx, object(), team_task) is False  # type: ignore[arg-type]

    other_team_key = AuthContext(
        user_id="owner-1", team_id="team-beta", team_role="owner", via_api_key=True
    )
    assert await task_routes._can_access_task(other_team_key, object(), team_task) is False  # type: ignore[arg-type]
    assert await task_routes._can_access_task(other_team_key, object(), personal_task) is False  # type: ignore[arg-type]


@pytest.mark.asyncio
async def test_social_connection_management_blocks_team_members(monkeypatch):
    monkeypatch.setattr(
        "src.api.routes.social._service",
        lambda _req, _db: SimpleNamespace(has_access=AsyncMock(return_value=True)),
    )

    member_ctx = AuthContext(user_id="u-1", team_id="team-alpha", team_role="member")
    monkeypatch.setattr("src.api.routes.social._auth_context", AsyncMock(return_value=member_ctx))
    with pytest.raises(HTTPException) as exc:
        await social_routes._allowed_context(object(), object(), require_team_manager=True)  # type: ignore[arg-type]
    assert exc.value.status_code == 403

    for ctx in (
        AuthContext(user_id="u-2", team_id="team-alpha", team_role="admin"),
        AuthContext(user_id="u-3", team_id="team-alpha", team_role="owner"),
        AuthContext(user_id="u-4", team_id=None),
    ):
        monkeypatch.setattr("src.api.routes.social._auth_context", AsyncMock(return_value=ctx))
        resolved = await social_routes._allowed_context(object(), object(), require_team_manager=True)  # type: ignore[arg-type]
        assert resolved == ctx


# ---------------------------------------------------------------------------
# 3. Team Concurrency Slot & Invite Email Formatting
# ---------------------------------------------------------------------------


def test_video_admission_uses_team_concurrency_bucket():
    config = Config()
    config.video_job_user_concurrency = 2
    config.video_job_team_concurrency = 4

    assert _slot_owner("user-1", None) == "user-1"
    assert _concurrency_limit(config, None) == 2

    assert _slot_owner("user-1", "team-alpha") == "team:team-alpha"
    assert _concurrency_limit(config, "team-alpha") == 4


def test_team_concurrency_defaults_above_a_personal_account(monkeypatch):
    monkeypatch.delenv("VIDEO_JOB_TEAM_CONCURRENCY", raising=False)
    monkeypatch.setenv("VIDEO_JOB_USER_CONCURRENCY", "3")
    config = Config()

    assert config.video_job_user_concurrency == 3
    assert config.video_job_team_concurrency == 4
    assert _concurrency_limit(config, "team-alpha") > _concurrency_limit(config, None)


def test_team_email_service_builds_invitation_email():
    content = build_team_invitation_email(
        team_name="Demo Clip Crew",
        inviter_name="Alex",
        role="admin",
        invite_url="https://clipmint.example.com/invite/sample-token",
    )
    assert "Demo Clip Crew" in content.subject
    assert "Alex" in content.html
    assert "an admin" in content.html
    assert "https://clipmint.example.com/invite/sample-token" in content.html
    assert "https://clipmint.example.com/invite/sample-token" in content.text
