<?php
/**
 * Async Intent Queue
 *
 * Queues return intents and tickets for background processing with
 * exponential backoff retry. Acts as a circuit breaker when Nexus is down.
 *
 * @package Nexus\Bridge\Queue
 * @since   2.1.0
 */

declare(strict_types=1);

namespace Nexus\Bridge\Queue;

use Nexus\Bridge\NexusClient;
use Nexus\Bridge\NexusResponse;

defined('ABSPATH') || exit;

/**
 * Intent queue with retry logic.
 */
final class IntentQueue
{
    const MAX_RETRIES   = 5;
    const RETRY_BACKOFF = [10, 30, 120, 600, 3600]; // seconds.

    /**
     * Create the intent queue table.
     */
    public static function create_tables(): void
    {
        global $wpdb;
        $charset = $wpdb->get_charset_collate();
        $sql = "CREATE TABLE IF NOT EXISTS {$wpdb->prefix}nexus_intent_queue (
            id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            order_id BIGINT UNSIGNED NOT NULL,
            intent_type VARCHAR(50) DEFAULT 'return',
            intent_data LONGTEXT,
            status VARCHAR(20) DEFAULT 'PENDING',
            attempt_count INT DEFAULT 0,
            next_retry TIMESTAMP NULL DEFAULT NULL,
            last_error TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX (status),
            INDEX (next_retry)
        ) {$charset};";

        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        dbDelta($sql);
    }

    /**
     * Enqueue a return intent.
     *
     * @param int                  $order_id WC order ID.
     * @param array<string,mixed>  $intent   The intent payload.
     * @return int The queue item ID.
     */
    public static function enqueue_return_intent(int $order_id, array $intent): int
    {
        global $wpdb;
        $wpdb->insert(
            "{$wpdb->prefix}nexus_intent_queue",
            [
                'order_id'    => $order_id,
                'intent_type' => 'return',
                'intent_data' => wp_json_encode($intent),
                'status'      => 'PENDING',
                'next_retry'  => current_time('mysql', true),
                'created_at'  => current_time('mysql', true),
            ],
            ['%d', '%s', '%s', '%s', '%s', '%s']
        );
        return (int) $wpdb->insert_id;
    }

    /**
     * Process all pending queue items.
     *
     * @return int Number of items processed.
     */
    public static function process_pending(): int
    {
        global $wpdb;

        $now = current_time('mysql', true);

        $pending = $wpdb->get_results($wpdb->prepare(
            "SELECT * FROM {$wpdb->prefix}nexus_intent_queue 
             WHERE status IN ('PENDING', 'PROCESSING')
             AND (next_retry IS NULL OR next_retry <= %s)
             AND attempt_count < %d
             LIMIT 50",
            $now,
            self::MAX_RETRIES
        ));

        foreach ($pending as $item) {
            self::process_item($item);
        }

        return count($pending);
    }

    /**
     * Process a single queue item.
     *
     * @param \stdClass $item Queue row.
     */
    private static function process_item(\stdClass $item): void
    {
        global $wpdb;

        $wpdb->update(
            "{$wpdb->prefix}nexus_intent_queue",
            ['status' => 'PROCESSING'],
            ['id' => $item->id],
            ['%s'],
            ['%d']
        );

        $intent = json_decode($item->intent_data, true);
        if (!is_array($intent)) {
            $intent = [];
        }

        $client = new NexusClient();

        try {
            $response = $client->call_sync(
                'POST',
                '/api/v1/returns/intent',
                $intent,
                3000
            );

            if ($response->failed()) {
                throw new \Exception('Nexus API error: ' . $response->error_message);
            }

            // Success.
            $wpdb->update(
                "{$wpdb->prefix}nexus_intent_queue",
                [
                    'status'     => 'SUCCESS',
                    'updated_at' => current_time('mysql', true),
                ],
                ['id' => $item->id],
                ['%s', '%s'],
                ['%d']
            );

            // Update order with Nexus return ID.
            $order = wc_get_order((int) $item->order_id);
            if ($order) {
                $order->update_meta_data('_nexus_return_id', (string) ($response->data['nexus_return_id'] ?? ''));
                $order->update_meta_data('_nexus_return_status', (string) ($response->data['status'] ?? 'PENDING_APPROVAL'));
                $order->save();

                $order->add_order_note(sprintf(
                    /* translators: %s: Nexus return ID */
                    __('Return request queued and submitted to Nexus. Return ID: %s', 'nexus-bridge'),
                    (string) ($response->data['nexus_return_id'] ?? '')
                ));
            }
        } catch (\Exception $e) {
            $attempt = (int) $item->attempt_count + 1;

            if ($attempt >= self::MAX_RETRIES) {
                $wpdb->update(
                    "{$wpdb->prefix}nexus_intent_queue",
                    [
                        'status'      => 'FAILED_PERMANENT',
                        'last_error'  => $e->getMessage(),
                        'updated_at'  => current_time('mysql', true),
                    ],
                    ['id' => $item->id],
                    ['%s', '%s', '%s'],
                    ['%d']
                );

                /** This action is documented in includes/sync/class-return-intent.php */
                do_action('nexus_bridge_intent_failed', $item, $e);
            } else {
                $delay = self::RETRY_BACKOFF[$attempt - 1] ?? 3600;
                $next_retry = gmdate('Y-m-d H:i:s', time() + $delay);

                $wpdb->update(
                    "{$wpdb->prefix}nexus_intent_queue",
                    [
                        'status'        => 'PENDING',
                        'attempt_count' => $attempt,
                        'last_error'    => $e->getMessage(),
                        'next_retry'    => $next_retry,
                        'updated_at'    => current_time('mysql', true),
                    ],
                    ['id' => $item->id],
                    ['%s', '%d', '%s', '%s', '%s'],
                    ['%d']
                );
            }
        }
    }

    /**
     * Get the count of pending items.
     *
     * @return int
     */
    public static function pending_count(): int
    {
        global $wpdb;
        return (int) $wpdb->get_var(
            "SELECT COUNT(*) FROM {$wpdb->prefix}nexus_intent_queue WHERE status IN ('PENDING', 'PROCESSING')"
        );
    }

    /**
     * Get the age of the oldest pending item in seconds.
     *
     * @return int
     */
    public static function oldest_pending_age(): int
    {
        global $wpdb;
        $age = $wpdb->get_var(
            "SELECT TIMESTAMPDIFF(SECOND, created_at, NOW()) 
             FROM {$wpdb->prefix}nexus_intent_queue 
             WHERE status IN ('PENDING', 'PROCESSING')
             ORDER BY created_at ASC LIMIT 1"
        );
        return $age !== null ? (int) $age : 0;
    }
}
