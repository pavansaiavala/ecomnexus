<?php
/**
 * Rate Limiter Concurrency Integration Test
 *
 * @package Nexus\Bridge\Tests
 */

declare(strict_types=1);

namespace Nexus\Bridge\Tests;

use Nexus\Bridge\Throttle\RateLimiter;

/**
 * @covers \Nexus\Bridge\Throttle\RateLimiter
 */
class RateLimiterConcurrencyTest extends \WP_UnitTestCase
{
    public function test_concurrent_form_submissions_respect_limit(): void
    {
        $user_id  = 1;
        $order_id = 123;

        // Simulate 5 rapid concurrent AJAX requests.
        $results = [];
        for ($i = 0; $i < 5; $i++) {
            $results[] = RateLimiter::can_submit_return($user_id, $order_id);
        }

        // With capacity=3, exactly 3 should succeed.
        $this->assertEquals(3, array_sum($results));
        $this->assertTrue($results[0]);
        $this->assertTrue($results[1]);
        $this->assertTrue($results[2]);
        $this->assertFalse($results[3]);
        $this->assertFalse($results[4]);
    }

    public function test_rate_limit_refill_after_window(): void
    {
        global $wpdb;

        $user_id  = 1;
        $order_id = 123;

        // Burn all tokens.
        RateLimiter::can_submit_return($user_id, $order_id);
        RateLimiter::can_submit_return($user_id, $order_id);
        RateLimiter::can_submit_return($user_id, $order_id);

        $this->assertFalse(RateLimiter::can_submit_return($user_id, $order_id));

        // Mock time passage: set last_refill to 301 seconds ago.
        $wpdb->update(
            "{$wpdb->prefix}nexus_rate_limits",
            ['last_refill' => gmdate('Y-m-d H:i:s', time() - 301)],
            ['user_id' => $user_id, 'action' => 'return_intent', 'order_id' => $order_id]
        );

        // Refill should occur, allowing 1 more.
        $this->assertTrue(RateLimiter::can_submit_return($user_id, $order_id));
    }
}
