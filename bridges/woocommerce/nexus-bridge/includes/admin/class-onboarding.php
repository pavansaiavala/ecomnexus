<?php
/**
 * Onboarding — first-install wizard.
 *
 * Redirects the merchant to the settings page on first activation,
 * surfaces a top-of-screen banner until credentials are configured.
 *
 * @package Nexus\Bridge\Admin
 */

declare(strict_types=1);

namespace Nexus\Bridge\Admin;

use Nexus\Bridge\Credentials;

defined('ABSPATH') || exit;

final class Onboarding
{
    public function register_hooks(): void
    {
        add_action('admin_notices', [$this, 'render_not_connected_banner']);
        add_action('admin_init',    [$this, 'maybe_redirect_on_activation']);
    }

    public function render_not_connected_banner(): void
    {
        $screen = function_exists('get_current_screen') ? get_current_screen() : null;
        if ($screen && str_contains((string) $screen->id, 'nexus-bridge')) {
            return; // don't show on our own page
        }
        if (Credentials::is_connected()) {
            return;
        }
        if (!current_user_can('manage_woocommerce')) {
            return;
        }
        $url = esc_url(admin_url('admin.php?page=nexus-bridge'));
        echo '<div class="notice notice-warning"><p>';
        printf(
            /* translators: %s: URL to the Nexus Bridge settings page */
            wp_kses_post(__('Nexus Bridge is installed but not yet connected. <a href="%s">Finish setup</a>.', 'nexus-bridge')),
            $url
        );
        echo '</p></div>';
    }

    public function maybe_redirect_on_activation(): void
    {
        if (get_transient('nexus_bridge_activation_redirect')) {
            delete_transient('nexus_bridge_activation_redirect');
            if (!isset($_GET['activate-multi']) && current_user_can('manage_woocommerce')) {
                wp_safe_redirect(admin_url('admin.php?page=nexus-bridge'));
                exit;
            }
        }
    }
}
