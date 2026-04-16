import hashlib
import secrets


class MFAService:
    """
    TOTP-based MFA using pyotp.
    Backup codes: 8 single-use alphanumeric codes, stored as SHA-256 hashes.

    Requires: pip install pyotp
    pyotp is NOT in current requirements.txt — add it.
    """

    BACKUP_CODE_COUNT = 8
    BACKUP_CODE_LENGTH = 8   # 8-character alphanumeric

    @classmethod
    def generate_totp_secret(cls) -> str:
        """
        Generate a new TOTP secret. Returns base32-encoded secret string.
        Encrypt and store in User.mfa_secret_encrypted using Fernet.
        """
        import pyotp
        return pyotp.random_base32()

    @classmethod
    def get_totp_uri(cls, user, secret: str) -> str:
        """
        Get otpauth:// URI for QR code generation.
        Format: otpauth://totp/EcomNexus:{email}?secret={secret}&issuer=EcomNexus
        """
        import pyotp
        return pyotp.totp.TOTP(secret).provisioning_uri(
            name=user.email,
            issuer_name='EcomNexus',
        )

    @classmethod
    def verify_totp(cls, user, otp_code: str) -> bool:
        """
        Verify a 6-digit TOTP code against the user's stored secret.
        Decrypts mfa_secret_encrypted with Fernet, then validates.
        Allow ±1 window for clock drift (valid=1 in pyotp).
        """
        if not user.mfa_enabled or not user.mfa_secret_encrypted:
            return False

        secret = cls._decrypt_secret(user.mfa_secret_encrypted)
        if not secret:
            return False

        import pyotp
        totp = pyotp.TOTP(secret)
        return totp.verify(otp_code, valid_window=1)

    @classmethod
    def enrol_mfa(cls, user, otp_code: str, raw_secret: str) -> tuple:
        """
        Complete MFA enrolment. Verifies the TOTP code proves the user
        has scanned the QR correctly, then enables MFA.
        Returns (success: bool, backup_codes: list[str] | error: str).
        """
        import pyotp
        totp = pyotp.TOTP(raw_secret)
        if not totp.verify(otp_code, valid_window=1):
            return False, 'INVALID_OTP'

        encrypted_secret = cls._encrypt_secret(raw_secret)
        backup_codes = cls._generate_backup_codes(user)

        user.mfa_enabled = True
        user.mfa_secret_encrypted = encrypted_secret
        user.save(update_fields=['mfa_enabled', 'mfa_secret_encrypted', 'updated_at'])

        return True, backup_codes

    @classmethod
    def disable_mfa(cls, user):
        """Disable MFA and invalidate all backup codes."""
        from apps.nexus_core.models import MFABackupCode
        MFABackupCode.objects.filter(
            tenant=user.tenant,
            user=user,
        ).update(is_deleted=True)

        user.mfa_enabled = False
        user.mfa_secret_encrypted = ''
        user.save(update_fields=['mfa_enabled', 'mfa_secret_encrypted', 'updated_at'])

    @classmethod
    def verify_backup_code(cls, user, code: str) -> bool:
        """
        Verify a backup code. If valid, soft-delete it (single-use).
        Returns True if valid, False if invalid or already used.
        """
        from apps.nexus_core.models import MFABackupCode
        code_hash = hashlib.sha256(code.upper().encode()).hexdigest()

        try:
            backup = MFABackupCode.objects.get(
                tenant=user.tenant,
                user=user,
                code_hash=code_hash,
                used_at__isnull=True,
                is_deleted=False,
            )
        except MFABackupCode.DoesNotExist:
            return False

        from django.utils import timezone
        backup.used_at = timezone.now()
        backup.is_deleted = True
        backup.save(update_fields=['used_at', 'is_deleted', 'updated_at'])
        return True

    @classmethod
    def _generate_backup_codes(cls, user) -> list:
        """Generate 8 single-use backup codes. Returns list of raw codes."""
        from apps.nexus_core.models import MFABackupCode
        # Invalidate existing backup codes
        MFABackupCode.objects.filter(
            tenant=user.tenant, user=user,
        ).update(is_deleted=True)

        raw_codes = []
        for _ in range(cls.BACKUP_CODE_COUNT):
            raw = secrets.token_hex(4).upper()  # 8-char hex e.g. "A3F9B2C1"
            code_hash = hashlib.sha256(raw.encode()).hexdigest()
            MFABackupCode.objects.create(
                tenant=user.tenant,
                user=user,
                code_hash=code_hash,
            )
            raw_codes.append(raw)

        return raw_codes

    @classmethod
    def _encrypt_secret(cls, raw_secret: str) -> str:
        """Encrypt TOTP secret with Fernet using Django SECRET_KEY."""
        from cryptography.fernet import Fernet
        import base64
        from django.conf import settings
        key = base64.urlsafe_b64encode(
            settings.SECRET_KEY.encode()[:32].ljust(32, b'0')
        )
        f = Fernet(key)
        return f.encrypt(raw_secret.encode()).decode()

    @classmethod
    def _decrypt_secret(cls, encrypted: str) -> str | None:
        """Decrypt TOTP secret. Returns None on failure."""
        try:
            from cryptography.fernet import Fernet
            import base64
            from django.conf import settings
            key = base64.urlsafe_b64encode(
                settings.SECRET_KEY.encode()[:32].ljust(32, b'0')
            )
            f = Fernet(key)
            return f.decrypt(encrypted.encode()).decode()
        except Exception:
            return None
