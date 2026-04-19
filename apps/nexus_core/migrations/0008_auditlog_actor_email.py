from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_core', '0007_alter_workflowrule_trigger_event_dashboardlayout_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='auditlog',
            name='actor_email',
            field=models.EmailField(
                blank=True,
                default='',
                help_text='Email submitted during the auth attempt — populated for LOGIN_FAILED even when the email does not match a real user',
            ),
            preserve_default=False,
        ),
    ]
