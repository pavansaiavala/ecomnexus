<?php
/**
 * Webhook Idempotency Integration Test
 *
 * @package Nexus\Bridge\Tests
 */

declare(strict_types=1);

namespace Nexus\Bridge\Tests;

use Nexus\Bridge\Sync\ReturnIntent;
use Nexus\Bridge\Sync\WebhookLedger;

/**
 * @covers \Nexus\Bridge\Sync\WebhookLedger
 * @covers \Nexus\Bridge\Sync\ReturnIntent::receive_return_update
 */
class WebhookIdempotencyTest extends \WP_UnitTestCase
{
    public function test_duplicate_webhook_not_processed_twice(): void
    {
        $order = \WC_Helper_Order::create_order();
        $order->update_meta_data('_nexus_return_id', 'RET123');
        $order->save();

        $idempotency_key = uniqid('webhook_', true);

        $webhook_body = [
            '_idempotency_key' => $idempotency_key,
            'nexus_return_id'  => 'RET123',
            'wc_order_id'      => $order->get_id(),
            'status'           => 'APPROVED',
            'operator_note'    => 'Auto-approved',
        ];

        $return_intent = new ReturnIntent();

        // First request.
        $request1 = new \WP_REST_Request('POST', '/wp-json/nexus-bridge/v1/returns/update');
        $request1->set_json_params($webhook_body);
        $response1 = $return_intent->receive_return_update($request1);
        $this->assertEquals(200, $response1->get_status());

        $notes_after_first = count($order->get_customer_order_notes());

        // Duplicate request.
        $request2 = new \WP_REST_Request('POST', '/wp-json/nexus-bridge/v1/returns/update');
        $request2->set_json_params($webhook_body);
        $response2 = $return_intent->receive_return_update($request2);

        $this->assertEquals(200, $response2->get_status());
        $data = $response2->get_data();
        $this->assertTrue($data['cached'] ?? false);

        $notes_after_second = count($order->get_customer_order_notes());
        $this->assertEquals($notes_after_first, $notes_after_second);
    }

    public function test_missing_idempotency_key_rejected(): void
    {
        $order = \WC_Helper_Order::create_order();
        $order->update_meta_data('_nexus_return_id', 'RET456');
        $order->save();

        $webhook_body = [
            'nexus_return_id' => 'RET456',
            'wc_order_id'     => $order->get_id(),
            'status'          => 'APPROVED',
        ];

        $return_intent = new ReturnIntent();
        $request = new \WP_REST_Request('POST', '/wp-json/nexus-bridge/v1/returns/update');
        $request->set_json_params($webhook_body);
        $response = $return_intent->receive_return_update($request);

        $this->assertEquals(400, $response->get_status());
    }
}
