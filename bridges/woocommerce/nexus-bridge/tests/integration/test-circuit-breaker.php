<?php
/**
 * Circuit Breaker / Intent Queue Integration Test
 *
 * @package Nexus\Bridge\Tests
 */

declare(strict_types=1);

namespace Nexus\Bridge\Tests;

use Nexus\Bridge\Queue\IntentQueue;

/**
 * @covers \Nexus\Bridge\Queue\IntentQueue
 */
class CircuitBreakerTest extends \WP_UnitTestCase
{
    public function test_nexus_outage_queues_intent(): void
    {
        global $wpdb;

        $order = \WC_Helper_Order::create_order();

        // Enqueue a return intent.
        $intent = [
            'wc_order_id'    => $order->get_id(),
            'nexus_order_id' => 'NEX-123',
            'reason_code'    => 'DEFECT',
            'customer_note'  => 'Product broken',
        ];

        $queue_id = IntentQueue::enqueue_return_intent((int) $order->get_id(), $intent);
        $this->assertGreaterThan(0, $queue_id);

        // Verify queue entry exists and is pending.
        $queued = $wpdb->get_row(
            $wpdb->prepare(
                "SELECT * FROM {$wpdb->prefix}nexus_intent_queue WHERE id = %d",
                $queue_id
            )
        );

        $this->assertNotNull($queued);
        $this->assertEquals('PENDING', $queued->status);
        $this->assertEquals(0, (int) $queued->attempt_count);
    }

    public function test_queue_processor_retries_with_backoff(): void
    {
        global $wpdb;

        // Create a queue item that will fail (no real Nexus server).
        $wpdb->insert(
            "{$wpdb->prefix}nexus_intent_queue",
            [
                'order_id'     => 1,
                'intent_type'  => 'return',
                'status'       => 'PENDING',
                'attempt_count'=> 0,
                'next_retry'   => current_time('mysql', true),
                'intent_data'  => wp_json_encode(['test' => true]),
            ]
        );

        $item_id = (int) $wpdb->insert_id;

        // Process (will fail due to missing Nexus).
        IntentQueue::process_pending();

        // Verify retry scheduled.
        $updated = $wpdb->get_row(
            $wpdb->prepare(
                "SELECT * FROM {$wpdb->prefix}nexus_intent_queue WHERE id = %d",
                $item_id
            )
        );

        $this->assertEquals('PENDING', $updated->status);
        $this->assertEquals(1, (int) $updated->attempt_count);
        $this->assertNotNull($updated->next_retry);
    }
}
