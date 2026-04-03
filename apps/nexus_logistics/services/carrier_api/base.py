"""
Base carrier adapter interface.
All carrier adapters must implement these methods.
"""
from abc import ABC, abstractmethod
from typing import Optional


class CarrierAPIError(Exception):
    """Raised when carrier API call fails."""
    pass


class BaseCarrierAdapter(ABC):
    """
    Abstract base class for carrier API adapters.
    """

    def __init__(self, carrier):
        self.carrier = carrier
        self.tenant = carrier.tenant

    @abstractmethod
    def generate_awb(self, shipment) -> dict:
        """
        Generate AWB (tracking number) for shipment.
        Returns dict with awb, label_url, response_data
        """
        pass

    @abstractmethod
    def cancel_shipment(self, awb: str) -> bool:
        """
        Cancel a shipment with the carrier.
        Returns True if successful.
        """
        pass

    @abstractmethod
    def track_shipment(self, awb: str) -> list:
        """
        Get tracking updates for a shipment.
        Returns list of tracking events.
        """
        pass

    @abstractmethod
    def serviceability_check(self, pincode: str, cod: bool = False) -> dict:
        """
        Check if carrier services a pincode.
        Returns dict with serviceable (bool), cod_available (bool), etc.
        """
        pass

    @abstractmethod
    def create_reverse_pickup(self, return_shipment) -> dict:
        """
        Create a reverse pickup (RTO/return).
        Returns dict with awb, label_url, etc.
        """
        pass

    def get_auth_headers(self) -> dict:
        """
        Get authentication headers for API requests.
        Override in subclass if needed.
        """
        return {
            'Authorization': f'Token {self.carrier.api_token or self.carrier.api_key}',
            'Content-Type': 'application/json',
        }

    def format_address(self, address: dict) -> dict:
        """
        Format address dict to carrier-specific format.
        Override in subclass if needed.
        """
        return {
            'name': address.get('name', ''),
            'phone': address.get('phone', ''),
            'address_line_1': address.get('line1', ''),
            'address_line_2': address.get('line2', ''),
            'city': address.get('city', ''),
            'state': address.get('state', ''),
            'pincode': address.get('pincode', ''),
            'country': address.get('country', 'IN'),
        }
