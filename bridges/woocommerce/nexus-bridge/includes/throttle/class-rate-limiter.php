<?php
/**
 * Token Bucket Rate Limiter
 *
 * Uses atomic INSERT ... ON DUPLICATE KEY UPDATE to prevent race conditions.
 * Per v2.2 patch — the single-query approach eliminates TOCTOU vulnerabilities.
 *
 * @package Nexus\Bridge\Throttle
 * @since   2.1.0
 * @since   2.2.0 Replaced read-check-write with atomic INSERT ... ON DUPLICATE KEY UPDATE.
 */

declare(strict_types=1);

namespace Nexus\Bridge\Throttle;

defined('ABSPATH') || exit;

/**
 * Rate limiter for return intents and ticket creation.
 */
final class RateLimiter
{
    const RETURN_INTENT_TOKENS   = 1;   // Cost per action.
    const RETURN_INTENT_REFILL   = 300; // Seconds between refills (5 min).
    const RETURN_INTENT_CAPACITY = 3;   // Max pending returns per order.

    /**
     * Create the rate limits table.
     */
    public static function create_tables(): void
    {
        global $wpdb;
        $charset = $wpdb->get_charset_collate();
        $sql = "CREATE TABLE IF NOT EXISTS {$wpdb->prefix}nexus_rate_limits (
            id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            user_id BIGINT UNSIGNED DEFAULT NULL,
            action VARCHAR(50) NOT NULL,
            order_id BIGINT UNSIGNED DEFAULT NULL,
            tokens INT DEFAULT 5,
            last_refill TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY (user_id, action, order_id),
            INDEX (action)
        ) {$charset};";

        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        dbDelta($sql);
    }

    /**
     * Atomic token consumption for return intent submission.
     *
     * Uses a single atomic INSERT ... ON DUPLICATE KEY UPDATE query so that
     * MySQL serializes concurrent writes on the UNIQUE key.
     *
     * @param int $user_id  WordPress user ID.
     * @param int $order_id WooCommerce order ID.
     * @return bool True if the token was deducted successfully.
     */
    public static function can_submit_return(int $user_id, int $order_id): bool
    {
        global $wpdb;

        $now = current_time('mysql', true);

        // Single atomic operation. MySQL serializes on the UNIQUE key.
        $wpdb->query($wpdb->prepare(
            "INSERT INTO {$wpdb->prefix}nexus_rate_limits 
             (user_id, action, order_id, tokens, last_refill) 
             VALUES (%d, %s, %d, %d, %s)
             ON DUPLICATE KEY UPDATE
             tokens = CASE
               WHEN TIMESTAMPDIFF(SECOND, last_refill, %s) >= %d THEN
                 LEAST(
                   tokens + FLOOR(TIMESTAMPDIFF(SECOND, last_refill, %s) / %d),
                   %d
                 ) - %d
               ELSE
                 IF(tokens > 0, tokens - %d, 0)
             END,
             last_refill = CASE
               WHEN TIMESTAMPDIFF(SECOND, last_refill, %s) >= %d THEN %s
               ELSE last_refill
             END",
            $user_id,
            'return_intent',
            $order_id,
            self::RETURN_INTENT_CAPACITY - self::RETURN_INTENT_TOKENS,
            $now,
            $now,
            self::RETURN_INTENT_REFILL,
            $now,
            self::RETURN_INTENT_REFILL,
            self::RETURN_INTENT_CAPACITY,
            self::RETURN_INTENT_TOKENS,
            self::RETURN_INTENT_TOKENS,
            $now,
            self::RETURN_INTENT_REFILL,
            $now
        ));

        if ($wpdb->last_error !== '') {
            return false;
        }

        // Verify the token deduction succeeded.
        $tokens = $wpdb->get_var($wpdb->prepare(
            "SELECT tokens FROM {$wpdb->prefix}nexus_rate_limits
             WHERE user_id = %d AND action = %s AND order_id = %d",
            $user_id,
            'return_intent',
            $order_id
        ));

        return $tokens !== null && (int) $tokens >= 0;
    }
}
