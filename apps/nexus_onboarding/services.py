"""
nexus_onboarding.services
=========================
Core intelligence layer for the onboarding pipeline.

Responsibilities:
- Re-export QUESTIONS from questions.py for external consumers.
- Provide question flow navigation helpers.
- Derive a BusinessProfile from collected answers (pure function).
- Persist the BusinessProfile to the database (classify_business).
- Build ConfigurationPlan + ConfigurationStep records (generate_config_plan).
- Execute individual ConfigurationStep stubs (execute_step).

All pure helper functions are side-effect-free and fully testable without a DB.
"""

from __future__ import annotations

from typing import Any

from django.utils import timezone

from .questions import QUESTIONS

# O(1) question lookup
_QUESTION_MAP: dict[str, dict] = {q['id']: q for q in QUESTIONS}


# ---------------------------------------------------------------------------
# Question flow helpers
# ---------------------------------------------------------------------------

def get_question_by_id(question_id: str) -> dict | None:
    """Return the question dict for question_id, or None if not found."""
    return _QUESTION_MAP.get(question_id)


def get_first_question() -> dict:
    """Return the first question in the linear flow."""
    return QUESTIONS[0]


def get_next_question(current_id: str, answer_value: Any) -> dict | None:
    """
    Determine the next question given the current question ID and answer.
    Returns None when the flow is complete.

    Branching logic:
    - After q_business_model:
        'marketplace' => q_marketplaces (marketplace-specific detour)
        all others    => q_channels_count (skip marketplace question)
    """
    current = _QUESTION_MAP.get(current_id)
    if current is None:
        return None

    if current_id == 'q_business_model':
        if answer_value == 'marketplace':
            return _QUESTION_MAP.get('q_marketplaces')
        return _QUESTION_MAP.get('q_channels_count')

    next_id = current.get('next_question_id')
    return _QUESTION_MAP.get(next_id) if next_id else None


# ---------------------------------------------------------------------------
# Business classification — pure function
# ---------------------------------------------------------------------------

def derive_business_profile(answers: dict) -> dict:
    """
    Convert a flat {question_id: answer_value} dict into a BusinessProfile payload.

    Complexity scoring (0-100, capped):
      channels:   1=0, 2-3=15, 4-6=30, 7+=45
      SKU band:   <100=0, 100-500=5, 500-2k=10, 2k-10k=20, 10k+=30
      warehouses: 1=0, 2-3=10, 4-10=20, 10+=30
      team size:  1-5=0, 6-20=5, 21-50=10, 50+=15
    """
    biz_model = answers.get('q_business_model', 'unknown')
    marketplaces = answers.get('q_marketplaces', [])
    channels_raw = answers.get('q_channels_count', '1')
    sku_raw = answers.get('q_sku_count', 'lt_100')
    warehouses_raw = answers.get('q_warehouses', '1')
    order_vol_raw = answers.get('q_order_volume', 'lt_200')
    team_raw = answers.get('q_team_size', '1_5')
    gstin = answers.get('q_gstin', 'no')
    returns = answers.get('q_returns_policy', 'no')
    platform = answers.get('q_platform', 'none')
    b2b = answers.get('q_b2b_customers', 'no')
    shipping = answers.get('q_shipping_partners', [])

    archetype_map = {
        'd2c': 'd2c_brand',
        'marketplace': 'marketplace_seller',
        'wholesale': 'wholesale_distributor',
        'omnichannel': 'omnichannel_retail',
        'dropship': 'dropshipper',
        'subscription': 'subscription_box',
    }
    archetype = archetype_map.get(biz_model, 'unknown')

    channel_score = {'1': 0, '2_3': 15, '4_6': 30, '7_plus': 45}.get(str(channels_raw), 0)
    sku_score = {'lt_100': 0, '100_500': 5, '500_2k': 10, '2k_10k': 20, '10k_plus': 30}.get(str(sku_raw), 0)
    warehouse_score = {'1': 0, '2_3': 10, '4_10': 20, '10_plus': 30}.get(str(warehouses_raw), 0)
    warehouse_count = {'1': 1, '2_3': 2, '4_10': 4, '10_plus': 10}.get(str(warehouses_raw), 1)
    team_score = {'1_5': 0, '6_20': 5, '21_50': 10, '50_plus': 15}.get(str(team_raw), 0)

    complexity_score = min(100, channel_score + sku_score + warehouse_score + team_score)
    if complexity_score < 20:
        complexity_level = 'simple'
    elif complexity_score < 50:
        complexity_level = 'moderate'
    elif complexity_score < 75:
        complexity_level = 'complex'
    else:
        complexity_level = 'enterprise'

    channels_detected: list[str] = []
    if biz_model in ('d2c', 'omnichannel'):
        channels_detected.append('website')
    if isinstance(marketplaces, list):
        channels_detected.extend([m for m in marketplaces if m != 'other'])
    if biz_model == 'omnichannel':
        channels_detected.append('offline_store')

    modules: list[str] = ['core', 'orders', 'inventory']
    if warehouse_count > 1:
        modules.extend(['multi_warehouse', 'logistics'])
    channel_count_numeric = {'1': 1, '2_3': 2, '4_6': 5, '7_plus': 7}.get(str(channels_raw), 1)
    if channel_count_numeric > 1:
        modules.append('channel_sync')
    if gstin in ('yes', 'pending'):
        modules.append('finance_gst')
    if returns in ('yes_full', 'yes_partial'):
        modules.append('returns_qc')
    if b2b == 'yes':
        modules.append('b2b_portal')
    if platform in ('shopify', 'woocommerce', 'magento', 'opencart'):
        modules.append(f'integration_{platform}')

    insights: list[str] = [
        f'Business classified as {archetype.replace("_", " ").title()}.',
        f'Complexity score: {complexity_score}/100 ({complexity_level}).',
    ]
    if warehouse_count > 1:
        insights.append(f'Multi-warehouse routing will be enabled for your {warehouse_count} locations.')
    if channel_count_numeric > 1:
        insights.append('Real-time channel sync will prevent overselling across your channels.')
    if gstin == 'yes':
        insights.append('GST invoice generation and HSN classification will be auto-configured.')

    return {
        'archetype': archetype,
        'complexity_score': complexity_score,
        'complexity_level': complexity_level,
        'channels_detected': channels_detected,
        'modules_activating': modules,
        'insights': insights,
        'sku_count_estimate': str(sku_raw),
        'order_volume_estimate': str(order_vol_raw),
        'warehouse_count': warehouse_count,
        'team_size': str(team_raw),
        'profile_data': {
            'raw_answers': answers,
            'shipping_partners': shipping if isinstance(shipping, list) else [],
            'payment_gateway': answers.get('q_payment_gateway', ''),
            'platform': platform,
            'go_live_timeline': answers.get('q_go_live_timeline', ''),
            'priority_challenge': answers.get('q_priority_challenge', ''),
        },
    }


# ---------------------------------------------------------------------------
# Database-writing service functions
# ---------------------------------------------------------------------------

def classify_business(session) -> dict:
    """
    Run derive_business_profile over session.answers, persist a BusinessProfile,
    and return a plain dict representation.
    """
    from .models import BusinessProfile

    raw_answers = {
        ans.question_id: ans.answer_value
        for ans in session.answers.all()
        if not ans.skipped
    }
    profile_data = derive_business_profile(raw_answers)
    profile, _created = BusinessProfile.objects.update_or_create(
        session=session,
        defaults=profile_data,
    )
    return _serialize_profile(profile)


def generate_config_plan(session) -> dict:
    """
    Build a ConfigurationPlan and ConfigurationStep rows based on the
    session's BusinessProfile. Returns a summary dict.

    Plan groups (conditional):
    - Store Settings  — always (2 steps)
    - Finance         — if finance_gst module active (2 steps)
    - Inventory       — always (2-3 steps)
    - Channel Sync    — if channel_sync module active (2 steps)
    - Integrations    — per detected platform connector (2 steps each)
    - Returns         — if returns_qc module active (2 steps)
    """
    from .models import ConfigurationPlan, ConfigurationStep

    try:
        profile = session.business_profile
    except Exception:
        profile = None

    modules: list[str] = profile.modules_activating if profile else ['core', 'orders', 'inventory']
    warehouse_count: int = profile.warehouse_count if profile else 1

    plan_groups: list[dict] = []
    all_step_defs: list[dict] = []
    order_counter = 0

    def add_step(group: str, step_id: str, title: str, step_type: str,
                 auto: bool = True, step_data: dict | None = None) -> dict:
        nonlocal order_counter
        order_counter += 1
        entry = {
            'step_id': step_id, 'title': title, 'group_name': group,
            'step_type': step_type, 'order': order_counter,
            'auto': auto, 'step_data': step_data or {},
        }
        all_step_defs.append(entry)
        return entry

    # Group 1: Store Settings (always)
    g = []
    g.append(add_step('Store Settings', 'store_name', 'Set store display name', 'settings'))
    g.append(add_step('Store Settings', 'store_timezone', 'Configure timezone and locale', 'settings'))
    plan_groups.append({'name': 'Store Settings', 'steps': [s['step_id'] for s in g]})

    # Group 2: Finance
    if 'finance_gst' in modules:
        g = []
        g.append(add_step('Finance', 'tax_config', 'Configure GST tax rates and HSN codes', 'settings'))
        g.append(add_step('Finance', 'invoice_settings', 'Set up invoice numbering and template', 'settings'))
        plan_groups.append({'name': 'Finance', 'steps': [s['step_id'] for s in g]})

    # Group 3: Inventory
    g = []
    g.append(add_step('Inventory', 'inventory_import', 'Import or confirm initial SKU list', 'settings', auto=False))
    g.append(add_step('Inventory', 'reorder_rules', 'Set default reorder point and safety stock', 'settings'))
    if 'multi_warehouse' in modules and warehouse_count and warehouse_count > 1:
        g.append(add_step('Inventory', 'warehouse_locations', 'Configure warehouse locations and routing', 'module_enable'))
    plan_groups.append({'name': 'Inventory', 'steps': [s['step_id'] for s in g]})

    # Group 4: Channel Sync
    if 'channel_sync' in modules:
        g = []
        g.append(add_step('Channel Sync', 'channel_sync_enable', 'Enable real-time channel inventory sync', 'module_enable'))
        g.append(add_step('Channel Sync', 'channel_conflict_rules', 'Configure oversell prevention rules', 'settings'))
        plan_groups.append({'name': 'Channel Sync', 'steps': [s['step_id'] for s in g]})

    # Group 5: Integrations
    g = []
    for plat in ('shopify', 'woocommerce', 'magento', 'opencart'):
        if f'integration_{plat}' in modules:
            g.append(add_step('Integrations', f'{plat}_connect', f'Connect {plat.title()} store',
                               'integration_connect', auto=False, step_data={'platform': plat}))
            g.append(add_step('Integrations', f'{plat}_sync_test', f'Verify {plat.title()} order sync',
                               'integration_connect', step_data={'platform': plat}))
    if g:
        plan_groups.append({'name': 'Integrations', 'steps': [s['step_id'] for s in g]})

    # Group 6: Returns
    if 'returns_qc' in modules:
        g = []
        g.append(add_step('Returns', 'returns_policy_config', 'Configure return window and eligibility rules', 'settings'))
        g.append(add_step('Returns', 'qc_grades_setup', 'Define QC grading criteria for returned items', 'settings'))
        plan_groups.append({'name': 'Returns', 'steps': [s['step_id'] for s in g]})

    total_steps = len(all_step_defs)
    auto_steps = sum(1 for s in all_step_defs if s['auto'])
    input_steps = total_steps - auto_steps
    estimated_minutes = auto_steps * 1 + input_steps * 5

    plan_data = {
        'groups': plan_groups,
        'items': [{k: v for k, v in s.items() if k != 'auto'} for s in all_step_defs],
    }

    plan, _created = ConfigurationPlan.objects.update_or_create(
        session=session,
        defaults={
            'plan_data': plan_data,
            'total_steps': total_steps,
            'auto_steps': auto_steps,
            'input_steps': input_steps,
            'estimated_minutes': estimated_minutes,
            'status': 'PENDING',
        },
    )

    plan.steps.all().delete()
    ConfigurationStep.objects.bulk_create([
        ConfigurationStep(
            plan=plan,
            step_id=s['step_id'],
            title=s['title'],
            group_name=s['group_name'],
            step_type=s['step_type'],
            order=s['order'],
            step_data=s['step_data'],
        )
        for s in all_step_defs
    ])

    return {
        'plan_id': str(plan.id),
        'total_steps': total_steps,
        'auto_steps': auto_steps,
        'input_steps': input_steps,
        'estimated_minutes': estimated_minutes,
        'groups': plan_groups,
        'status': plan.status,
    }


def execute_step(step, credential_inputs: dict) -> dict:
    """
    Execute a single ConfigurationStep and update its status / result_data.

    MVP stubs per step_type:
    - 'settings'            => marks done
    - 'module_enable'       => marks module active in overrides
    - 'integration_connect' => validates required credential_inputs keys
    - 'workflow_create'     => marks done

    Returns the result_data dict written to the step.
    """
    step.status = 'RUNNING'
    step.started_at = timezone.now()
    step.save(update_fields=['status', 'started_at'])

    log: list[str] = []
    result: dict = {}

    try:
        step_type = step.step_type
        step_data = step.step_data or {}

        if step_type == 'settings':
            log.append(f'Applied settings for step "{step.step_id}".')
            result = {'success': True, 'message': 'Settings applied.', 'log': log}

        elif step_type == 'module_enable':
            module_key = step_data.get('module', step.step_id)
            log.append(f'Module "{module_key}" enabled.')
            result = {'success': True, 'message': f'Module {module_key} enabled.', 'log': log}

        elif step_type == 'integration_connect':
            platform = step_data.get('platform', 'unknown')
            required = _integration_required_keys(platform)
            missing = [k for k in required if not credential_inputs.get(k)]
            if missing:
                step.status = 'WAITING_INPUT'
                step.result_data = {
                    'success': False,
                    'message': f'Missing credentials: {", ".join(missing)}',
                    'required_fields': required,
                    'log': log,
                }
                step.completed_at = timezone.now()
                step.save(update_fields=['status', 'result_data', 'completed_at'])
                return step.result_data
            log.append(f'Credentials validated for {platform}.')
            result = {'success': True, 'message': f'{platform.title()} connected.', 'log': log}

        elif step_type == 'workflow_create':
            log.append(f'Workflow "{step.step_id}" created.')
            result = {'success': True, 'message': 'Workflow created.', 'log': log}

        else:
            log.append(f'Unknown step_type "{step_type}". Marked as done.')
            result = {'success': True, 'message': 'Step completed.', 'log': log}

        step.status = 'DONE'

    except Exception as exc:
        log.append(f'Error: {exc}')
        result = {'success': False, 'message': str(exc), 'log': log}
        step.status = 'ERROR'

    step.result_data = result
    step.completed_at = timezone.now()
    step.save(update_fields=['status', 'result_data', 'completed_at'])
    return result


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _integration_required_keys(platform: str) -> list[str]:
    """Credential field names required for a given platform integration."""
    requirements: dict[str, list[str]] = {
        'shopify': ['shop_domain', 'api_key', 'api_secret'],
        'woocommerce': ['site_url', 'consumer_key', 'consumer_secret'],
        'magento': ['base_url', 'access_token'],
        'opencart': ['base_url', 'api_key'],
        'razorpay': ['key_id', 'key_secret'],
        'payu': ['merchant_key', 'merchant_salt'],
        'cashfree': ['app_id', 'secret_key'],
    }
    return requirements.get(platform, ['api_key'])


def _serialize_profile(profile) -> dict:
    """Plain dict representation of a BusinessProfile instance."""
    return {
        'id': str(profile.id),
        'session': str(profile.session_id),
        'archetype': profile.archetype,
        'complexity_score': profile.complexity_score,
        'complexity_level': profile.complexity_level,
        'channels_detected': profile.channels_detected,
        'modules_activating': profile.modules_activating,
        'insights': profile.insights,
        'sku_count_estimate': profile.sku_count_estimate,
        'order_volume_estimate': profile.order_volume_estimate,
        'warehouse_count': profile.warehouse_count,
        'team_size': profile.team_size,
        'profile_data': profile.profile_data,
        'derived_at': profile.derived_at.isoformat() if profile.derived_at else None,
    }
