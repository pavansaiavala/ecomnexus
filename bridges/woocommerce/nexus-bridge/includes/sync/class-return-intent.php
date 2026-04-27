<?php
/**
 * ReturnIntent — captures return requests and ships them to Nexus.
 *
 * Per v2.1 / v2.2 spec:
 *   - Webhook idempotency via WebhookLedger
 *   - Immutable event log via ReturnEventLog
 *   - Rate limiting via RateLimiter
 *   - Async queue via IntentQueue (circuit breaker)
 *   - Photo uploads with presigned S3 URLs
 *   - Dispute workflow
 *   - Multi-channel notifications
 *
 * @package Nexus\Bridge\Sync
 * @since   2.0.0
 * @since   2.1.0 Added idempotency, event log, rate limiting, queue, photos, disputes, notifications.
 * @since   2.2.0 Atomic rate limiter, virus scan enforcement, transactional email.
 */

declare(strict_types=1);

namespace Nexus\Bridge\Sync;

use Nexus\Bridge\NexusClient;
use Nexus\Bridge\Notifications\NotificationEngine;
use Nexus\Bridge\Observability\NexusBridgeMetrics;
use Nexus\Bridge\Photo\PhotoUpload;
use Nexus\Bridge\Queue\IntentQueue;
use Nexus\Bridge\Settings;
use Nexus\Bridge\Signer;
use Nexus\Bridge\Throttle\RateLimiter;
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

        // Dispute AJAX
        add_action('wp_ajax_nexus_create_return_dispute', [$this, 'handle_create_dispute']);

        // Photo upload AJAX
        add_action('wp_ajax_nexus_get_photo_upload_urls', [$this, 'handle_get_photo_urls']);
        add_action('wp_ajax_nexus_mark_photos_ready',     [$this, 'handle_mark_photos_ready']);

        // REST routes
        add_action('rest_api_init', [$this, 'register_rest_routes']);

        // Enqueue assets
        add_action('wp_enqueue_scripts', [$this, 'enqueue_assets']);

        // Hook notifications to status changes.
        add_action('nexus_bridge_return_status_changed', [$this, 'on_return_status_changed'], 10, 3);
    }

    public function register_rest_routes(): void
    {
        register_rest_route('nexus-bridge/v1', '/returns/update', [
            'methods'             => 'POST',
            'callback'            => [$this, 'receive_return_update'],
            'permission_callback' => [Signer::class, 'verify_request_signature'],
        ]);

        register_rest_route('nexus-bridge/v1', '/returns/photo-upload-urls', [
            'methods'             => 'POST',
            'callback'            => [$this, 'rest_photo_upload_urls'],
            'permission_callback' => '__return_true',
        ]);

        register_rest_route('nexus-bridge/v1', '/returns/photo-ready', [
            'methods'             => 'POST',
            'callback'            => [$this, 'rest_photo_ready'],
            'permission_callback' => '__return_true',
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
            'ajax_url'     => admin_url('admin-ajax.php'),
            'nonce'        => wp_create_nonce('nexus-return-nonce'),
            'dispute_nonce'=> wp_create_nonce('nexus-dispute-nonce'),
            'mode'         => Settings::get('return_form_mode', 'modal'),
            'i18n'         => [
                'submit'  => __('Submit Return', 'nexus-bridge'),
                'cancel'  => __('Cancel', 'nexus-bridge'),
                'error'   => __('Unable to submit return. Please try again.', 'nexus-bridge'),
            ],
        ]);
    }

    // -----------------------------------------------------------------------
    // UI
    // -----------------------------------------------------------------------

    public function render_return_button($order_id): void
    {
        $order = wc_get_order((int) $order_id);
        if (!$order || !$this->is_return_eligible($order)) {
            return;
        }

        $existing_return_id = $order->get_meta('_nexus_return_id');

        if ($existing_return_id) {
            // Derive status from event log if enabled, else fall back to meta.
            $status = '';
            if (Settings::get('event_log_enabled')) {
                $current = ReturnEventLog::get_current_status((int) $order->get_id());
                $status = $current['status'] ?? (string) $order->get_meta('_nexus_return_status');
            } else {
                $status = (string) $order->get_meta('_nexus_return_status');
            }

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

            // Show appeal button if rejected.
            if ($status === 'REJECTED') {
                printf(
                    '<form id="nexus-dispute-form" data-order-id="%d" data-return-id="%s">',
                    (int) $order->get_id(),
                    esc_attr($existing_return_id)
                );
                echo '<textarea name="reason" placeholder="' . esc_attr__('Tell us why you disagree...', 'nexus-bridge') . '" minlength="20" required></textarea>';
                echo '<button type="submit" class="button">' . esc_html__('Appeal This Decision', 'nexus-bridge') . '</button>';
                echo '</form>';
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
        return time() <= $cutoff;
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

        // Rate limit check.
        if (!RateLimiter::can_submit_return(get_current_user_id(), $order_id)) {
            NexusBridgeMetrics::record_rate_limit_rejected();
            wp_send_json_error([
                'code'    => 'RATE_LIMITED',
                'message' => __('Too many return requests. Please wait 5 minutes before submitting another.', 'nexus-bridge'),
            ], 429);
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

        // Enqueue instead of submitting directly.
        $queue_id = IntentQueue::enqueue_return_intent($order_id, $intent);

        $order->update_meta_data('_nexus_return_queued', true);
        $order->save();

        // Immediately attempt processing.
        IntentQueue::process_pending();

        wp_send_json_success([
            'message'  => __('Return request submitted. We are processing it now.', 'nexus-bridge'),
            'queue_id' => $queue_id,
        ]);
    }

    // -----------------------------------------------------------------------
    // AJAX — dispute / appeal
    // -----------------------------------------------------------------------

    public function handle_create_dispute(): void
    {
        check_ajax_referer('nexus-dispute-nonce', 'nonce');

        $order_id = isset($_POST['order_id']) ? (int) $_POST['order_id'] : 0;
        $nexus_return_id = isset($_POST['return_id']) ? sanitize_text_field((string) $_POST['return_id']) : '';
        $reason = isset($_POST['reason']) ? sanitize_textarea_field((string) $_POST['reason']) : '';

        $order = wc_get_order($order_id);
        if (!$order || $order->get_customer_id() !== get_current_user_id()) {
            wp_send_json_error(['message' => __('Not authorized', 'nexus-bridge')], 403);
        }

        if (strlen($reason) < 20) {
            wp_send_json_error(['message' => __('Please provide at least 20 characters.', 'nexus-bridge')], 400);
        }

        $dispute_id = \Nexus\Bridge\Disputes\ReturnDispute::create_dispute($order_id, $nexus_return_id, $reason);

        if ($dispute_id) {
            wp_send_json_success([
                'message'    => __('Appeal submitted. Our team will review within 24 hours.', 'nexus-bridge'),
                'dispute_id' => $dispute_id,
            ]);
        } else {
            wp_send_json_error(['message' => __('Failed to create dispute.', 'nexus-bridge')], 500);
        }
    }

    // -----------------------------------------------------------------------
    // AJAX — photo uploads
    // -----------------------------------------------------------------------

    public function handle_get_photo_urls(): void
    {
        check_ajax_referer('nexus-return-nonce', 'nonce');

        $order_id = isset($_POST['order_id']) ? (int) $_POST['order_id'] : 0;
        $count    = isset($_POST['count']) ? (int) $_POST['count'] : 1;

        $order = wc_get_order($order_id);
        if (!$order || $order->get_customer_id() !== get_current_user_id()) {
            wp_send_json_error(['message' => __('Not authorized', 'nexus-bridge')], 403);
        }

        $urls = PhotoUpload::get_presigned_urls($order_id, $count);
        wp_send_json_success(['upload_urls' => $urls]);
    }

    public function handle_mark_photos_ready(): void
    {
        check_ajax_referer('nexus-return-nonce', 'nonce');

        $order_id  = isset($_POST['order_id']) ? (int) $_POST['order_id'] : 0;
        $photo_ids = isset($_POST['photo_ids']) && is_array($_POST['photo_ids']) ? array_map('sanitize_text_field', $_POST['photo_ids']) : [];

        $order = wc_get_order($order_id);
        if (!$order || $order->get_customer_id() !== get_current_user_id()) {
            wp_send_json_error(['message' => __('Not authorized', 'nexus-bridge')], 403);
        }

        PhotoUpload::mark_photos_ready($order_id, $photo_ids);
        wp_send_json_success(['message' => __('Photos updated.', 'nexus-bridge')]);
    }

    // -----------------------------------------------------------------------
    // REST — photo upload URLs
    // -----------------------------------------------------------------------

    public function rest_photo_upload_urls(WP_REST_Request $request): WP_REST_Response
    {
        $body = (array) $request->get_json_params();
        $order_id = isset($body['order_id']) ? (int) $body['order_id'] : 0;
        $count    = isset($body['count']) ? (int) $body['count'] : 1;

        $order = wc_get_order($order_id);
        if (!$order || $order->get_customer_id() !== get_current_user_id()) {
            return new WP_REST_Response(['error' => __('Not authorized', 'nexus-bridge')], 403);
        }

        $urls = PhotoUpload::get_presigned_urls($order_id, $count);
        return new WP_REST_Response(['upload_urls' => $urls]);
    }

    public function rest_photo_ready(WP_REST_Request $request): WP_REST_Response
    {
        $body = (array) $request->get_json_params();
        $order_id  = isset($body['order_id']) ? (int) $body['order_id'] : 0;
        $photo_ids = isset($body['photo_ids']) && is_array($body['photo_ids']) ? array_map('sanitize_text_field', $body['photo_ids']) : [];

        $order = wc_get_order($order_id);
        if (!$order || $order->get_customer_id() !== get_current_user_id()) {
            return new WP_REST_Response(['error' => __('Not authorized', 'nexus-bridge')], 403);
        }

        PhotoUpload::mark_photos_ready($order_id, $photo_ids);
        return new WP_REST_Response(['ok' => true]);
    }

    // -----------------------------------------------------------------------
    // Webhook — Nexus updates return status
    // -----------------------------------------------------------------------

    public function receive_return_update(WP_REST_Request $request): WP_REST_Response
    {
        $body = (array) $request->get_json_params();

        // Idempotency check FIRST.
        $idempotency_key = isset($body['_idempotency_key']) ? sanitize_text_field((string) $body['_idempotency_key']) : '';
        if ($idempotency_key === '') {
            return new WP_REST_Response(['error' => 'Missing idempotency key'], 400);
        }

        if (Settings::get('idempotency_enabled') && WebhookLedger::has_processed($idempotency_key)) {
            NexusBridgeMetrics::record_idempotency_hit();
            return new WP_REST_Response(['ok' => true, 'cached' => true], 200);
        }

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

        $event_data = [
            'operator_note' => isset($body['operator_note']) ? sanitize_textarea_field((string) $body['operator_note']) : null,
            'reason'        => isset($body['reason']) ? sanitize_text_field((string) $body['reason']) : null,
            'tracking'      => !empty($body['tracking']) && is_array($body['tracking']) ? $body['tracking'] : null,
            'refund'        => !empty($body['refund']) && is_array($body['refund']) ? $body['refund'] : null,
        ];

        try {
            // Append to immutable event log.
            if (Settings::get('event_log_enabled')) {
                ReturnEventLog::append_event(
                    $wc_order_id,
                    $nexus_return_id,
                    $status,
                    $event_data,
                    isset($body['timestamp']) ? sanitize_text_field((string) $body['timestamp']) : null,
                    isset($body['webhook_id']) ? sanitize_text_field((string) $body['webhook_id']) : null
                );

                // Derive current state from log.
                $current = ReturnEventLog::get_current_status($wc_order_id);
                if ($current) {
                    $order->update_meta_data('_nexus_return_status', $current['status']);
                    $order->update_meta_data('_nexus_return_last_event_at', $current['timestamp']);

                    if (!empty($current['data']['tracking'])) {
                        $order->update_meta_data('_nexus_return_tracking', $current['data']['tracking']);
                    }
                    if (!empty($current['data']['refund'])) {
                        $order->update_meta_data('_nexus_return_refund', $current['data']['refund']);
                    }
                }
            } else {
                // Fallback: direct meta update.
                $order->update_meta_data('_nexus_return_status', $status);
                if (!empty($body['tracking']) && is_array($body['tracking'])) {
                    $order->update_meta_data('_nexus_return_tracking', $body['tracking']);
                }
                if (!empty($body['refund']) && is_array($body['refund'])) {
                    $order->update_meta_data('_nexus_return_refund', $body['refund']);
                }
            }

            $order->save();

            $note = !empty($body['operator_note']) && is_string($body['operator_note'])
                ? sanitize_textarea_field($body['operator_note'])
                : sprintf(
                    /* translators: %s: return status */
                    __('Return status updated: %s', 'nexus-bridge'),
                    $this->format_status($status)
                );
            $order->add_order_note($note, 1);

            // Log to ledger after successful processing.
            if (Settings::get('idempotency_enabled')) {
                WebhookLedger::log_webhook($idempotency_key, 'return.status_updated', $body, $nexus_return_id);
            }

            // Record latency metric.
            if (isset($body['timestamp'])) {
                NexusBridgeMetrics::record_webhook_latency(current_time('mysql', true), sanitize_text_field((string) $body['timestamp']));
            }

            /**
             * Fires when a return status changes.
             *
             * @param \WC_Order             $order  The order.
             * @param string                $status The new status.
             * @param array<string,mixed>   $body   Full webhook payload.
             */
            do_action('nexus_bridge_return_status_changed', $order, $status, $body);

            return new WP_REST_Response(['ok' => true], 200);
        } catch (\Exception $e) {
            error_log("Nexus Bridge webhook processing failed: {$e->getMessage()}");
            return new WP_REST_Response(['error' => 'Processing failed, will retry'], 500);
        }
    }

    // -----------------------------------------------------------------------
    // Notifications
    // -----------------------------------------------------------------------

    /**
     * Trigger notification on status change.
     *
     * @param \WC_Order            $order  The order.
     * @param string               $status The new status.
     * @param array<string,mixed>  $data   Event data.
     */
    public function on_return_status_changed($order, string $status, array $data): void
    {
        if (!in_array($status, ['APPROVED', 'REFUNDED', 'REJECTED'], true)) {
            return;
        }

        NotificationEngine::notify_return_status(
            (int) $order->get_id(),
            $data['nexus_return_id'] ?? '',
            $status,
            $data
        );
    }

    // -----------------------------------------------------------------------
    // Helpers
    // -----------------------------------------------------------------------

    private function format_status(string $status): string
    {
        $map = [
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
        ];
        return $map[$status] ?? $status;
    }
}
