<?php
/**
 * HealthDashboard — shows connection status, last sync, pending events.
 *
 * @package Nexus\Bridge\Admin
 */

declare(strict_types=1);

namespace Nexus\Bridge\Admin;

use Nexus\Bridge\Credentials;
use Nexus\Bridge\NexusClient;
use Nexus\Bridge\Settings;

defined('ABSPATH') || exit;

final class HealthDashboard
{
    public function register_hooks(): void
    {
        add_action('wp_ajax_nexus_bridge_probe', [$this, 'ajax_probe']);
    }

    public static function render_static(): void
    {
        (new self())->render();
    }

    public function render(): void
    {
        if (!current_user_can('manage_woocommerce')) {
            return;
        }
        $health    = get_option('nexus_bridge_health', []);
        $connected = Credentials::is_connected();
        $breaker_state = get_transient(NexusClient::BREAKER_TRANSIENT);
        $breaker_tripped = is_array($breaker_state) && !empty($breaker_state['tripped_until']) && $breaker_state['tripped_until'] > time();

        $pending = 0;
        if (function_exists('as_get_scheduled_actions')) {
            $pending = (int) as_get_scheduled_actions(
                ['group' => 'nexus-bridge', 'status' => 'pending', 'per_page' => 1],
                'ids'
            )['total'] ?? 0;
            // Some AS versions don't return 'total'; fall back:
            if (!$pending) {
                $list = as_get_scheduled_actions(
                    ['group' => 'nexus-bridge', 'status' => 'pending', 'per_page' => 100],
                    'ids'
                );
                $pending = is_array($list) ? count($list) : 0;
            }
        }
        ?>
        <div class="wrap">
            <h1><?php esc_html_e('Nexus Bridge Health', 'nexus-bridge'); ?></h1>
            <table class="widefat striped" style="max-width:720px;">
                <tbody>
                    <tr><th><?php esc_html_e('Connection', 'nexus-bridge'); ?></th>
                        <td><?php echo $connected
                            ? '<span style="color:#46b450;font-weight:bold;">' . esc_html__('Connected', 'nexus-bridge') . '</span>'
                            : '<span style="color:#dc3232;font-weight:bold;">' . esc_html__('Not connected', 'nexus-bridge') . '</span>'; ?></td></tr>
                    <tr><th><?php esc_html_e('API endpoint', 'nexus-bridge'); ?></th>
                        <td><code><?php echo esc_html((string) Settings::get('api_endpoint')); ?></code></td></tr>
                    <tr><th><?php esc_html_e('Last probe', 'nexus-bridge'); ?></th>
                        <td><?php echo esc_html((string) ($health['checked_at'] ?? '—')); ?>
                            (<?php echo esc_html((string) ($health['status'] ?? '—')); ?>)</td></tr>
                    <tr><th><?php esc_html_e('Circuit breaker', 'nexus-bridge'); ?></th>
                        <td><?php echo $breaker_tripped
                            ? '<span style="color:#dc3232;">' . esc_html__('TRIPPED', 'nexus-bridge') . '</span>'
                            : esc_html__('Closed', 'nexus-bridge'); ?></td></tr>
                    <tr><th><?php esc_html_e('Pending async jobs', 'nexus-bridge'); ?></th>
                        <td><?php echo esc_html((string) $pending); ?></td></tr>
                    <tr><th><?php esc_html_e('Plugin version', 'nexus-bridge'); ?></th>
                        <td><?php echo esc_html(NEXUS_BRIDGE_VERSION); ?></td></tr>
                </tbody>
            </table>
            <p>
                <button type="button" class="button button-primary" id="nexus-bridge-probe">
                    <?php esc_html_e('Run health probe now', 'nexus-bridge'); ?>
                </button>
                <span id="nexus-bridge-probe-result"></span>
            </p>
        </div>
        <?php
    }

    public function ajax_probe(): void
    {
        check_ajax_referer('nexus-bridge-admin', 'nonce');
        if (!current_user_can('manage_woocommerce')) {
            wp_send_json_error(['code' => 'forbidden'], 403);
        }

        $client = new NexusClient();
        $resp   = $client->call_sync('GET', '/api/v1/bridges/health/', null, 3000);

        update_option('nexus_bridge_health', [
            'checked_at' => current_time('c'),
            'ok'         => $resp->ok(),
            'status'     => $resp->status_code,
        ]);

        wp_send_json_success([
            'ok'     => $resp->ok(),
            'status' => $resp->status_code,
            'time'   => current_time('c'),
        ]);
    }
}
