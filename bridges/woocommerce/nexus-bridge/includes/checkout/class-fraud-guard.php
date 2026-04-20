<?php
/**
 * FraudGuard — pre-order fraud check via Nexus.
 *
 * On checkout, synchronously asks Nexus for a decision.
 *   - approve       -> allow order
 *   - block_cod     -> remove Cash-on-Delivery payment method
 *   - block         -> stop checkout with error
 *   - review        -> allow, but flag for operator review
 *
 * Fail-open: if Nexus is unreachable, the order proceeds but we stamp
 * `_nexus_fraud_decision` with `nexus_unavailable` for post-hoc audit.
 *
 * @package Nexus\Bridge\Checkout
 */

declare(strict_types=1);

namespace Nexus\Bridge\Checkout;

use Nexus\Bridge\NexusClient;
use Nexus\Bridge\Settings;

defined('ABSPATH') || exit;

final class FraudGuard
{
    private const CACHE_KEY_PREFIX = 'nexus_bridge_fraud_';

    public function register_hooks(): void
    {
        if (!Settings::get('enable_fraud_guard', true)) {
            return;
        }

        // Synchronous fraud check before order is placed
        add_action('woocommerce_checkout_process', [$this, 'on_checkout_process'], 20);

        // Filter available payment gateways on the checkout page (for COD block)
        add_filter('woocommerce_available_payment_gateways', [$this, 'filter_payment_gateways']);

        // Persist decision on the created order
        add_action('woocommerce_checkout_create_order', [$this, 'stamp_order_decision'], 10, 2);
    }

    // -----------------------------------------------------------------------
    // Handlers
    // -----------------------------------------------------------------------

    public function on_checkout_process(): void
    {
        $decision = $this->run_fraud_check();
        $this->store_session_decision($decision);

        // Hard block
        if (($decision['action'] ?? '') === 'block') {
            wc_add_notice(
                esc_html(
                    $decision['customer_message']
                        ?? __('We were unable to process this order. Please contact support.', 'nexus-bridge')
                ),
                'error'
            );
        }
    }

    /**
     * @param array<string,\WC_Payment_Gateway> $gateways
     * @return array<string,\WC_Payment_Gateway>
     */
    public function filter_payment_gateways(array $gateways): array
    {
        if (!is_checkout() || is_admin()) {
            return $gateways;
        }
        $decision = $this->peek_session_decision();
        if (!$decision) {
            // Run an advisory check — very short timeout, cached heavily.
            $decision = $this->run_fraud_check(advisory: true);
            $this->store_session_decision($decision);
        }

        if (!empty($decision['block_cod']) && isset($gateways['cod'])) {
            unset($gateways['cod']);
        }
        return $gateways;
    }

    public function stamp_order_decision($order, $data): void
    {
        $decision = $this->peek_session_decision();
        if (!$decision) {
            return;
        }
        if (is_object($order) && method_exists($order, 'update_meta_data')) {
            $order->update_meta_data('_nexus_fraud_decision', [
                'action'     => $decision['action']    ?? 'unknown',
                'risk_score' => $decision['risk_score']?? null,
                'block_cod'  => (bool) ($decision['block_cod'] ?? false),
                'checked_at' => current_time('c'),
                'source'     => $decision['source'] ?? 'nexus',
            ]);
        }
    }

    // -----------------------------------------------------------------------
    // Core: talk to Nexus
    // -----------------------------------------------------------------------

    /**
     * @return array<string,mixed>
     */
    private function run_fraud_check(bool $advisory = false): array
    {
        $timeout_ms = (int) Settings::get('fraud_check_timeout_ms', 1500);
        if ($advisory) {
            $timeout_ms = min(500, $timeout_ms);
        }

        $payload = $this->build_payload();

        // Cheap cache by customer + cart fingerprint
        $cache_key = self::CACHE_KEY_PREFIX . md5(wp_json_encode($payload));
        $cached = get_transient($cache_key);
        if ($cached && is_array($cached)) {
            return $cached;
        }

        $client = new NexusClient();
        $response = $client->call_sync('POST', '/api/v1/bridges/fraud/check/', $payload, $timeout_ms);

        if ($response->failed()) {
            // Fail-open by default
            $fail_open = (bool) Settings::get('fraud_fail_open', true);
            return [
                'action'     => $fail_open ? 'allow' : 'block',
                'block_cod'  => false,
                'risk_score' => null,
                'source'     => 'nexus_unavailable',
                'customer_message' => $fail_open
                    ? ''
                    : __('Order temporarily unavailable. Please retry in a moment.', 'nexus-bridge'),
            ];
        }

        $decision = [
            'action'     => (string) ($response->get('action', 'allow')),
            'block_cod'  => (bool) $response->get('block_cod', false),
            'risk_score' => $response->get('risk_score'),
            'source'     => 'nexus',
            'customer_message' => (string) $response->get('customer_message', ''),
        ];
        set_transient($cache_key, $decision, MINUTE_IN_SECONDS);
        return $decision;
    }

    /**
     * @return array<string,mixed>
     */
    private function build_payload(): array
    {
        $cart = WC()->cart;
        $customer = WC()->customer;

        $items = [];
        if ($cart) {
            foreach ($cart->get_cart() as $line) {
                $product = $line['data'] ?? null;
                $items[] = [
                    'wc_product_id' => (int) ($line['product_id'] ?? 0),
                    'variation_id'  => (int) ($line['variation_id'] ?? 0),
                    'sku'           => $product && method_exists($product, 'get_sku') ? (string) $product->get_sku() : '',
                    'qty'           => (int) ($line['quantity'] ?? 0),
                    'price'         => $product && method_exists($product, 'get_price') ? (float) $product->get_price() : 0.0,
                ];
            }
        }

        return [
            'cart'     => [
                'total'    => $cart ? (float) $cart->get_total('edit') : 0.0,
                'subtotal' => $cart ? (float) $cart->get_subtotal()    : 0.0,
                'items'    => $items,
            ],
            'customer' => [
                'wc_customer_id' => get_current_user_id(),
                'email'          => $customer ? $customer->get_billing_email() : '',
                'phone'          => $customer ? $customer->get_billing_phone() : '',
                'ip_address'     => self::client_ip(),
                'user_agent'     => isset($_SERVER['HTTP_USER_AGENT']) ? (string) $_SERVER['HTTP_USER_AGENT'] : '',
            ],
            'shipping_address' => $customer ? [
                'postcode' => $customer->get_shipping_postcode(),
                'city'     => $customer->get_shipping_city(),
                'state'    => $customer->get_shipping_state(),
                'country'  => $customer->get_shipping_country(),
            ] : [],
            'site_url' => get_site_url(),
        ];
    }

    /**
     * @return array<string,mixed>|null
     */
    private function peek_session_decision(): ?array
    {
        if (!WC()->session) {
            return null;
        }
        $val = WC()->session->get('nexus_fraud_decision');
        return is_array($val) ? $val : null;
    }

    /**
     * @param array<string,mixed> $decision
     */
    private function store_session_decision(array $decision): void
    {
        if (WC()->session) {
            WC()->session->set('nexus_fraud_decision', $decision);
        }
    }

    private static function client_ip(): string
    {
        foreach (['HTTP_CF_CONNECTING_IP', 'HTTP_X_FORWARDED_FOR', 'REMOTE_ADDR'] as $key) {
            if (!empty($_SERVER[$key])) {
                $raw = (string) $_SERVER[$key];
                $ip  = trim(explode(',', $raw)[0]);
                if (filter_var($ip, FILTER_VALIDATE_IP)) {
                    return $ip;
                }
            }
        }
        return '';
    }
}
