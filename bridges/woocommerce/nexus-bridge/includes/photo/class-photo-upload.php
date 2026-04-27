<?php
/**
 * Photo Upload Handler
 *
 * Generates presigned S3 URLs for client-side uploads and tracks photo
 * references on the order. Per v2.2 patch, enforces virus scanning via
 * DynamoDB scan-status polling.
 *
 * @package Nexus\Bridge\Photo
 * @since   2.1.0
 * @since   2.2.0 Added virus scan enforcement via DynamoDB.
 */

declare(strict_types=1);

namespace Nexus\Bridge\Photo;

defined('ABSPATH') || exit;

/**
 * Photo upload manager.
 */
final class PhotoUpload
{
    const S3_BUCKET      = 'nexus-customer-returns';
    const MAX_FILE_SIZE  = 10 * 1024 * 1024; // 10MB.
    const ALLOWED_TYPES  = ['image/jpeg', 'image/png', 'image/webp'];
    const MAX_PHOTOS     = 5;

    /**
     * Get presigned S3 URLs for direct client upload.
     *
     * @param int $order_id WC order ID.
     * @param int $count    Number of URLs to generate (max 5).
     * @return array<int,array<string,mixed>> List of upload URL data.
     */
    public static function get_presigned_urls(int $order_id, int $count = 5): array
    {
        $order = wc_get_order($order_id);
        if (!$order) {
            return [];
        }

        $count = min($count, self::MAX_PHOTOS);

        // AWS SDK is required for presigned URLs.
        if (!class_exists('Aws\S3\S3Client')) {
            return [];
        }

        try {
            $s3Client = new \Aws\S3\S3Client([
                'version'     => 'latest',
                'region'      => 'us-east-1',
                'credentials' => [
                    'key'    => getenv('AWS_ACCESS_KEY') ?: '',
                    'secret' => getenv('AWS_SECRET_KEY') ?: '',
                ],
            ]);
        } catch (\Exception $e) {
            return [];
        }

        $urls = [];
        for ($i = 0; $i < $count; $i++) {
            $photo_id = uniqid('photo_', true);
            $key = "returns/{$order_id}/{$photo_id}.jpg";

            try {
                $cmd = $s3Client->getCommand('PutObject', [
                    'Bucket' => self::S3_BUCKET,
                    'Key'    => $key,
                ]);

                $request = $s3Client->createPresignedRequest($cmd, '+20 minutes');
                $presigned_url = (string) $request->getUri();

                self::store_photo_reference($order_id, $photo_id, $key);

                $urls[] = [
                    'photo_id'      => $photo_id,
                    'url'           => $presigned_url,
                    'max_size'      => self::MAX_FILE_SIZE,
                    'allowed_types' => self::ALLOWED_TYPES,
                ];
            } catch (\Exception $e) {
                continue;
            }
        }

        return $urls;
    }

    /**
     * Store a photo reference on the order.
     *
     * @param int    $order_id WC order ID.
     * @param string $photo_id Unique photo ID.
     * @param string $s3_key   S3 object key.
     */
    public static function store_photo_reference(int $order_id, string $photo_id, string $s3_key): void
    {
        $order = wc_get_order($order_id);
        if (!$order) {
            return;
        }

        $photos = $order->get_meta('_nexus_return_photo_refs');
        if (!is_array($photos)) {
            $photos = [];
        }

        $photos[] = [
            'photo_id'   => $photo_id,
            's3_key'     => $s3_key,
            'status'     => 'PENDING',
            'scan_status'=> 'PENDING',
            'created_at' => current_time('mysql', true),
        ];

        $order->update_meta_data('_nexus_return_photo_refs', $photos);
        $order->save();
    }

    /**
     * Mark photos as ready, enforcing virus scan status per v2.2 patch.
     *
     * @param int             $order_id  WC order ID.
     * @param array<int,string> $photo_ids List of photo IDs.
     */
    public static function mark_photos_ready(int $order_id, array $photo_ids): void
    {
        $order = wc_get_order($order_id);
        if (!$order) {
            return;
        }

        $photos = $order->get_meta('_nexus_return_photo_refs');
        if (!is_array($photos)) {
            $photos = [];
        }

        foreach ($photos as &$photo) {
            if (!in_array($photo['photo_id'] ?? '', $photo_ids, true)) {
                continue;
            }

            // Enforce scan status before marking READY.
            $scan_status = self::get_scan_status($photo['photo_id']);

            if ($scan_status === 'CLEAN') {
                $photo['status']      = 'READY';
                $photo['scan_status'] = 'CLEAN';
            } elseif ($scan_status === 'INFECTED') {
                $photo['status']      = 'REJECTED';
                $photo['scan_status'] = 'INFECTED';

                wc_add_notice(
                    sprintf(
                        /* translators: %s: photo ID */
                        __('Photo %s could not be accepted due to security policy. Please upload a different image.', 'nexus-bridge'),
                        esc_html($photo['photo_id'])
                    ),
                    'error'
                );
            } elseif ($scan_status === 'FAILED_SCAN') {
                $photo['status']      = 'PENDING';
                $photo['scan_status'] = 'FAILED_SCAN';

                wc_add_notice(
                    __('One or more photos could not be scanned. Please try again.', 'nexus-bridge'),
                    'error'
                );
            } else {
                $photo['status']      = 'PENDING_SCAN';
                $photo['scan_status'] = 'PENDING';

                wc_add_notice(
                    __('Photos are being scanned. Please wait and try again in 30 seconds.', 'nexus-bridge'),
                    'info'
                );
            }
        }

        $order->update_meta_data('_nexus_return_photo_refs', $photos);
        $order->save();
    }

    /**
     * Get the scan status for a photo from DynamoDB.
     *
     * @param string $photo_id Photo ID.
     * @return string 'CLEAN', 'INFECTED', 'FAILED_SCAN', or 'PENDING'.
     */
    public static function get_scan_status(string $photo_id): string
    {
        if (!class_exists('Aws\DynamoDb\DynamoDbClient')) {
            // AWS SDK unavailable — assume pending (conservative).
            return 'PENDING';
        }

        try {
            $client = new \Aws\DynamoDb\DynamoDbClient([
                'version'     => 'latest',
                'region'      => 'us-east-1',
                'credentials' => [
                    'key'    => getenv('AWS_ACCESS_KEY') ?: '',
                    'secret' => getenv('AWS_SECRET_KEY') ?: '',
                ],
            ]);

            $result = $client->getItem([
                'TableName' => 'nexus-photo-scans',
                'Key'       => [
                    'photo_id' => ['S' => $photo_id],
                ],
            ]);

            if (isset($result['Item']['status']['S'])) {
                return $result['Item']['status']['S'];
            }
        } catch (\Exception $e) {
            error_log("Nexus Bridge DynamoDB error: {$e->getMessage()}");
        }

        return 'PENDING';
    }
}
