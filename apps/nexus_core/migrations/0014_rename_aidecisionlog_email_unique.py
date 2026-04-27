from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_core', '0013_rename_nexus_core__pincode_state_idx_nexus_core__state_c_02aa28_idx'),
    ]

    operations = [
        # Rename the DB table from aidecisionlog → aicalllog
        migrations.RenameModel(
            old_name='AIDecisionLog',
            new_name='AICallLog',
        ),
        # Fix related_name: core_ai_decision_logs → ai_call_logs
        migrations.AlterField(
            model_name='aicalllog',
            name='tenant',
            field=models.ForeignKey(
                on_delete=models.deletion.CASCADE,
                related_name='ai_call_logs',
                to='nexus_core.tenant',
            ),
        ),
        # Drop old global unique on email, add tenant-scoped unique_together
        migrations.AlterField(
            model_name='user',
            name='email',
            field=models.EmailField(max_length=254),
        ),
        migrations.AlterUniqueTogether(
            name='user',
            unique_together={('tenant', 'email')},
        ),
    ]
