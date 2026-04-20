<?php
/**
 * HposCompat — ensures the plugin works with High-Performance Order Storage.
 *
 * The primary HPOS compat declaration happens in nexus-bridge.php on the
 * `before_woocommerce_init` action. This class handles runtime helpers for
 * HPOS-aware order meta access.
 *
 * @package Nexus\Bridge\Compat
 */

declare(strict_types=1);

namespace Nexus\Bridge\Compat;

defined('ABSPATH') || exit;

final class HposCompat
{
    public function register_hooks(): void
    {
        // Nothing to do at runtime — plugin uses WC_Order::get_meta()/save() which
        // is HPOS-safe. This class exists to document intent and house helpers.
    }

    /**
     * Whether HPOS is enabled on this site.
     */
    public static function is_hpos_enabled(): bool
    {
        if (!class_exists('\\Automattic\\WooCommerce\\Utilities\\OrderUtil')) {
            return false;
        }
        return \Automattic\WooCommerce\Utilities\OrderUtil::custom_orders_table_usage_is_enabled();
    }
}
