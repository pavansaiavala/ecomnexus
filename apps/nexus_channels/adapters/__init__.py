"""Channel adapter registry."""
from .base import (
    AbstractChannelAdapter,
    ChannelOrder,
    ChannelLineItem,
    ChannelCustomer,
    ChannelAddress,
    ChannelReturn,
    ChannelRefund,
    ChannelInventoryUpdate,
    ChannelPriceUpdate,
    ChannelFulfillment,
    PushResult,
    WebhookRegistration,
    HealthStatus,
)
from .myntra import MyntraAdapter
from .nykaa import NykaaAdapter
from .jiomart import JioMartAdapter
from .meesho import MeeshoAdapter
from .ondc import ONDCAdapter

ADAPTER_REGISTRY = {
    'MYNTRA': MyntraAdapter,
    'NYKAA': NykaaAdapter,
    'JIOMART': JioMartAdapter,
    'MEESHO': MeeshoAdapter,
    'ONDC': ONDCAdapter,
}


def get_adapter(channel_code: str, connection):
    """Return an instantiated adapter for the given channel_code.

    Args:
        channel_code: One of the keys in ADAPTER_REGISTRY (e.g. 'MYNTRA').
        connection: A ChannelConnection instance whose .credentials dict holds auth tokens.

    Raises:
        ValueError: If no adapter is registered for the given channel_code.
    """
    cls = ADAPTER_REGISTRY.get(channel_code)
    if not cls:
        raise ValueError(f'No adapter for channel: {channel_code}')
    return cls(connection)


__all__ = [
    'AbstractChannelAdapter',
    'ChannelOrder',
    'ChannelLineItem',
    'ChannelCustomer',
    'ChannelAddress',
    'ChannelReturn',
    'ChannelRefund',
    'ChannelInventoryUpdate',
    'ChannelPriceUpdate',
    'ChannelFulfillment',
    'PushResult',
    'WebhookRegistration',
    'HealthStatus',
    'MyntraAdapter',
    'NykaaAdapter',
    'JioMartAdapter',
    'MeeshoAdapter',
    'ONDCAdapter',
    'ADAPTER_REGISTRY',
    'get_adapter',
]
