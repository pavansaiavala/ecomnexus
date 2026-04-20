/**
 * Nexus Bridge — hooks into the WC order page for small UX additions
 * beyond the return button (e.g. "Need help?" → deep-links into support widget).
 */
(function ($) {
    'use strict';

    $(document).on('click', '.nexus-support-trigger', function (e) {
        e.preventDefault();
        var ctx = {
            context: $(this).data('context') || 'order',
            order_id: $(this).data('order-id') || null,
            nexus_order_id: $(this).data('nexus-order-id') || null
        };
        if (window.NexusSupportWidget && typeof window.NexusSupportWidget.open === 'function') {
            window.NexusSupportWidget.open(ctx);
        } else {
            // Widget not loaded yet — queue
            window.__nexusSupportPendingOpen = ctx;
            document.addEventListener('nexus-support-ready', function () {
                if (window.NexusSupportWidget) {
                    window.NexusSupportWidget.open(window.__nexusSupportPendingOpen);
                }
            });
        }
    });
})(jQuery);
