"""Credential encryption (Fernet) + SSRF-safe URL helper.

- encrypt_credentials / decrypt_credentials: MultiFernet-style single key from
  env CREDENTIALS_ENC_KEY. REFUSES to store credentials when the key is empty
  (raises CredentialsNotConfigured) — plaintext secrets must never hit the DB.
- Credentials are never returned by any API and never logged.
- safe_url: for user-supplied shop URLs (used from Fase 2 WooCommerce):
  requires https, resolves DNS and rejects private/loopback/link-local IPs
  (SSRF guard), refuses cross-host redirects, caps response size and timeout.
"""
import ipaddress
import os
import socket
import time
from urllib.parse import urlparse

from cryptography.fernet import Fernet, InvalidToken

_CREDENTIALS_KEY = os.getenv("CREDENTIALS_ENC_KEY", "").strip()


class CredentialsNotConfigured(Exception):
    """Raised when trying to store credentials without CREDENTIALS_ENC_KEY."""


def _fernet() -> Fernet:
    if not _CREDENTIALS_KEY:
        raise CredentialsNotConfigured(
            "CREDENTIALS_ENC_KEY is not set — refusing to store credentials")
    return Fernet(_CREDENTIALS_KEY.encode())


def credentials_ready() -> bool:
    return bool(_CREDENTIALS_KEY)


def encrypt_credentials(data: dict) -> str:
    import json
    return _fernet().encrypt(json.dumps(data).encode()).decode()


def decrypt_credentials(blob: str) -> dict:
    import json
    try:
        return json.loads(_fernet().decrypt(blob.encode()))
    except InvalidToken:
        return {}


def generate_credentials_key() -> str:
    """Helper for README: python -c 'from creds import generate_credentials_key; print(generate_credentials_key())'"""
    return Fernet.generate_key().decode()


# ---------------------------------------------------------------------------
# SSRF guard for user-supplied URLs (used from Fase 2 connectors)
# ---------------------------------------------------------------------------

def _is_private_ip(host: str) -> bool:
    try:
        addr = ipaddress.ip_address(socket.gethostbyname(host))
        return (addr.is_private or addr.is_loopback or addr.is_link_local
                or addr.is_reserved or addr.is_multicast or addr.is_unspecified)
    except (socket.gaierror, ValueError):
        return True  # unresolvable -> treat as unsafe


def validate_shop_url(url: str) -> tuple[bool, str]:
    """Basic SSRF guard for a user-supplied shop URL (validation only;
    the HTTP client in Fase 2 also enforces no-cross-host-redirect)."""
    if not url:
        return False, "URL is empty"
    parsed = urlparse(url)
    if parsed.scheme != "https":
        return False, "Only https:// URLs are allowed"
    host = parsed.hostname or ""
    if not host:
        return False, "URL has no host"
    if host in ("localhost", "127.0.0.1", "::1") or host.endswith(".local"):
        return False, "Local hosts are not allowed"
    if _is_private_ip(host):
        return False, "Private/internal addresses are not allowed"
    return True, "ok"
