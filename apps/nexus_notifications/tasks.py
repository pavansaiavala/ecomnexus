import logging

from celery import shared_task

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=3)
def send_notification(
    self,
    tenant_id: str,
    template_id: str,
    recipient_phone: str = '',
    recipient_email: str = '',
    context: dict = None,
):
    """
    Renders a NotificationTemplate with context and dispatches
    to the appropriate channel (EMAIL / SMS / WHATSAPP / PUSH).
    Logs every send attempt to NotificationLog.
    """
    if context is None:
        context = {}

    try:
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_core.models import Tenant
        from apps.nexus_notifications.models import NotificationLog, NotificationTemplate

        tenant = Tenant.objects.get(id=tenant_id)
        set_current_tenant(tenant)

        template = NotificationTemplate.objects.get(id=template_id)

        if not template.is_active:
            logger.info("Template %s is inactive — skipping", template_id)
            return

        rendered_body = _render_template(template.body_template, context)
        rendered_subject = _render_template(template.subject or '', context)

        channel = template.channel.upper()
        error_msg = ''
        provider = ''
        status = 'SENT'

        try:
            if channel == 'WHATSAPP':
                provider = 'META'
                _send_whatsapp(tenant, recipient_phone, rendered_body)
            elif channel == 'SMS':
                provider = 'MSG91'
                _send_sms(tenant, recipient_phone, rendered_body)
            elif channel == 'EMAIL':
                provider = 'ZEPTO_MAIL'
                subject = rendered_subject or f"Order Update — {context.get('order_number', '')}"
                _send_email(tenant, recipient_email, subject, rendered_body)
            elif channel == 'PUSH':
                provider = 'FCM'
                device_token = context.get('device_token', '')
                if device_token:
                    _send_push(tenant, device_token, rendered_subject, rendered_body)
                else:
                    logger.debug("No device token for push notification")
                    return
        except Exception as send_exc:
            status = 'FAILED'
            error_msg = str(send_exc)[:500]
            logger.error("Failed to send %s notification: %s", channel, send_exc)
            raise
        finally:
            NotificationLog.objects.create(
                tenant=tenant,
                template=template,
                channel=channel,
                recipient_phone=recipient_phone or '',
                recipient_email=recipient_email or '',
                status=status,
                provider=provider,
                error_msg=error_msg,
            )

    except Exception as exc:
        logger.exception("Error in send_notification: %s", exc)
        raise self.retry(exc=exc, countdown=60)


def _render_template(template_str: str, context: dict) -> str:
    """Simple template rendering with {{variable}} replacement."""
    result = template_str
    for key, value in context.items():
        result = result.replace('{{' + key + '}}', str(value))
    return result


def _send_whatsapp(tenant, phone: str, body: str):
    """Send WhatsApp message via Meta Cloud API."""
    import requests

    from apps.nexus_core.models import TenantSettings

    token = TenantSettings.get(tenant, 'meta_whatsapp_token', '')
    phone_number_id = TenantSettings.get(tenant, 'meta_phone_number_id', '')

    if not token or not phone_number_id:
        raise ValueError("WhatsApp not configured for tenant")

    clean_phone = phone.strip().replace(' ', '').replace('-', '')
    if not clean_phone.startswith('+'):
        clean_phone = '+91' + clean_phone

    url = f"https://graph.facebook.com/v18.0/{phone_number_id}/messages"
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }
    payload = {
        "messaging_product": "whatsapp",
        "recipient_type": "individual",
        "to": clean_phone,
        "type": "text",
        "text": {"preview_url": False, "body": body},
    }

    response = requests.post(url, json=payload, headers=headers, timeout=15)
    response.raise_for_status()


def _send_sms(tenant, phone: str, body: str):
    """Send SMS via MSG91."""
    import requests

    from apps.nexus_core.models import TenantSettings

    api_key = TenantSettings.get(tenant, 'msg91_api_key', '')
    sender_id = TenantSettings.get(tenant, 'msg91_sender_id', 'NEXUS')

    if not api_key:
        raise ValueError("MSG91 not configured for tenant")

    clean_phone = phone.strip().replace('+', '').replace(' ', '')

    url = "https://api.msg91.com/api/v5/flow/"
    headers = {
        "authkey": api_key,
        "Content-Type": "application/json",
    }
    payload = {
        "flow_id": TenantSettings.get(tenant, 'msg91_flow_id', ''),
        "sender": sender_id,
        "mobiles": clean_phone,
        "VAR1": body[:160],
    }

    response = requests.post(url, json=payload, headers=headers, timeout=15)
    response.raise_for_status()


def _send_email(tenant, email: str, subject: str, body: str):
    """Send transactional email via ZeptoMail or Django email fallback."""
    import requests

    from apps.nexus_core.models import TenantSettings

    api_key = TenantSettings.get(tenant, 'zepto_mail_api_key', '')
    from_email = TenantSettings.get(tenant, 'email_from_address', 'noreply@ecomnexus.com')
    from_name = TenantSettings.get(tenant, 'email_from_name', 'Ecom Nexus')

    if not api_key:
        from django.core.mail import send_mail
        send_mail(subject, body, from_email, [email], fail_silently=True)
        return

    url = "https://api.zeptomail.in/v1.1/email"
    headers = {
        "Authorization": f"Zoho-enczapikey {api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "from": {"address": from_email, "name": from_name},
        "to": [{"email_address": {"address": email}}],
        "subject": subject,
        "textbody": body,
    }

    response = requests.post(url, json=payload, headers=headers, timeout=15)
    response.raise_for_status()


def _send_push(tenant, device_token: str, title: str, body: str):
    """Send push notification via FCM."""
    import requests

    from apps.nexus_core.models import TenantSettings

    server_key = TenantSettings.get(tenant, 'fcm_server_key', '')
    if not server_key:
        raise ValueError("FCM not configured for tenant")

    url = "https://fcm.googleapis.com/fcm/send"
    headers = {
        "Authorization": f"key={server_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "to": device_token,
        "notification": {"title": title, "body": body},
        "data": {"click_action": "FLUTTER_NOTIFICATION_CLICK"},
    }

    response = requests.post(url, json=payload, headers=headers, timeout=15)
    response.raise_for_status()
