<?php
/**
 * Multi-Channel Notification Engine
 *
 * Queues transactional notifications (email, SMS) with retry logic and
 * dead-letter handling. Per v2.2 patch, mandates SendGrid/Postmark for
 * production email delivery.
 *
 * @package Nexus\Bridge\Notifications
 * @since   2.1.0
 * @since   2.2.0 Added SendGrid/Postmark providers, dead-letter queue, admin alerts.
 */

declare(strict_types=1);

namespace Nexus\Bridge\Notifications;

use Nexus\Bridge\Settings;

defined('ABSPATH') || exit;

/**
 * Notification engine with retry and dead-letter support.
 */
final class NotificationEngine
{
    const RETRY_BACKOFF = [300, 900, 3600]; // 5 min, 15 min, 1 hour.
    const MAX_RETRIES   = 3;

    /** @var \SendGrid|null */
    private static $sendgrid_client = null;

    /** @var \Postmark\PostmarkClient|null */
    private static $postmark_client = null;

    /**
     * Create the notifications table.
     */
    public static function create_tables(): void
    {
        global $wpdb;
        $charset = $wpdb->get_charset_collate();
        $sql = "CREATE TABLE IF NOT EXISTS {$wpdb->prefix}nexus_notifications (
            id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            order_id BIGINT UNSIGNED DEFAULT NULL,
            event_type VARCHAR(50) DEFAULT NULL,
            channel VARCHAR(20) DEFAULT NULL,
            recipient VARCHAR(255) DEFAULT NULL,
            subject VARCHAR(255) DEFAULT NULL,
            body LONGTEXT,
            html LONGTEXT,
            content LONGTEXT,
            status VARCHAR(20) DEFAULT 'PENDING',
            attempt_count INT DEFAULT 0,
            next_retry TIMESTAMP NULL DEFAULT NULL,
            last_error TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            sent_at TIMESTAMP NULL DEFAULT NULL,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            notified_admin TINYINT(1) DEFAULT 0,
            INDEX (status),
            INDEX (next_retry)
        ) {$charset};";

        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        dbDelta($sql);
    }

    /**
     * Notify customer of a return status change.
     *
     * @param int                  $order_id        WC order ID.
     * @param string               $nexus_return_id Nexus return ID.
     * @param string               $status          Return status.
     * @param array<string,mixed>  $data            Additional data.
     */
    public static function notify_return_status(int $order_id, string $nexus_return_id, string $status, array $data = []): void
    {
        $order = wc_get_order($order_id);
        if (!$order) {
            return;
        }

        $customer_email = $order->get_billing_email();
        $template = self::get_template('return', $status, $data);

        // Queue email.
        self::queue_notification(
            $order_id,
            "return.{$status}",
            'email',
            $customer_email,
            $template['subject'],
            $template['body'],
            $template['html'] ?? null
        );

        // Queue SMS if enabled.
        if (Settings::get('enable_sms_notifications')) {
            $phone = $order->get_billing_phone();
            if ($phone) {
                self::queue_notification(
                    $order_id,
                    "return.{$status}",
                    'sms',
                    $phone,
                    '',
                    $template['sms'] ?? ''
                );
            }
        }
    }

    /**
     * Queue a notification for background sending.
     *
     * @param int         $order_id   WC order ID.
     * @param string      $event_type Event type.
     * @param string      $channel    'email' or 'sms'.
     * @param string      $recipient  Email or phone.
     * @param string      $subject    Subject line.
     * @param string      $body       Plain text body.
     * @param string|null $html       HTML body (email only).
     */
    private static function queue_notification(
        int $order_id,
        string $event_type,
        string $channel,
        string $recipient,
        string $subject,
        string $body,
        ?string $html = null
    ): void {
        global $wpdb;

        $wpdb->insert(
            "{$wpdb->prefix}nexus_notifications",
            [
                'order_id'   => $order_id,
                'event_type' => $event_type,
                'channel'    => $channel,
                'recipient'  => $recipient,
                'subject'    => sanitize_text_field($subject),
                'body'       => $body,
                'html'       => $html ? wp_kses_post($html) : null,
                'status'     => 'PENDING',
                'next_retry' => current_time('mysql', true),
                'created_at' => current_time('mysql', true),
            ],
            ['%d', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s', '%s']
        );
    }

    /**
     * Process all pending notifications.
     *
     * @return int Number of notifications processed.
     */
    public static function process_pending(): int
    {
        global $wpdb;

        $now = current_time('mysql', true);

        $pending = $wpdb->get_results($wpdb->prepare(
            "SELECT * FROM {$wpdb->prefix}nexus_notifications
             WHERE status IN ('PENDING', 'RETRYING')
             AND (next_retry IS NULL OR next_retry <= %s)
             AND attempt_count < %d
             LIMIT 100",
            $now,
            self::MAX_RETRIES
        ));

        foreach ($pending as $notif) {
            self::send_notification($notif);
        }

        self::check_dead_letters();

        return count($pending);
    }

    /**
     * Send a single notification.
     *
     * @param \stdClass $notif Notification row.
     */
    private static function send_notification(\stdClass $notif): void
    {
        global $wpdb;

        try {
            if ($notif->channel === 'email') {
                self::send_email($notif);
            } elseif ($notif->channel === 'sms') {
                self::send_sms($notif);
            }

            $wpdb->update(
                "{$wpdb->prefix}nexus_notifications",
                [
                    'status'     => 'SENT',
                    'sent_at'    => current_time('mysql', true),
                    'updated_at' => current_time('mysql', true),
                ],
                ['id' => $notif->id],
                ['%s', '%s', '%s'],
                ['%d']
            );

            /** This action is documented below */
            do_action('nexus_bridge_notification_sent', $notif);
        } catch (\Exception $e) {
            $attempt = (int) $notif->attempt_count + 1;

            if ($attempt >= self::MAX_RETRIES) {
                $wpdb->update(
                    "{$wpdb->prefix}nexus_notifications",
                    [
                        'status'     => 'DEAD_LETTER',
                        'last_error' => $e->getMessage(),
                        'updated_at' => current_time('mysql', true),
                    ],
                    ['id' => $notif->id],
                    ['%s', '%s', '%s'],
                    ['%d']
                );

                /**
                 * Fires when a notification reaches dead-letter status.
                 *
                 * @param \stdClass    $notif The notification object.
                 * @param \Exception   $e     The exception that caused failure.
                 */
                do_action('nexus_bridge_notification_dead_letter', $notif, $e);
            } else {
                $delay = self::RETRY_BACKOFF[$attempt - 1] ?? 3600;
                $next_retry = gmdate('Y-m-d H:i:s', time() + $delay);

                $wpdb->update(
                    "{$wpdb->prefix}nexus_notifications",
                    [
                        'status'        => 'RETRYING',
                        'attempt_count' => $attempt,
                        'last_error'    => $e->getMessage(),
                        'next_retry'    => $next_retry,
                        'updated_at'    => current_time('mysql', true),
                    ],
                    ['id' => $notif->id],
                    ['%s', '%d', '%s', '%s', '%s'],
                    ['%d']
                );
            }
        }
    }

    /**
     * Send email via configured provider.
     *
     * @param \stdClass $notif Notification row.
     * @throws \Exception On send failure.
     */
    private static function send_email(\stdClass $notif): void
    {
        $provider = Settings::get('email_provider', 'wp_mail');

        if ($provider === 'sendgrid' && class_exists('SendGrid')) {
            self::send_email_sendgrid($notif);
            return;
        }

        if ($provider === 'postmark' && class_exists('Postmark\PostmarkClient')) {
            self::send_email_postmark($notif);
            return;
        }

        // Fallback to wp_mail with warning.
        $headers = ['Content-Type: text/html; charset=UTF-8'];
        $sent = wp_mail($notif->recipient, $notif->subject, $notif->html ?: $notif->body, $headers);
        if (!$sent) {
            throw new \Exception('wp_mail() failed — configure SendGrid or Postmark for production.');
        }
    }

    /**
     * Send via SendGrid API.
     *
     * @param \stdClass $notif Notification row.
     * @throws \Exception On API error.
     */
    private static function send_email_sendgrid(\stdClass $notif): void
    {
        if (self::$sendgrid_client === null) {
            $api_key = getenv('SENDGRID_API_KEY') ?: '';
            if ($api_key === '') {
                throw new \Exception('SENDGRID_API_KEY not configured.');
            }
            self::$sendgrid_client = new \SendGrid($api_key);
        }

        $email = new \SendGrid\Mail\Mail();
        $email->setFrom(
            getenv('NOTIFICATION_FROM_EMAIL') ?: get_option('admin_email'),
            getenv('NOTIFICATION_FROM_NAME') ?: get_bloginfo('name')
        );
        $email->setSubject($notif->subject);
        $email->addTo($notif->recipient);

        if ($notif->html) {
            $email->addContent('text/html', $notif->html);
        } else {
            $email->addContent('text/plain', $notif->body);
        }

        $email->addCustomArg('nexus_notification_id', (string) $notif->id);

        $response = self::$sendgrid_client->send($email);
        $status = (int) $response->statusCode();

        if ($status < 200 || $status >= 300) {
            throw new \Exception("SendGrid error: {$status}");
        }
    }

    /**
     * Send via Postmark API.
     *
     * @param \stdClass $notif Notification row.
     * @throws \Exception On API error.
     */
    private static function send_email_postmark(\stdClass $notif): void
    {
        if (self::$postmark_client === null) {
            $token = getenv('POSTMARK_SERVER_TOKEN') ?: '';
            if ($token === '') {
                throw new \Exception('POSTMARK_SERVER_TOKEN not configured.');
            }
            self::$postmark_client = new \Postmark\PostmarkClient($token);
        }

        $from = getenv('NOTIFICATION_FROM_EMAIL') ?: get_option('admin_email');

        $response = self::$postmark_client->sendEmail(
            $from,
            $notif->recipient,
            $notif->subject,
            $notif->body,
            $notif->html ?: null,
            null,
            true,
            null,
            ['nexus_notification_id' => (string) $notif->id]
        );

        if (empty($response->Message)) {
            throw new \Exception("Postmark error: {$response->ErrorCode}");
        }
    }

    /**
     * Send SMS via Twilio.
     *
     * @param \stdClass $notif Notification row.
     * @throws \Exception On send failure.
     */
    private static function send_sms(\stdClass $notif): void
    {
        if (!class_exists('Twilio\Rest\Client')) {
            throw new \Exception('Twilio SDK not available.');
        }

        $sid   = getenv('TWILIO_ACCOUNT_SID') ?: '';
        $token = getenv('TWILIO_AUTH_TOKEN') ?: '';
        $from  = getenv('TWILIO_PHONE') ?: '';

        if ($sid === '' || $token === '' || $from === '') {
            throw new \Exception('Twilio credentials not configured.');
        }

        $client = new \Twilio\Rest\Client($sid, $token);
        $msg = $client->messages->create($notif->recipient, [
            'from' => $from,
            'body' => $notif->body,
        ]);

        if (empty($msg->sid)) {
            throw new \Exception('Twilio send failed.');
        }
    }

    /**
     * Check for dead-letter notifications older than 24 hours and alert admin.
     */
    private static function check_dead_letters(): void
    {
        global $wpdb;

        $old = $wpdb->get_results(
            "SELECT * FROM {$wpdb->prefix}nexus_notifications
             WHERE status = 'DEAD_LETTER'
             AND created_at < DATE_SUB(NOW(), INTERVAL 24 HOUR)
             AND notified_admin = 0
             LIMIT 10"
        );

        foreach ($old as $dl) {
            wp_mail(
                get_option('admin_email'),
                __('Nexus Bridge: Dead-lettered notifications require review', 'nexus-bridge'),
                sprintf(
                    "Notification ID %d (order %d, event %s) has been failing for 24+ hours.\n\n" .
                    "Last error: %s\n\n" .
                    "Customer: %s\n\n" .
                    "Action: Review logs and manually investigate.",
                    (int) $dl->id,
                    (int) $dl->order_id,
                    esc_html($dl->event_type),
                    esc_html($dl->last_error),
                    esc_html($dl->recipient)
                )
            );

            $wpdb->update(
                "{$wpdb->prefix}nexus_notifications",
                ['notified_admin' => 1],
                ['id' => $dl->id],
                ['%d'],
                ['%d']
            );
        }
    }

    /**
     * Get notification template for a given type and status.
     *
     * @param string               $type   'return' or 'ticket'.
     * @param string               $status The status.
     * @param array<string,mixed>  $data   Context data.
     * @return array<string,string> Template with subject, body, html, sms.
     */
    private static function get_template(string $type, string $status, array $data = []): array
    {
        if ($type === 'return') {
            switch ($status) {
                case 'APPROVED':
                    return [
                        'subject' => __('Your return has been approved', 'nexus-bridge'),
                        'body'    => sprintf(
                            /* translators: %s: return ID */
                            __('Your return request #%s has been approved. A pickup label is on its way to your email.', 'nexus-bridge'),
                            $data['return_id'] ?? ''
                        ),
                        'html'    => sprintf(
                            '<p>%s</p><p><a href="%s">%s</a></p>',
                            esc_html(sprintf(
                                __('Your return request #%s has been approved.', 'nexus-bridge'),
                                $data['return_id'] ?? ''
                            )),
                            esc_url(get_home_url() . '/my-account/orders/'),
                            esc_html__('View return details and track pickup', 'nexus-bridge')
                        ),
                        'sms'     => __('Your return is approved. Check email for pickup label.', 'nexus-bridge'),
                    ];

                case 'REFUNDED':
                    return [
                        'subject' => __('Your refund has been processed', 'nexus-bridge'),
                        'body'    => sprintf(
                            /* translators: 1: return ID, 2: refund amount */
                            __('Your return #%1$s has been completed. Refund of %2$s will appear in 3-5 business days.', 'nexus-bridge'),
                            $data['return_id'] ?? '',
                            wc_price((float) ($data['refund_amount'] ?? 0))
                        ),
                        'html'    => sprintf(
                            '<p>%s</p><p><strong>%s</strong> %s</p><p>%s</p>',
                            esc_html(sprintf(
                                __('Your return #%s has been completed.', 'nexus-bridge'),
                                $data['return_id'] ?? ''
                            )),
                            esc_html__('Refund amount:', 'nexus-bridge'),
                            esc_html(wc_price((float) ($data['refund_amount'] ?? 0))),
                            esc_html__('This should appear in your account within 3-5 business days.', 'nexus-bridge')
                        ),
                        'sms'     => __('Your refund has been processed.', 'nexus-bridge'),
                    ];

                case 'REJECTED':
                    return [
                        'subject' => __('Your return request was not approved', 'nexus-bridge'),
                        'body'    => sprintf(
                            /* translators: %s: return ID */
                            __('Your return request #%s was not approved. You may appeal this decision from your order page.', 'nexus-bridge'),
                            $data['return_id'] ?? ''
                        ),
                        'html'    => sprintf(
                            '<p>%s</p><p>%s</p>',
                            esc_html(sprintf(
                                __('Your return request #%s was not approved.', 'nexus-bridge'),
                                $data['return_id'] ?? ''
                            )),
                            esc_html__('You may appeal this decision from your order page.', 'nexus-bridge')
                        ),
                        'sms'     => __('Your return was not approved.', 'nexus-bridge'),
                    ];
            }
        }

        return [
            'subject' => __('Update', 'nexus-bridge'),
            'body'    => __('Your request has been updated.', 'nexus-bridge'),
            'html'    => '<p>' . esc_html__('Your request has been updated.', 'nexus-bridge') . '</p>',
            'sms'     => '',
        ];
    }
}
