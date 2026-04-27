<?php
/**
 * Immutable Return Event Log
 *
 * Stores every return status change as an immutable event. Current state is
 * derived from the most recent event ordered by Nexus timestamp.
 *
 * @package Nexus\Bridge\Sync
 * @since   2.1.0
 */

declare(strict_types=1);

namespace Nexus\Bridge\Sync;

defined('ABSPATH') || exit;

/**
 * Event log for return state changes.
 */
final class ReturnEventLog
{
    /**
     * Create the return events table.
     */
    public static function create_tables(): void
    {
        global $wpdb;
        $charset = $wpdb->get_charset_collate();
        $sql = "CREATE TABLE IF NOT EXISTS {$wpdb->prefix}nexus_return_events (
            id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            order_id BIGINT UNSIGNED NOT NULL,
            nexus_return_id VARCHAR(100) DEFAULT NULL,
            event_type VARCHAR(50) NOT NULL,
            event_data LONGTEXT,
            nexus_timestamp TIMESTAMP NULL DEFAULT NULL,
            received_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            webhook_id VARCHAR(100) DEFAULT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX (order_id),
            INDEX (nexus_return_id),
            INDEX (event_type),
            INDEX (order_id, nexus_timestamp)
        ) {$charset};";

        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        dbDelta($sql);
    }

    /**
     * Append an event to the immutable log.
     *
     * @param int                  $order_id        WC order ID.
     * @param string               $nexus_return_id Nexus return ID.
     * @param string               $event_type      Status/event type.
     * @param array<string,mixed>  $event_data      Additional event data.
     * @param string|null          $nexus_timestamp Timestamp from Nexus.
     * @param string|null          $webhook_id      Webhook ID.
     * @return bool True on success.
     */
    public static function append_event(
        int $order_id,
        string $nexus_return_id,
        string $event_type,
        array $event_data,
        ?string $nexus_timestamp = null,
        ?string $webhook_id = null
    ): bool {
        global $wpdb;
        $result = $wpdb->insert(
            "{$wpdb->prefix}nexus_return_events",
            [
                'order_id'        => $order_id,
                'nexus_return_id' => $nexus_return_id,
                'event_type'      => $event_type,
                'event_data'      => wp_json_encode($event_data),
                'nexus_timestamp' => $nexus_timestamp,
                'webhook_id'      => $webhook_id,
                'created_at'      => current_time('mysql', true),
            ],
            ['%d', '%s', '%s', '%s', '%s', '%s', '%s']
        );
        return $result !== false;
    }

    /**
     * Derive the current status from the event log.
     *
     * Orders by nexus_timestamp DESC, then received_at DESC to handle
     * out-of-order webhook arrivals correctly.
     *
     * @param int $order_id WC order ID.
     * @return array<string,mixed>|null Current status or null.
     */
    public static function get_current_status(int $order_id): ?array
    {
        global $wpdb;
        $last_event = $wpdb->get_row($wpdb->prepare(
            "SELECT event_type, event_data, nexus_timestamp 
             FROM {$wpdb->prefix}nexus_return_events
             WHERE order_id = %d
             ORDER BY nexus_timestamp DESC, received_at DESC
             LIMIT 1",
            $order_id
        ));

        if (!$last_event) {
            return null;
        }

        return [
            'status'    => $last_event->event_type,
            'data'      => json_decode($last_event->event_data, true),
            'timestamp' => $last_event->nexus_timestamp,
        ];
    }

    /**
     * Get the full event history for an order.
     *
     * @param int $order_id WC order ID.
     * @return array<\stdClass> List of events ordered by nexus_timestamp ASC.
     */
    public static function get_history(int $order_id): array
    {
        global $wpdb;
        return $wpdb->get_results($wpdb->prepare(
            "SELECT event_type, event_data, nexus_timestamp, webhook_id
             FROM {$wpdb->prefix}nexus_return_events
             WHERE order_id = %d
             ORDER BY nexus_timestamp ASC, received_at ASC",
            $order_id
        )) ?: [];
    }
}
