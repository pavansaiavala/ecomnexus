<?php
/**
 * Plugin Name:       Nexus Bridge for WooCommerce
 * Plugin URI:        https://ecomnexus.com/bridges/woocommerce
 * Description:       Connects WooCommerce to the Nexus operations platform: order/inventory sync, fraud guard, smart shipping, returns intent, support widget, and behavioral tracking.
 * Version:           2.0.0
 * Author:            EcomNexus
 * Author URI:        https://ecomnexus.com
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       nexus-bridge
 * Domain Path:       /languages
 * Requires at least: 6.2
 * Requires PHP:      8.0
 * WC requires at least: 7.0
 * WC tested up to:   9.3
 *
 * @package Nexus\Bridge
 */

declare(strict_types=1);

if (!defined('ABSPATH')) {
    exit;
}

// ---------------------------------------------------------------------------
// Plugin constants
// ---------------------------------------------------------------------------
define('NEXUS_BRIDGE_VERSION', '2.0.0');
define('NEXUS_BRIDGE_FILE', __FILE__);
define('NEXUS_BRIDGE_PATH', plugin_dir_path(__FILE__));
define('NEXUS_BRIDGE_URL', plugin_dir_url(__FILE__));
define('NEXUS_BRIDGE_BASENAME', plugin_basename(__FILE__));
define('NEXUS_BRIDGE_MIN_WP', '6.2');
define('NEXUS_BRIDGE_MIN_WC', '7.0');
define('NEXUS_BRIDGE_MIN_PHP', '8.0');

// ---------------------------------------------------------------------------
// Autoloader (Composer preferred, fallback PSR-4 for raw installs)
// ---------------------------------------------------------------------------
$composer_autoload = NEXUS_BRIDGE_PATH . 'vendor/autoload.php';
if (file_exists($composer_autoload)) {
    require_once $composer_autoload;
} else {
    spl_autoload_register(static function (string $class): void {
        $prefix = 'Nexus\\Bridge\\';
        if (strncmp($class, $prefix, strlen($prefix)) !== 0) {
            return;
        }

        $relative = substr($class, strlen($prefix));
        // PascalCase -> kebab-case, e.g. OrderSync -> order-sync
        $parts = explode('\\', $relative);
        $file  = array_pop($parts);
        $file  = strtolower(preg_replace('/(?<!^)[A-Z]/', '-$0', $file));
        $dirs  = array_map('strtolower', $parts);

        $path = NEXUS_BRIDGE_PATH . 'includes/';
        if ($dirs) {
            $path .= implode('/', $dirs) . '/';
        }
        $path .= 'class-' . $file . '.php';

        if (file_exists($path)) {
            require_once $path;
        }
    });
}

// ---------------------------------------------------------------------------
// Activation / Deactivation
// ---------------------------------------------------------------------------
register_activation_hook(__FILE__, static function (): void {
    // Minimum version gate
    if (version_compare(PHP_VERSION, NEXUS_BRIDGE_MIN_PHP, '<')) {
        deactivate_plugins(NEXUS_BRIDGE_BASENAME);
        wp_die(esc_html__('Nexus Bridge requires PHP 8.0 or newer.', 'nexus-bridge'));
    }
    if (version_compare(get_bloginfo('version'), NEXUS_BRIDGE_MIN_WP, '<')) {
        deactivate_plugins(NEXUS_BRIDGE_BASENAME);
        wp_die(esc_html__('Nexus Bridge requires WordPress 6.2 or newer.', 'nexus-bridge'));
    }

    // Defer heavier initialization to the main class
    if (class_exists('Nexus\\Bridge\\Plugin')) {
        Nexus\Bridge\Plugin::on_activation();
    }
});

register_deactivation_hook(__FILE__, static function (): void {
    if (class_exists('Nexus\\Bridge\\Plugin')) {
        Nexus\Bridge\Plugin::on_deactivation();
    }
});

// Declare HPOS compatibility early — must happen on `before_woocommerce_init`.
add_action('before_woocommerce_init', static function (): void {
    if (class_exists('\\Automattic\\WooCommerce\\Utilities\\FeaturesUtil')) {
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility(
            'custom_order_tables',
            __FILE__,
            true
        );
        \Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility(
            'cart_checkout_blocks',
            __FILE__,
            true
        );
    }
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
add_action('plugins_loaded', static function (): void {
    // Refuse to boot if WooCommerce is not present / active.
    if (!class_exists('WooCommerce')) {
        add_action('admin_notices', static function (): void {
            echo '<div class="notice notice-error"><p>';
            echo esc_html__('Nexus Bridge requires WooCommerce to be installed and active.', 'nexus-bridge');
            echo '</p></div>';
        });
        return;
    }

    // Version gates
    if (class_exists('Nexus\\Bridge\\Compat\\WcVersionGate')
        && !Nexus\Bridge\Compat\WcVersionGate::is_supported()) {
        return;
    }

    // Load translations
    load_plugin_textdomain(
        'nexus-bridge',
        false,
        dirname(NEXUS_BRIDGE_BASENAME) . '/languages'
    );

    // Boot the main plugin class
    if (class_exists('Nexus\\Bridge\\Plugin')) {
        Nexus\Bridge\Plugin::boot();
    }
}, 20);
