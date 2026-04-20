<?php
/**
 * ProductSync — keeps WC products in sync with Nexus's product catalog.
 *
 * Strategy:
 *   - On product save/update, push a compact payload to Nexus.
 *   - Accept inbound updates from Nexus via webhook (handled in WebhookRouter).
 *
 * Hooks:
 *   - woocommerce_update_product
 *   - woocommerce_new_product
 *   - woocommerce_update_product_variation
 *
 * @package Nexus\Bridge\Sync
 */

declare(strict_types=1);

namespace Nexus\Bridge\Sync;

use Nexus\Bridge\NexusClient;
use Nexus\Bridge\Settings;
use WC_Product;

defined('ABSPATH') || exit;

final class ProductSync
{
    public function register_hooks(): void
    {
        if (!Settings::get('sync_product_catalog', true)) {
            return;
        }

        add_action('woocommerce_new_product',               [$this, 'on_product_saved'], 10, 1);
        add_action('woocommerce_update_product',            [$this, 'on_product_saved'], 10, 1);
        add_action('woocommerce_new_product_variation',     [$this, 'on_product_saved'], 10, 1);
        add_action('woocommerce_update_product_variation',  [$this, 'on_product_saved'], 10, 1);
        add_action('woocommerce_trash_product',             [$this, 'on_product_trashed'], 10, 1);
    }

    public function on_product_saved(int $product_id): void
    {
        $product = wc_get_product($product_id);
        if (!$product instanceof WC_Product) {
            return;
        }
        $payload = $this->build_payload($product);
        $client  = new NexusClient();
        $client->call_async('POST', '/api/v1/bridges/products/upsert/', $payload);
    }

    public function on_product_trashed(int $product_id): void
    {
        $client = new NexusClient();
        $client->call_async('POST', '/api/v1/bridges/products/delete/', [
            'wc_product_id' => $product_id,
        ]);
    }

    /**
     * Apply an inbound product update from Nexus.
     *
     * @param array<string,mixed> $body
     */
    public function apply_inbound(array $body): bool
    {
        $wc_product_id = isset($body['wc_product_id']) ? (int) $body['wc_product_id'] : 0;
        if ($wc_product_id <= 0) {
            return false;
        }
        $product = wc_get_product($wc_product_id);
        if (!$product instanceof WC_Product) {
            return false;
        }

        if (isset($body['price']))    { $product->set_regular_price((string) $body['price']); }
        if (isset($body['sale_price'])) { $product->set_sale_price((string) $body['sale_price']); }
        if (isset($body['name']))     { $product->set_name((string) $body['name']); }
        if (isset($body['status']))   { $product->set_status((string) $body['status']); }

        $product->update_meta_data('_nexus_product_code', (string) ($body['nexus_product_code'] ?? ''));
        $product->save();
        return true;
    }

    /**
     * @return array<string,mixed>
     */
    private function build_payload(WC_Product $product): array
    {
        return [
            'wc_product_id'   => $product->get_id(),
            'parent_id'       => $product->get_parent_id(),
            'type'            => $product->get_type(),
            'sku'             => $product->get_sku(),
            'name'            => $product->get_name(),
            'slug'            => $product->get_slug(),
            'status'          => $product->get_status(),
            'description'     => $product->get_description(),
            'short_description' => $product->get_short_description(),
            'regular_price'   => (float) $product->get_regular_price(),
            'sale_price'      => $product->get_sale_price() !== '' ? (float) $product->get_sale_price() : null,
            'currency'        => get_woocommerce_currency(),
            'manage_stock'    => $product->get_manage_stock(),
            'stock_quantity'  => $product->get_stock_quantity(),
            'stock_status'    => $product->get_stock_status(),
            'weight'          => $product->get_weight() !== '' ? (float) $product->get_weight() : null,
            'dimensions'      => [
                'length' => $product->get_length() !== '' ? (float) $product->get_length() : null,
                'width'  => $product->get_width() !== ''  ? (float) $product->get_width()  : null,
                'height' => $product->get_height() !== '' ? (float) $product->get_height() : null,
            ],
            'categories'      => wp_get_post_terms($product->get_id(), 'product_cat', ['fields' => 'names']),
            'tags'            => wp_get_post_terms($product->get_id(), 'product_tag', ['fields' => 'names']),
            'image_url'       => wp_get_attachment_url($product->get_image_id()) ?: null,
            'nexus_product_code' => $product->get_meta('_nexus_product_code') ?: null,
        ];
    }
}
