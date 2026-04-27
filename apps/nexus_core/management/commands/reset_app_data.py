"""
Reset all application data while preserving user accounts and tenant structure.
Use this to start fresh from onboarding.
"""
from django.core.management.base import BaseCommand
from django.db import transaction


class Command(BaseCommand):
    help = 'Reset all application data to start fresh from onboarding'

    def add_arguments(self, parser):
        parser.add_argument(
            '--keep-users',
            action='store_true',
            help='Keep user accounts (default: keeps only superusers)',
        )
        parser.add_argument(
            '--full-reset',
            action='store_true',
            help='Complete wipe including users and tenants (DANGER)',
        )

    @transaction.atomic
    def handle(self, *args, **options):
        from apps.nexus_core.models import (
            User, Tenant, TenantSettings, ToSAcceptance, ConsentRecord,
            AuditLog, SecurityAlert
        )
        from apps.nexus_onboarding.models import OnboardingSession

        if options['full_reset']:
            self.stdout.write(self.style.WARNING('Performing FULL RESET - all data will be deleted!'))
            self._full_reset()
            return

        # Standard reset: keep tenants and superusers, delete everything else
        self.stdout.write('Starting application data reset...')

        # 1. Delete ToS acceptances (forces re-acceptance)
        count = ToSAcceptance.objects.all().count()
        ToSAcceptance.objects.all().delete()
        self.stdout.write(f'  Deleted {count} ToS acceptance records')

        # 2. Delete consent records
        count = ConsentRecord.objects.all().count()
        ConsentRecord.objects.all().delete()
        self.stdout.write(f'  Deleted {count} consent records')

        # 3. Delete audit logs (optional - keep last 30 days for security)
        from django.utils import timezone
        from datetime import timedelta
        cutoff = timezone.now() - timedelta(days=30)
        count = AuditLog.objects.filter(created_at__lt=cutoff).count()
        AuditLog.objects.filter(created_at__lt=cutoff).delete()
        self.stdout.write(f'  Deleted {count} old audit logs')

        # 4. Delete onboarding sessions
        count = OnboardingSession.objects.all().count()
        OnboardingSession.objects.all().delete()
        self.stdout.write(f'  Deleted {count} onboarding sessions')

        # 5. Reset tenant settings to defaults (keep onboarding flags)
        settings_to_reset = [
            'onboarding_progress',
            'onboarding_plan',
            'onboarding_completed',
        ]
        for key in settings_to_reset:
            TenantSettings.objects.filter(key=key).delete()
        self.stdout.write(f'  Reset {len(settings_to_reset)} onboarding settings')

        # 6. Clear feature flags to defaults
        from apps.nexus_core.models import FeatureFlag
        FeatureFlag.objects.update(is_enabled=False)
        self.stdout.write('  Disabled all feature flags')

        # 7. Reset ToS versions to force re-acceptance
        for tenant in Tenant.objects.filter(is_active=True):
            TenantSettings.set(tenant, 'tos:tos:version', '1.0-reset')
            TenantSettings.set(tenant, 'tos:privacy:version', '1.0-reset')
        self.stdout.write('  Bumped ToS versions to force re-acceptance')

        # 8. Optionally delete non-superuser accounts
        if not options['keep_users']:
            count = User.objects.filter(is_superuser=False).count()
            User.objects.filter(is_superuser=False).delete()
            self.stdout.write(f'  Deleted {count} non-superuser accounts')

        self.stdout.write(self.style.SUCCESS('\nReset complete!'))
        self.stdout.write('Next steps:')
        self.stdout.write('  1. Restart your Django server')
        self.stdout.write('  2. Clear browser localStorage/sessionStorage')
        self.stdout.write('  3. Log in with your superuser account')
        self.stdout.write('  4. Complete the onboarding flow')

    def _full_reset(self):
        """DANGER: Complete database wipe."""
        from django.core.management import call_command
        call_command('flush', '--no-input')
        self.stdout.write(self.style.SUCCESS('Database flushed completely'))
