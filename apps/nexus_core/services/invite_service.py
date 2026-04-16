import hashlib
import secrets
from datetime import timedelta

from django.utils import timezone


class InviteService:
    """
    Manages user invitations. Generates secure tokens, sends invite emails,
    handles accept flow creating the User record.
    """

    TOKEN_EXPIRY_HOURS = 72

    @classmethod
    def create_invite(cls, tenant, email: str, role: str, invited_by) -> tuple:
        """
        Create an invite. Returns (UserInvite instance, raw_token).
        raw_token is shown ONCE — caller must pass it in the email link.
        Idempotent: if an active non-expired invite exists for same tenant+email,
        returns existing invite with new token (resend).
        """
        from apps.nexus_core.models import UserInvite

        raw_token = secrets.token_urlsafe(48)
        token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
        expires_at = timezone.now() + timedelta(hours=cls.TOKEN_EXPIRY_HOURS)

        # Deactivate any existing pending invites for this email
        UserInvite.objects.filter(
            tenant=tenant,
            email=email,
            is_active=True,
            accepted_at__isnull=True,
        ).update(is_active=False)

        invite = UserInvite.objects.create(
            tenant=tenant,
            email=email,
            role=role,
            invited_by=invited_by,
            token_hash=token_hash,
            expires_at=expires_at,
        )
        return invite, raw_token

    @classmethod
    def accept_invite(cls, raw_token: str, password: str,
                      first_name: str, last_name: str) -> tuple:
        """
        Validate token, create User, mark invite accepted.
        Returns (User instance, error_message).
        """
        import hashlib
        from apps.nexus_core.models import User, UserInvite

        token_hash = hashlib.sha256(raw_token.encode()).hexdigest()

        try:
            invite = UserInvite.objects.all_tenants().get(
                token_hash=token_hash,
                is_active=True,
                accepted_at__isnull=True,
            )
        except UserInvite.DoesNotExist:
            return None, 'INVALID_TOKEN'

        if invite.is_expired:
            return None, 'TOKEN_EXPIRED'

        # Check if user already exists
        if User.objects.filter(email=invite.email).exists():
            return None, 'EMAIL_ALREADY_REGISTERED'

        # Create user
        from apps.nexus_core.managers import set_current_tenant
        set_current_tenant(invite.tenant)

        user = User.objects.create_user(
            email=invite.email,
            password=password,
            first_name=first_name,
            last_name=last_name,
            role=invite.role,
            tenant=invite.tenant,
            status='ACTIVE',
            password_changed_at=timezone.now(),
        )

        # Mark invite accepted
        invite.accepted_at = timezone.now()
        invite.accepted_by = user
        invite.is_active = False
        invite.save(update_fields=['accepted_at', 'accepted_by', 'is_active', 'updated_at'])

        return user, None

    @classmethod
    def resend_invite(cls, tenant, email: str, invited_by) -> tuple:
        """Resend = create new invite for same email (deactivates old)."""
        from apps.nexus_core.models import UserInvite
        # Find original invite to preserve role
        original = UserInvite.objects.filter(
            tenant=tenant, email=email, accepted_at__isnull=True,
        ).order_by('-created_at').first()
        role = original.role if original else 'READ_ONLY'
        return cls.create_invite(tenant, email, role, invited_by)
