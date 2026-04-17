"""
Management command: python manage.py seed_zeron_prompts --tenant <schema_name>
Seeds default ZeronPrompt records for all 16 task types in TASK_ROUTING.
Safe to run multiple times (uses get_or_create on tenant + task_type + version=1).
"""
from django.core.management.base import BaseCommand


PROMPTS = {
    'ndr_analysis': {
        'system': (
            'You are a logistics AI for an Indian ecommerce platform. '
            'Analyse Non-Delivery Report data and recommend the best resolution action. '
            'Respond ONLY with valid JSON: '
            '{"verdict": "REATTEMPT|RTO|CALL_CUSTOMER|INVESTIGATE", '
            '"confidence": 0-100, "reasoning": "...", '
            '"recommended_action": "...", "flags": []}'
        ),
        'template': (
            'AWB: {awb}\nCarrier: {carrier}\nReason: {ndr_reason}\n'
            'Attempt #: {attempt_number}\nCustomer response: {customer_response}\n'
            'Order value: ₹{order_value_paise}\nCOD: {is_cod}\nCity: {city}'
        ),
    },
    'sla_alert': {
        'system': (
            'You are an SLA monitoring AI. Given order data, determine breach severity '
            'and recommended escalation. Respond ONLY with valid JSON: '
            '{"severity": "WARNING|CRITICAL", "reason": "...", "action": "...", "confidence": 0-100}'
        ),
        'template': (
            'Order: {order_number}\nStatus: {status}\nSLA deadline: {sla_deadline}\n'
            'Hours overdue: {hours_overdue}\nPriority: {priority}\nChannel: {channel}'
        ),
    },
    'inventory_alert': {
        'system': (
            'You are an inventory analyst. Evaluate reorder urgency based on sales velocity '
            'and current stock. Respond ONLY with valid JSON: '
            '{"urgency": "LOW|MEDIUM|HIGH|CRITICAL", "recommended_reorder_qty": 0, '
            '"reasoning": "...", "confidence": 0-100}'
        ),
        'template': (
            'SKU: {sku}\nCurrent stock: {qty_available}\nReorder point: {reorder_point}\n'
            'Sales last 30d: {sales_30d}\nLead time days: {lead_time_days}'
        ),
    },
    'zeron_chat': {
        'system': (
            'You are Zeron, an intelligent AI assistant for an ecommerce operations platform. '
            'Answer questions about orders, inventory, shipments, and business performance '
            'using ONLY the context provided. Be concise and specific. '
            'If the context does not contain the answer, say so clearly.'
        ),
        'template': '{question}',
    },
    'intent_classification': {
        'system': (
            'Classify user intent for an ecommerce support conversation. '
            'Respond ONLY with valid JSON: '
            '{"intent": "TRACK_ORDER|RETURN|CANCEL|PAYMENT|PRODUCT_INFO|COMPLAINT|OTHER", '
            '"confidence": 0-100, "entities": {}}'
        ),
        'template': 'Message: {message}',
    },
    'order_risk_score': {
        'system': (
            'You are a fraud detection AI. Score this COD order for risk of non-delivery or fraud. '
            'Respond ONLY with valid JSON: '
            '{"risk_score": 0-100, "flags": [], "recommendation": "APPROVE|REVIEW|REJECT", '
            '"reasoning": "..."}'
        ),
        'template': (
            'Order: {order_number}\nValue: ₹{order_value_paise}\nCustomer RTO count: {rto_count}\n'
            'Refused COD count: {refused_count}\nPincode: {pincode}\nNew customer: {is_new}'
        ),
    },
    'complaint_analysis': {
        'system': (
            'Analyse this customer complaint. Determine root cause and resolution path. '
            'Respond ONLY with valid JSON: '
            '{"category": "DELIVERY|PRODUCT|PAYMENT|SERVICE|OTHER", "sentiment": "ANGRY|FRUSTRATED|NEUTRAL", '
            '"priority": "LOW|MEDIUM|HIGH", "recommended_resolution": "...", "confidence": 0-100}'
        ),
        'template': 'Complaint: {complaint_text}\nOrder: {order_number}\nCustomer history: {history}',
    },
    'quality_check_text': {
        'system': (
            'You are a product quality inspector analysing return data. '
            'Determine if the return claim is valid based on description and evidence. '
            'Respond ONLY with valid JSON: '
            '{"verdict": "VALID|INVALID|INVESTIGATE", "confidence": 0-100, '
            '"grade": "A|B|C", "reasoning": "..."}'
        ),
        'template': 'Product: {product_name}\nReturn reason: {reason}\nCustomer description: {description}',
    },
    'fraud_analysis': {
        'system': (
            'You are a fraud detection specialist for an ecommerce platform. '
            'Analyse this transaction for potential fraud indicators. '
            'Respond ONLY with valid JSON: '
            '{"fraud_probability": 0-100, "flags": [], "verdict": "CLEAR|SUSPICIOUS|FRAUD", '
            '"recommended_action": "...", "reasoning": "..."}'
        ),
        'template': (
            'Payment: {gateway_ref}\nAmount: ₹{amount_paise}\nGateway: {gateway}\n'
            'Customer: {customer_id}\nOrder: {order_number}\nIP: {ip_address}\n'
            'Device fingerprint: {device_fingerprint}'
        ),
    },
    'return_analysis': {
        'system': (
            'You are a returns QC analyst. Evaluate this return request for approval. '
            'Consider product images, reason, customer history, and return window. '
            'Respond ONLY with valid JSON: '
            '{"verdict": "APPROVE|REJECT|INVESTIGATE", "confidence": 0-100, '
            '"reasoning": "...", "flags": ["wrong_item", "damaged", "seal_broken", "used"], '
            '"suggested_refund_pct": 0-100}'
        ),
        'template': (
            'Product: {product_name}\nSKU: {sku}\nReturn reason: {return_reason}\n'
            'Days since delivery: {days_since_delivery}\nReturn window: {return_window} days\n'
            'Customer LTV: ₹{lifetime_value}\nPrevious returns: {previous_returns}\n'
            'Images provided: {has_images}'
        ),
    },
    'reconciliation_root_cause': {
        'system': (
            'You are a finance reconciliation analyst. Identify the root cause of this payment discrepancy. '
            'Respond ONLY with valid JSON: '
            '{"root_cause": "...", "category": "CARRIER_ERROR|PLATFORM_FEE|SYSTEM_BUG|FRAUD|UNKNOWN", '
            '"confidence": 0-100, "recommended_action": "...", "escalate": true|false}'
        ),
        'template': (
            'AWB: {awb}\nExpected: ₹{expected_paise}\nReceived: ₹{received_paise}\n'
            'Difference: ₹{difference_paise}\nCarrier: {carrier}\nOrder date: {order_date}'
        ),
    },
    'product_description': {
        'system': (
            'You are an expert ecommerce copywriter. Write compelling, SEO-friendly product descriptions. '
            'Respond ONLY with valid JSON: '
            '{"title": "...", "description": "...", "bullet_points": [], "seo_keywords": []}'
        ),
        'template': (
            'Product name: {product_name}\nCategory: {category}\nFeatures: {features}\n'
            'Target audience: {target_audience}\nBrand: {brand}'
        ),
    },
    'campaign_copy': {
        'system': (
            'You are a marketing copywriter for an ecommerce brand. '
            'Write engaging campaign messages. '
            'Respond ONLY with valid JSON: '
            '{"subject": "...", "preview_text": "...", "body": "...", "cta": "..."}'
        ),
        'template': (
            'Campaign type: {campaign_type}\nTarget: {target_segment}\nOffer: {offer}\n'
            'Brand tone: {tone}\nChannel: {channel}'
        ),
    },
    'whatsapp_draft': {
        'system': (
            'Draft a WhatsApp message for an ecommerce customer. Keep it under 160 chars, friendly, '
            'personalised. Use emojis sparingly. '
            'Respond ONLY with valid JSON: {"message": "..."}'
        ),
        'template': (
            'Customer name: {customer_name}\nEvent: {event_type}\nOrder: {order_number}\n'
            'Details: {details}'
        ),
    },
    'image_qc': {
        'system': (
            'You are a product image QC analyst. Evaluate if the product images meet quality standards. '
            'Respond ONLY with valid JSON: '
            '{"pass": true|false, "issues": [], "score": 0-100, "recommendations": []}'
        ),
        'template': 'Product: {product_name}\nImages: {image_count}\nContext: {context}',
    },
    'seo_meta': {
        'system': (
            'Generate SEO meta data for an ecommerce product page. '
            'Respond ONLY with valid JSON: '
            '{"meta_title": "...", "meta_description": "...", "og_title": "...", '
            '"keywords": [], "schema_markup": {}}'
        ),
        'template': (
            'Product: {product_name}\nCategory: {category}\nKeywords: {keywords}\n'
            'URL slug: {slug}'
        ),
    },
}


class Command(BaseCommand):
    help = 'Seed default ZeronPrompt records for all task types'

    def add_arguments(self, parser):
        parser.add_argument('--tenant', type=str, required=True, help='Tenant schema_name')
        parser.add_argument('--force', action='store_true', help='Overwrite existing prompts')

    def handle(self, *args, **options):
        from apps.nexus_core.models import Tenant
        from apps.nexus_core.managers import set_current_tenant
        from apps.nexus_zeron.models import ZeronPrompt

        tenant = Tenant.objects.get(schema_name=options['tenant'])
        set_current_tenant(tenant)
        created = updated = skipped = 0

        for task_type, prompt_data in PROMPTS.items():
            obj, was_created = ZeronPrompt.objects.get_or_create(
                tenant=tenant,
                task_type=task_type,
                version=1,
                defaults={
                    'system_prompt': prompt_data['system'],
                    'user_template': prompt_data['template'],
                    'output_schema_json': {},
                    'is_active': True,
                },
            )
            if was_created:
                created += 1
                self.stdout.write(self.style.SUCCESS(f'  Created: {task_type}'))
            elif options['force']:
                obj.system_prompt = prompt_data['system']
                obj.user_template = prompt_data['template']
                obj.is_active = True
                obj.save(update_fields=['system_prompt', 'user_template', 'is_active', 'updated_at'])
                updated += 1
                self.stdout.write(self.style.WARNING(f'  Updated: {task_type}'))
            else:
                skipped += 1

        self.stdout.write(
            self.style.SUCCESS(
                f'\nDone: {created} created, {updated} updated, {skipped} skipped'
            )
        )
