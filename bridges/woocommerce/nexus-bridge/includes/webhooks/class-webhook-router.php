<?php
/**
 * WebhookRouter — dispatches Nexus events to the correct handler.
 *
 * @package Nexus\Bridge\Webhooks
 */

declare(strict_types=1);

namespace Nexus\Bridge\Webhooks;

use Nexus\Bridge\Plugin;
use Nexus\Bridge\Sync\InventorySync;
use Nexus\Bridge\Sync\ProductSync;

defined('ABSPATH') || exit;

final class WebhookRouter
{
    /**
     * @param array<string,mixed> $event
     */
    public function route(array $event): void
    {
        $type = (string) ($event['event_type'] ?? '');
        $data = is_array($event['data'] ?? null) ? $event['data'] : $event;

        switch ($type) {
            case 'inventory.updated':
                $this->inventory()->apply_inbound($data);
                break;

            case 'product.updated':
            case 'product.created':
                $this->product()->apply_inbound($data);
                break;

            case 'order.delivered':
                $this->apply_delivery($data);
                break;

            // Returns / tickets have their own dedicated REST routes, but in
            // case Nexus routes through the common events endpoint we bridge it.
            case 'return.status_changed':
                /** @var \Nexus\Bridge\Sync\ReturnIntent|null $handler */
                $handler = Plugin::boot()->module('return_intent');
                if ($handler && method_exists($handler, 'receive_return_update')) {
                    $req = new \WP_REST_Request('POST', '/nexus-bridge/v1/returns/update');
                    $req->set_body((string) wp_json_encode($data));
                    $req->set_header('content-type', 'application/json');
                    // We bypass the signature since the router has already verified.
                    $handler->receive_return_update($req);
                }
                break;

            case 'ticket.replied':
            case 'ticket.closed':
            case 'ticket.created':
                /** @var \Nexus\Bridge\Sync\TicketWidget|null $handler */
                $handler = Plugin::boot()->module('ticket_widget');
                if ($handler && method_exists($handler, 'receive_ticket_update')) {
                    $req = new \WP_REST_Request('POST', '/nexus-bridge/v1/tickets/update');
                    $data['event'] = $type;
                    $req->set_body((string) wp_json_encode($data));
                    $req->set_header('content-type', 'application/json');
                    $handler->receive_ticket_update($req);
                }
                break;

            default:
                /**
                 * Unknown event — let extenders handle it.
                 *
                 * @param string               $type
                 * @param array<string,mixed>  $data
                 */
                do_action('nexus_bridge_unhandled_event', $type, $data);
                break;
        }
    }

    // -----------------------------------------------------------------------

    private function inventory(): InventorySync
    {
        $m = Plugin::boot()->module('inventory_sync');
        return $m instanceof InventorySync ? $m : new InventorySync();
    }

    private function product(): ProductSync
    {
        $m = Plugin::boot()->module('product_sync');
        return $m instanceof ProductSync ? $m : new ProductSync();
    }

    /**
     * @param array<string,mixed> $data
     */
    private function apply_delivery(array $data): void
    {
        $order_id = isset($data['wc_order_id']) ? (int) $data['wc_order_id'] : 0;
        $order = $order_id ? wc_get_order($order_id) : null;
        if (!$order) {
            return;
        }
        $order->update_meta_data('_nexus_delivered_at', (string) ($data['delivered_at'] ?? current_time('c')));
        $order->save();
    }
}
