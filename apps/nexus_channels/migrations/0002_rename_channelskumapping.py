from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('nexus_channels', '0001_initial'),
    ]

    operations = [
        migrations.RenameModel(
            old_name='ChannelSKUMapping',
            new_name='ChannelAdapterSkuMapping',
        ),
    ]
