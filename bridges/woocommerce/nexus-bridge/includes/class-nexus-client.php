<?php
/**
 * HTTP client for the Nexus API.
 *
 * Responsibilities:
 *   - Build the target URL from Settings::get('api_endpoint')
 *   - Auto-sign every request (HMAC via Signer)
 *   - Circuit breaker: 5 failures in 60s trips the breaker for 5 min
 *   - Retries with exponential backoff for async calls
 *   - Log every call to the `nexus-bridge` wc_logger channel
 *
 * @package Nexus\Bridge
 */

declare(strict_types=1);

namespace Nexus\Bridge;

defined('ABSPATH') || exit;

final class NexusClient
{
    public const BREAKER_TRANSIENT = 'nexus_bridge_circuit_breaker';
    public const BREAKER_WINDOW_SEC = 60;
    public const BREAKER_THRESHOLD  = 5;
    public const BREAKER_COOLDOWN   = 300; // 5 min

    public const DEFAULT_TIMEOUT_MS = 5000;

    /**
     * Synchronous call. Returns a NexusResponse.
     *
     * @param array<string,mixed>|null $body
     */
    public function call_sync(
        string $method,
        string $path,
        ?array $body = null,
        int $timeout_ms = self::DEFAULT_TIMEOUT_MS
    ): NexusResponse {
        if ($this->is_breaker_tripped()) {
            $this->log('warn', 'Circuit breaker is open; skipping call', ['path' => $path]);
            return NexusResponse::from_local_error('circuit_open', 503);
        }

        $result = $this->do_request($method, $path, $body, $timeout_ms);

        if ($result->failed()) {
            $this->record_failure();
        } else {
            $this->reset_failures();
        }
        return $result;
    }

    /**
     * Asynchronous call — defers to Action Scheduler. The actual HTTP
     * request runs in the background worker, with 3 retries + backoff.
     *
     * @param array<string,mixed>|null $body
     */
    public function call_async(string $method, string $path, ?array $body = null): bool
    {
        if (!function_exists('as_enqueue_async_action')) {
            // Action Scheduler not available — fall back to synchronous best-effort.
            $this->log('warn', 'Action Scheduler missing; running sync fallback', ['path' => $path]);
            $this->call_sync($method, $path, $body);
            return true;
        }

        as_enqueue_async_action(
            'nexus_bridge_dispatch_async',
            [
                'method'  => $method,
                'path'    => $path,
                'body'    => $body,
                'attempt' => 1,
            ],
            'nexus-bridge'
        );
        return true;
    }

    /**
     * Handler for 'nexus_bridge_dispatch_async' — registered by OrderSync / etc.
     *
     * @param array<string,mixed> $args
     */
    public static function handle_async_dispatch(array $args): void
    {
        $method  = (string) ($args['method']  ?? 'POST');
        $path    = (string) ($args['path']    ?? '');
        $body    = $args['body']    ?? null;
        $attempt = (int)    ($args['attempt'] ?? 1);

        if ($path === '') {
            return;
        }

        $client = new self();
        $response = $client->do_request($method, $path, is_array($body) ? $body : null, 10_000);

        if ($response->failed() && $attempt < 3) {
            $next_attempt = $attempt + 1;
            $delay = (int) pow(2, $attempt) * 5; // 10s, 20s
            as_schedule_single_action(
                time() + $delay,
                'nexus_bridge_dispatch_async',
                [[
                    'method'  => $method,
                    'path'    => $path,
                    'body'    => $body,
                    'attempt' => $next_attempt,
                ]],
                'nexus-bridge'
            );
            $client->record_failure();
            return;
        }

        if ($response->failed()) {
            $client->record_failure();
            $client->log('error', 'Async dispatch exhausted retries', [
                'path' => $path,
                'code' => $response->status_code,
                'err'  => $response->error_message,
            ]);
        } else {
            $client->reset_failures();
        }
    }

    // -----------------------------------------------------------------------
    // Internal
    // -----------------------------------------------------------------------

    /**
     * @param array<string,mixed>|null $body
     */
    private function do_request(
        string $method,
        string $path,
        ?array $body,
        int $timeout_ms
    ): NexusResponse {
        $endpoint = rtrim((string) Settings::get('api_endpoint'), '/');
        $url      = $endpoint . '/' . ltrim($path, '/');

        $body_str = $body === null ? '' : (string) wp_json_encode($body);
        $secret   = Credentials::get('bridge_token'); // we sign outbound with the bridge token as the shared secret
        $tenant   = Credentials::get('tenant_id');

        if ($secret === '' || $tenant === '') {
            $this->log('error', 'Missing credentials for outbound call', ['path' => $path]);
            return NexusResponse::from_local_error('missing_credentials', 503);
        }

        $headers = Signer::sign_request($method, $path, $body_str, $secret, $tenant);

        $args = [
            'method'      => strtoupper($method),
            'timeout'     => max(1, (int) ceil($timeout_ms / 1000)),
            'redirection' => 2,
            'blocking'    => true,
            'headers'     => $headers,
            'body'        => $body_str,
            'data_format' => 'body',
            'sslverify'   => true,
        ];

        $t0 = microtime(true);
        $raw = wp_remote_request($url, $args);
        $elapsed_ms = (int) round((microtime(true) - $t0) * 1000);

        if (is_wp_error($raw)) {
            $this->log('error', 'Transport error', [
                'path' => $path, 'elapsed_ms' => $elapsed_ms, 'err' => $raw->get_error_message(),
            ]);
            return NexusResponse::from_local_error($raw->get_error_message(), 0);
        }

        $status = (int) wp_remote_retrieve_response_code($raw);
        $raw_body = (string) wp_remote_retrieve_body($raw);
        $parsed = $raw_body === '' ? null : json_decode($raw_body, true);

        $this->log(
            $status >= 200 && $status < 300 ? 'info' : 'warn',
            sprintf('API %s %s -> %d (%dms)', strtoupper($method), $path, $status, $elapsed_ms)
        );

        return new NexusResponse($status, is_array($parsed) ? $parsed : [], $status >= 400 ? $raw_body : '');
    }

    // -----------------------------------------------------------------------
    // Circuit breaker
    // -----------------------------------------------------------------------

    public function is_breaker_tripped(): bool
    {
        $state = get_transient(self::BREAKER_TRANSIENT);
        return is_array($state) && !empty($state['tripped_until']) && $state['tripped_until'] > time();
    }

    private function record_failure(): void
    {
        $state = get_transient(self::BREAKER_TRANSIENT);
        if (!is_array($state)) {
            $state = ['failures' => [], 'tripped_until' => 0];
        }

        $now = time();
        $state['failures'][] = $now;
        // Evict anything older than the window.
        $state['failures'] = array_values(array_filter(
            $state['failures'],
            static fn($t) => ($now - (int) $t) <= self::BREAKER_WINDOW_SEC
        ));

        if (count($state['failures']) >= self::BREAKER_THRESHOLD) {
            $state['tripped_until'] = $now + self::BREAKER_COOLDOWN;
            $this->log('error', 'Circuit breaker TRIPPED', ['until' => $state['tripped_until']]);
        }
        set_transient(self::BREAKER_TRANSIENT, $state, self::BREAKER_WINDOW_SEC + self::BREAKER_COOLDOWN);
    }

    private function reset_failures(): void
    {
        $state = get_transient(self::BREAKER_TRANSIENT);
        if (is_array($state) && !empty($state['failures'])) {
            delete_transient(self::BREAKER_TRANSIENT);
        }
    }

    // -----------------------------------------------------------------------
    // Logging
    // -----------------------------------------------------------------------

    /**
     * @param array<string,mixed> $context
     */
    private function log(string $level, string $message, array $context = []): void
    {
        if (!function_exists('wc_get_logger')) {
            return;
        }
        $logger = wc_get_logger();
        if ($context) {
            $message .= ' ' . wp_json_encode($context);
        }
        $logger->log($level, $message, ['source' => 'nexus-bridge']);
    }
}
