<?php
/**
 * TicketWidget — embeds the Nexus-hosted support widget on the storefront.
 *
 * Per v2 addendum §4.1 — the widget is a thin client. Tickets live entirely
 * in Nexus; WordPress only hosts the launcher and surfaces reply notifications.
 *
 * @package Nexus\Bridge\Sync
 */

declare(strict_types=1);

namespace Nexus\Bridge\Sync;

use Nexus\Bridge\Credentials;
use Nexus\Bridge\Settings;
use Nexus\Bridge\Signer;
use WP_REST_Request;
use WP_REST_Response;

defined('ABSPATH') || exit;

final class TicketWidget
{
    public function register_hooks(): void
    {
        add_action('wp_enqueue_scripts',      [$this, 'enqueue_widget']);
        add_action('woocommerce_view_order',  [$this, 'render_order_support_link']);
        add_action('rest_api_init',           [$this, 'register_rest_routes']);

        // Surface unread ticket count on My Account
        add_action('woocommerce_account_dashboard', [$this, 'render_unread_badge']);
    }

    public function register_rest_routes(): void
    {
        register_rest_route('nexus-bridge/v1', '/tickets/update', [
            'methods'             => 'POST',
            'callback'            => [$this, 'receive_ticket_update'],
            'permission_callback' => [Signer::class, 'verify_request_signature'],
        ]);
    }

    // -----------------------------------------------------------------------
    // Widget injection
    // -----------------------------------------------------------------------

    public function enqueue_widget(): void
    {
        if (!Settings::get('enable_support_widget', true)) {
            return;
        }
        if (is_admin()) {
            return;
        }

        wp_enqueue_script(
            'nexus-support-widget',
            'https://cdn.ecomnexus.com/widgets/support/v1/widget.js',
            [],
            null,
            true
        );

        $user = is_user_logged_in() ? wp_get_current_user() : null;
        $bootstrap = [
            'tenant_id'     => Credentials::get('tenant_id'),
            'site_url'      => get_site_url(),
            'widget_token'  => Credentials::get('widget_token'),
            'user'          => $user ? [
                'email'          => $user->user_email,
                'name'           => $user->display_name,
                'wc_customer_id' => get_current_user_id(),
            ] : null,
            'theme'         => Settings::get('widget_theme', 'light'),
            'position'      => Settings::get('widget_position', 'bottom-right'),
        ];

        wp_add_inline_script(
            'nexus-support-widget',
            'window.NexusSupport = ' . wp_json_encode($bootstrap) . ';',
            'before'
        );
    }

    public function render_order_support_link($order_id): void
    {
        $order = wc_get_order((int) $order_id);
        if (!$order) {
            return;
        }

        printf(
            '<a href="#" class="nexus-support-trigger" data-context="order" data-order-id="%d" data-nexus-order-id="%s">%s</a>',
            (int) $order_id,
            esc_attr((string) $order->get_meta('_nexus_order_id')),
            esc_html__('Need help with this order?', 'nexus-bridge')
        );
    }

    public function render_unread_badge(): void
    {
        if (!is_user_logged_in()) {
            return;
        }
        $count = (int) get_user_meta(get_current_user_id(), '_nexus_unread_tickets', true);
        if ($count <= 0) {
            return;
        }
        echo '<div class="nexus-unread-tickets">';
        printf(
            esc_html(_n(
                'You have %d unread support message.',
                'You have %d unread support messages.',
                $count,
                'nexus-bridge'
            )),
            $count
        );
        echo '</div>';
    }

    // -----------------------------------------------------------------------
    // Webhook — Nexus notifies plugin of ticket events
    // -----------------------------------------------------------------------

    public function receive_ticket_update(WP_REST_Request $request): WP_REST_Response
    {
        $body  = (array) $request->get_json_params();
        $event = isset($body['event']) ? sanitize_text_field((string) $body['event']) : '';
        $email = isset($body['customer_email']) ? sanitize_email((string) $body['customer_email']) : '';
        $tkt   = isset($body['ticket_id']) ? sanitize_text_field((string) $body['ticket_id']) : '';

        if ($email !== '') {
            $user = get_user_by('email', $email);
            if ($user) {
                $unread = (int) get_user_meta($user->ID, '_nexus_unread_tickets', true);
                if ($event === 'ticket.replied') {
                    update_user_meta($user->ID, '_nexus_unread_tickets', $unread + 1);
                } elseif ($event === 'ticket.read_by_customer') {
                    update_user_meta($user->ID, '_nexus_unread_tickets', max(0, $unread - 1));
                } elseif ($event === 'ticket.closed') {
                    // no-op
                }
            }
        }

        /**
         * Ticket events from Nexus, for other plugins to react to.
         *
         * @param string $event
         * @param array  $body
         */
        do_action('nexus_bridge_ticket_event', $event, $body);

        return new WP_REST_Response(['ok' => true, 'ticket_id' => $tkt], 200);
    }
}
