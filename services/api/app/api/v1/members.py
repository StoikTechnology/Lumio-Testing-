"""Customer dashboard accounts (app/services/members.py): sign up at the end of the journey, sign in with a
code, and the member's own applications."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel, Field

from app.api.deps import ApplicantApp, Session, rate_limit
from app.core.access import bearer
from app.core.errors import ApiError
from app.db.models import Application, Member, MemberSession
from app.services import members

router = APIRouter(prefix="/v1/members", tags=["members"])


class MemberSignInIn(BaseModel):
    destination: str = Field(min_length=3, max_length=254, description="The account's email address or Australian mobile")


class MemberVerifyIn(MemberSignInIn):
    code: str = Field(pattern=r"^\s*\d{6}\s*$")


async def _member(session: Session, authorization: Annotated[str | None, Header()] = None) -> tuple[Member, MemberSession]:
    return await members.from_token(session, bearer(authorization))


MemberDep = Annotated[tuple[Member, MemberSession], Depends(_member)]


def _signed_in(member: Member, token: str) -> dict[str, Any]:
    c = members.contact(member)
    return {"memberId": member.id, "sessionToken": token, "expiresInHours": members.get_settings().member_session_hours,
            "email": c["email"], "mobile": c["mobile"]}


@router.post("/applications/{app_id}/sign-up", status_code=201, dependencies=[rate_limit("member-sign-up", "rate_limit_member_code")])
async def sign_up(app: ApplicantApp, session: Session) -> dict[str, Any]:
    """End of the journey: create (or link) the customer's dashboard account from this application's verified
    email and mobile, and sign them in. Authorised by the application's own resume token."""
    member, token = await members.sign_up(session, app)
    await session.commit()
    return _signed_in(member, token)


@router.post("/sign-in/code", status_code=202, dependencies=[rate_limit("member-code", "rate_limit_member_code")])
async def send_code(body: MemberSignInIn, session: Session) -> dict[str, Any]:
    """A sign in code to the account's email or mobile. The answer is the same whether or not an account
    exists, so this can't be used to find out who has one."""
    return await members.send_code(session, body.destination)


@router.post("/sign-in/verify", dependencies=[rate_limit("member-verify", "rate_limit_member_code")])
async def verify_code(body: MemberVerifyIn, session: Session) -> dict[str, Any]:
    member, token = await members.verify_code(session, body.destination, body.code)
    await session.commit()
    return _signed_in(member, token)


@router.post("/sign-out", status_code=204, response_model=None)
async def sign_out(me: MemberDep, session: Session) -> None:
    await members.sign_out(session, me[1])
    await session.commit()


@router.get("/me")
async def me(me: MemberDep, session: Session) -> dict[str, Any]:
    member = me[0]
    c = members.contact(member)
    apps = await members.applications(session, member)
    return {"memberId": member.id, "email": c["email"], "mobile": c["mobile"],
            "applications": [members.application_summary(a) for a in apps]}


@router.get("/me/applications/{app_id}/journey")
async def my_journey(app_id: str, me: MemberDep, session: Session) -> dict[str, Any]:
    """The answers the member entered on one of their applications, for the dashboard."""
    app = await session.get(Application, app_id)
    if app is None or app.member_id != me[0].id:
        raise ApiError(404, "not_found", "We couldn't find that application.")
    return {"application": members.application_summary(app), "state": members.journey_state(app)}
