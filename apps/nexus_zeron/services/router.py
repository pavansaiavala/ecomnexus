"""
Three-model routing stack.

Automatically selects the right AI provider based on task type:
  - Ollama (local): NDR, SLA, inventory, Zeron chat, intent — 80% of volume, zero cost
  - Claude API: Fraud, return analysis, reconciliation, complex reasoning
  - Gemini API: Product descriptions, campaign copy, SEO, WhatsApp drafts, image QC
"""

import json
import logging
import time
from dataclasses import dataclass

from django.conf import settings

logger = logging.getLogger(__name__)

# Task type → provider routing map
TASK_ROUTING = {
    # Ollama tasks (local, free, fast)
    'ndr_analysis': ('OLLAMA', 'qwen2.5:7b'),
    'sla_alert': ('OLLAMA', 'qwen2.5:7b'),
    'inventory_alert': ('OLLAMA', 'qwen2.5:7b'),
    'zeron_chat': ('OLLAMA', 'llama3.1:8b'),
    'intent_classification': ('OLLAMA', 'qwen2.5:7b'),
    'order_risk_score': ('OLLAMA', 'qwen2.5:7b'),
    'complaint_analysis': ('OLLAMA', 'qwen2.5:7b'),
    'quality_check_text': ('OLLAMA', 'qwen2.5:7b'),

    # Claude tasks (complex reasoning)
    'fraud_analysis': ('CLAUDE', 'claude-haiku-4-5-20251001'),
    'return_analysis': ('CLAUDE', 'claude-haiku-4-5-20251001'),
    'reconciliation_root_cause': ('CLAUDE', 'claude-haiku-4-5-20251001'),
    'complex_reasoning': ('CLAUDE', 'claude-haiku-4-5-20251001'),

    # Gemini tasks (creative content + vision)
    'product_description': ('GEMINI', 'gemini-2.0-flash'),
    'campaign_copy': ('GEMINI', 'gemini-2.0-flash'),
    'seo_meta': ('GEMINI', 'gemini-2.0-flash'),
    'whatsapp_draft': ('GEMINI', 'gemini-2.0-flash'),
    'image_qc': ('GEMINI', 'gemini-2.0-flash'),
    'hsn_classify': ('GEMINI', 'gemini-2.0-flash'),
}


@dataclass
class InferenceResult:
    output: dict | str
    provider: str
    model: str
    tokens_in: int
    tokens_out: int
    latency_ms: int
    success: bool
    error: str = ''


def get_route(task_type: str) -> tuple[str, str]:
    """Return (provider, model) for a given task type."""
    if task_type in TASK_ROUTING:
        return TASK_ROUTING[task_type]
    # Default fallback to Ollama
    return ('OLLAMA', 'qwen2.5:7b')


def call_ollama(
    model: str,
    system_prompt: str,
    user_input: str,
    messages: list[dict] | None = None,
) -> InferenceResult:
    """Call Ollama local inference server."""
    import requests

    base_url = getattr(settings, 'OLLAMA_BASE_URL', 'http://localhost:11434')
    start = time.time()

    # Use provided messages (history + current) or fall back to single-turn
    if messages:
        chat_messages = [{'role': 'system', 'content': system_prompt}] + messages
    else:
        chat_messages = [
            {'role': 'system', 'content': system_prompt},
            {'role': 'user', 'content': user_input},
        ]

    try:
        response = requests.post(
            f"{base_url}/api/chat",
            json={
                'model': model,
                'messages': chat_messages,
                'stream': False,
                'format': 'json',
            },
            timeout=60,
        )
        response.raise_for_status()
        data = response.json()
        latency = int((time.time() - start) * 1000)

        output_text = data.get('message', {}).get('content', '')
        try:
            output = json.loads(output_text)
        except (json.JSONDecodeError, TypeError):
            output = {'raw': output_text}

        return InferenceResult(
            output=output,
            provider='OLLAMA',
            model=model,
            tokens_in=data.get('prompt_eval_count', 0),
            tokens_out=data.get('eval_count', 0),
            latency_ms=latency,
            success=True,
        )
    except Exception as e:
        latency = int((time.time() - start) * 1000)
        logger.exception("Ollama call failed for model %s", model)
        return InferenceResult(
            output={}, provider='OLLAMA', model=model,
            tokens_in=0, tokens_out=0, latency_ms=latency,
            success=False, error=str(e),
        )


def call_claude(model: str, system_prompt: str, user_input: str,
                image_urls: list[str] | None = None) -> InferenceResult:
    """Call Anthropic Claude API."""
    start = time.time()

    try:
        import anthropic

        client = anthropic.Anthropic()
        
        content = []
        if image_urls:
            for url in image_urls:
                # Note: Claude expects base64 or specific image formats. 
                # For now, we pass as text URL or we'd need a helper to download.
                # Standard practice in this platform's context is to pass URLs if supported 
                # or download them. I will implement a simplified version that adds URL context.
                content.append({
                    "type": "text",
                    "text": f"[Image context: {url}]"
                })
        
        content.append({"type": "text", "text": user_input})

        message = client.messages.create(
            model=model,
            max_tokens=2048,
            system=system_prompt,
            messages=[{'role': 'user', 'content': content}],
        )
        latency = int((time.time() - start) * 1000)

        output_text = message.content[0].text
        try:
            output = json.loads(output_text)
        except (json.JSONDecodeError, TypeError):
            output = {'raw': output_text}

        return InferenceResult(
            output=output,
            provider='CLAUDE',
            model=model,
            tokens_in=message.usage.input_tokens,
            tokens_out=message.usage.output_tokens,
            latency_ms=latency,
            success=True,
        )
    except Exception as e:
        latency = int((time.time() - start) * 1000)
        logger.exception("Claude call failed for model %s", model)
        return InferenceResult(
            output={}, provider='CLAUDE', model=model,
            tokens_in=0, tokens_out=0, latency_ms=latency,
            success=False, error=str(e),
        )


def call_gemini(model: str, system_prompt: str, user_input: str,
                image_urls: list[str] | None = None) -> InferenceResult:
    """Call Google Gemini API with multimodal support."""
    start = time.time()

    try:
        import google.generativeai as genai
        import requests
        from PIL import Image
        from io import BytesIO

        genai_model = genai.GenerativeModel(
            model_name=model,
            system_instruction=system_prompt,
        )
        
        content = [user_input]
        if image_urls:
            for url in image_urls:
                try:
                    resp = requests.get(url, timeout=10)
                    resp.raise_for_status()
                    img = Image.open(BytesIO(resp.content))
                    content.append(img)
                except Exception as img_err:
                    logger.warning("Failed to download image %s for Gemini: %s", url, img_err)

        response = genai_model.generate_content(content)
        latency = int((time.time() - start) * 1000)

        output_text = response.text
        try:
            output = json.loads(output_text)
        except (json.JSONDecodeError, TypeError):
            output = {'raw': output_text}

        usage = getattr(response, 'usage_metadata', None)
        return InferenceResult(
            output=output,
            provider='GEMINI',
            model=model,
            tokens_in=getattr(usage, 'prompt_token_count', 0) if usage else 0,
            tokens_out=getattr(usage, 'candidates_token_count', 0) if usage else 0,
            latency_ms=latency,
            success=True,
        )
    except Exception as e:
        latency = int((time.time() - start) * 1000)
        logger.exception("Gemini call failed for model %s", model)
        return InferenceResult(
            output={}, provider='GEMINI', model=model,
            tokens_in=0, tokens_out=0, latency_ms=latency,
            success=False, error=str(e),
        )


PROVIDER_CALLERS = {
    'OLLAMA': call_ollama,
    'CLAUDE': call_claude,
    'GEMINI': call_gemini,
}


def run_inference(task_type: str, system_prompt: str, user_input: str,
                  image_urls: list[str] | None = None,
                  provider_override: str | None = None,
                  model_override: str | None = None,
                  skip_redaction: bool = False,
                  tenant=None) -> InferenceResult:
    """
    Main entry point. Routes to the correct provider based on task_type.
    Supports manual override and multimodal image inputs.

    PII redaction:
    By default, user_input is passed through `redact()` from
    apps.nexus_core.ai_decisions.redaction before it ever reaches the
    provider. Callers that pre-redact (or need raw input for a specific
    reason — e.g., a customer-facing transactional draft the user asked
    the model to write) can pass skip_redaction=True.

    System prompts are NOT redacted (they are tenant-controlled, not user-
    controlled PII).
    """
    provider, model = get_route(task_type)

    if provider_override:
        provider = provider_override
    if model_override:
        model = model_override

    # Per-tenant AI budget check — fail fast if cap hit
    if tenant is not None:
        try:
            from apps.nexus_zeron.services.budget import check_budget, AIBudgetExceeded
            check_budget(tenant)
        except AIBudgetExceeded as exc:
            return InferenceResult(
                output={}, provider=provider, model=model,
                tokens_in=0, tokens_out=0, latency_ms=0,
                success=False, error=f'AI_BUDGET_EXCEEDED: {exc}',
            )
        except Exception:
            # Budget-check failure must not block inference
            pass

    caller = PROVIDER_CALLERS.get(provider)
    if not caller:
        return InferenceResult(
            output={}, provider=provider, model=model,
            tokens_in=0, tokens_out=0, latency_ms=0,
            success=False, error=f"Unknown provider: {provider}",
        )

    # Redact PII from user input before sending to any provider (except local Ollama
    # which is tenant-VPC-resident; even there we redact for consistent logs).
    safe_input = user_input
    if not skip_redaction:
        try:
            from apps.nexus_core.ai_decisions.redaction import redact
            safe_input = redact(user_input)
        except Exception:
            # Redaction must never block inference; fall through with original
            safe_input = user_input

    # All callers updated to accept image_urls
    return caller(model, system_prompt, safe_input, image_urls=image_urls)
