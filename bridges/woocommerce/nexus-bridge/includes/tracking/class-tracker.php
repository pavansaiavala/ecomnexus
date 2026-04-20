<?php
/**
 * Tracker — injects the behavioral tracking script on the storefront.
 *
 * @package Nexus\Bridge\Tracking
 */

declare(strict_types=1);

namespace Nexus\Bridge\Tracking;

use Nexus\Bridge\Credentials;
use Nexus\Bridge\Settings;

defined('ABSPATH') || exit;

final class Tracker
{
    public function register_hooks(): void
    {
        if (!Settings::get('enable_tracking', true)) {
            return;
        }
        add_action('wp_enqueue_scripts', [$this, 'enqueue_tracker'], 5);
    }

    public function enqueue_tracker(): void
    {
        if (is_admin()) {
            return;
        }
        if (Settings::get('track_authenticated_only', false) && !is_user_logged_in()) {
            return;
        }

        wp_enqueue_script(
            'nexus-tracker',
            NEXUS_BRIDGE_URL . 'assets/js/tracker.js',
            ['jquery'],
            NEXUS_BRIDGE_VERSION,
            true
        );

        $config = [
            'tenant_id'    => Credentials::get('tenant_id'),
            'tracking_key' => Credentials::get('tracking_key'),
            'api_endpoint' => rtrim((string) Settings::get('api_endpoint'), '/'),
            'site_url'     => get_site_url(),
            'user'         => is_user_logged_in() ? [
                'wc_customer_id' => get_current_user_id(),
                'email_hash'     => hash('sha256', (string) wp_get_current_user()->user_email),
            ] : null,
            'wc_flags'     => [
                'is_cart'     => function_exists('is_cart') && is_cart(),
                'is_checkout' => function_exists('is_checkout') && is_checkout(),
                'is_product'  => function_exists('is_product') && is_product(),
                'is_shop'     => function_exists('is_shop') && is_shop(),
            ],
        ];

        wp_add_inline_script(
            'nexus-tracker',
            'window.NexusTracker = ' . wp_json_encode($config) . ';',
            'before'
        );
    }
}
