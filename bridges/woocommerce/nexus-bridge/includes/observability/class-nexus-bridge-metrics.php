<?php
/**
 * Observability Metrics
 *
 * Records latency, queue depth, and failure rates for operational dashboards.
 *
 * @package Nexus\Bridge\Observability
 * @since   2.2.0
 */

declare(strict_types=1);

namespace Nexus\Bridge\Observability;

defined('ABSPATH') || exit;

/**
 * Metrics instrumentation helper.
 */
final class NexusBridgeMetrics
{
    /**
     * Record return approval latency.
     *
     * @param int    $order_id     WC order ID.
     * @param string $submitted_at ISO 8601 submission time.
     */
    public static function record_return_latency(int $order_id, string $submitted_at): void
    {
        $latency = time() - strtotime($submitted_at);

        /**
         * Fires when a metric is recorded.
         *
         * @param string               $metric Metric name.
         * @param int                  $value  Metric value.
         * @param array<string,mixed>  $tags   Optional tags.
         */
        do_action('nexus_bridge_metric', 'return.latency_seconds', $latency, ['order_id' => $order_id]);
    }

    /**
     * Record notification delivery latency.
     *
     * @param \stdClass $notif Notification row.
     */
    public static function record_notification_sent(\stdClass $notif): void
    {
        $latency = strtotime($notif->sent_at) - strtotime($notif->created_at);

        do_action('nexus_bridge_metric', 'notification.delivery_latency_seconds', $latency, [
            'event_type' => $notif->event_type,
            'channel'    => $notif->channel,
        ]);
    }

    /**
     * Record webhook processing latency.
     *
     * @param string $received_at   Local received time.
     * @param string $nexus_timestamp Nexus event timestamp.
     */
    public static function record_webhook_latency(string $received_at, string $nexus_timestamp): void
    {
        $latency = strtotime($received_at) - strtotime($nexus_timestamp);

        do_action('nexus_bridge_metric', 'webhook.processing_latency_seconds', $latency);
    }

    /**
     * Record current queue depth and oldest item age.
     */
    public static function record_queue_depth(): void
    {
        global $wpdb;

        $pending_count = (int) $wpdb->get_var(
            "SELECT COUNT(*) FROM {$wpdb->prefix}nexus_intent_queue WHERE status IN ('PENDING', 'PROCESSING')"
        );

        $oldest = $wpdb->get_var(
            "SELECT TIMESTAMPDIFF(SECOND, created_at, NOW()) 
             FROM {$wpdb->prefix}nexus_intent_queue 
             WHERE status IN ('PENDING', 'PROCESSING')
             ORDER BY created_at ASC LIMIT 1"
        );

        do_action('nexus_bridge_metric', 'intent_queue.size', $pending_count);
        do_action('nexus_bridge_metric', 'intent_queue.age_seconds', $oldest !== null ? (int) $oldest : 0);
    }

    /**
     * Record rate limit rejection.
     */
    public static function record_rate_limit_rejected(): void
    {
        do_action('nexus_bridge_metric', 'rate_limit.rejected', 1);
    }

    /**
     * Record idempotency cache hit.
     */
    public static function record_idempotency_hit(): void
    {
        do_action('nexus_bridge_metric', 'webhook.idempotency_hit', 1);
    }
}
