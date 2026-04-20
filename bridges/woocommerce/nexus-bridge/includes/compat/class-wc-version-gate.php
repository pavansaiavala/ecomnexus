<?php
/**
 * WcVersionGate — refuses to boot if WooCommerce is older than the minimum.
 *
 * @package Nexus\Bridge\Compat
 */

declare(strict_types=1);

namespace Nexus\Bridge\Compat;

defined('ABSPATH') || exit;

final class WcVersionGate
{
    public function register_hooks(): void
    {
        if (!self::is_supported()) {
            add_action('admin_notices', [$this, 'render_notice']);
        }
    }

    public static function is_supported(): bool
    {
        $active = defined('WC_VERSION') ? WC_VERSION : null;
        if ($active === null) {
            return false;
        }
        return version_compare($active, NEXUS_BRIDGE_MIN_WC, '>=');
    }

    public function render_notice(): void
    {
        $active = defined('WC_VERSION') ? WC_VERSION : '(unknown)';
        echo '<div class="notice notice-error"><p>';
        printf(
            /* translators: 1: minimum WC version, 2: active WC version */
            esc_html__('Nexus Bridge requires WooCommerce %1$s or newer (you have %2$s).', 'nexus-bridge'),
            esc_html(NEXUS_BRIDGE_MIN_WC),
            esc_html((string) $active)
        );
        echo '</p></div>';
    }
}
