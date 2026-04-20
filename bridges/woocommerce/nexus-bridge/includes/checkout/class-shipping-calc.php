<?php
/**
 * ShippingCalc — custom WC shipping method backed by Nexus rates.
 *
 * Registers a shipping method `nexus_smart_shipping` that WC admins can
 * enable in their Shipping Zones. The method calls Nexus for live rates
 * and falls back to WC's other enabled methods on timeout.
 *
 * @package Nexus\Bridge\Checkout
 */

declare(strict_types=1);

namespace Nexus\Bridge\Checkout;

use Nexus\Bridge\NexusClient;
use Nexus\Bridge\Settings;

defined('ABSPATH') || exit;

final class ShippingCalc
{
    public function register_hooks(): void
    {
        if (!Settings::get('enable_smart_shipping', true)) {
            return;
        }

        add_action('woocommerce_shipping_init', [$this, 'load_method']);
        add_filter('woocommerce_shipping_methods', [$this, 'register_method']);
    }

    public function load_method(): void
    {
        // Lazy load the shipping method class only when WC is ready.
        require_once __DIR__ . '/class-wc-shipping-method-nexus.php';
    }

    /**
     * @param array<string,string> $methods
     * @return array<string,string>
     */
    public function register_method(array $methods): array
    {
        $methods['nexus_smart_shipping'] = 'Nexus\\Bridge\\Checkout\\WcShippingMethodNexus';
        return $methods;
    }

    // -----------------------------------------------------------------------
    // Static helper called by the shipping method class
    // -----------------------------------------------------------------------

    /**
     * Fetch rates from Nexus (cached). Returns [] on failure.
     *
     * @param array<string,mixed> $package
     * @return array<int,array<string,mixed>>
     */
    public static function fetch_rates(array $package): array
    {
        $pincode = (string) ($package['destination']['postcode'] ?? '');
        $country = (string) ($package['destination']['country']  ?? '');
        $weight_g = 0;
        foreach (($package['contents'] ?? []) as $line) {
            $product = $line['data'] ?? null;
            $qty = (int) ($line['quantity'] ?? 1);
            if ($product && method_exists($product, 'get_weight') && $product->get_weight() !== '') {
                $weight_g += ((float) $product->get_weight()) * 1000 * $qty;
            }
        }
        $weight_g = (int) max(100, $weight_g);

        $cache_key = 'nexus_bridge_rates_' . md5($country . '|' . $pincode . '|' . $weight_g);
        $cached = get_transient($cache_key);
        if (is_array($cached)) {
            return $cached;
        }

        $payload = [
            'destination' => [
                'country'  => $country,
                'postcode' => $pincode,
                'state'    => (string) ($package['destination']['state'] ?? ''),
                'city'     => (string) ($package['destination']['city']  ?? ''),
            ],
            'weight_grams'=> $weight_g,
            'items'       => array_values(array_map(static function ($line) {
                $product = $line['data'] ?? null;
                return [
                    'wc_product_id' => (int) ($line['product_id'] ?? 0),
                    'sku'           => ($product && method_exists($product, 'get_sku')) ? (string) $product->get_sku() : '',
                    'qty'           => (int) ($line['quantity'] ?? 0),
                ];
            }, $package['contents'] ?? [])),
        ];

        $timeout = (int) Settings::get('shipping_timeout_ms', 1500);
        $resp = (new NexusClient())->call_sync('POST', '/api/v1/bridges/shipping/calculate/', $payload, $timeout);
        if ($resp->failed()) {
            return [];
        }

        $rates = (array) $resp->get('rates', []);
        // Normalize
        $normalized = [];
        foreach ($rates as $r) {
            if (!isset($r['id'], $r['label'], $r['cost'])) {
                continue;
            }
            $normalized[] = [
                'id'    => (string) $r['id'],
                'label' => (string) $r['label'],
                'cost'  => (float)  $r['cost'],
                'meta'  => $r['meta']  ?? [],
            ];
        }

        $ttl = (int) Settings::get('shipping_cache_ttl_sec', 300);
        set_transient($cache_key, $normalized, max(60, $ttl));
        return $normalized;
    }
}
