<?php
/**
 * WP-CLI commands for Nexus Bridge.
 *
 * @package Nexus\Bridge
 * @since   2.1.0
 */

declare(strict_types=1);

namespace Nexus\Bridge;

use Nexus\Bridge\Notifications\NotificationEngine;
use Nexus\Bridge\Queue\IntentQueue;

defined('ABSPATH') || exit;

/**
 * WP-CLI command registration.
 */
final class Cli
{
    public static function register(): void
    {
        if (!defined('WP_CLI') || !WP_CLI) {
            return;
        }

        \WP_CLI::add_command('nexus-bridge queue-process', [self::class, 'queue_process']);
        \WP_CLI::add_command('nexus-bridge notify-process', [self::class, 'notify_process']);
    }

    /**
     * Process pending intent queue items.
     *
     * ## EXAMPLES
     *
     *     wp nexus-bridge queue-process
     *
     * @param array<int,string> $args
     * @param array<string,mixed> $assoc_args
     */
    public static function queue_process(array $args, array $assoc_args): void
    {
        $count = IntentQueue::process_pending();
        \WP_CLI::success(sprintf('Processed %d queued items.', $count));
    }

    /**
     * Process pending notification queue items.
     *
     * ## EXAMPLES
     *
     *     wp nexus-bridge notify-process
     *
     * @param array<int,string> $args
     * @param array<string,mixed> $assoc_args
     */
    public static function notify_process(array $args, array $assoc_args): void
    {
        $count = NotificationEngine::process_pending();
        \WP_CLI::success(sprintf('Processed %d pending notifications.', $count));
    }
}
