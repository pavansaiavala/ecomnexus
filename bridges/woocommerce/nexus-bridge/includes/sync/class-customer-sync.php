<?php
/**
 * CustomerSync — upserts customer records to Nexus during the order flow.
 *
 * Hooks:
 *   - woocommerce_checkout_update_customer  (during checkout)
 *   - user_register                         (new WP user)
 *   - profile_update                        (user profile change)
 *
 * @package Nexus\Bridge\Sync
 */

declare(strict_types=1);

namespace Nexus\Bridge\Sync;

use Nexus\Bridge\NexusClient;

defined('ABSPATH') || exit;

final class CustomerSync
{
    public function register_hooks(): void
    {
        add_action('woocommerce_checkout_update_customer', [$this, 'on_checkout_customer'], 10, 2);
        add_action('user_register',                         [$this, 'on_user_register'], 10, 1);
        add_action('profile_update',                        [$this, 'on_profile_update'], 10, 2);
    }

    public function on_checkout_customer($customer, $data): void
    {
        if (!is_object($customer) || !method_exists($customer, 'get_id')) {
            return;
        }
        $payload = [
            'wc_customer_id' => (int) $customer->get_id(),
            'email'          => (string) ($data['billing_email'] ?? ''),
            'first_name'     => (string) ($data['billing_first_name'] ?? ''),
            'last_name'      => (string) ($data['billing_last_name'] ?? ''),
            'phone'          => (string) ($data['billing_phone'] ?? ''),
            'source'         => 'checkout',
        ];
        $this->dispatch($payload);
    }

    public function on_user_register(int $user_id): void
    {
        $user = get_userdata($user_id);
        if (!$user) {
            return;
        }
        $this->dispatch([
            'wc_customer_id' => $user_id,
            'email'          => $user->user_email,
            'first_name'     => $user->first_name,
            'last_name'      => $user->last_name,
            'source'         => 'registration',
        ]);
    }

    public function on_profile_update(int $user_id, $old_data): void
    {
        $user = get_userdata($user_id);
        if (!$user) {
            return;
        }
        $this->dispatch([
            'wc_customer_id' => $user_id,
            'email'          => $user->user_email,
            'first_name'     => $user->first_name,
            'last_name'      => $user->last_name,
            'source'         => 'profile_update',
        ]);
    }

    /**
     * @param array<string,mixed> $payload
     */
    private function dispatch(array $payload): void
    {
        if (empty($payload['email'])) {
            return;
        }
        (new NexusClient())->call_async('POST', '/api/v1/bridges/customers/upsert/', $payload);
    }
}
