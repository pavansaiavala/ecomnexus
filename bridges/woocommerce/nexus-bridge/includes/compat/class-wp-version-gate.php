<?php
/**
 * WpVersionGate — emits an admin notice if WordPress is older than the minimum.
 *
 * @package Nexus\Bridge\Compat
 */

declare(strict_types=1);

namespace Nexus\Bridge\Compat;

defined('ABSPATH') || exit;

final class WpVersionGate
{
    public function register_hooks(): void
    {
        if (!self::is_supported()) {
            add_action('admin_notices', [$this, 'render_notice']);
        }
    }

    public static function is_supported(): bool
    {
        return version_compare(get_bloginfo('version'), NEXUS_BRIDGE_MIN_WP, '>=');
    }

    public function render_notice(): void
    {
        echo '<div class="notice notice-error"><p>';
        printf(
            /* translators: 1: required WP version, 2: current WP version */
            esc_html__('Nexus Bridge requires WordPress %1$s or newer (you have %2$s).', 'nexus-bridge'),
            esc_html(NEXUS_BRIDGE_MIN_WP),
            esc_html(get_bloginfo('version'))
        );
        echo '</p></div>';
    }
}
