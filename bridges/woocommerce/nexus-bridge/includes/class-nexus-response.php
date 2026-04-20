<?php
/**
 * Value object wrapping a response from the Nexus API.
 *
 * @package Nexus\Bridge
 */

declare(strict_types=1);

namespace Nexus\Bridge;

defined('ABSPATH') || exit;

final class NexusResponse
{
    /**
     * @param array<string,mixed> $data
     */
    public function __construct(
        public readonly int $status_code,
        public readonly array $data = [],
        public readonly string $error_message = ''
    ) {}

    public function ok(): bool
    {
        return $this->status_code >= 200 && $this->status_code < 300;
    }

    public function failed(): bool
    {
        return !$this->ok();
    }

    /**
     * @param string $key
     * @param mixed  $default
     * @return mixed
     */
    public function get(string $key, $default = null)
    {
        return $this->data[$key] ?? $default;
    }

    /** Syntactic sugar to match the addendum's $response->data usage. */
    public function __get(string $name)
    {
        if ($name === 'data') {
            return $this->data;
        }
        return null;
    }

    public static function from_local_error(string $message, int $code = 0): self
    {
        return new self($code, [], $message);
    }
}
