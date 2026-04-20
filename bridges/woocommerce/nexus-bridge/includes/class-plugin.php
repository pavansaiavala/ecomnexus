<?php
/**
 * Main plugin class — bootstraps all Nexus Bridge sub-modules.
 *
 * @package Nexus\Bridge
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
use Nexus\Bridge\Sync\CustomerSync;
use Nexus\Bridge\Sync\InventorySync;
use Nexus\Bridge\Sync\OrderSync;
use Nexus\Bridge\Sync\ProductSync;
use Nexus\Bridge\Sync\ReturnIntent;
use Nexus\Bridge\Sync\TicketWidget;
use Nexus\Bridge\Tracking\Tracker;
use Nexus\Bridge\Tracking\TrackerEndpoint;
use Nexus\Bridge\Webhooks\WebhookReceiver;

defined('ABSPATH') || exit;

/**
 * Singleton boot orchestrator. Every sub-module is instantiated here and
 * `register_hooks()` is called exactly once on the `plugins_loaded` chain.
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

    /**
     * Wire up every module. Order matters:
     *  1. Compat gates (WP/WC/HPOS)
     *  2. Core infrastructure (settings, credentials) — loaded lazily on demand
     *  3. Sync modules (orders, products, inventory, customers, returns, tickets)
     *  4. Checkout modules (fraud, shipping, abandonment)
     *  5. Tracking (frontend JS + server relay)
     *  6. Webhooks
     *  7. Admin UI (only in admin context)
     */
    private function init(): void
    {
        // --- compat ---
        $this->modules['hpos']   = new HposCompat();
        $this->modules['wp_gate']= new WpVersionGate();
        $this->modules['wc_gate']= new WcVersionGate();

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
        $this->modules['fraud_guard']       = new FraudGuard();
        $this->modules['shipping_calc']     = new ShippingCalc();
        $this->modules['cart_abandonment']  = new CartAbandonment();

        // --- tracking ---
        $this->modules['tracker']           = new Tracker();
        $this->modules['tracker_endpoint']  = new TrackerEndpoint();

        // --- webhooks ---
        $this->modules['webhook_receiver']  = new WebhookReceiver();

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

        // --- plugin action links (Settings shortcut on plugins.php) ---
        add_filter('plugin_action_links_' . NEXUS_BRIDGE_BASENAME, [$this, 'plugin_action_links']);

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

    /**
     * Fetch a booted module by key.
     */
    public function module(string $key): ?object
    {
        return $this->modules[$key] ?? null;
    }

    // -----------------------------------------------------------------------
    // Lifecycle
    // -----------------------------------------------------------------------

    public static function on_activation(): void
    {
        // Set default settings if not present.
        if (get_option('nexus_bridge_settings') === false) {
            add_option('nexus_bridge_settings', Settings::defaults());
        }
        update_option('nexus_bridge_install_version', NEXUS_BRIDGE_VERSION);

        // Flush rewrite so our REST routes are reachable immediately.
        flush_rewrite_rules(false);

        // Schedule daily health ping
        if (function_exists('as_schedule_recurring_action') && !as_next_scheduled_action('nexus_bridge_daily_health')) {
            as_schedule_recurring_action(time() + 60, DAY_IN_SECONDS, 'nexus_bridge_daily_health', [], 'nexus-bridge');
        }
    }

    public static function on_deactivation(): void
    {
        flush_rewrite_rules(false);

        if (function_exists('as_unschedule_all_actions')) {
            as_unschedule_all_actions('nexus_bridge_daily_health', [], 'nexus-bridge');
        }
    }
}
