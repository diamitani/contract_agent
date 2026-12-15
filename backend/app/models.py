"""Pydantic request/response models for the Contracts API."""

from __future__ import annotations

from typing import Any, Optional
from pydantic import BaseModel, EmailStr


# ─── Auth ────────────────────────────────────────────

class SignUpRequest(BaseModel):
    email: str
    password: str
    name: str
    stage_name: Optional[str] = None
    artist_type: Optional[str] = None
    genre: Optional[str] = None
    goals: list[str] = []


class SignUpResponse(BaseModel):
    user_id: str
    email: str
    message: str


class LoginRequest(BaseModel):
    email: str
    password: str


class LoginResponse(BaseModel):
    access_token: str
    refresh_token: str
    expires_in: int
    user_id: str
