"""
Thin re-export so urls.py can import from a single place.
"""
from .installation import (
    BridgeHeartbeatView,
    BridgeMeView,
    BridgeRegisterView,
    BridgeUninstallView,
)
from .orders import (
    BridgeOrderIngestView,
    BridgeOrderRefundView,
    BridgeOrderUpdateStatusView,
)
from .returns import (
    BridgeReturnIntentView,
    BridgeReturnReasonsView,
)
from .shipping import BridgeShippingCalculateView
from .tickets import (
    BridgeTicketCreateView,
    BridgeTicketReplyView,
    BridgeTicketWidgetBootstrapView,
)
from .tracking import (
    BridgeFraudScoreView,
    BridgeTrackingCollectView,
    BridgeTrackingIdentifyView,
)

__all__ = [
    'BridgeHeartbeatView',
    'BridgeMeView',
    'BridgeRegisterView',
    'BridgeUninstallView',
    'BridgeOrderIngestView',
    'BridgeOrderRefundView',
    'BridgeOrderUpdateStatusView',
    'BridgeReturnIntentView',
    'BridgeReturnReasonsView',
    'BridgeShippingCalculateView',
    'BridgeTicketCreateView',
    'BridgeTicketReplyView',
    'BridgeTicketWidgetBootstrapView',
    'BridgeFraudScoreView',
    'BridgeTrackingCollectView',
    'BridgeTrackingIdentifyView',
]
