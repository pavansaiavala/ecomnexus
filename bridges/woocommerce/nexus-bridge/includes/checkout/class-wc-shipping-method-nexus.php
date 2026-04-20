<?php
/**
 * The actual WC_Shipping_Method subclass.
 *
 * Loaded on-demand by ShippingCalc::load_method() so WC is fully bootstrapped.
 *
 * @package Nexus\Bridge\Checkout
 */

declare(strict_types=1);

namespace Nexus\Bridge\Checkout;

defined('ABSPATH') || exit;

if (!class_exists('\\WC_Shipping_Method')) {
    return;
}

class WcShippingMethodNexus extends \WC_Shipping_Method
{
    public function __construct($instance_id = 0)
    {
        $this->id                 = 'nexus_smart_shipping';
        $this->instance_id        = absint($instance_id);
        $this->method_title       = __('Nexus Smart Shipping', 'nexus-bridge');
        $this->method_description = __('Live shipping rates from Nexus.', 'nexus-bridge');
        $this->supports           = [
            'shipping-zones',
            'instance-settings',
            'instance-settings-modal',
        ];
        $this->init();
    }

    public function init(): void
    {
        $this->init_form_fields();
        $this->init_settings();

        $this->title   = $this->get_option('title', __('Nexus Smart Shipping', 'nexus-bridge'));
        $this->enabled = $this->get_option('enabled', 'yes');

        add_action('woocommerce_update_options_shipping_' . $this->id, [$this, 'process_admin_options']);
    }

    public function init_form_fields(): void
    {
        $this->instance_form_fields = [
            'title' => [
                'title'       => __('Title', 'nexus-bridge'),
                'type'        => 'text',
                'description' => __('Controls the title shown to the customer at checkout.', 'nexus-bridge'),
                'default'     => __('Smart Shipping', 'nexus-bridge'),
                'desc_tip'    => true,
            ],
            'fallback_cost' => [
                'title'       => __('Fallback cost', 'nexus-bridge'),
                'type'        => 'price',
                'description' => __('Used if Nexus is unreachable.', 'nexus-bridge'),
                'default'     => '99',
                'desc_tip'    => true,
            ],
        ];
    }

    /**
     * @param array<string,mixed> $package
     */
    public function calculate_shipping($package = []): void
    {
        $rates = ShippingCalc::fetch_rates($package);

        if (!empty($rates)) {
            foreach ($rates as $r) {
                $this->add_rate([
                    'id'      => $this->id . ':' . $r['id'],
                    'label'   => $r['label'],
                    'cost'    => $r['cost'],
                    'package' => $package,
                    'meta_data' => $r['meta'] ?? [],
                ]);
            }
            return;
        }

        // Fallback
        $fallback = (float) $this->get_option('fallback_cost', 99);
        $this->add_rate([
            'id'      => $this->id . ':fallback',
            'label'   => $this->title . ' ' . __('(fallback)', 'nexus-bridge'),
            'cost'    => $fallback,
            'package' => $package,
        ]);
    }
}
