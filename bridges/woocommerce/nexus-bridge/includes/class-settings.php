<?php
/**
 * Plugin settings storage + defaults.
 *
 * @package Nexus\Bridge
 * @since   2.0.0
 * @since   2.1.0 Added returns hardening settings.
 * @since   2.2.0 Added notification provider and SLA settings.
 */

declare(strict_types=1);

namespace Nexus\Bridge;

defined('ABSPATH') || exit;

final class Settings
{
    private const OPTION_KEY = 'nexus_bridge_settings';

    /** @var array<string,mixed>|null */
    private static ?array $cache = null;

    /**
     * Default plugin settings.
     *
     * @return array<string,mixed>
     */
    public static function defaults(): array
    {
        return [
            // API
            'api_endpoint'            => 'https://api.ecomnexus.com',
            'environment'             => 'production',

            // Sync
            'async_sync'              => true,
            'sync_product_catalog'    => true,
            'sync_inventory'          => true,

            // Returns
            'return_window_days'      => 7,
            'return_form_mode'        => 'modal',
            'idempotency_enabled'     => true,
            'event_log_enabled'       => true,

            // Support widget
            'enable_support_widget'   => true,
            'widget_theme'            => 'light',
            'widget_position'         => 'bottom-right',

            // Fraud guard
            'enable_fraud_guard'      => true,
            'fraud_check_timeout_ms'  => 1500,
            'fraud_fail_open'         => true,

            // Shipping
            'enable_smart_shipping'   => true,
            'shipping_timeout_ms'     => 1500,
            'shipping_cache_ttl_sec'  => 300,

            // Abandonment
            'abandonment_idle_minutes'=> 30,

            // Tracking
            'enable_tracking'         => true,
            'track_authenticated_only'=> false,

            // Notifications
            'enable_sms_notifications'=> false,
            'email_provider'          => 'wp_mail', // wp_mail | sendgrid | postmark

            // Logging / debug
            'debug_logging'           => false,
            'log_level'               => 'info',

            // Uninstall
            'purge_on_uninstall'      => false,
        ];
    }

    /**
     * Get a setting by key.
     *
     * @return mixed
     */
    public static function get(string $key, $default = null)
    {
        $all = self::all();
        return array_key_exists($key, $all) ? $all[$key] : $default;
    }

    /**
     * @return array<string,mixed>
     */
    public static function all(): array
    {
        if (self::$cache !== null) {
            return self::$cache;
        }
        $stored = get_option(self::OPTION_KEY, []);
        if (!is_array($stored)) {
            $stored = [];
        }
        self::$cache = array_merge(self::defaults(), $stored);
        return self::$cache;
    }

    /**
     * Update a single setting.
     */
    public static function set(string $key, $value): void
    {
        $all       = self::all();
        $all[$key] = $value;
        update_option(self::OPTION_KEY, $all, true);
        self::$cache = $all;
    }

    /**
     * Bulk update.
     *
     * @param array<string,mixed> $values
     */
    public static function update(array $values): void
    {
        $all = array_merge(self::all(), $values);
        update_option(self::OPTION_KEY, $all, true);
        self::$cache = $all;
    }

    public static function reset(): void
    {
        update_option(self::OPTION_KEY, self::defaults(), true);
        self::$cache = null;
    }
}
