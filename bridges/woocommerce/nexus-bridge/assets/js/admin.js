/**
 * Nexus Bridge — admin UI.
 */
(function ($) {
    'use strict';

    $(document).on('click', '#nexus-bridge-probe', function (e) {
        e.preventDefault();
        var $btn    = $(this);
        var $result = $('#nexus-bridge-probe-result');
        $btn.prop('disabled', true);
        $result.text(' — checking...');

        $.ajax({
            url: ajaxurl,
            type: 'POST',
            data: {
                action: 'nexus_bridge_probe',
                nonce:  (window.NexusBridgeAdmin && window.NexusBridgeAdmin.nonce) || ''
            },
            dataType: 'json'
        }).done(function (resp) {
            if (resp && resp.success) {
                $result.text(' — ' + (resp.data.ok ? 'OK' : 'FAIL') + ' (' + resp.data.status + ')');
            } else {
                $result.text(' — error');
            }
        }).fail(function () {
            $result.text(' — network error');
        }).always(function () {
            $btn.prop('disabled', false);
        });
    });
})(jQuery);
