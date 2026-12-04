"""Better Auth JWT verification. The Next.js app issues 15-minute EdDSA tokens at /api/auth/token
and publishes the public keys at /api/auth/jwks; issuer and audience are BETTER_AUTH_URL."""

from functools import lru_cache
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import get_settings

bearer = HTTPBearer(auto_error=False)


@lru_cache
def _jwks() -> jwt.PyJWKClient:
    return jwt.PyJWKClient(f"{get_settings().better_auth_url}/api/auth/jwks", cache_keys=True, lifespan=3600)


def verify_token(token: str) -> str:
    """Returns the Better Auth user id (`user`.`id`) or raises jwt.PyJWTError."""
    url = get_settings().better_auth_url
    key = _jwks().get_signing_key_from_jwt(token)
    claims = jwt.decode(token, key, algorithms=["EdDSA"], issuer=url, audience=url, options={"require": ["sub", "exp"]})
    return claims["sub"]


def current_user_id(creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> str:
    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in to talk to Nova.")
    try:
        return verify_token(creds.credentials)
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Your session expired. Sign in again.")


UserId = Annotated[str, Depends(current_user_id)]
