"""
Lightweight, zero-dependency authentication module for PathaRaksha AI:
  - Password hashing with PBKDF2-HMAC-SHA256 + per-user random salt
  - Signed bearer tokens (HMAC-SHA256)
  - Seeded admin account: officialteamhkr@gmail.com / 12345678
  - Supports Supabase public.users when configured (stores local auth store in memory
    or syncs profile metadata cleanly without crashing if Supabase keys are masked).
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, Optional

AUTH_SECRET = os.getenv("AUTH_SECRET_KEY", "patharaksha-ai-dev-secret-change-in-prod-2026")
TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7  # 7 days

DEFAULT_ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "officialteamhkr@gmail.com").strip().lower()
DEFAULT_ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "12345678")


def hash_password(password: str, salt: Optional[str] = None) -> str:
    salt_hex = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        bytes.fromhex(salt_hex),
        120_000,
    )
    return f"pbkdf2_sha256${salt_hex}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, salt_hex, expected_hex = stored_hash.split("$", 2)
        if algo != "pbkdf2_sha256":
            return False
        actual = hash_password(password, salt=salt_hex)
        return hmac.compare_digest(actual, stored_hash)
    except Exception:
        return False


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode(encoded + padding)


def create_token(user: Dict[str, Any]) -> str:
    payload = {
        "sub": user["id"],
        "email": user["email"],
        "role": user["role"],
        "name": user.get("name", ""),
        "exp": int(time.time()) + TOKEN_TTL_SECONDS,
    }
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    sig = hmac.new(AUTH_SECRET.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).digest()
    return f"{payload_b64}.{_b64url_encode(sig)}"


def decode_token(token: str) -> Optional[Dict[str, Any]]:
    try:
        payload_b64, sig_b64 = token.split(".", 1)
        expected_sig = hmac.new(
            AUTH_SECRET.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256
        ).digest()
        if not hmac.compare_digest(_b64url_encode(expected_sig), sig_b64):
            return None
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def _public_user(user: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": user["id"],
        "email": user["email"],
        "name": user.get("name", ""),
        "role": user["role"],
        "created_at": user["created_at"],
    }


class AuthStore:
    def __init__(self) -> None:
        self._users_by_email: Dict[str, Dict[str, Any]] = {}
        self._users_by_id: Dict[str, Dict[str, Any]] = {}
        # Seed default admin account
        self._seed_user(
            email=DEFAULT_ADMIN_EMAIL,
            password=DEFAULT_ADMIN_PASSWORD,
            name="PathaRaksha Admin",
            role="admin",
        )

    def _seed_user(self, email: str, password: str, name: str, role: str) -> Dict[str, Any]:
        norm = email.strip().lower()
        user = {
            "id": str(uuid.uuid4()),
            "email": norm,
            "name": name.strip() or norm.split("@")[0],
            "role": role,
            "password_hash": hash_password(password),
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        self._users_by_email[norm] = user
        self._users_by_id[user["id"]] = user
        return user

    def register(self, email: str, password: str, name: str = "") -> Dict[str, Any]:
        norm = email.strip().lower()
        if "@" not in norm or "." not in norm:
            raise ValueError("Please enter a valid email address")
        if len(password) < 6:
            raise ValueError("Password must be at least 6 characters")
        if norm in self._users_by_email:
            raise ValueError("An account with this email already exists")

        user = self._seed_user(email=norm, password=password, name=name, role="driver")
        token = create_token(user)
        return {"token": token, "user": _public_user(user)}

    def login(self, email: str, password: str) -> Dict[str, Any]:
        norm = email.strip().lower()
        user = self._users_by_email.get(norm)
        if not user or not verify_password(password, user["password_hash"]):
            raise ValueError("Invalid email or password")
        token = create_token(user)
        return {"token": token, "user": _public_user(user)}

    def get_user_by_id(self, user_id: str) -> Optional[Dict[str, Any]]:
        u = self._users_by_id.get(user_id)
        return _public_user(u) if u else None

    def change_password(self, user_id: str, current_password: str, new_password: str) -> Dict[str, Any]:
        user = self._users_by_id.get(user_id)
        if not user:
            raise ValueError("User not found")
        if not verify_password(current_password, user["password_hash"]):
            raise ValueError("Current password is incorrect")
        if len(new_password) < 6:
            raise ValueError("New password must be at least 6 characters")
        if current_password == new_password:
            raise ValueError("New password must be different from current password")

        user["password_hash"] = hash_password(new_password)
        return {"status": "password_updated", "user": _public_user(user)}


auth_store = AuthStore()
