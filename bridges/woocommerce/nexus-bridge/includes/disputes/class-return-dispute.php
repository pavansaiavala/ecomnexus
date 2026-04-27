<?php
/**
 * Return Dispute / Appeal Workflow
 *
 * Allows customers to dispute a rejected return. Creates a support ticket
 * in Nexus linked to the dispute.
 *
 * @package Nexus\Bridge\Disputes
 * @since   2.1.0
 */

declare(strict_types=1);

namespace Nexus\Bridge\Disputes;

use Nexus\Bridge\NexusClient;

defined('ABSPATH') || exit;

/**
 * Dispute handler.
 */
final class ReturnDispute
{
    /**
     * Create the disputes table.
     */
    public static function create_tables(): void
    {
        global $wpdb;
        $charset = $wpdb->get_charset_collate();
        $sql = "CREATE TABLE IF NOT EXISTS {$wpdb->prefix}nexus_return_disputes (
            id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            order_id BIGINT UNSIGNED NOT NULL,
            nexus_return_id VARCHAR(100) DEFAULT NULL,
            customer_reason TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            status VARCHAR(20) DEFAULT 'OPEN',
            nexus_ticket_id VARCHAR(100) DEFAULT NULL,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX (order_id),
            INDEX (status)
        ) {$charset};";

        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        dbDelta($sql);
    }

    /**
     * Create a new dispute.
     *
     * @param int    $order_id        WC order ID.
     * @param string $nexus_return_id Nexus return ID.
     * @param string $reason          Customer reason text.
     * @return int|false Dispute ID or false on failure.
     */
    public static function create_dispute(int $order_id, string $nexus_return_id, string $reason)
    {
        global $wpdb;

        $result = $wpdb->insert(
            "{$wpdb->prefix}nexus_return_disputes",
            [
                'order_id'        => $order_id,
                'nexus_return_id' => $nexus_return_id,
                'customer_reason' => sanitize_textarea_field($reason),
                'status'          => 'OPEN',
                'created_at'      => current_time('mysql', true),
            ],
            ['%d', '%s', '%s', '%s', '%s']
        );

        if ($result === false) {
            return false;
        }

        $dispute_id = (int) $wpdb->insert_id;

        // Auto-create a support ticket in Nexus.
        self::create_support_ticket($order_id, $nexus_return_id, $reason);

        return $dispute_id;
    }

    /**
     * Create a support ticket in Nexus for this dispute.
     *
     * @param int    $order_id        WC order ID.
     * @param string $nexus_return_id Nexus return ID.
     * @param string $reason          Customer reason.
     */
    private static function create_support_ticket(int $order_id, string $nexus_return_id, string $reason): void
    {
        $order = wc_get_order($order_id);
        if (!$order) {
            return;
        }

        $client = new NexusClient();
        $response = $client->call_sync('POST', '/api/v1/tickets', [
            'customer_email' => $order->get_billing_email(),
            'subject'        => sprintf(
                /* translators: %s: Nexus return ID */
                __('Return Dispute: %s', 'nexus-bridge'),
                $nexus_return_id
            ),
            'message'        => sprintf(
                "Return ID: %s\n\nCustomer states: %s",
                $nexus_return_id,
                $reason
            ),
            'context_type'   => 'return',
            'context_id'     => $nexus_return_id,
            'priority'       => 'MEDIUM',
        ]);

        if (!$response->failed() && !empty($response->data['ticket_id'])) {
            global $wpdb;
            $wpdb->update(
                "{$wpdb->prefix}nexus_return_disputes",
                ['nexus_ticket_id' => sanitize_text_field((string) $response->data['ticket_id'])],
                ['nexus_return_id' => $nexus_return_id],
                ['%s'],
                ['%s']
            );
        }
    }
}
