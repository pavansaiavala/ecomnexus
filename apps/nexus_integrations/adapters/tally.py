import logging
import xml.etree.ElementTree as ET

import requests

from .base import BaseIntegrationAdapter

logger = logging.getLogger('nexus.integrations.tally')


def _build_voucher_xml(order_data: dict) -> str:
    """Build a Tally XML envelope for a sales voucher import."""
    voucher_date = order_data.get('date', '')
    party_name = order_data.get('party_name', '')
    narration = order_data.get('narration', '')
    amount = order_data.get('amount', 0)
    ledger = order_data.get('ledger', 'Sales')

    xml = (
        '<ENVELOPE>'
        '<HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>'
        '<BODY><IMPORTDATA>'
        '<REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME></REQUESTDESC>'
        '<REQUESTDATA><TALLYMESSAGE xmlns:UDF="TallyUDF">'
        f'<VOUCHER VCHTYPE="Sales" ACTION="Create">'
        f'<DATE>{voucher_date}</DATE>'
        f'<PARTYLEDGERNAME>{party_name}</PARTYLEDGERNAME>'
        f'<VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>'
        f'<NARRATION>{narration}</NARRATION>'
        f'<ALLLEDGERENTRIES.LIST>'
        f'<LEDGERNAME>{ledger}</LEDGERNAME>'
        f'<AMOUNT>{-amount}</AMOUNT>'
        f'</ALLLEDGERENTRIES.LIST>'
        f'<ALLLEDGERENTRIES.LIST>'
        f'<LEDGERNAME>{party_name}</LEDGERNAME>'
        f'<AMOUNT>{amount}</AMOUNT>'
        f'</ALLLEDGERENTRIES.LIST>'
        '</VOUCHER>'
        '</TALLYMESSAGE></REQUESTDATA>'
        '</IMPORTDATA></BODY>'
        '</ENVELOPE>'
    )
    return xml


class TallyAdapter(BaseIntegrationAdapter):
    """Adapter for Tally ERP integration via Tally XML Gateway."""

    def health_check(self) -> dict:
        return {'status': 'ok', 'adapter': 'tally'}

    def push_voucher(self, order_data: dict) -> dict:
        """
        Build a Tally XML sales voucher and POST it to the Tally gateway.
        Returns a response dict with status information.
        """
        tally_url = self.config.get('tally_url', 'http://localhost:9000')
        xml_body = _build_voucher_xml(order_data)

        try:
            resp = requests.post(
                tally_url,
                data=xml_body.encode('utf-8'),
                headers={'Content-Type': 'text/xml; charset=utf-8'},
                timeout=self.config.get('timeout_seconds', 30),
            )
            resp.raise_for_status()
            return {
                'status': 'success',
                'http_status': resp.status_code,
                'body': resp.text,
            }
        except requests.RequestException as exc:
            logger.error('Tally push_voucher failed', exc_info=exc)
            return {
                'status': 'error',
                'error': str(exc),
            }

    def pull_ledgers(self) -> list:
        """
        GET ledger list from Tally gateway.
        Returns a list of ledger dicts.
        """
        tally_url = self.config.get('tally_url', 'http://localhost:9000')
        request_xml = (
            '<ENVELOPE>'
            '<HEADER><TALLYREQUEST>Export Data</TALLYREQUEST></HEADER>'
            '<BODY><EXPORTDATA>'
            '<REQUESTDESC><REPORTNAME>List of Accounts</REPORTNAME></REQUESTDESC>'
            '</EXPORTDATA></BODY>'
            '</ENVELOPE>'
        )

        try:
            resp = requests.get(
                tally_url,
                data=request_xml.encode('utf-8'),
                headers={'Content-Type': 'text/xml; charset=utf-8'},
                timeout=self.config.get('timeout_seconds', 30),
            )
            resp.raise_for_status()
            ledgers = []
            try:
                root = ET.fromstring(resp.text)
                for ledger_el in root.iter('LEDGER'):
                    name = ledger_el.get('NAME', ledger_el.findtext('NAME', ''))
                    ledgers.append({'name': name})
            except ET.ParseError:
                ledgers = [{'raw': resp.text}]
            return ledgers
        except requests.RequestException as exc:
            logger.error('Tally pull_ledgers failed', exc_info=exc)
            return [{'status': 'error', 'error': str(exc)}]
