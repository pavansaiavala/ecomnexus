<?php
/**
 * CartAbandonment — ships cart state snapshots to Nexus and marks
 * abandoned carts after an idle threshold.
 *
 * @package Nexus\Bridge\Checkout
 */

declare(strict_types=1);

namespace Nexus\Bridge\Checkout;

use Nexus\Bridge\NexusClient;
use Nexus\Bridge\Settings;

defined('ABSPATH') || exit;

final class CartAbandonment
{
    public function register_hooks(): void
    {
        // Snapshot cart state on these events
        add_action('woocommerce_add_to_cart',            [$this, 'snapshot'], 20, 0);
        add_action('woocommerce_cart_item_removed',      [$this, 'snapshot'], 20, 0);
        add_action('woocommerce_cart_item_restored',     [$this, 'snapshot'], 20, 0);
        add_action('woocommerce_before_checkout_form',   [$this, 'snapshot_with_identity'], 10, 0);

        // Clear on successful checkout
        add_action('woocommerce_thankyou',               [$this, 'mark_converted'], 20, 1);

        // Idle check (background)
        add_action('nexus_bridge_check_abandonment',     [$this, 'evaluate_abandonment']);
    }

    public function snapshot(): void
    {
        if (!WC()->cart || WC()->cart->is_empty()) {
            return;
        }
        $payload = $this->build_snapshot();
        (new NexusClient())->call_async('POST', '/api/v1/bridges/cart/snapshot/', $payload);

        // Schedule an abandonment evaluation in N minutes (coalesce).
        $idle_minutes = (int) Settings::get('abandonment_idle_minutes', 30);
        if (function_exists('as_schedule_single_action')
            && !as_next_scheduled_action('nexus_bridge_check_abandonment', [$payload['cart_id']], 'nexus-bridge')) {
            as_schedule_single_action(
                time() + ($idle_minutes * MINUTE_IN_SECONDS),
                'nexus_bridge_check_abandonment',
                [$payload['cart_id']],
                'nexus-bridge'
            );
        }
    }

    public function snapshot_with_identity(): void
    {
        // At checkout we may have an email — let Nexus correlate to a customer.
        $this->snapshot();
    }

    public function mark_converted($order_id): void
    {
        $order_id = (int) $order_id;
        if (!$order_id) {
            return;
        }
        (new NexusClient())->call_async('POST', '/api/v1/bridges/cart/converted/', [
            'wc_order_id' => $order_id,
            'cart_id'     => $this->cart_id(),
        ]);
    }

    public function evaluate_abandonment(string $cart_id): void
    {
        // By the time this worker runs, if the customer converted, mark_converted
        // will have fired and Nexus-side dedup will handle it. We just re-emit
        // an abandonment candidate; Nexus decides.
        (new NexusClient())->call_async('POST', '/api/v1/bridges/cart/abandoned/', [
            'cart_id'    => $cart_id,
            'checked_at' => current_time('c'),
        ]);
    }

    // -----------------------------------------------------------------------
    // Helpers
    // -----------------------------------------------------------------------

    /**
     * @return array<string,mixed>
     */
    private function build_snapshot(): array
    {
        $cart = WC()->cart;
        $items = [];
        foreach ($cart->get_cart() as $line) {
            $product = $line['data'] ?? null;
            $items[] = [
                'wc_product_id' => (int) ($line['product_id'] ?? 0),
                'variation_id'  => (int) ($line['variation_id'] ?? 0),
                'sku'           => ($product && method_exists($product, 'get_sku')) ? (string) $product->get_sku() : '',
                'qty'           => (int) ($line['quantity'] ?? 0),
                'price'         => ($product && method_exists($product, 'get_price')) ? (float) $product->get_price() : 0.0,
            ];
        }
        $customer = WC()->customer;
        return [
            'cart_id'        => $this->cart_id(),
            'wc_customer_id' => get_current_user_id(),
            'email'          => $customer ? $customer->get_billing_email() : '',
            'items'          => $items,
            'subtotal'       => (float) $cart->get_subtotal(),
            'currency'       => get_woocommerce_currency(),
            'updated_at'     => current_time('c'),
        ];
    }

    private function cart_id(): string
    {
        if (!WC()->session) {
            return '';
        }
        $id = (string) WC()->session->get('nexus_cart_id');
        if ($id === '') {
            $id = bin2hex(random_bytes(12));
            WC()->session->set('nexus_cart_id', $id);
        }
        return $id;
    }
}
