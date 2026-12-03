"""
Outbound messages to directors / joint applicants. The link (with the party token)
goes by email and a one-time code by SMS, so neither channel alone opens the portal.
Never called from a request: invites are enqueued as `notify` jobs and sent by the
worker (app/services/jobs.py), so a provider outage only delays them.
Development logs the message; production must plug in a provider (e.g. AWS SES + SNS,
Twilio, MessageMedia) — `send_party_invite` raises in production until one is configured
(the job is then parked as dead and visible at GET /v1/staff/jobs).
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from app.core.config import get_settings

log = logging.getLogger("lumio.notify")


async def send_party_invite(*, name: str | None, email: str | None, mobile: str | None, link: str, code: str, kind: str) -> str:
    """The link by email and the code by SMS, so neither channel alone opens the portal."""
    n = notifier()
    if isinstance(n, LogNotifier):
        who = "director" if kind == "director" else "joint applicant"
        # Development and test only (notifier() refuses the log in deployed environments).
        log.info("[dev] invite %s %s <%s> link=%s · SMS to %s code=%s", who, name or "", email or "-", link, mobile or "-", code)
        return "logged"
    if not email or not mobile:
        raise NotifyUnavailable("The invite needs both an email address and a mobile number")
    role = "a director" if kind == "director" else "a joint applicant"
    hello = f"Hi {name.split()[0]}," if name and name.split() else "Hi,"
    await n.email(
        to=email,
        subject="Your Lumio Finance application: please add your details",
        body=(f"{hello}\n\nYou've been added as {role} on a Lumio Finance application. Open your private link to add your "
              f"details:\n\n{link}\n\nWe've sent a verification code to your mobile. The link expires in 7 days.\n\n"
              "If you weren't expecting this, you can ignore this email."),
    )
    await n.sms(to=mobile, body=f"Your Lumio Finance verification code is {code}. Enter it on the page your emailed link opens.")
    return n.name


# ── provider adapter (account verification codes) ──────────────────────────
class NotifyUnavailable(Exception):
    """No email / SMS provider is configured (production), or the provider refused the message."""


class Notifier:
    """One email / SMS provider (NOTIFY_PROVIDER). A real one (AWS SES + SNS, Twilio, MessageMedia …)
    implements these two methods and is returned by `notifier()`."""

    name = "base"

    async def email(self, *, to: str, subject: str, body: str) -> str:
        raise NotImplementedError

    async def sms(self, *, to: str, body: str) -> str:
        raise NotImplementedError


class LogNotifier(Notifier):
    """Development and test: the message goes to the log (never used in production)."""

    name = "log"

    async def email(self, *, to: str, subject: str, body: str) -> str:
        log.info("[dev] email to %s · %s · %s", to, subject, body)
        return "logged"

    async def sms(self, *, to: str, body: str) -> str:
        log.info("[dev] SMS to %s · %s", to, body)
        return "logged"


class AwsNotifier(Notifier):
    """Amazon SES (email, from a verified domain with DKIM) and Amazon SNS (SMS, transactional, sender ID).
    boto3 is synchronous, so each call runs in a worker thread. Message bodies are never logged."""

    name = "aws"

    def __init__(self, region: str, sender: str, configuration_set: str, sender_id: str):
        import boto3

        self.ses, self.sns = boto3.client("sesv2", region_name=region), boto3.client("sns", region_name=region)
        self.sender, self.configuration_set, self.sender_id = sender, configuration_set, sender_id

    async def email(self, *, to: str, subject: str, body: str) -> str:
        args: dict[str, Any] = {
            "FromEmailAddress": self.sender,
            "Destination": {"ToAddresses": [to]},
            "Content": {"Simple": {"Subject": {"Data": subject, "Charset": "UTF-8"}, "Body": {"Text": {"Data": body, "Charset": "UTF-8"}}}},
        }
        if self.configuration_set:
            args["ConfigurationSetName"] = self.configuration_set
        try:
            out = await asyncio.to_thread(self.ses.send_email, **args)
        except Exception as e:  # noqa: BLE001 — botocore errors; the caller retries or reports
            raise NotifyUnavailable(f"SES refused the message ({type(e).__name__})") from e
        return str(out.get("MessageId", "sent"))

    async def sms(self, *, to: str, body: str) -> str:
        attributes = {"AWS.SNS.SMS.SMSType": {"DataType": "String", "StringValue": "Transactional"}}
        if self.sender_id:
            attributes["AWS.SNS.SMS.SenderID"] = {"DataType": "String", "StringValue": self.sender_id}
        try:
            out = await asyncio.to_thread(self.sns.publish, PhoneNumber=e164(to), Message=body, MessageAttributes=attributes)
        except Exception as e:  # noqa: BLE001
            raise NotifyUnavailable(f"SNS refused the message ({type(e).__name__})") from e
        return str(out.get("MessageId", "sent"))


def e164(mobile: str) -> str:
    """04xx xxx xxx, 4xx…, +614… → +614…; anything else is refused (never send to an unchecked number)."""
    digits = "".join(ch for ch in mobile if ch.isdigit() or ch == "+")
    if digits.startswith("+61") and len(digits) == 12:
        return digits
    if digits.startswith("04") and len(digits) == 10:
        return "+61" + digits[1:]
    if digits.startswith("4") and len(digits) == 9:
        return "+61" + digits
    raise NotifyUnavailable("That isn't an Australian mobile number")


_notifier: Notifier | None = None


def notifier() -> Notifier:
    global _notifier
    s = get_settings()
    if s.notify_provider == "aws":
        if _notifier is None or not isinstance(_notifier, AwsNotifier):
            _notifier = AwsNotifier(s.aws_region, s.ses_from_address, s.ses_configuration_set, s.sns_sender_id)
        return _notifier
    if s.is_deployed:
        raise NotifyUnavailable("NOTIFY_PROVIDER must be aws in staging and production")
    return LogNotifier()


def account_code_message(code: str) -> str:
    """Customer copy (docs/CONTENT_STYLE.md): no dashes, plain English."""
    return f"Your Lumio Finance verification code is {code}. It expires in 10 minutes. If you didn't ask for it, you can ignore this message."


async def send_account_code(*, channel: str, destination: str, code: str) -> str:
    """Create account: a verification code to the customer's email or mobile (sent while they wait)."""
    n = notifier()
    body = account_code_message(code)
    if channel == "email":
        return await n.email(to=destination, subject="Your Lumio Finance verification code", body=body)
    return await n.sms(to=destination, body=body)


def party_code_message(code: str) -> str:
    """Customer copy (docs/CONTENT_STYLE.md): a new verification code for a director's or joint applicant's private link."""
    return f"Your new Lumio Finance verification code is {code}. Enter it on the page your private link opened. If you didn't ask for it, you can ignore this message."


async def send_party_code(*, mobile: str | None, code: str) -> str:
    """Send me a new code, on the portal's code screen: SMS only (the link itself was already emailed)."""
    if not mobile:
        raise NotifyUnavailable("No mobile number on the invite")
    return await notifier().sms(to=mobile, body=party_code_message(code))
