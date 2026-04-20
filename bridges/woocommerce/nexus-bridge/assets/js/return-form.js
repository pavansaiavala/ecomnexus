/**
 * Nexus Bridge — return request modal.
 *
 * Rendered on the customer's View Order page when ReturnIntent::render_return_button
 * has emitted a `.nexus-request-return-btn` + `.nexus-return-form-mount`.
 */
(function ($, cfg) {
    'use strict';
    if (!cfg) return;

    $(document).on('click', '.nexus-request-return-btn', function (e) {
        e.preventDefault();
        var orderId = $(this).data('order-id');
        var $mount  = $('.nexus-return-form-mount[data-order-id="' + orderId + '"]');

        if (cfg.mode === 'iframe') {
            openIframe($mount, orderId);
        } else {
            openModal($mount, orderId);
        }
    });

    function openIframe($mount, orderId) {
        var iframeSrc = 'https://app.ecomnexus.com/embed/return-form?order=' + encodeURIComponent(orderId);
        $mount.html(
            '<div class="nexus-return-iframe-wrap">' +
            '  <iframe src="' + iframeSrc + '" frameborder="0"></iframe>' +
            '</div>'
        );
    }

    function openModal($mount, orderId) {
        var html =
            '<div class="nexus-return-modal" role="dialog" aria-modal="true">' +
            '  <div class="nexus-return-modal-box">' +
            '    <h3>' + t('Request a return') + '</h3>' +
            '    <form class="nexus-return-form">' +
            '      <input type="hidden" name="order_id" value="' + orderId + '" />' +
            '      <label>' + t('Reason') +
            '        <select name="reason_code" required>' +
            '          <option value="">' + t('Select a reason') + '</option>' +
            '          <option value="defective">' + t('Item defective / damaged') + '</option>' +
            '          <option value="wrong_item">' + t('Wrong item received') + '</option>' +
            '          <option value="not_as_described">' + t('Not as described') + '</option>' +
            '          <option value="size_fit">' + t('Size / fit issue') + '</option>' +
            '          <option value="no_longer_needed">' + t('No longer needed') + '</option>' +
            '          <option value="other">' + t('Other') + '</option>' +
            '        </select>' +
            '      </label>' +
            '      <label>' + t('Resolution preference') +
            '        <select name="resolution">' +
            '          <option value="REFUND">' + t('Refund') + '</option>' +
            '          <option value="REPLACEMENT">' + t('Replacement') + '</option>' +
            '          <option value="STORE_CREDIT">' + t('Store credit') + '</option>' +
            '        </select>' +
            '      </label>' +
            '      <label>' + t('Note (optional)') +
            '        <textarea name="note" rows="3"></textarea>' +
            '      </label>' +
            '      <div class="nexus-return-actions">' +
            '        <button type="button" class="button nexus-return-cancel">' + t(cfg.i18n.cancel) + '</button>' +
            '        <button type="submit" class="button button-primary">' + t(cfg.i18n.submit) + '</button>' +
            '      </div>' +
            '      <p class="nexus-return-error" style="display:none;color:#c0392b;"></p>' +
            '    </form>' +
            '  </div>' +
            '</div>';
        $mount.html(html);

        $mount.on('click', '.nexus-return-cancel', function () { $mount.empty(); });
        $mount.on('submit', '.nexus-return-form', function (e) {
            e.preventDefault();
            var $form = $(this);
            var data = {
                action:      'nexus_submit_return_intent',
                nonce:       cfg.nonce,
                order_id:    orderId,
                reason_code: $form.find('[name=reason_code]').val(),
                resolution:  $form.find('[name=resolution]').val(),
                note:        $form.find('[name=note]').val()
            };
            $.ajax({
                url: cfg.ajax_url,
                type: 'POST',
                data: data,
                dataType: 'json'
            }).done(function (resp) {
                if (resp && resp.success) {
                    $mount.html(
                        '<div class="nexus-return-success">' +
                        '  <p>' + t('Your return request has been submitted.') + '</p>' +
                        '  <p>' + t('Status') + ': <strong>' + (resp.data.status || '') + '</strong></p>' +
                        '</div>'
                    );
                } else {
                    showError($mount, (resp && resp.data && resp.data.message) || cfg.i18n.error);
                }
            }).fail(function () {
                showError($mount, cfg.i18n.error);
            });
        });
    }

    function showError($mount, message) {
        $mount.find('.nexus-return-error').text(message).show();
    }

    function t(str) { return str; }  // i18n passthrough; real i18n handled server-side
})(jQuery, window.NexusReturnForm || null);
