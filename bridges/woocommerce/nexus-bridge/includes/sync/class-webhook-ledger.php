<?php
/**
 * Webhook Idempotency Ledger
 *
 * Ensures each webhook is processed exactly once by tracking idempotency keys.
 *
 * @package Nexus\Bridge\Sync
 * @since   2.1.0
 */

declare(strict_types=1);

namespace Nexus\Bridge\Sync;

defined('ABSPATH') || exit;

/**
 * Immutable webhook ledger. Process each webhook once per idempotency key.
 */
final class WebhookLedger
{
    /**
     * Create the webhook ledger table.
     */
    public static function create_tables(): void
    {
        global $wpdb;
        $charset = $wpdb->get_charset_collate();
        $sql = "CREATE TABLE IF NOT EXISTS {$wpdb->prefix}nexus_webhook_ledger (
            id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            idempotency_key VARCHAR(255) NOT NULL UNIQUE,
            event_type VARCHAR(50) NOT NULL,
            nexus_return_id VARCHAR(100) DEFAULT NULL,
            nexus_ticket_id VARCHAR(100) DEFAULT NULL,
            payload LONGTEXT,
            status VARCHAR(20) DEFAULT 'PROCESSED',
            processed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX (idempotency_key),
            INDEX (nexus_return_id),
            INDEX (event_type)
        ) {$charset};";

        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        dbDelta($sql);
    }

    /**
     * Check if a webhook has already been processed.
     *
     * @param string $idempotency_key The idempotency key from the webhook.
     * @return int|null The ledger ID if processed, null otherwise.
     */
    public static function has_processed(string $idempotency_key): ?int
    {
        global $wpdb;
        $id = $wpdb->get_var($wpdb->prepare(
            "SELECT id FROM {$wpdb->prefix}nexus_webhook_ledger 
             WHERE idempotency_key = %s AND status = 'PROCESSED'",
            $idempotency_key
        ));
        return $id !== null ? (int) $id : null;
    }

    /**
     * Log a successfully processed webhook.
     *
     * @param string               $idempotency_key The idempotency key.
     * @param string               $event_type      The event type.
     * @param array<string,mixed>  $payload         The webhook payload.
     * @param string               $nexus_id        The Nexus return or ticket ID.
     * @return bool True on success.
     */
    public static function log_webhook(string $idempotency_key, string $event_type, array $payload, string $nexus_id = ''): bool
    {
        global $wpdb;
        $result = $wpdb->insert(
            "{$wpdb->prefix}nexus_webhook_ledger",
            [
                'idempotency_key' => $idempotency_key,
                'event_type'      => $event_type,
                'payload'         => wp_json_encode($payload),
                'nexus_return_id' => $nexus_id,
                'status'          => 'PROCESSED',
                'processed_at'    => current_time('mysql', true),
            ],
            ['%s', '%s', '%s', '%s', '%s', '%s']
        );
        return $result !== false;
    }

    /**
     * Mark a webhook as failed (for retry tracking).
     *
     * @param string              $idempotency_key The idempotency key.
     * @param string              $event_type      The event type.
     * @param array<string,mixed> $payload         The webhook payload.
     * @param string              $error           The error message.
     * @return bool True on success.
     */
    public static function log_failure(string $idempotency_key, string $event_type, array $payload, string $error = ''): bool
    {
        global $wpdb;
        $result = $wpdb->insert(
            "{$wpdb->prefix}nexus_webhook_ledger",
            [
                'idempotency_key' => $idempotency_key,
                'event_type'      => $event_type,
                'payload'         => wp_json_encode($payload),
                'status'          => 'FAILED',
                'processed_at'    => current_time('mysql', true),
            ],
            ['%s', '%s', '%s', '%s', '%s']
        );
        return $result !== false;
    }
}
