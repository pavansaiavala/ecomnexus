<?php
/**
 * WebhookReceiver — the single REST entry point for Nexus -> WC events.
 *
 * Every event hits /wp-json/nexus-bridge/v1/events/ and is dispatched by
 * WebhookRouter based on its `event_type`. Per Nexus guidance, this route
 * returns 200 immediately and queues actual work via Action Scheduler.
 *
 * @package Nexus\Bridge\Webhooks
 */

declare(strict_types=1);

namespace Nexus\Bridge\Webhooks;

use Nexus\Bridge\Signer;
use WP_REST_Request;
use WP_REST_Response;

defined('ABSPATH') || exit;

final class WebhookReceiver
{
    public function register_hooks(): void
    {
        add_action('rest_api_init', [$this, 'register_routes']);
        add_action('nexus_bridge_handle_webhook', [$this, 'dispatch_queued_event'], 10, 1);
    }

    public function register_routes(): void
    {
        register_rest_route('nexus-bridge/v1', '/events', [
            'methods'             => 'POST',
            'callback'            => [$this, 'receive'],
            'permission_callback' => [Signer::class, 'verify_request_signature'],
        ]);
        register_rest_route('nexus-bridge/v1', '/events/', [
            'methods'             => 'POST',
            'callback'            => [$this, 'receive'],
            'permission_callback' => [Signer::class, 'verify_request_signature'],
        ]);
        register_rest_route('nexus-bridge/v1', '/ping', [
            'methods'             => 'GET',
            'callback'            => [$this, 'ping'],
            'permission_callback' => '__return_true',
        ]);
    }

    public function ping(): WP_REST_Response
    {
        return new WP_REST_Response([
            'ok'      => true,
            'version' => NEXUS_BRIDGE_VERSION,
            'time'    => current_time('c'),
        ], 200);
    }

    public function receive(WP_REST_Request $request): WP_REST_Response
    {
        $body = (array) $request->get_json_params();
        $event_type = isset($body['event_type']) ? (string) $body['event_type'] : '';
        $event_id   = isset($body['event_id'])   ? (string) $body['event_id']   : '';

        if ($event_type === '') {
            return new WP_REST_Response(['error' => 'missing event_type'], 400);
        }

        // Idempotency — if we've already processed this event_id recently, ack.
        if ($event_id !== '') {
            $seen_key = 'nexus_bridge_seen_' . md5($event_id);
            if (get_transient($seen_key) !== false) {
                return new WP_REST_Response(['ok' => true, 'dedup' => true], 200);
            }
            set_transient($seen_key, 1, DAY_IN_SECONDS);
        }

        // Queue for async processing — return 200 immediately.
        if (function_exists('as_enqueue_async_action')) {
            as_enqueue_async_action(
                'nexus_bridge_handle_webhook',
                [$body],
                'nexus-bridge'
            );
            return new WP_REST_Response(['ok' => true, 'queued' => true], 200);
        }

        // Fallback — process inline if Action Scheduler unavailable.
        $this->dispatch_queued_event($body);
        return new WP_REST_Response(['ok' => true, 'queued' => false], 200);
    }

    /**
     * @param array<string,mixed> $body
     */
    public function dispatch_queued_event(array $body): void
    {
        $router = new WebhookRouter();
        $router->route($body);
    }
}
