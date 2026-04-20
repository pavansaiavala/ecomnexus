<?php
/**
 * Uninstall handler for Nexus Bridge.
 *
 * Fires when the user clicks "Delete" on the plugin (not on deactivate).
 * Removes plugin-owned options and (optionally) the order meta keys.
 *
 * @package Nexus\Bridge
 */

declare(strict_types=1);

if (!defined('WP_UNINSTALL_PLUGIN')) {
    exit;
}

// Plugin-owned options (settings + credentials).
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
    delete_site_option($opt); // multisite safety
}

// Clear plugin transients
global $wpdb;
$wpdb->query(
    $wpdb->prepare(
        "DELETE FROM {$wpdb->options} WHERE option_name LIKE %s OR option_name LIKE %s",
        '_transient_nexus_bridge_%',
        '_transient_timeout_nexus_bridge_%'
    )
);

/*
 * We intentionally do NOT delete `_nexus_order_id`, `_nexus_return_id`, etc.
 * from order meta — this data is valuable forensic history even after
 * uninstall. If the merchant wants a hard purge, they can set the option
 * `nexus_bridge_purge_on_uninstall` to true before deleting the plugin.
 */
if (get_option('nexus_bridge_purge_on_uninstall') === 'yes') {
    $meta_keys = [
        '_nexus_order_id',
        '_nexus_order_synced_at',
        '_nexus_return_id',
        '_nexus_return_status',
        '_nexus_return_submitted_at',
        '_nexus_return_tracking',
        '_nexus_return_refund',
        '_nexus_delivered_at',
        '_nexus_fraud_decision',
    ];

    foreach ($meta_keys as $key) {
        $wpdb->delete($wpdb->postmeta, ['meta_key' => $key]);
        // HPOS tables (if present)
        $orders_meta = $wpdb->prefix . 'wc_orders_meta';
        if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $orders_meta)) === $orders_meta) {
            $wpdb->delete($orders_meta, ['meta_key' => $key]);
        }
    }

    // User meta (ticket unread counter)
    $wpdb->delete($wpdb->usermeta, ['meta_key' => '_nexus_unread_tickets']);
}

// Action Scheduler jobs created by this plugin — unschedule by group.
if (function_exists('as_unschedule_all_actions')) {
    as_unschedule_all_actions(null, [], 'nexus-bridge');
}
