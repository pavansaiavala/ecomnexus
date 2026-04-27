<?php
/**
 * Uninstall handler for Nexus Bridge.
 *
 * Fires when the user clicks "Delete" on the plugin.
 *
 * @package Nexus\Bridge
 * @since   2.0.0
 * @since   2.1.0 Added new table cleanup.
 */

declare(strict_types=1);

if (!defined('WP_UNINSTALL_PLUGIN')) {
    exit;
}

// Plugin-owned options.
$options = [
    'nexus_bridge_settings',
    'nexus_bridge_credentials',
    'nexus_bridge_circuit_breaker',
    'nexus_bridge_health',
    'nexus_bridge_last_sync',
    'nexus_bridge_install_version',
];

foreach ($options as $opt) {
    delete_option($opt);
    delete_site_option($opt);
}

// Clear plugin transients.
global $wpdb;
$wpdb->query(
    $wpdb->prepare(
        "DELETE FROM {$wpdb->options} WHERE option_name LIKE %s OR option_name LIKE %s",
        '_transient_nexus_bridge_%',
        '_transient_timeout_nexus_bridge_%'
    )
);

// Drop plugin tables (only if purge_on_uninstall is enabled).
if (get_option('nexus_bridge_purge_on_uninstall') === 'yes') {
    $tables = [
        'nexus_webhook_ledger',
        'nexus_return_events',
        'nexus_rate_limits',
        'nexus_intent_queue',
        'nexus_return_disputes',
        'nexus_notifications',
    ];

    foreach ($tables as $table) {
        $wpdb->query("DROP TABLE IF EXISTS {$wpdb->prefix}{$table}");
    }

    $meta_keys = [
        '_nexus_order_id',
        '_nexus_order_synced_at',
        '_nexus_return_id',
        '_nexus_return_status',
        '_nexus_return_submitted_at',
        '_nexus_return_tracking',
        '_nexus_return_refund',
        '_nexus_return_queued',
        '_nexus_return_last_event_at',
        '_nexus_return_photo_refs',
        '_nexus_delivered_at',
        '_nexus_fraud_decision',
    ];

    foreach ($meta_keys as $key) {
        $wpdb->delete($wpdb->postmeta, ['meta_key' => $key]);
        $orders_meta = $wpdb->prefix . 'wc_orders_meta';
        if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $orders_meta)) === $orders_meta) {
            $wpdb->delete($orders_meta, ['meta_key' => $key]);
        }
    }

    $wpdb->delete($wpdb->usermeta, ['meta_key' => '_nexus_unread_tickets']);
}

// Action Scheduler jobs.
if (function_exists('as_unschedule_all_actions')) {
    as_unschedule_all_actions(null, [], 'nexus-bridge');
}
