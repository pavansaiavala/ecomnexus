<?php
/**
 * ReturnIntent — captures return requests and ships them to Nexus.
 *
 * Per v2 addendum §3.2 — plugin captures intent and displays outcome.
 * Nexus owns approval, policy, labeling, QC, refunds, replacements.
 *
 * @package Nexus\Bridge\Sync
 */

declare(strict_types=1);

namespace Nexus\Bridge\Sync;

use Nexus\Bridge\NexusClient;
use Nexus\Bridge\Settings;
use Nexus\Bridge\Signer;
use WP_REST_Request;
use WP_REST_Response;

defined('ABSPATH') || exit;

final class ReturnIntent
{
    public function register_hooks(): void
    {
        add_action('woocommerce_view_order', [$this, 'render_return_button']);

        // AJAX handlers (logged-in + guest)
        add_action('wp_ajax_nexus_submit_return_intent',        [$this, 'handle_return_intent']);
        add_action('wp_ajax_nopriv_nexus_submit_return_intent', [$this, 'handle_return_intent']);

        // REST route for inbound status updates
        add_action('rest_api_init', [$this, 'register_rest_routes']);

        // Enqueue the modal assets on order pages
        add_action('wp_enqueue_scripts', [$this, 'enqueue_assets']);
    }

    public function register_rest_routes(): void
    {
        register_rest_route('nexus-bridge/v1', '/returns/update', [
            'methods'             => 'POST',
            'callback'            => [$this, 'receive_return_update'],
            'permission_callback' => [Signer::class, 'verify_request_signature'],
        ]);
    }

    public function enqueue_assets(): void
    {
        if (!function_exists('is_view_order_page') || !is_view_order_page()) {
            return;
        }
        wp_enqueue_style(
            'nexus-return-form',
            NEXUS_BRIDGE_URL . 'assets/css/return-form.css',
            [],
            NEXUS_BRIDGE_VERSION
        );
        wp_enqueue_script(
            'nexus-return-form',
            NEXUS_BRIDGE_URL . 'assets/js/return-form.js',
            ['jquery'],
            NEXUS_BRIDGE_VERSION,
            true
        );
        wp_localize_script('nexus-return-form', 'NexusReturnForm', [
            'ajax_url' => admin_url('admin-ajax.php'),
            'nonce'    => wp_create_nonce('nexus-return-nonce'),
            'mode'     => Settings::get('return_form_mode', 'modal'),
            'i18n'     => [
                'submit'  => __('Submit Return', 'nexus-bridge'),
                'cancel'  => __('Cancel', 'nexus-bridge'),
                'error'   => __('Unable to submit return. Please try again.', 'nexus-bridge'),
            ],
        ]);
    }

    // -----------------------------------------------------------------------
    // UI — injected on the customer's "View Order" page
    // -----------------------------------------------------------------------

    public function render_return_button($order_id): void
    {
        $order = wc_get_order((int) $order_id);
        if (!$order || !$this->is_return_eligible($order)) {
            return;
        }

        $existing_return_id = $order->get_meta('_nexus_return_id');

        if ($existing_return_id) {
            $status = (string) $order->get_meta('_nexus_return_status');
            echo '<div class="nexus-return-status">';
            echo '<h3>' . esc_html__('Return Request', 'nexus-bridge') . '</h3>';
            echo '<p>' . esc_html__('Status', 'nexus-bridge') . ': <strong>'
                . esc_html($this->format_status($status)) . '</strong></p>';

            $tracking = $order->get_meta('_nexus_return_tracking');
            if (is_array($tracking) && !empty($tracking['awb'])) {
                printf(
                    '<p>%s: %s (%s)</p>',
                    esc_html__('Return tracking', 'nexus-bridge'),
                    esc_html((string) $tracking['awb']),
                    esc_html((string) ($tracking['carrier'] ?? ''))
                );
            }
            echo '</div>';
            return;
        }

        printf(
            '<button type="button" class="nexus-request-return-btn button" data-order-id="%d">%s</button>',
            (int) $order->get_id(),
            esc_html__('Request Return', 'nexus-bridge')
        );
        printf(
            '<div class="nexus-return-form-mount" data-order-id="%d"></div>',
            (int) $order->get_id()
        );
    }

    private function is_return_eligible($order): bool
    {
        if (!$order) {
            return false;
        }
        if ($order->get_status() !== 'completed') {
            return false;
        }

        $delivered_at = $order->get_meta('_nexus_delivered_at');
        if (!$delivered_at && $order->get_date_completed()) {
            $delivered_at = $order->get_date_completed()->format('c');
        }
        if (!$delivered_at) {
            return false;
        }

        $window_days = (int) Settings::get('return_window_days', 7);
        $cutoff = strtotime((string) $delivered_at) + ($window_days * DAY_IN_SECONDS);
        if (time() > $cutoff) {
            return false;
        }
        return true;
    }

    // -----------------------------------------------------------------------
    // AJAX — customer submitted the form
    // -----------------------------------------------------------------------

    public function handle_return_intent(): void
    {
        check_ajax_referer('nexus-return-nonce', 'nonce');

        $order_id = isset($_POST['order_id']) ? (int) $_POST['order_id'] : 0;
        $order    = wc_get_order($order_id);

        if (!$order || $order->get_customer_id() !== get_current_user_id()) {
            wp_send_json_error(['code' => 'NOT_OWNER'], 403);
        }

        $raw_items = isset($_POST['items']) && is_array($_POST['items']) ? $_POST['items'] : [];
        $items = array_map(static function ($item) {
            return [
                'wc_order_item_id'   => isset($item['order_item_id']) ? (int) $item['order_item_id'] : 0,
                'nexus_product_code' => isset($item['nexus_product_code']) ? sanitize_text_field((string) $item['nexus_product_code']) : '',
                'qty'                => isset($item['qty']) ? (int) $item['qty'] : 0,
                'reason_code'        => isset($item['reason_code']) ? sanitize_text_field((string) $item['reason_code']) : '',
            ];
        }, $raw_items);

        $photos = isset($_POST['photos']) && is_array($_POST['photos']) ? $_POST['photos'] : [];

        $intent = [
            'wc_order_id'          => $order_id,
            'nexus_order_id'       => $order->get_meta('_nexus_order_id'),
            'reason_code'          => isset($_POST['reason_code']) ? sanitize_text_field((string) $_POST['reason_code']) : '',
            'customer_note'        => isset($_POST['note']) ? sanitize_textarea_field((string) $_POST['note']) : '',
            'requested_resolution' => isset($_POST['resolution']) ? sanitize_text_field((string) $_POST['resolution']) : 'REFUND',
            'line_items'           => $items,
            'photo_urls'           => array_map('esc_url_raw', $photos),
        ];

        $client = new NexusClient();
        $response = $client->call_sync('POST', '/api/v1/returns/intent', $intent, 3000);

        if ($response->failed()) {
            wp_send_json_error([
                'code'    => 'NEXUS_UNAVAILABLE',
                'message' => __('Unable to submit return request right now. Please try again in a few minutes.', 'nexus-bridge'),
            ], 503);
        }

        $result = $response->data;

        $order->update_meta_data('_nexus_return_id', (string) ($result['nexus_return_id'] ?? ''));
        $order->update_meta_data('_nexus_return_status', (string) ($result['status'] ?? 'PENDING_APPROVAL'));
        $order->update_meta_data('_nexus_return_submitted_at', current_time('mysql', true));
        $order->save();

        $order->add_order_note(sprintf(
            /* translators: 1: Nexus return ID, 2: status */
            __('Return requested via Nexus. Return ID: %1$s. Status: %2$s', 'nexus-bridge'),
            (string) ($result['nexus_return_id'] ?? ''),
            (string) ($result['status'] ?? '')
        ));

        wp_send_json_success([
            'nexus_return_id' => $result['nexus_return_id'] ?? null,
            'status'          => $result['status'] ?? null,
            'message'         => $result['customer_message'] ?? __('Return request submitted.', 'nexus-bridge'),
        ]);
    }

    // -----------------------------------------------------------------------
    // Webhook — Nexus updates return status
    // -----------------------------------------------------------------------

    /**
     * @return WP_REST_Response
     */
    public function receive_return_update(WP_REST_Request $request): WP_REST_Response
    {
        $body = (array) $request->get_json_params();

        $nexus_return_id = isset($body['nexus_return_id']) ? sanitize_text_field((string) $body['nexus_return_id']) : '';
        $wc_order_id     = isset($body['wc_order_id']) ? (int) $body['wc_order_id'] : 0;
        $status          = isset($body['status']) ? sanitize_text_field((string) $body['status']) : '';

        $order = wc_get_order($wc_order_id);
        if (!$order) {
            return new WP_REST_Response(['error' => 'Order not found'], 404);
        }
        if ($order->get_meta('_nexus_return_id') !== $nexus_return_id) {
            return new WP_REST_Response(['error' => 'Return ID mismatch'], 400);
        }

        $order->update_meta_data('_nexus_return_status', $status);

        if (!empty($body['tracking']) && is_array($body['tracking'])) {
            $order->update_meta_data('_nexus_return_tracking', $body['tracking']);
        }
        if (!empty($body['refund']) && is_array($body['refund'])) {
            $order->update_meta_data('_nexus_return_refund', $body['refund']);
        }

        $order->save();

        $note = isset($body['operator_note']) && $body['operator_note'] !== ''
            ? (string) $body['operator_note']
            : sprintf(__('Return status updated: %s', 'nexus-bridge'), $status);
        $order->add_order_note($note, 1); // 1 = customer-visible

        /**
         * Lets other plugins react to Nexus return status changes.
         *
         * @param \WC_Order $order
         * @param string    $status
         * @param array     $body
         */
        do_action('nexus_bridge_return_status_changed', $order, $status, $body);

        return new WP_REST_Response(['ok' => true], 200);
    }

    private function format_status(string $status): string
    {
        return match ($status) {
            'PENDING_APPROVAL'    => __('Pending review', 'nexus-bridge'),
            'APPROVED'            => __('Approved — pickup scheduled', 'nexus-bridge'),
            'REJECTED'            => __('Not approved', 'nexus-bridge'),
            'LABEL_ISSUED'        => __('Return label issued', 'nexus-bridge'),
            'IN_TRANSIT'          => __('In transit to warehouse', 'nexus-bridge'),
            'RECEIVED'            => __('Received at warehouse — under review', 'nexus-bridge'),
            'QC_PASSED'           => __('Quality check passed', 'nexus-bridge'),
            'QC_FAILED'           => __('Quality check failed', 'nexus-bridge'),
            'REFUNDED'            => __('Refund processed', 'nexus-bridge'),
            'REPLACED'            => __('Replacement shipped', 'nexus-bridge'),
            'STORE_CREDIT_ISSUED' => __('Store credit issued', 'nexus-bridge'),
            'CLOSED'              => __('Closed', 'nexus-bridge'),
            default               => $status,
        };
    }
}
