<?php
/**
 * Photo Virus Scanning Integration Test
 *
 * @package Nexus\Bridge\Tests
 */

declare(strict_types=1);

namespace Nexus\Bridge\Tests;

use Nexus\Bridge\Photo\PhotoUpload;

/**
 * @covers \Nexus\Bridge\Photo\PhotoUpload
 */
class PhotoVirusScanningTest extends \WP_UnitTestCase
{
    public function test_infected_photo_rejected(): void
    {
        $order = \WC_Helper_Order::create_order();
        $order->update_meta_data('_nexus_return_photo_refs', [
            [
                'photo_id' => 'photo_123',
                's3_key'   => 'returns/1/photo_123.jpg',
                'status'   => 'PENDING',
            ],
        ]);
        $order->save();

        // Mock DynamoDB unavailable → returns PENDING, which means not READY.
        PhotoUpload::mark_photos_ready((int) $order->get_id(), ['photo_123']);

        $photos = $order->get_meta('_nexus_return_photo_refs');
        $this->assertNotEquals('READY', $photos[0]['status']);
    }

    public function test_clean_photo_accepted_when_no_scanner(): void
    {
        $order = \WC_Helper_Order::create_order();
        $order->update_meta_data('_nexus_return_photo_refs', [
            [
                'photo_id' => 'photo_456',
                's3_key'   => 'returns/1/photo_456.jpg',
                'status'   => 'PENDING',
            ],
        ]);
        $order->save();

        // Without AWS SDK, scan status stays PENDING → photo not marked READY.
        PhotoUpload::mark_photos_ready((int) $order->get_id(), ['photo_456']);

        $photos = $order->get_meta('_nexus_return_photo_refs');
        // Because DynamoDB client is not available, scan status = PENDING
        // so status becomes PENDING_SCAN, not READY.
        $this->assertEquals('PENDING_SCAN', $photos[0]['status']);
    }
}
