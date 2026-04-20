<?php
/**
 * AdminUi — WordPress admin menu + settings screen.
 *
 * Uses the WP Settings API. Settings are persisted via Settings::update().
 * Credentials get their own panel with encrypted storage.
 *
 * @package Nexus\Bridge\Admin
 */

declare(strict_types=1);

namespace Nexus\Bridge\Admin;

use Nexus\Bridge\Credentials;
use Nexus\Bridge\NexusClient;
use Nexus\Bridge\Settings;

defined('ABSPATH') || exit;

final class AdminUi
{
    public function register_hooks(): void
    {
        add_action('admin_menu',          [$this, 'register_menu']);
        add_action('admin_init',          [$this, 'register_settings']);
        add_action('admin_enqueue_scripts', [$this, 'enqueue_assets']);
        add_action('admin_post_nexus_bridge_save', [$this, 'handle_save']);
    }

    public function register_menu(): void
    {
        add_menu_page(
            __('Nexus Bridge', 'nexus-bridge'),
            __('Nexus Bridge', 'nexus-bridge'),
            'manage_woocommerce',
            'nexus-bridge',
            [$this, 'render_settings_page'],
            'dashicons-admin-links',
            58
        );
        add_submenu_page(
            'nexus-bridge',
            __('Settings', 'nexus-bridge'),
            __('Settings', 'nexus-bridge'),
            'manage_woocommerce',
            'nexus-bridge',
            [$this, 'render_settings_page']
        );
        add_submenu_page(
            'nexus-bridge',
            __('Health', 'nexus-bridge'),
            __('Health', 'nexus-bridge'),
            'manage_woocommerce',
            'nexus-bridge-health',
            [HealthDashboard::class, 'render_static']
        );
    }

    public function register_settings(): void
    {
        register_setting('nexus_bridge_group', 'nexus_bridge_settings');
    }

    public function enqueue_assets($hook): void
    {
        if (is_string($hook) && strpos($hook, 'nexus-bridge') === false) {
            return;
        }
        wp_enqueue_style(
            'nexus-bridge-admin',
            NEXUS_BRIDGE_URL . 'assets/css/admin.css',
            [],
            NEXUS_BRIDGE_VERSION
        );
        wp_enqueue_script(
            'nexus-bridge-admin',
            NEXUS_BRIDGE_URL . 'assets/js/admin.js',
            ['jquery'],
            NEXUS_BRIDGE_VERSION,
            true
        );
        wp_localize_script('nexus-bridge-admin', 'NexusBridgeAdmin', [
            'nonce' => wp_create_nonce('nexus-bridge-admin'),
        ]);
    }

    public function render_settings_page(): void
    {
        if (!current_user_can('manage_woocommerce')) {
            return;
        }
        $settings = Settings::all();
        $creds    = Credentials::all();
        $connected = Credentials::is_connected();
        ?>
        <div class="wrap nexus-bridge-settings">
            <h1><?php echo esc_html__('Nexus Bridge Settings', 'nexus-bridge'); ?></h1>
            <p class="nexus-connection-<?php echo $connected ? 'ok' : 'off'; ?>">
                <?php echo $connected
                    ? esc_html__('Connected to Nexus.', 'nexus-bridge')
                    : esc_html__('Not yet connected. Enter your tenant credentials below.', 'nexus-bridge');
                ?>
            </p>

            <form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>">
                <input type="hidden" name="action" value="nexus_bridge_save" />
                <?php wp_nonce_field('nexus-bridge-save', 'nexus_bridge_nonce'); ?>

                <h2><?php echo esc_html__('Credentials', 'nexus-bridge'); ?></h2>
                <table class="form-table">
                    <tr>
                        <th><label for="tenant_id"><?php esc_html_e('Tenant ID', 'nexus-bridge'); ?></label></th>
                        <td><input type="text" id="tenant_id" name="creds[tenant_id]"
                                   value="<?php echo esc_attr($creds['tenant_id'] ?? ''); ?>" class="regular-text" /></td>
                    </tr>
                    <tr>
                        <th><label for="bridge_token"><?php esc_html_e('Bridge Token', 'nexus-bridge'); ?></label></th>
                        <td><input type="password" id="bridge_token" name="creds[bridge_token]"
                                   value="<?php echo esc_attr($creds['bridge_token'] ?? ''); ?>" class="regular-text" /></td>
                    </tr>
                    <tr>
                        <th><label for="webhook_secret"><?php esc_html_e('Webhook Secret', 'nexus-bridge'); ?></label></th>
                        <td><input type="password" id="webhook_secret" name="creds[webhook_secret]"
                                   value="<?php echo esc_attr($creds['webhook_secret'] ?? ''); ?>" class="regular-text" /></td>
                    </tr>
                    <tr>
                        <th><label for="widget_token"><?php esc_html_e('Widget Token (public)', 'nexus-bridge'); ?></label></th>
                        <td><input type="text" id="widget_token" name="creds[widget_token]"
                                   value="<?php echo esc_attr($creds['widget_token'] ?? ''); ?>" class="regular-text" /></td>
                    </tr>
                    <tr>
                        <th><label for="tracking_key"><?php esc_html_e('Tracking Key (public)', 'nexus-bridge'); ?></label></th>
                        <td><input type="text" id="tracking_key" name="creds[tracking_key]"
                                   value="<?php echo esc_attr($creds['tracking_key'] ?? ''); ?>" class="regular-text" /></td>
                    </tr>
                </table>

                <h2><?php echo esc_html__('General', 'nexus-bridge'); ?></h2>
                <table class="form-table">
                    <tr>
                        <th><label for="api_endpoint"><?php esc_html_e('API Endpoint', 'nexus-bridge'); ?></label></th>
                        <td><input type="url" id="api_endpoint" name="settings[api_endpoint]"
                                   value="<?php echo esc_attr($settings['api_endpoint']); ?>" class="regular-text" /></td>
                    </tr>
                    <tr>
                        <th><label for="environment"><?php esc_html_e('Environment', 'nexus-bridge'); ?></label></th>
                        <td>
                            <select id="environment" name="settings[environment]">
                                <option value="production" <?php selected($settings['environment'], 'production'); ?>>Production</option>
                                <option value="staging"    <?php selected($settings['environment'], 'staging'); ?>>Staging</option>
                            </select>
                        </td>
                    </tr>
                    <tr>
                        <th><?php esc_html_e('Async Sync', 'nexus-bridge'); ?></th>
                        <td><label><input type="checkbox" name="settings[async_sync]" value="1"
                            <?php checked($settings['async_sync']); ?> />
                            <?php esc_html_e('Use Action Scheduler for outbound sync (recommended)', 'nexus-bridge'); ?></label></td>
                    </tr>
                </table>

                <h2><?php esc_html_e('Features', 'nexus-bridge'); ?></h2>
                <table class="form-table">
                    <tr><th><?php esc_html_e('Sync products', 'nexus-bridge'); ?></th>
                        <td><label><input type="checkbox" name="settings[sync_product_catalog]" value="1" <?php checked($settings['sync_product_catalog']); ?> /> <?php esc_html_e('Push product catalog to Nexus', 'nexus-bridge'); ?></label></td></tr>
                    <tr><th><?php esc_html_e('Sync inventory', 'nexus-bridge'); ?></th>
                        <td><label><input type="checkbox" name="settings[sync_inventory]" value="1" <?php checked($settings['sync_inventory']); ?> /> <?php esc_html_e('Two-way inventory sync', 'nexus-bridge'); ?></label></td></tr>
                    <tr><th><?php esc_html_e('Fraud guard', 'nexus-bridge'); ?></th>
                        <td><label><input type="checkbox" name="settings[enable_fraud_guard]" value="1" <?php checked($settings['enable_fraud_guard']); ?> /> <?php esc_html_e('Check orders with Nexus Fraud Engine', 'nexus-bridge'); ?></label></td></tr>
                    <tr><th><?php esc_html_e('Smart shipping', 'nexus-bridge'); ?></th>
                        <td><label><input type="checkbox" name="settings[enable_smart_shipping]" value="1" <?php checked($settings['enable_smart_shipping']); ?> /> <?php esc_html_e('Use live Nexus rates at checkout', 'nexus-bridge'); ?></label></td></tr>
                    <tr><th><?php esc_html_e('Support widget', 'nexus-bridge'); ?></th>
                        <td><label><input type="checkbox" name="settings[enable_support_widget]" value="1" <?php checked($settings['enable_support_widget']); ?> /> <?php esc_html_e('Embed Nexus support widget on storefront', 'nexus-bridge'); ?></label></td></tr>
                    <tr><th><?php esc_html_e('Behavioral tracking', 'nexus-bridge'); ?></th>
                        <td><label><input type="checkbox" name="settings[enable_tracking]" value="1" <?php checked($settings['enable_tracking']); ?> /> <?php esc_html_e('Send pageview + event telemetry', 'nexus-bridge'); ?></label></td></tr>
                </table>

                <h2><?php esc_html_e('Returns', 'nexus-bridge'); ?></h2>
                <table class="form-table">
                    <tr>
                        <th><?php esc_html_e('Return window (days)', 'nexus-bridge'); ?></th>
                        <td><input type="number" min="1" max="180" name="settings[return_window_days]"
                                   value="<?php echo esc_attr((string) $settings['return_window_days']); ?>" /></td>
                    </tr>
                    <tr>
                        <th><?php esc_html_e('Return form', 'nexus-bridge'); ?></th>
                        <td>
                            <select name="settings[return_form_mode]">
                                <option value="modal"  <?php selected($settings['return_form_mode'], 'modal'); ?>>Modal (plugin-rendered)</option>
                                <option value="iframe" <?php selected($settings['return_form_mode'], 'iframe'); ?>>iFrame (Nexus-hosted)</option>
                            </select>
                        </td>
                    </tr>
                </table>

                <?php submit_button(); ?>
            </form>
        </div>
        <?php
    }

    public function handle_save(): void
    {
        if (!current_user_can('manage_woocommerce')) {
            wp_die('Forbidden', 403);
        }
        check_admin_referer('nexus-bridge-save', 'nexus_bridge_nonce');

        // Settings
        $raw = isset($_POST['settings']) && is_array($_POST['settings']) ? $_POST['settings'] : [];
        $settings = [
            'api_endpoint'          => esc_url_raw((string) ($raw['api_endpoint'] ?? Settings::get('api_endpoint'))),
            'environment'           => in_array((string) ($raw['environment'] ?? ''), ['production', 'staging'], true)
                                         ? (string) $raw['environment']
                                         : 'production',
            'async_sync'            => !empty($raw['async_sync']),
            'sync_product_catalog'  => !empty($raw['sync_product_catalog']),
            'sync_inventory'        => !empty($raw['sync_inventory']),
            'enable_fraud_guard'    => !empty($raw['enable_fraud_guard']),
            'enable_smart_shipping' => !empty($raw['enable_smart_shipping']),
            'enable_support_widget' => !empty($raw['enable_support_widget']),
            'enable_tracking'       => !empty($raw['enable_tracking']),
            'return_window_days'    => max(1, (int) ($raw['return_window_days'] ?? 7)),
            'return_form_mode'      => in_array((string) ($raw['return_form_mode'] ?? ''), ['modal', 'iframe'], true)
                                         ? (string) $raw['return_form_mode']
                                         : 'modal',
        ];
        Settings::update($settings);

        // Credentials
        $raw_creds = isset($_POST['creds']) && is_array($_POST['creds']) ? $_POST['creds'] : [];
        $creds = [];
        foreach (['tenant_id', 'bridge_token', 'webhook_secret', 'widget_token', 'tracking_key'] as $key) {
            if (isset($raw_creds[$key])) {
                $creds[$key] = sanitize_text_field((string) $raw_creds[$key]);
            }
        }
        if ($creds) {
            Credentials::set_many($creds);
        }

        // Probe connection
        $client = new NexusClient();
        $resp   = $client->call_sync('GET', '/api/v1/bridges/health/', null, 2000);
        update_option('nexus_bridge_health', [
            'checked_at' => current_time('c'),
            'ok'         => $resp->ok(),
            'status'     => $resp->status_code,
        ]);

        wp_safe_redirect(add_query_arg('saved', '1', admin_url('admin.php?page=nexus-bridge')));
        exit;
    }
}
