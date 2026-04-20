<?php
/**
 * InventorySync — keeps stock levels in sync between WC and Nexus.
 *
 * Hooks:
 *   - woocommerce_product_set_stock
 *   - woocommerce_variation_set_stock
 *   - woocommerce_product_set_stock_status
 *
 * @package Nexus\Bridge\Sync
 */

declare(strict_types=1);

namespace Nexus\Bridge\Sync;

use Nexus\Bridge\NexusClient;
use Nexus\Bridge\Settings;
use WC_Product;

defined('ABSPATH') || exit;

final class InventorySync
{
    public function register_hooks(): void
    {
        if (!Settings::get('sync_inventory', true)) {
            return;
        }

        add_action('woocommerce_product_set_stock',          [$this, 'on_stock_change'], 10, 1);
        add_action('woocommerce_variation_set_stock',        [$this, 'on_stock_change'], 10, 1);
        add_action('woocommerce_product_set_stock_status',   [$this, 'on_stock_status'], 10, 3);
    }

    /**
     * @param WC_Product $product
     */
    public function on_stock_change($product): void
    {
        if (!$product instanceof WC_Product) {
            return;
        }
        $client = new NexusClient();
        $client->call_async('POST', '/api/v1/bridges/inventory/update/', [
            'wc_product_id' => $product->get_id(),
            'sku'           => $product->get_sku(),
            'nexus_product_code' => $product->get_meta('_nexus_product_code') ?: null,
            'stock_quantity'=> $product->get_stock_quantity(),
            'stock_status'  => $product->get_stock_status(),
            'timestamp'     => current_time('c'),
        ]);
    }

    public function on_stock_status(int $product_id, string $status, $product): void
    {
        if (!$product instanceof WC_Product) {
            $product = wc_get_product($product_id);
            if (!$product instanceof WC_Product) {
                return;
            }
        }
        $this->on_stock_change($product);
    }

    /**
     * Apply inventory delta received from Nexus (via webhook).
     *
     * @param array<string,mixed> $body
     */
    public function apply_inbound(array $body): bool
    {
        $product_id = isset($body['wc_product_id']) ? (int) $body['wc_product_id'] : 0;
        $product    = $product_id ? wc_get_product($product_id) : null;

        // Fallback: resolve by SKU
        if (!$product instanceof WC_Product && !empty($body['sku'])) {
            $product_id = wc_get_product_id_by_sku((string) $body['sku']);
            $product    = $product_id ? wc_get_product($product_id) : null;
        }
        if (!$product instanceof WC_Product) {
            return false;
        }

        if (isset($body['stock_quantity'])) {
            wc_update_product_stock($product, (int) $body['stock_quantity'], 'set');
        }
        if (isset($body['stock_status'])) {
            $product->set_stock_status((string) $body['stock_status']);
            $product->save();
        }
        return true;
    }
}
