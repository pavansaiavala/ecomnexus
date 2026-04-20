/**
 * Nexus Bridge — behavioral tracker.
 *
 * Collects page views, scroll depth, product views, add-to-cart, and
 * checkout field interactions (typed vs pasted signal is Nexus's
 * unique edge over the Shopify sandbox) and fires them at the Nexus
 * collect endpoint using fetch + keepalive so the request survives
 * page unload.
 *
 * Config comes from `window.NexusTracker` set by wp_localize_script.
 */
(function ($, cfg) {
    'use strict';

    if (!cfg || !cfg.tracking_key) {
        return;
    }

    var ENDPOINT = cfg.api_endpoint + '/api/v1/bridges/tracking/collect/';
    var sessionId = readOrMintSession();
    var pageLoadAt = Date.now();
    var maxScrollPct = 0;

    // ---------------------------------------------------------------------
    // Emit
    // ---------------------------------------------------------------------
    function emit(type, data) {
        var payload = {
            tenant_id: cfg.tenant_id,
            tracking_key: cfg.tracking_key,
            session_id: sessionId,
            user: cfg.user || null,
            url: location.href,
            referrer: document.referrer || '',
            wc_flags: cfg.wc_flags || {},
            ts: new Date().toISOString(),
            event_type: type,
            data: data || {}
        };

        try {
            fetch(ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                keepalive: true,
                mode: 'cors',
                credentials: 'omit'
            }).catch(function () { /* fire-and-forget */ });
        } catch (e) {
            // ignore
        }
    }

    // ---------------------------------------------------------------------
    // Session helper
    // ---------------------------------------------------------------------
    function readOrMintSession() {
        try {
            var k = 'nexus_sid';
            var v = sessionStorage.getItem(k);
            if (!v) {
                v = 'sid_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
                sessionStorage.setItem(k, v);
            }
            return v;
        } catch (e) {
            return 'sid_' + Date.now().toString(36);
        }
    }

    // ---------------------------------------------------------------------
    // Page view + unload time-on-page
    // ---------------------------------------------------------------------
    emit('page_view', {
        title: document.title
    });

    window.addEventListener('beforeunload', function () {
        emit('page_unload', {
            dwell_ms: Date.now() - pageLoadAt,
            max_scroll_pct: maxScrollPct
        });
    });

    // ---------------------------------------------------------------------
    // Scroll depth
    // ---------------------------------------------------------------------
    window.addEventListener('scroll', throttle(function () {
        var doc = document.documentElement;
        var total = doc.scrollHeight - doc.clientHeight;
        if (total <= 0) return;
        var pct = Math.min(100, Math.round((doc.scrollTop / total) * 100));
        if (pct > maxScrollPct) {
            maxScrollPct = pct;
            if ([25, 50, 75, 100].indexOf(pct) !== -1) {
                emit('scroll_depth', { pct: pct });
            }
        }
    }, 500), { passive: true });

    // ---------------------------------------------------------------------
    // Product view — detect via body class woocommerce single-product
    // ---------------------------------------------------------------------
    if (cfg.wc_flags && cfg.wc_flags.is_product) {
        var productEl = document.querySelector('form.cart [name=add-to-cart]');
        emit('product_view', {
            product_id: productEl ? productEl.value : null,
            url: location.href
        });
    }

    // ---------------------------------------------------------------------
    // Add-to-cart
    // ---------------------------------------------------------------------
    $(document.body).on('added_to_cart', function (e, fragments, cart_hash, $button) {
        emit('add_to_cart', {
            product_id: $button ? $button.data('product_id') : null,
            variation_id: $button ? $button.data('variation_id') : null,
            quantity: $button ? $button.data('quantity') : null,
            cart_hash: cart_hash
        });
    });

    $(document.body).on('removed_from_cart', function () {
        emit('remove_from_cart', {});
    });

    // ---------------------------------------------------------------------
    // Checkout field typed-vs-pasted — the signature heuristic
    // ---------------------------------------------------------------------
    if (cfg.wc_flags && cfg.wc_flags.is_checkout) {
        var fieldStats = {};

        function statsFor(name) {
            if (!fieldStats[name]) {
                fieldStats[name] = { typed: 0, pasted: 0, autofill: 0, chars: 0 };
            }
            return fieldStats[name];
        }

        $(document).on('paste', 'input, textarea', function (e) {
            var name = e.target.name || e.target.id || 'unknown';
            statsFor(name).pasted += 1;
        });

        $(document).on('keypress', 'input, textarea', function (e) {
            var name = e.target.name || e.target.id || 'unknown';
            statsFor(name).typed += 1;
        });

        // Autofill detection — input event with no keypress in last 50ms
        var lastKeyAt = {};
        $(document).on('keydown', 'input, textarea', function (e) {
            lastKeyAt[e.target.name || e.target.id] = Date.now();
        });
        $(document).on('input', 'input, textarea', function (e) {
            var key = e.target.name || e.target.id || 'unknown';
            var last = lastKeyAt[key] || 0;
            if ((Date.now() - last) > 120 && e.target.value.length > 3) {
                statsFor(key).autofill += 1;
            }
        });

        $(document).on('submit', 'form.checkout', function () {
            emit('checkout_submit', { field_stats: fieldStats });
        });

        $(document).on('blur', 'input, textarea', function (e) {
            var name = e.target.name || e.target.id;
            if (!name) return;
            var s = statsFor(name);
            s.chars = (e.target.value || '').length;
        });
    }

    // ---------------------------------------------------------------------
    // Utils
    // ---------------------------------------------------------------------
    function throttle(fn, wait) {
        var last = 0;
        var t = null;
        return function () {
            var args = arguments, self = this;
            var now = Date.now();
            if (now - last >= wait) {
                last = now;
                fn.apply(self, args);
            } else {
                clearTimeout(t);
                t = setTimeout(function () {
                    last = Date.now();
                    fn.apply(self, args);
                }, wait - (now - last));
            }
        };
    }
})(jQuery, window.NexusTracker || null);
