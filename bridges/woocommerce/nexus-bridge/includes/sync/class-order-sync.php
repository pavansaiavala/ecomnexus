<?php
/**
 * OrderSync — pushes new / updated WooCommerce orders into Nexus.
 *
 * Hooks:
 *   - woocommerce_checkout_order_created (new)
 *   - woocommerce_order_status_changed   (status transitions)
 *   - woocommerce_order_refunded         (refunds)
 *   - woocommerce_order_note_added       (new admin notes)
 *   - nexus_bridge_dispatch_async        (Action Scheduler callback)
 *
 * @package Nexus\Bridge\Sync
 */

declare(strict_types=1);

namespace Nexus\Bridge\Sync;

use Nexus\Bridge\NexusClient;
use Nexus\Bridge\Settings;
use WC_Order;
use WC_Order_Item_Product;

defined('ABSPATH') || exit;

final class OrderSync
{
    public function register_hooks(): void
    {
        add_action('woocommerce_checkout_order_created',  [$this, 'on_order_created'], 10, 1);
        add_action('woocommerce_new_order',               [$this, 'on_order_created'], 10, 1);  // admin-created orders
        add_action('woocommerce_order_status_changed',    [$this, 'on_status_changed'], 10, 4);
        add_action('woocommerce_order_refunded',          [$this, 'on_refund'], 10, 2);
        add_action('woocommerce_order_note_added',        [$this, 'on_order_note'], 10, 2);

        // Action Scheduler callback — static so the worker can resolve it.
        add_action('nexus_bridge_dispatch_async',         [NexusClient::class, 'handle_async_dispatch'], 10, 1);
    }

    // -----------------------------------------------------------------------
    // Handlers
    // -----------------------------------------------------------------------

    /**
     * @param int|WC_Order $order_or_id
     */
    public function on_order_created($order_or_id): void
    {
        $order = $this->resolve_order($order_or_id);
        if (!$order) {
            return;
        }

        // Skip if already synced (race with `woocommerce_new_order`).
        if ($order->get_meta('_nexus_order_id')) {
            return;
        }

        $payload = $this->build_payload($order, 'created');
        $this->dispatch('/api/v1/bridges/orders/ingest/', $payload, $order);
    }

    /**
     * @param int    $order_id
     * @param string $old_status
     * @param string $new_status
     * @param mixed  $order
     */
    public function on_status_changed(int $order_id, string $old_status, string $new_status, $order): void
    {
        $order = $this->resolve_order($order);
        if (!$order) {
            return;
        }

        $payload = $this->build_payload($order, 'status_changed');
        $payload['status_change'] = [
            'from' => $old_status,
            'to'   => $new_status,
        ];

        $this->dispatch('/api/v1/bridges/orders/update/', $payload, $order);
    }

    /**
     * @param int $order_id
     * @param int $refund_id
     */
    public function on_refund(int $order_id, int $refund_id): void
    {
        $order = wc_get_order($order_id);
        if (!$order) {
            return;
        }

        $refund = wc_get_order($refund_id);
        $payload = $this->build_payload($order, 'refunded');
        $payload['refund'] = [
            'refund_id'    => $refund_id,
            'refund_total' => $refund ? (float) $refund->get_amount() : 0.0,
            'reason'       => $refund ? (string) $refund->get_reason() : '',
        ];

        $this->dispatch('/api/v1/bridges/orders/update/', $payload, $order);
    }

    /**
     * @param int   $comment_id
     * @param mixed $order
     */
    public function on_order_note(int $comment_id, $order): void
    {
        $order = $this->resolve_order($order);
        if (!$order) {
            return;
        }
        $comment = get_comment($comment_id);
        if (!$comment) {
            return;
        }
        // Skip notes we ourselves added to avoid loops.
        if (stripos((string) $comment->comment_content, 'nexus') !== false
            && stripos((string) $comment->comment_content, 'return') !== false) {
            return;
        }
        $this->dispatch('/api/v1/bridges/orders/note/', [
            'nexus_order_id' => $order->get_meta('_nexus_order_id'),
            'wc_order_id'    => $order->get_id(),
            'note'           => (string) $comment->comment_content,
            'is_customer'    => (bool) get_comment_meta($comment_id, 'is_customer_note', true),
        ], $order);
    }

    // -----------------------------------------------------------------------
    // Payload builder
    // -----------------------------------------------------------------------

    /**
     * @return array<string,mixed>
     */
    public function build_payload(WC_Order $order, string $event): array
    {
        $line_items = [];
        /** @var WC_Order_Item_Product $item */
        foreach ($order->get_items('line_item') as $item_id => $item) {
            $product = $item->get_product();
            $line_items[] = [
                'wc_order_item_id' => (int) $item_id,
                'sku'              => $product ? (string) $product->get_sku() : '',
                'wc_product_id'    => (int) $item->get_product_id(),
                'wc_variation_id'  => (int) $item->get_variation_id(),
                'name'             => (string) $item->get_name(),
                'qty'              => (int) $item->get_quantity(),
                'unit_price'       => $item->get_quantity() > 0
                    ? round((float) $item->get_subtotal() / (int) $item->get_quantity(), 2)
                    : 0.0,
                'line_total'       => (float) $item->get_total(),
                'tax_total'        => (float) $item->get_total_tax(),
            ];
        }

        return [
            'wc_order_id'      => $order->get_id(),
            'nexus_order_id'   => $order->get_meta('_nexus_order_id') ?: null,
            'event'            => $event,
            'created_at'       => $order->get_date_created() ? $order->get_date_created()->format('c') : null,
            'updated_at'       => current_time('c'),
            'status'           => $order->get_status(),
            'currency'         => $order->get_currency(),
            'total'            => (float) $order->get_total(),
            'subtotal'         => (float) $order->get_subtotal(),
            'tax_total'        => (float) $order->get_total_tax(),
            'shipping_total'   => (float) $order->get_shipping_total(),
            'discount_total'   => (float) $order->get_total_discount(),
            'payment_method'   => $order->get_payment_method(),
            'payment_method_title' => $order->get_payment_method_title(),
            'shipping_method'  => $order->get_shipping_method(),
            'customer'         => [
                'wc_customer_id' => $order->get_customer_id(),
                'email'          => $order->get_billing_email(),
                'phone'          => $order->get_billing_phone(),
                'first_name'     => $order->get_billing_first_name(),
                'last_name'      => $order->get_billing_last_name(),
            ],
            'billing_address'  => $this->address_payload($order, 'billing'),
            'shipping_address' => $this->address_payload($order, 'shipping'),
            'line_items'       => $line_items,
            'customer_note'    => $order->get_customer_note(),
            'meta'             => [
                'source'   => 'woocommerce',
                'site_url' => get_site_url(),
            ],
        ];
    }

    /**
     * @return array<string,string>
     */
    private function address_payload(WC_Order $order, string $type): array
    {
        $getter = fn(string $field): string => method_exists($order, "get_{$type}_{$field}")
            ? (string) $order->{"get_{$type}_{$field}"}()
            : '';

        return [
            'line1'      => $getter('address_1'),
            'line2'      => $getter('address_2'),
            'city'       => $getter('city'),
            'state'      => $getter('state'),
            'postcode'   => $getter('postcode'),
            'country'    => $getter('country'),
            'company'    => $getter('company'),
        ];
    }

    // -----------------------------------------------------------------------
    // Dispatch helper
    // -----------------------------------------------------------------------

    /**
     * @param array<string,mixed> $payload
     */
    private function dispatch(string $path, array $payload, WC_Order $order): void
    {
        $client = new NexusClient();

        if (Settings::get('async_sync', true)) {
            $client->call_async('POST', $path, $payload);
            // Stamp immediately so duplicate triggers don't re-queue.
            if (!$order->get_meta('_nexus_order_synced_at')) {
                $order->update_meta_data('_nexus_order_synced_at', current_time('mysql', true));
                $order->save_meta_data();
            }
            return;
        }

        $response = $client->call_sync('POST', $path, $payload, 3000);
        if ($response->ok()) {
            $nx_id = $response->get('nexus_order_id');
            if ($nx_id && !$order->get_meta('_nexus_order_id')) {
                $order->update_meta_data('_nexus_order_id', $nx_id);
            }
            $order->update_meta_data('_nexus_order_synced_at', current_time('mysql', true));
            $order->save_meta_data();
        }
    }

    /**
     * @param mixed $maybe
     */
    private function resolve_order($maybe): ?WC_Order
    {
        if ($maybe instanceof WC_Order) {
            return $maybe;
        }
        if (is_numeric($maybe)) {
            $o = wc_get_order((int) $maybe);
            return $o instanceof WC_Order ? $o : null;
        }
        return null;
    }
}
