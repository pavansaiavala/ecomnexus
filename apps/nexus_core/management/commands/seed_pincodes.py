"""
seed_pincodes — idempotently seed a representative subset of Indian
pincodes so the Tax Engine v2's pincode→state resolver has enough
coverage to exercise all 28 states and 8 Union Territories.

Usage:
    python manage.py seed_pincodes
    python manage.py seed_pincodes --verbose
    python manage.py seed_pincodes --flush           # wipe then reseed
"""
from __future__ import annotations

from django.core.management.base import BaseCommand


# Real known-good pincodes covering every Indian state + UT.
# Format: (pincode, state_code, district, region)
SEED_DATA = [
    # ── Major metros & states (28 states) ───────────────────────
    ('560001', 'KA', 'Bangalore Urban', 'South'),
    ('560100', 'KA', 'Bangalore Urban', 'South'),
    ('400001', 'MH', 'Mumbai', 'West'),
    ('411001', 'MH', 'Pune', 'West'),
    ('110001', 'DL', 'New Delhi', 'North'),
    ('110019', 'DL', 'South Delhi', 'North'),
    ('600001', 'TN', 'Chennai', 'South'),
    ('641001', 'TN', 'Coimbatore', 'South'),
    ('700001', 'WB', 'Kolkata', 'East'),
    ('500001', 'TG', 'Hyderabad', 'South'),           # Telangana
    ('520001', 'AP', 'Vijayawada', 'South'),          # Andhra Pradesh
    ('380001', 'GJ', 'Ahmedabad', 'West'),
    ('395001', 'GJ', 'Surat', 'West'),
    ('302001', 'RJ', 'Jaipur', 'North'),
    ('226001', 'UP', 'Lucknow', 'North'),
    ('201301', 'UP', 'Gautam Buddha Nagar (Noida)', 'North'),
    ('800001', 'BR', 'Patna', 'East'),
    ('781001', 'AS', 'Kamrup Metropolitan (Guwahati)', 'Northeast'),
    ('682001', 'KL', 'Ernakulam (Kochi)', 'South'),
    ('695001', 'KL', 'Thiruvananthapuram', 'South'),
    ('462001', 'MP', 'Bhopal', 'Central'),
    ('452001', 'MP', 'Indore', 'Central'),
    ('751001', 'OD', 'Khordha (Bhubaneswar)', 'East'),  # Odisha
    ('122001', 'HR', 'Gurugram', 'North'),
    ('121001', 'HR', 'Faridabad', 'North'),
    ('141001', 'PB', 'Ludhiana', 'North'),             # Punjab
    ('834001', 'JH', 'Ranchi', 'East'),                # Jharkhand
    ('492001', 'CT', 'Raipur', 'Central'),             # Chhattisgarh
    ('248001', 'UT', 'Dehradun', 'North'),             # Uttarakhand
    ('171001', 'HP', 'Shimla', 'North'),               # Himachal Pradesh
    ('793001', 'ML', 'East Khasi Hills (Shillong)', 'Northeast'),  # Meghalaya
    ('795001', 'MN', 'Imphal West', 'Northeast'),      # Manipur
    ('796001', 'MZ', 'Aizawl', 'Northeast'),           # Mizoram
    ('797001', 'NL', 'Kohima', 'Northeast'),           # Nagaland
    ('799001', 'TR', 'West Tripura (Agartala)', 'Northeast'),  # Tripura
    ('737101', 'SK', 'East Sikkim (Gangtok)', 'Northeast'),    # Sikkim
    ('791111', 'AR', 'Papum Pare (Itanagar)', 'Northeast'),    # Arunachal Pradesh
    ('403001', 'GA', 'North Goa (Panaji)', 'West'),

    # ── Union Territories (8) ───────────────────────────────────
    ('160001', 'CH', 'Chandigarh', 'North'),
    ('190001', 'JK', 'Srinagar', 'North'),             # Jammu & Kashmir
    ('194101', 'LA', 'Leh', 'North'),                  # Ladakh
    ('605001', 'PY', 'Puducherry', 'South'),
    ('744101', 'AN', 'South Andaman (Port Blair)', 'Islands'),  # Andaman & Nicobar
    ('362540', 'DD', 'Daman', 'West'),                 # Daman & Diu / DNH
    ('396230', 'DN', 'Dadra & Nagar Haveli (Silvassa)', 'West'),
    ('682551', 'LD', 'Lakshadweep (Kavaratti)', 'Islands'),
]


class Command(BaseCommand):
    help = 'Seed the Pincode reference table (idempotent).'

    def add_arguments(self, parser):
        parser.add_argument(
            '--verbose',
            action='store_true',
            help='Log every row that is inserted or updated.',
        )
        parser.add_argument(
            '--flush',
            action='store_true',
            help='Wipe the Pincode table before reseeding.',
        )

    def handle(self, *args, **options):
        from apps.nexus_core.models import Pincode

        verbose: bool = options['verbose']
        flush: bool = options['flush']

        if flush:
            deleted, _ = Pincode.objects.all().delete()
            self.stdout.write(self.style.WARNING(f'Flushed {deleted} existing pincodes.'))

        created = updated = unchanged = 0

        for pin, state, district, region in SEED_DATA:
            obj, was_created = Pincode.objects.get_or_create(
                pincode=pin,
                defaults={
                    'state_code': state,
                    'district': district,
                    'region': region,
                    'is_active': True,
                },
            )
            if was_created:
                created += 1
                if verbose:
                    self.stdout.write(f'  + {pin} → {state} ({district})')
                continue

            # Idempotent update — only write if something actually changed.
            dirty = False
            if obj.state_code != state:
                obj.state_code = state
                dirty = True
            if obj.district != district:
                obj.district = district
                dirty = True
            if obj.region != region:
                obj.region = region
                dirty = True
            if not obj.is_active:
                obj.is_active = True
                dirty = True

            if dirty:
                obj.save(update_fields=['state_code', 'district', 'region', 'is_active', 'updated_at'])
                updated += 1
                if verbose:
                    self.stdout.write(f'  ~ {pin} updated → {state} ({district})')
            else:
                unchanged += 1
                if verbose:
                    self.stdout.write(f'  = {pin} unchanged')

        total = Pincode.objects.count()
        self.stdout.write(self.style.SUCCESS(
            f'seed_pincodes done — created={created}, updated={updated}, '
            f'unchanged={unchanged}, total_rows={total}'
        ))
