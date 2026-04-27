from rest_framework import serializers

from .models import ProductImportJob


class ProductImportJobSerializer(serializers.ModelSerializer):
    progress_pct = serializers.SerializerMethodField()

    def get_progress_pct(self, obj: ProductImportJob) -> float:
        if obj.total_rows == 0:
            return 0
        return round(obj.processed_rows / obj.total_rows * 100, 1)

    class Meta:
        model = ProductImportJob
        fields = [
            'id',
            'file_name',
            'source',
            'status',
            'total_rows',
            'processed_rows',
            'created_rows',
            'updated_rows',
            'skipped_rows',
            'error_rows',
            'field_mapping',
            'detected_columns',
            'preview_rows',
            'errors_json',
            'dry_run',
            'update_existing',
            'skip_errors',
            'error_message',
            'progress_pct',
            'started_at',
            'completed_at',
            'created_at',
            'gtins_json',
        ]
        read_only_fields = [
            'id',
            'status',
            'total_rows',
            'processed_rows',
            'created_rows',
            'updated_rows',
            'skipped_rows',
            'error_rows',
            'errors_json',
            'error_message',
            'started_at',
            'completed_at',
            'created_at',
            'detected_columns',
            'preview_rows',
        ]
