<?php
/**
 * HMAC-SHA256 request signer / verifier.
 *
 * Signing scheme (both outbound and inbound):
 *
 *   canonical = METHOD + "\n" +
 *               PATH  + "\n" +
 *               TIMESTAMP + "\n" +
 *               NONCE + "\n" +
 *               sha256(BODY)
 *   signature = hex( hmac_sha256(canonical, secret) )
 *
 * Headers emitted / expected:
 *   X-Nexus-Tenant-Id
 *   X-Nexus-Timestamp   (unix seconds)
 *   X-Nexus-Nonce       (random 16 bytes hex)
 *   X-Nexus-Signature   (hex digest)
 *
 * Replay protection: timestamp must be within +/- MAX_SKEW seconds of now.
 * Nonces are cached in a transient for MAX_SKEW seconds to reject replays.
 *
 * @package Nexus\Bridge
 */

declare(strict_types=1);

namespace Nexus\Bridge;

use WP_REST_Request;

defined('ABSPATH') || exit;

final class Signer
{
    public const MAX_SKEW_SECONDS = 300; // 5 minutes

    /**
     * Produce the signed-request headers for an outbound call.
     *
     * @return array<string,string>
     */
    public static function sign_request(
        string $method,
        string $path,
        string $body,
        string $secret,
        string $tenant_id = ''
    ): array {
        $timestamp = (string) time();
        $nonce     = bin2hex(random_bytes(8));
        $canonical = self::canonical_string($method, $path, $timestamp, $nonce, $body);
        $sig       = hash_hmac('sha256', $canonical, $secret);

        $headers = [
            'X-Nexus-Timestamp' => $timestamp,
            'X-Nexus-Nonce'     => $nonce,
            'X-Nexus-Signature' => $sig,
            'Content-Type'      => 'application/json',
            'Accept'            => 'application/json',
            'User-Agent'        => 'NexusBridge/' . NEXUS_BRIDGE_VERSION . ' (WordPress/' . get_bloginfo('version') . ')',
        ];

        if ($tenant_id !== '') {
            $headers['X-Nexus-Tenant-Id'] = $tenant_id;
        }
        $bridge_token = Credentials::get('bridge_token');
        if ($bridge_token !== '') {
            $headers['Authorization'] = 'Bearer ' . $bridge_token;
        }
        return $headers;
    }

    /**
     * REST API permission_callback. Returns true on valid signature,
     * false (or WP_Error) otherwise so WP sends a 401.
     *
     * @return bool|\WP_Error
     */
    public static function verify_request_signature(WP_REST_Request $request)
    {
        $secret = Credentials::get('webhook_secret');
        if ($secret === '') {
            return new \WP_Error('nexus_bridge_no_secret', 'Webhook secret is not configured.', ['status' => 503]);
        }

        $timestamp = (string) $request->get_header('x-nexus-timestamp');
        $nonce     = (string) $request->get_header('x-nexus-nonce');
        $provided  = (string) $request->get_header('x-nexus-signature');

        if ($timestamp === '' || $nonce === '' || $provided === '') {
            return new \WP_Error('nexus_bridge_missing_sig', 'Missing signature headers.', ['status' => 401]);
        }

        // Skew check
        $delta = abs(time() - (int) $timestamp);
        if ($delta > self::MAX_SKEW_SECONDS) {
            return new \WP_Error('nexus_bridge_stale', 'Timestamp skew too large.', ['status' => 401]);
        }

        // Replay check
        $nonce_key = 'nexus_bridge_nonce_' . md5($nonce);
        if (get_transient($nonce_key) !== false) {
            return new \WP_Error('nexus_bridge_replay', 'Nonce already used.', ['status' => 401]);
        }
        set_transient($nonce_key, 1, self::MAX_SKEW_SECONDS);

        // Build canonical
        $method = strtoupper($request->get_method());
        $path   = (string) $request->get_route(); // e.g. /nexus-bridge/v1/events
        // Normalize to the full REST path we signed server-side.
        $path   = '/wp-json' . $path;
        $body   = (string) $request->get_body();

        $canonical = self::canonical_string($method, $path, $timestamp, $nonce, $body);
        $expected  = hash_hmac('sha256', $canonical, $secret);

        if (!hash_equals($expected, $provided)) {
            return new \WP_Error('nexus_bridge_bad_sig', 'Signature mismatch.', ['status' => 401]);
        }
        return true;
    }

    private static function canonical_string(
        string $method,
        string $path,
        string $timestamp,
        string $nonce,
        string $body
    ): string {
        $body_hash = hash('sha256', $body);
        return strtoupper($method) . "\n" . $path . "\n" . $timestamp . "\n" . $nonce . "\n" . $body_hash;
    }
}
