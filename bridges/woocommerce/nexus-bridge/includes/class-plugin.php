<?php
/**
 * Main plugin class — bootstraps all Nexus Bridge sub-modules.
 *
 * @package Nexus\Bridge
 * @since   2.0.0
 * @since   2.1.0 Added webhook ledger, event log, rate limiter, queue, photos, disputes, notifications.
 * @since   2.2.0 Added metrics, dead-letter handling, virus scan enforcement.
 */

declare(strict_types=1);

namespace Nexus\Bridge;

use Nexus\Bridge\Admin\AdminUi;
use Nexus\Bridge\Admin\HealthDashboard;
use Nexus\Bridge\Admin\Onboarding;
use Nexus\Bridge\Checkout\CartAbandonment;
use Nexus\Bridge\Checkout\FraudGuard;
use Nexus\Bridge\Checkout\ShippingCalc;
use Nexus\Bridge\Compat\HposCompat;
use Nexus\Bridge\Compat\WcVersionGate;
use Nexus\Bridge\Compat\WpVersionGate;
use Nexus\Bridge\Disputes\ReturnDispute;
use Nexus\Bridge\Notifications\NotificationEngine;
use Nexus\Bridge\Observability\NexusBridgeMetrics;
use Nexus\Bridge\Photo\PhotoUpload;
use Nexus\Bridge\Queue\IntentQueue;
use Nexus\Bridge\Sync\CustomerSync;
use Nexus\Bridge\Sync\InventorySync;
use Nexus\Bridge\Sync\OrderSync;
use Nexus\Bridge\Sync\ProductSync;
use Nexus\Bridge\Sync\ReturnEventLog;
use Nexus\Bridge\Sync\ReturnIntent;
use Nexus\Bridge\Sync\TicketWidget;
use Nexus\Bridge\Sync\WebhookLedger;
use Nexus\Bridge\Throttle\RateLimiter;
use Nexus\Bridge\Tracking\Tracker;
use Nexus\Bridge\Tracking\TrackerEndpoint;
use Nexus\Bridge\Webhooks\WebhookReceiver;
use Nexus\Bridge\Cli;

defined('ABSPATH') || exit;

/**
 * Singleton boot orchestrator.
 */
final class Plugin
{
    private static ?Plugin $instance = null;

    /** @var array<string,object> */
    private array $modules = [];

    public static function boot(): self
    {
        if (self::$instance === null) {
            self::$instance = new self();
            self::$instance->init();
        }
        return self::$instance;
    }

    private function __construct() {}

    private function init(): void
    {
        // --- compat ---
        $this->modules['hpos']    = new HposCompat();
        $this->modules['wp_gate'] = new WpVersionGate();
        $this->modules['wc_gate'] = new WcVersionGate();

        foreach (['hpos', 'wp_gate', 'wc_gate'] as $key) {
            if (method_exists($this->modules[$key], 'register_hooks')) {
                $this->modules[$key]->register_hooks();
            }
        }

        // --- sync ---
        $this->modules['order_sync']     = new OrderSync();
        $this->modules['product_sync']   = new ProductSync();
        $this->modules['inventory_sync'] = new InventorySync();
        $this->modules['customer_sync']  = new CustomerSync();
        $this->modules['return_intent']  = new ReturnIntent();
        $this->modules['ticket_widget']  = new TicketWidget();

        // --- checkout ---
        $this->modules['fraud_guard']      = new FraudGuard();
        $this->modules['shipping_calc']    = new ShippingCalc();
        $this->modules['cart_abandonment'] = new CartAbandonment();

        // --- tracking ---
        $this->modules['tracker']          = new Tracker();
        $this->modules['tracker_endpoint'] = new TrackerEndpoint();

        // --- webhooks ---
        $this->modules['webhook_receiver'] = new WebhookReceiver();

        foreach (
            [
                'order_sync', 'product_sync', 'inventory_sync', 'customer_sync',
                'return_intent', 'ticket_widget',
                'fraud_guard', 'shipping_calc', 'cart_abandonment',
                'tracker', 'tracker_endpoint',
                'webhook_receiver',
            ] as $key
        ) {
            if (isset($this->modules[$key])
                && method_exists($this->modules[$key], 'register_hooks')
            ) {
                $this->modules[$key]->register_hooks();
            }
        }

        // --- admin (only when in admin) ---
        if (is_admin()) {
            $this->modules['admin_ui']         = new AdminUi();
            $this->modules['onboarding']       = new Onboarding();
            $this->modules['health_dashboard'] = new HealthDashboard();

            foreach (['admin_ui', 'onboarding', 'health_dashboard'] as $key) {
                if (method_exists($this->modules[$key], 'register_hooks')) {
                    $this->modules[$key]->register_hooks();
                }
            }
        }

        // --- cron schedules ---
        add_filter('cron_schedules', [$this, 'add_cron_intervals']);
        add_action('nexus_bridge_process_queue', [IntentQueue::class, 'process_pending']);
        add_action('nexus_bridge_process_notifications', [NotificationEngine::class, 'process_pending']);
        add_action('nexus_bridge_record_metrics', [NexusBridgeMetrics::class, 'record_queue_depth']);
        add_action('nexus_bridge_daily_cleanup', [$this, 'run_daily_cleanup']);

        // --- plugin action links ---
        add_filter('plugin_action_links_' . NEXUS_BRIDGE_BASENAME, [$this, 'plugin_action_links']);

        // --- CLI ---
        Cli::register();

        do_action('nexus_bridge_loaded', $this);
    }

    /**
     * @param array<int,string> $links
     * @return array<int,string>
     */
    public function plugin_action_links(array $links): array
    {
        $settings_url = admin_url('admin.php?page=nexus-bridge');
        array_unshift(
            $links,
            sprintf('<a href="%s">%s</a>', esc_url($settings_url), esc_html__('Settings', 'nexus-bridge'))
        );
        return $links;
    }

    public function module(string $key): ?object
    {
        return $this->modules[$key] ?? null;
    }

    /**
     * Add custom cron intervals.
     *
     * @param array<string,array<string,mixed>> $schedules
     * @return array<string,array<string,mixed>>
     */
    public function add_cron_intervals(array $schedules): array
    {
        $schedules['every_5_minutes'] = [
            'interval' => 300,
            'display'  => __('Every 5 Minutes', 'nexus-bridge'),
        ];
        return $schedules;
    }

    /**
     * Daily cleanup of old data per retention policy.
     */
    public function run_daily_cleanup(): void
    {
        global $wpdb;

        // Webhook ledger: 90 days.
        $wpdb->query(
            "DELETE FROM {$wpdb->prefix}nexus_webhook_ledger WHERE created_at < DATE_SUB(NOW(), INTERVAL 90 DAY)"
        );

        // Notifications: 90 days.
        $wpdb->query(
            "DELETE FROM {$wpdb->prefix}nexus_notifications WHERE created_at < DATE_SUB(NOW(), INTERVAL 90 DAY)"
        );

        // Rate limits: 30 days inactive.
        $wpdb->query(
            "DELETE FROM {$wpdb->prefix}nexus_rate_limits WHERE last_refill < DATE_SUB(NOW(), INTERVAL 30 DAY)"
        );

        // Intent queue: purge SUCCESS older than 30 days, archive FAILED_PERMANENT.
        $wpdb->query(
            "DELETE FROM {$wpdb->prefix}nexus_intent_queue WHERE status = 'SUCCESS' AND created_at < DATE_SUB(NOW(), INTERVAL 30 DAY)"
        );
    }

    // -----------------------------------------------------------------------
    // Lifecycle
    // -----------------------------------------------------------------------

    public static function on_activation(): void
    {
        if (get_option('nexus_bridge_settings') === false) {
            add_option('nexus_bridge_settings', Settings::defaults());
        }
        update_option('nexus_bridge_install_version', NEXUS_BRIDGE_VERSION);

        // Create database tables.
        WebhookLedger::create_tables();
        ReturnEventLog::create_tables();
        RateLimiter::create_tables();
        IntentQueue::create_tables();
        ReturnDispute::create_tables();
        NotificationEngine::create_tables();

        // Flush rewrite rules.
        flush_rewrite_rules(false);

        // Schedule cron jobs.
        if (!wp_next_scheduled('nexus_bridge_process_queue')) {
            wp_schedule_event(time(), 'every_5_minutes', 'nexus_bridge_process_queue');
        }
        if (!wp_next_scheduled('nexus_bridge_process_notifications')) {
            wp_schedule_event(time(), 'every_5_minutes', 'nexus_bridge_process_notifications');
        }
        if (!wp_next_scheduled('nexus_bridge_record_metrics')) {
            wp_schedule_event(time(), 'every_5_minutes', 'nexus_bridge_record_metrics');
        }
        if (!wp_next_scheduled('nexus_bridge_daily_cleanup')) {
            wp_schedule_event(time(), 'daily', 'nexus_bridge_daily_cleanup');
        }

        // Action Scheduler health ping.
        if (function_exists('as_schedule_recurring_action') && !as_next_scheduled_action('nexus_bridge_daily_health')) {
            as_schedule_recurring_action(time() + 60, DAY_IN_SECONDS, 'nexus_bridge_daily_health', [], 'nexus-bridge');
        }
    }

    public static function on_deactivation(): void
    {
        flush_rewrite_rules(false);

        // Clear WP-Cron jobs.
        wp_clear_scheduled_hook('nexus_bridge_process_queue');
        wp_clear_scheduled_hook('nexus_bridge_process_notifications');
        wp_clear_scheduled_hook('nexus_bridge_record_metrics');
        wp_clear_scheduled_hook('nexus_bridge_daily_cleanup');

        if (function_exists('as_unschedule_all_actions')) {
            as_unschedule_all_actions('nexus_bridge_daily_health', [], 'nexus-bridge');
        }
    }
}
