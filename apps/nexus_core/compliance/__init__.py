"""
DPDPA / GDPR compliance infrastructure.

Surfaces:
  - Consent / ConsentRecord models (immutable ledger)
  - DSAR (Data Subject Access Request) export + erasure services
  - ToS acceptance tracking
  - Subprocessor registry

Imports stay lazy to avoid circular imports. Each submodule is free to
import whatever it needs.
"""

__all__ = []
