<?php
/**
 * Credentials storage — reads/writes the tenant_id, bridge_token, webhook_secret
 * and widget_token into `wp_options`, with AUTH_KEY-based light obfuscation.
 *
 * @package Nexus\Bridge
 */

declare(strict_types=1);

namespace Nexus\Bridge;

defined('ABSPATH') || exit;

final class Credentials
{
    private const OPTION_KEY = 'nexus_bridge_credentials';

    /** @var array<string,string>|null */
    private static ?array $cache = null;

    /**
     * Fetch a single credential. Returns empty string if missing.
     */
    public static function get(string $key, string $default = ''): string
    {
        $creds = self::all();
        return $creds[$key] ?? $default;
    }

    /**
     * Fetch every credential as an associative array.
     *
     * @return array<string,string>
     */
    public static function all(): array
    {
        if (self::$cache !== null) {
            return self::$cache;
        }

        $raw = get_option(self::OPTION_KEY, []);
        if (!is_array($raw)) {
            $raw = [];
        }

        $decoded = [];
        foreach ($raw as $k => $v) {
            $decoded[$k] = is_string($v) ? self::decode($v) : '';
        }
        self::$cache = $decoded;
        return self::$cache;
    }

    /**
     * Update a single credential.
     */
    public static function set(string $key, string $value): void
    {
        $raw = get_option(self::OPTION_KEY, []);
        if (!is_array($raw)) {
            $raw = [];
        }
        $raw[$key] = self::encode($value);
        update_option(self::OPTION_KEY, $raw, false);
        self::$cache = null; // bust cache
    }

    /**
     * Bulk update.
     *
     * @param array<string,string> $values
     */
    public static function set_many(array $values): void
    {
        $raw = get_option(self::OPTION_KEY, []);
        if (!is_array($raw)) {
            $raw = [];
        }
        foreach ($values as $k => $v) {
            $raw[$k] = self::encode((string) $v);
        }
        update_option(self::OPTION_KEY, $raw, false);
        self::$cache = null;
    }

    public static function clear(): void
    {
        delete_option(self::OPTION_KEY);
        self::$cache = null;
    }

    /**
     * Returns true if the bridge is fully credentialled (can talk to Nexus).
     */
    public static function is_connected(): bool
    {
        $c = self::all();
        return !empty($c['tenant_id']) && !empty($c['bridge_token']) && !empty($c['webhook_secret']);
    }

    // -----------------------------------------------------------------------
    // Encoding — light obfuscation with AUTH_KEY. Not a substitute for
    // a secrets manager, but keeps plain tokens out of a DB dump.
    // -----------------------------------------------------------------------

    private static function encode(string $value): string
    {
        if ($value === '') {
            return '';
        }
        $key = self::cipher_key();
        $iv  = random_bytes(16);
        $cipher = openssl_encrypt($value, 'aes-256-cbc', $key, OPENSSL_RAW_DATA, $iv);
        if ($cipher === false) {
            // Last resort: store plain so we don't permanently lose data.
            return 'plain:' . base64_encode($value);
        }
        return 'enc:' . base64_encode($iv . $cipher);
    }

    private static function decode(string $stored): string
    {
        if ($stored === '') {
            return '';
        }
        if (str_starts_with($stored, 'plain:')) {
            return (string) base64_decode(substr($stored, 6), true);
        }
        if (str_starts_with($stored, 'enc:')) {
            $raw = base64_decode(substr($stored, 4), true);
            if ($raw === false || strlen($raw) < 17) {
                return '';
            }
            $iv     = substr($raw, 0, 16);
            $cipher = substr($raw, 16);
            $plain  = openssl_decrypt($cipher, 'aes-256-cbc', self::cipher_key(), OPENSSL_RAW_DATA, $iv);
            return $plain === false ? '' : $plain;
        }
        // Legacy / untagged — assume plain.
        return $stored;
    }

    private static function cipher_key(): string
    {
        $seed = defined('AUTH_KEY') && AUTH_KEY ? AUTH_KEY : ABSPATH;
        return hash('sha256', 'nexus-bridge|' . $seed, true);
    }
}
