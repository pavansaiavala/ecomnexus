from abc import ABC, abstractmethod


class BaseIntegrationAdapter(ABC):
    def __init__(self, config: dict):
        self.config = config

    @abstractmethod
    def health_check(self) -> dict:
        """Return a dict describing the adapter health status."""
        ...
