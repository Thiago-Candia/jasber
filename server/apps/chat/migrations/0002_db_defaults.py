from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('chat', '0001_initial'),
    ]

    operations = [
        migrations.AlterField(
            model_name='channel',
            name='kind',
            field=models.CharField(choices=[('public', 'público'), ('private', 'privado'), ('direct', 'directo')], db_default='public', default='public', max_length=20),
        ),
    ]
