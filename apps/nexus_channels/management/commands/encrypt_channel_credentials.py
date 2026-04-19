"""
One-shot migration — encrypts all ChannelConnection.credentials rows that
are still in plaintext. Idempotent.

    python manage.py encrypt_channel_credentials
    python manage.py encrypt_channel_credentials --dry-run
"""
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = 'Encrypt plaintext ChannelConnection.credentials rows (idempotent).'

    def add_arguments(self, parser):
        parser.add_argument('--dry-run', action='store_true')

    def handle(self, *args, **opts):
        from apps.nexus_channels.models import ChannelConnection
        from apps.nexus_channels.services.credentials import is_encrypted, encrypt_credentials

        total = 0
        migrated = 0
        already = 0
        empty = 0

        for conn in ChannelConnection.objects.all().iterator(chunk_size=500):
            total += 1
            if not conn.credentials:
                empty += 1
                continue
            if is_encrypted(conn.credentials):
                already += 1
                continue

            if not opts['dry_run']:
                conn.credentials = encrypt_credentials(conn.credentials)
                conn.save(update_fields=['credentials', 'updated_at'])
            migrated += 1
            self.stdout.write(f'  {"(dry-run) " if opts["dry_run"] else ""}encrypted {conn}')

        self.stdout.write(self.style.SUCCESS(
            f'Scanned {total} rows. '
            f'Migrated {migrated}. Already encrypted {already}. Empty {empty}.'
        ))
