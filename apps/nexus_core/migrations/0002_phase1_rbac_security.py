# Generated migration for Phase 1: RBAC, Security & Tenancy Extension

from django.db import migrations, models
import django.db.models.deletion
import uuid


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_core', '0001_initial'),
    ]

    operations = [
        # Tenant field additions
        migrations.AddField(
            model_name='tenant',
            name='plan_overrides',
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name='tenant',
            name='brand_logo_url',
            field=models.URLField(blank=True, max_length=1000),
        ),
        migrations.AddField(
            model_name='tenant',
            name='brand_primary_color',
            field=models.CharField(blank=True, max_length=7),
        ),
        migrations.AddField(
            model_name='tenant',
            name='platform_name_override',
            field=models.CharField(blank=True, max_length=100),
        ),
        migrations.AddField(
            model_name='tenant',
            name='email_from_name',
            field=models.CharField(blank=True, default='', max_length=100),
        ),
        migrations.AddField(
            model_name='tenant',
            name='max_users',
            field=models.IntegerField(default=5),
        ),
        migrations.AddField(
            model_name='tenant',
            name='max_skus',
            field=models.IntegerField(default=500),
        ),
        migrations.AddField(
            model_name='tenant',
            name='max_orders_per_month',
            field=models.IntegerField(default=1000),
        ),
        # User field additions
        migrations.AddField(
            model_name='user',
            name='status',
            field=models.CharField(
                choices=[('ACTIVE', 'Active'), ('INACTIVE', 'Inactive'), ('LOCKED', 'Locked'), ('INVITED', 'Invited')],
                default='ACTIVE',
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name='user',
            name='invite_token_hash',
            field=models.CharField(blank=True, max_length=128),
        ),
        migrations.AddField(
            model_name='user',
            name='invite_expires_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='user',
            name='mfa_enabled',
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name='user',
            name='mfa_secret_encrypted',
            field=models.TextField(blank=True),
        ),
        migrations.AddField(
            model_name='user',
            name='failed_login_count',
            field=models.IntegerField(default=0),
        ),
        migrations.AddField(
            model_name='user',
            name='locked_until',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='user',
            name='password_changed_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
        # New models: Permission
        migrations.CreateModel(
            name='Permission',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('module', models.CharField(
                    choices=[
                        ('orders', 'Orders'), ('inventory', 'Inventory'), ('wms', 'Warehouse Management'),
                        ('logistics', 'Logistics'), ('returns', 'Returns & QC'), ('payments', 'Payments'),
                        ('customers', 'Customers'), ('vendors', 'Vendors'), ('b2b', 'B2B'),
                        ('settings', 'Settings'), ('users', 'Users'), ('reports', 'Reports'),
                        ('integrations', 'Integrations'), ('promotions', 'Promotions'),
                        ('storefront', 'Storefront'), ('audit_logs', 'Audit Logs'),
                        ('procurement', 'Procurement'), ('finance', 'Finance'),
                        ('notifications', 'Notifications'), ('workflow', 'Workflow'),
                        ('zeron', 'AI / Zeron'), ('api_keys', 'API Keys'),
                        ('plugins', 'Plugins'), ('security', 'Security'),
                    ],
                    max_length=50,
                )),
                ('resource', models.CharField(max_length=100)),
                ('action', models.CharField(
                    choices=[
                        ('read', 'Read'), ('create', 'Create'), ('update', 'Update'),
                        ('delete', 'Delete'), ('approve', 'Approve'), ('export', 'Export'),
                        ('configure', 'Configure'),
                    ],
                    max_length=20,
                )),
                ('description', models.CharField(blank=True, max_length=255)),
                ('codename', models.CharField(max_length=100)),
                ('created_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to='nexus_core.user')),
                ('tenant', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to='nexus_core.tenant')),
            ],
            options={
                'app_label': 'nexus_core',
                'unique_together': {('tenant', 'codename')},
            },
        ),
        # New models: RolePermission
        migrations.CreateModel(
            name='RolePermission',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('role', models.CharField(
                    choices=[
                        ('OWNER', 'Owner'), ('SUPER_ADMIN', 'Super Admin'),
                        ('OPS_MANAGER', 'Ops Manager'),
                        ('WAREHOUSE_OPERATOR', 'Warehouse Operator'),
                        ('CSR', 'Customer Service Representative'),
                        ('FINANCE_MANAGER', 'Finance Manager'),
                        ('MARKETING', 'Marketing'), ('IT_ADMIN', 'IT Admin'),
                        ('READ_ONLY', 'Read Only'),
                    ],
                    db_index=True,
                    max_length=50,
                )),
                ('granted', models.BooleanField(default=True)),
                ('created_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to='nexus_core.user')),
                ('permission', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='role_assignments', to='nexus_core.permission')),
                ('tenant', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to='nexus_core.tenant')),
            ],
            options={
                'app_label': 'nexus_core',
                'unique_together': {('tenant', 'role', 'permission')},
            },
        ),
        # New models: UserSession
        migrations.CreateModel(
            name='UserSession',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('access_token_hash', models.CharField(db_index=True, max_length=128)),
                ('refresh_token_hash', models.CharField(db_index=True, max_length=128)),
                ('device_fingerprint', models.CharField(blank=True, max_length=255)),
                ('ip_address', models.GenericIPAddressField(blank=True, null=True)),
                ('user_agent', models.CharField(blank=True, max_length=500)),
                ('is_active', models.BooleanField(db_index=True, default=True)),
                ('revoked_at', models.DateTimeField(blank=True, null=True)),
                ('revoked_reason', models.CharField(
                    blank=True,
                    choices=[
                        ('LOGOUT', 'Logout'),
                        ('PASSWORD_CHANGE', 'Password Change'),
                        ('ADMIN_REVOKE', 'Admin Revocation'),
                        ('SECURITY_ALERT', 'Security Alert'),
                        ('SESSION_LIMIT', 'Concurrent Session Limit'),
                    ],
                    max_length=50,
                )),
                ('last_activity_at', models.DateTimeField(auto_now=True)),
                ('expires_at', models.DateTimeField()),
                ('created_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to='nexus_core.user')),
                ('tenant', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to='nexus_core.tenant')),
                ('user', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='sessions', to='nexus_core.user')),
            ],
            options={
                'app_label': 'nexus_core',
            },
        ),
        # New models: UserInvite
        migrations.CreateModel(
            name='UserInvite',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('email', models.EmailField(db_index=True, max_length=254)),
                ('role', models.CharField(
                    choices=[
                        ('OWNER', 'Owner'), ('SUPER_ADMIN', 'Super Admin'),
                        ('OPS_MANAGER', 'Ops Manager'),
                        ('WAREHOUSE_OPERATOR', 'Warehouse Operator'),
                        ('CSR', 'Customer Service Representative'),
                        ('FINANCE_MANAGER', 'Finance Manager'),
                        ('MARKETING', 'Marketing'), ('IT_ADMIN', 'IT Admin'),
                        ('READ_ONLY', 'Read Only'),
                    ],
                    default='READ_ONLY',
                    max_length=50,
                )),
                ('token_hash', models.CharField(db_index=True, max_length=128)),
                ('expires_at', models.DateTimeField()),
                ('accepted_at', models.DateTimeField(blank=True, null=True)),
                ('is_active', models.BooleanField(default=True)),
                ('accepted_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='accepted_invites', to='nexus_core.user')),
                ('created_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to='nexus_core.user')),
                ('invited_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='sent_invites', to='nexus_core.user')),
                ('tenant', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to='nexus_core.tenant')),
            ],
            options={
                'app_label': 'nexus_core',
            },
        ),
        # New models: MFABackupCode
        migrations.CreateModel(
            name='MFABackupCode',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('code_hash', models.CharField(db_index=True, max_length=128)),
                ('used_at', models.DateTimeField(blank=True, null=True)),
                ('created_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to='nexus_core.user')),
                ('tenant', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to='nexus_core.tenant')),
                ('user', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name='mfa_backup_codes', to='nexus_core.user')),
            ],
            options={
                'app_label': 'nexus_core',
            },
        ),
        # New models: SecurityAlert
        migrations.CreateModel(
            name='SecurityAlert',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('alert_type', models.CharField(
                    choices=[
                        ('BRUTE_FORCE', 'Brute Force Login Attempt'),
                        ('ACCOUNT_LOCKED', 'Account Locked'),
                        ('SUSPICIOUS_IP', 'Suspicious IP Activity'),
                        ('CONCURRENT_SESSION_LIMIT', 'Concurrent Session Limit Exceeded'),
                        ('MFA_BYPASS_ATTEMPT', 'MFA Bypass Attempt'),
                        ('API_KEY_ABUSE', 'API Key Abuse'),
                        ('RATE_LIMIT_EXCEEDED', 'Rate Limit Exceeded'),
                        ('PRIVILEGE_ESCALATION', 'Privilege Escalation Attempt'),
                        ('DATA_EXPORT_ANOMALY', 'Unusual Data Export'),
                        ('UNKNOWN', 'Unknown'),
                    ],
                    db_index=True,
                    max_length=50,
                )),
                ('severity', models.CharField(
                    choices=[('LOW', 'Low'), ('MEDIUM', 'Medium'), ('HIGH', 'High'), ('CRITICAL', 'Critical')],
                    default='MEDIUM',
                    max_length=10,
                )),
                ('source_ip', models.GenericIPAddressField(blank=True, null=True)),
                ('details', models.JSONField(default=dict)),
                ('status', models.CharField(
                    choices=[
                        ('OPEN', 'Open'),
                        ('INVESTIGATING', 'Investigating'),
                        ('RESOLVED', 'Resolved'),
                        ('FALSE_POSITIVE', 'False Positive'),
                    ],
                    default='OPEN',
                    max_length=20,
                )),
                ('resolved_at', models.DateTimeField(blank=True, null=True)),
                ('created_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to='nexus_core.user')),
                ('resolved_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='resolved_alerts', to='nexus_core.user')),
                ('tenant', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to='nexus_core.tenant')),
                ('user', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='security_alerts', to='nexus_core.user')),
            ],
            options={
                'app_label': 'nexus_core',
                'ordering': ['-created_at'],
            },
        ),
        # New models: SubscriptionPlan
        migrations.CreateModel(
            name='SubscriptionPlan',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('is_deleted', models.BooleanField(db_index=True, default=False)),
                ('deleted_at', models.DateTimeField(blank=True, null=True)),
                ('plan_code', models.CharField(
                    choices=[
                        ('STARTER', 'Starter'),
                        ('GROWTH', 'Growth'),
                        ('BUSINESS', 'Business'),
                        ('ENTERPRISE', 'Enterprise'),
                    ],
                    max_length=50,
                    unique=True,
                )),
                ('display_name', models.CharField(max_length=100)),
                ('max_users', models.IntegerField(default=5)),
                ('max_skus', models.IntegerField(default=500)),
                ('max_orders_per_month', models.IntegerField(default=1000)),
                ('features', models.JSONField(default=dict)),
                ('is_active', models.BooleanField(default=True)),
                ('created_by', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='+', to='nexus_core.user')),
                ('tenant', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to='nexus_core.tenant')),
            ],
            options={
                'app_label': 'nexus_core',
            },
        ),
        # Add indexes
        migrations.AddIndex(
            model_name='permission',
            index=models.Index(fields=['tenant', 'module'], name='nexus_core_p_tenant__module_idx'),
        ),
        migrations.AddIndex(
            model_name='rolepermission',
            index=models.Index(fields=['tenant', 'role'], name='nexus_core_r_tenant__role_idx'),
        ),
        migrations.AddIndex(
            model_name='usersession',
            index=models.Index(fields=['tenant', 'user', 'is_active'], name='nexus_core_u_tenant__user__active_idx'),
        ),
        migrations.AddIndex(
            model_name='usersession',
            index=models.Index(fields=['access_token_hash'], name='nexus_core_u_access_token_hash_idx'),
        ),
        migrations.AddIndex(
            model_name='userinvite',
            index=models.Index(fields=['tenant', 'email', 'is_active'], name='nexus_core_u_tenant__email__active_idx'),
        ),
        migrations.AddIndex(
            model_name='mfabackupcode',
            index=models.Index(fields=['user', 'is_deleted'], name='nexus_core_m_user__deleted_idx'),
        ),
        migrations.AddIndex(
            model_name='securityalert',
            index=models.Index(fields=['tenant', 'status', 'severity'], name='nexus_core_s_tenant__status__severity_idx'),
        ),
        migrations.AddIndex(
            model_name='securityalert',
            index=models.Index(fields=['tenant', 'alert_type', 'created_at'], name='nexus_core_s_tenant__alert__created_idx'),
        ),
    ]
