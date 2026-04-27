import os
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings.dev')
import django
django.setup()
from django.db import connection
with connection.cursor() as cursor:
    cursor.execute("DROP TABLE IF EXISTS nexus_dukaan_dukaaninventorymapping CASCADE")
    cursor.execute("DROP TABLE IF EXISTS nexus_dukaan_dukaanwebhooklog CASCADE")
    cursor.execute("DROP TABLE IF EXISTS nexus_dukaan_dukaanordermapping CASCADE")
    cursor.execute("DROP TABLE IF EXISTS nexus_dukaan_dukaanconnection CASCADE")
    cursor.execute("DELETE FROM django_migrations WHERE app='nexus_dukaan'")
    cursor.execute("DELETE FROM django_migrations WHERE app='nexus_wix' AND name != '0001_initial'")
    cursor.execute("DELETE FROM django_migrations WHERE app='nexus_hostinger' AND name != '0001_initial'")
print('Cleaned up tables and migration records')
