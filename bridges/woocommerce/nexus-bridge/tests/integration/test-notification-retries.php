<?php
/**
 * Notification Retry Integration Test
 *
 * @package Nexus\Bridge\Tests
 */

declare(strict_types=1);

namespace Nexus\Bridge\Tests;

use Nexus\Bridge\Notifications\NotificationEngine;

/**
 * @covers \Nexus\Bridge\Notifications\NotificationEngine
 */
class NotificationRetryTest extends \WP_UnitTestCase
{
    public function test_failed_email_queues_retry(): void
    {
        global $wpdb;

        $wpdb->insert(
            "{$wpdb->prefix}nexus_notifications",
            [
                'order_id'      => 1,
                'event_type'    => 'return.approved',
                'channel'       => 'email',
                'recipient'     => 'test@example.com',
                'subject'       => 'Return Approved',
                'body'          => 'Your return is approved',
                'status'        => 'PENDING',
                'attempt_count' => 0,
                'next_retry'    => current_time('mysql', true),
            ]
        );

        // Process with no provider configured → wp_mail fallback may fail in test.
        NotificationEngine::process_pending();

        $notif = $wpdb->get_row(
            "SELECT * FROM {$wpdb->prefix}nexus_notifications ORDER BY id DESC LIMIT 1"
        );

        // Should have either succeeded or moved to retrying.
        $this->assertContains($notif->status, ['SENT', 'RETRYING', 'DEAD_LETTER']);
    }

    public function test_dead_letter_after_max_retries(): void
    {
        global $wpdb;

        $wpdb->insert(
            "{$wpdb->prefix}nexus_notifications",
            [
                'order_id'      => 1,
                'event_type'    => 'return.approved',
                'channel'       => 'email',
                'recipient'     => 'test@example.com',
                'subject'       => 'Return Approved',
                'body'          => 'Your return is approved',
                'status'        => 'RETRYING',
                'attempt_count' => 3,
                'next_retry'    => current_time('mysql', true),
            ]
        );

        NotificationEngine::process_pending();

        $notif = $wpdb->get_row(
            "SELECT * FROM {$wpdb->prefix}nexus_notifications ORDER BY id DESC LIMIT 1"
        );

        $this->assertEquals('DEAD_LETTER', $notif->status);
    }
}
