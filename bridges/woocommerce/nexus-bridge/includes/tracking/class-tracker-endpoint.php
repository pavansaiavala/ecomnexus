<?php
/**
 * TrackerEndpoint — optional server-side event relay.
 *
 * Mostly events go direct from tracker.js to Nexus, but for cases where
 * the browser can't (e.g. CSP, cross-origin), the plugin offers a
 * same-origin REST endpoint that forwards the event to Nexus.
 *
 * @package Nexus\Bridge\Tracking
 */

declare(strict_types=1);

namespace Nexus\Bridge\Tracking;

use Nexus\Bridge\Credentials;
use Nexus\Bridge\NexusClient;
use WP_REST_Request;
use WP_REST_Response;

defined('ABSPATH') || exit;

final class TrackerEndpoint
{
    public function register_hooks(): void
    {
        add_action('rest_api_init', [$this, 'register_routes']);
    }

    public function register_routes(): void
    {
        register_rest_route('nexus-bridge/v1', '/tracking/relay', [
            'methods'             => 'POST',
            'callback'            => [$this, 'relay'],
            'permission_callback' => '__return_true', // public — guarded by tracking_key
        ]);
    }

    public function relay(WP_REST_Request $request): WP_REST_Response
    {
        $body = (array) $request->get_json_params();
        $provided_key = isset($body['tracking_key']) ? (string) $body['tracking_key'] : '';

        // The tracking_key is public but the plugin still validates it matches
        // what's configured — prevents random POSTs from unrelated origins.
        if ($provided_key === '' || !hash_equals((string) Credentials::get('tracking_key'), $provided_key)) {
            return new WP_REST_Response(['error' => 'invalid_key'], 401);
        }

        unset($body['tracking_key']);

        // Forward
        (new NexusClient())->call_async('POST', '/api/v1/bridges/tracking/collect/', $body);

        return new WP_REST_Response(['ok' => true], 202);
    }
}
